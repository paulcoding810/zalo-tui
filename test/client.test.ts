import { test } from "node:test";
import assert from "node:assert/strict";
import { closeReason } from "../src/zalo/client.ts";

test("disconnect reasons explain sessions opened elsewhere", () => {
  assert.equal(closeReason(3000, "", false), "Zalo Web opened elsewhere");
  assert.match(closeReason(1000, "NORMAL_CLOSURE", false), /opened elsewhere/);
  assert.equal(closeReason(1000, "NORMAL_CLOSURE", true), "closed (1000: NORMAL_CLOSURE)");
  assert.equal(closeReason(1006, "", false), "closed (1006)");
});

import { ThreadType } from "zca-js";
import { Store, addMessages, rememberPeople, threadKey, upsertThreads } from "../src/store.ts";
import { ZaloClient } from "../src/zalo/client.ts";

function raw(extra: Record<string, unknown> = {}) {
  return {
    type: ThreadType.User,
    threadId: "7",
    isSelf: false,
    data: { msgId: "11", cliMsgId: "22", uidFrom: "7", dName: "Bao", ts: "1000", msgType: "webchat", content: "yes agreed", ttl: 0, propertyExt: undefined, ...extra },
  };
}

test("incoming replies keep what they quote and the data needed to reply", () => {
  const store = new Store();
  store.update((s) => rememberPeople({ ...s, selfId: "1" }, { "8": "Chi" }));
  const client = new ZaloClient({} as never, store) as unknown as { selfId: string; toChatMessage: (m: unknown) => any };
  client.selfId = "1";
  const reply = client.toChatMessage(raw({ quote: { ownerId: "1", msg: "ship friday?", fromD: "Paul", attach: "" } }));
  assert.deepEqual(reply.quote, { from: "me", text: "ship friday?" });
  assert.deepEqual(reply.source, { content: "yes agreed", msgType: "webchat", propertyExt: undefined, uidFrom: "7", msgId: "11", cliMsgId: "22", ts: "1000", ttl: 0 });
  assert.deepEqual(client.toChatMessage(raw({ quote: { ownerId: "8", msg: "", fromD: "", attach: "{}" } })).quote, { from: "Chi", text: "[attachment]" });
  assert.equal(client.toChatMessage(raw()).quote, undefined);
});

test("sending a reply passes the quoted message to zca-js", async () => {
  const calls: unknown[][] = [];
  const api = { sendMessage: async (...args: unknown[]) => (calls.push(args), { message: { msgId: 99 }, attachment: [] }) };
  const store = new Store();
  const client = new ZaloClient(api as never, store);
  const key = threadKey("user", "7");
  const target = (client as unknown as { toChatMessage: (m: unknown) => any }).toChatMessage(raw());
  await client.send(key, "ok", target);
  assert.deepEqual(calls[0], [{ msg: "ok", quote: target.source, mentions: undefined }, "7", ThreadType.User]);
  assert.deepEqual(store.getState().messages[key]![0]!.quote, { from: "Bao", text: "yes agreed", msgId: "11", cliMsgId: "22" });
  await assert.rejects(client.send(key, "x", { ...target, source: undefined }), /can't be replied/);
});

test("group messages send real mentions for picked members", async () => {
  const calls: unknown[][] = [];
  const api = { sendMessage: async (...args: unknown[]) => (calls.push(args), { message: { msgId: 5 }, attachment: [] }) };
  const client = new ZaloClient(api as never, new Store());
  await client.send(threadKey("group", "9"), "hi @Chi", undefined, [{ uid: "202", name: "Chi" }]);
  assert.deepEqual((calls[0]![0] as { mentions: unknown }).mentions, [{ pos: 3, uid: "202", len: 4 }]);
  await client.send(threadKey("user", "9"), "hi @Chi", undefined, [{ uid: "202", name: "Chi" }]);
  assert.equal((calls[1]![0] as { mentions: unknown }).mentions, undefined);
});

test("group members load once, with names looked up", async () => {
  let infoCalls = 0;
  const api = {
    getGroupInfo: async () => (infoCalls++, { gridInfoMap: { "9": { memberIds: [], memVerList: ["1_3", "202_0", "303_1"] } } }),
    getGroupMembersInfo: async (ids: string[]) => ({ profiles: Object.fromEntries(ids.map((id) => [`${id}_0`, { id, displayName: `N${id}`, zaloName: "" }])) }),
  };
  const store = new Store();
  store.update((s) => ({ ...s, selfId: "1" }));
  const client = new ZaloClient(api as never, store);
  (client as unknown as { selfId: string }).selfId = "1";
  const key = threadKey("group", "9");
  assert.deepEqual(await client.groupMembers(key), ["202", "303"]);
  await client.groupMembers(key);
  assert.equal(infoCalls, 1);
  assert.deepEqual(store.getState().people, { "202": "N202", "303": "N303" });
});

test("group history comes from the cloud message service, once per connection", async () => {
  const calls: string[] = [];
  const api = {
    getCloudMessage: async (id: string) => {
      calls.push(id);
      return { groupMsgs: [{ type: ThreadType.Group, threadId: id, isSelf: false, data: { msgId: "g1", cliMsgId: "c1", uidFrom: "5", dName: "Chi", ts: "5000", msgType: "webchat", content: "latest", ttl: 0 } }], hasMore: 1 };
    },
  };
  const store = new Store();
  const client = new ZaloClient(api as never, store);
  const key = threadKey("group", "9");
  await client.loadHistory(key);
  await client.loadHistory(key);
  await client.loadHistory(threadKey("user", "9"));
  assert.deepEqual(calls, ["9"]);
  assert.equal(store.getState().messages[key]![0]!.text, "latest");
});

import { isOlderId, newestId } from "../src/zalo/client.ts";

test("history pages forward from the newest id until a short page", () => {
  assert.equal(newestId(["9", "10", "x", "8"]), "10");
  assert.equal(newestId(["7349999999999999999", "7350000000000000001"]), "7350000000000000001");
  assert.equal(newestId([]), null);
  const client = new ZaloClient({} as never, new Store()) as unknown as { nextPage: (s: string, items: { data: { msgId: string } }[]) => string | null };
  const page = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ data: { msgId: String(from + i) } }));
  assert.equal(client.nextPage("m", page(1, 50)), "50");
  assert.equal(client.nextPage("m", page(51, 50)), "100");
  assert.equal(client.nextPage("m", page(51, 50)), null);
  assert.equal(client.nextPage("r", page(1, 49)), null);
  for (let i = 0; i < 40; i++) client.nextPage("cap", page(i * 50, 50));
  assert.equal(client.nextPage("cap", page(9999, 50)), null);
});

test("older group history pages back with the cloud cursor until the start", async () => {
  const calls: unknown[][] = [];
  const msgAt = (id: string, ts: number) => ({ type: ThreadType.Group, threadId: "9", isSelf: false, data: { msgId: id, cliMsgId: "c" + id, uidFrom: "5", dName: "Chi", ts: String(ts), msgType: "webchat", content: "m" + id, ttl: 0 } });
  const pages: Record<string, unknown> = {
    first: { groupMsgs: [msgAt("30", 3000)], lastMsgId: "30", isOld: 0, hasMore: 1 },
    "30": { groupMsgs: [msgAt("20", 2000)], lastMsgId: "20", isOld: 1, hasMore: 1 },
    "20": { groupMsgs: [], lastMsgId: "20", isOld: 1, hasMore: 1, isFiltered: 1 },
  };
  const api = { getCloudMessage: async (id: string, last?: string, opts?: unknown) => (calls.push([id, last, opts]), pages[last ?? "first"]) };
  const store = new Store();
  const client = new ZaloClient(api as never, store);
  const key = threadKey("group", "9");
  assert.equal(await client.loadOlder(threadKey("user", "9")), "unavailable");
  assert.equal(await client.loadOlder(key), "loaded");
  assert.deepEqual(store.getState().messages[key]!.map((m) => m.id), ["20", "30"]);
  assert.deepEqual(calls[1], ["9", "30", { isOld: 0 }]);
  assert.equal(await client.loadOlder(key), "limit");
  assert.equal(await client.loadOlder(key), "limit");
  assert.equal(calls.length, 3);
});

test("a phone number lookup adds and returns a chat for that user", async () => {
  const api = { findUser: async (phone: string) => (phone === "84903212345" ? { uid: "777", display_name: "New Person", zalo_name: "np" } : {}) };
  const store = new Store();
  const client = new ZaloClient(api as never, store);
  assert.equal(await client.findByPhone("84903212345"), "user:777");
  assert.equal(store.getState().threads["user:777"]!.name, "New Person");
  assert.equal(await client.findByPhone("84900000000"), null);
});

test("older history resumes from the oldest message still held after a trim", async () => {
  const calls: (string | undefined)[] = [];
  const page = (from: number) => ({
    groupMsgs: Array.from({ length: 50 }, (_, i) => {
      const id = String(from - i);
      return { type: ThreadType.Group, threadId: "9", isSelf: false, data: { msgId: id, cliMsgId: "c" + id, uidFrom: "5", dName: "Chi", ts: id, msgType: "webchat", content: "m" + id, ttl: 0 } };
    }),
    lastMsgId: String(from - 49),
    isOld: 0,
    hasMore: from - 49 > 1 ? 1 : 0,
  });
  const api = { getCloudMessage: async (_id: string, last?: string) => (calls.push(last), page(last ? Number(last) - 1 : 1000)) };
  const store = new Store();
  const key = threadKey("group", "9");
  store.update((s) => ({ ...s, activeKey: key }));
  const client = new ZaloClient(api as never, store);
  await client.loadHistory(key);
  for (let i = 0; i < 11; i++) await client.loadOlder(key);
  assert.equal(store.getState().messages[key]!.length, 600);
  store.update((s) => ({ ...s, activeKey: "user:1" }));
  store.update((s) => addMessages(s, [{ id: "1001", threadKey: key, senderName: "Chi", isSelf: false, ts: 1001, text: "new" }]));
  assert.equal(store.getState().messages[key]![0]!.id, "502");
  store.update((s) => ({ ...s, activeKey: key }));
  await client.loadOlder(key);
  assert.equal(calls.at(-1), "502");
  const ids = store.getState().messages[key]!.map((m) => Number(m.id));
  for (let i = 1; i < ids.length - 1; i++) assert.equal(ids[i]! - ids[i - 1]!, 1, `gap before ${ids[i]}`);
  assert.equal(isOlderId("401", "502"), true);
  assert.equal(isOlderId("x", "502"), false);
});

test("deleting a chat sends the newest message as the anchor and clears it locally", async () => {
  const calls: unknown[][] = [];
  const api = { deleteChat: async (...args: unknown[]) => (calls.push(args), { status: 0 }) };
  const store = new Store();
  const client = new ZaloClient(api as never, store);
  (client as unknown as { selfId: string }).selfId = "100";
  const key = threadKey("user", "7");
  const src = (id: string, uidFrom: string) => ({ content: "x", msgType: "webchat", propertyExt: undefined, uidFrom, msgId: id, cliMsgId: "c" + id, ts: "1", ttl: 0 });
  store.update((s) =>
    addMessages(s, [
      { id: "1", threadKey: key, senderId: "7", senderName: "Giang", isSelf: false, ts: 1, text: "a", source: src("1", "7") },
      { id: "2", threadKey: key, senderName: "me", isSelf: true, ts: 2, text: "b", source: src("2", "0") },
    ]),
  );
  await client.deleteChat(key);
  assert.deepEqual(calls[0], [{ ownerId: "100", cliMsgId: "c2", globalMsgId: "2" }, "7", ThreadType.User]);
  assert.equal(store.getState().messages[key], undefined);
  assert.equal(store.getState().threads[key]?.lastTs, 0);
  await assert.rejects(client.deleteChat(key), /no recent messages/);
});

import { withTimeout } from "../src/zalo/client.ts";

test("a request that never answers fails with a timeout instead of hanging", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pending = withTimeout(new Promise(() => {}), 30_000);
  t.mock.timers.tick(30_000);
  await assert.rejects(pending, /30s/);
  assert.equal(await withTimeout(Promise.resolve(7), 30_000), 7);
});

import { EventEmitter } from "node:events";

test("typing and seen events from the listener reach the store, and a message ends typing", () => {
  const listener = new EventEmitter();
  const store = new Store();
  const client = new ZaloClient({ listener } as never, store) as unknown as { selfId: string; attachListener: () => void; stop: () => void };
  client.selfId = "100";
  client.attachListener();
  const key = threadKey("user", "7");
  store.update((s) => addMessages({ ...s, selfId: "100", notify: "off" }, [{ id: "50", cliMsgId: "c50", threadKey: key, senderName: "me", isSelf: true, ts: 5, text: "hi" }]));
  listener.emit("typing", { type: ThreadType.User, threadId: "7", isSelf: false, data: { uid: "7", ts: "1", isPC: 0 } });
  listener.emit("typing", { type: ThreadType.User, threadId: "7", isSelf: false, data: { uid: "100", ts: "1", isPC: 0 } });
  assert.deepEqual(Object.keys(store.getState().typing[key] ?? {}), ["7"]);
  listener.emit("seen_messages", [{ type: ThreadType.User, threadId: "7", isSelf: false, data: { idTo: "7", msgId: "50", realMsgId: "0" } }]);
  assert.equal(store.getState().seen[key]?.msgId, "50");
  listener.emit("message", raw({ msgId: "51" }));
  assert.equal(store.getState().typing[key], undefined);
  client.stop();
});

test("before login finishes, calls wait for the session and then go through", async () => {
  const store = new Store();
  const client = new ZaloClient(null, store);
  const found = client.findByPhone("0900000000");
  let settled = false;
  void found.then(() => (settled = true));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(settled, false);
  client.attach({ findUser: async () => ({ uid: "77", display_name: "Lan" }) } as never);
  assert.equal(await found, threadKey("user", "77"));
  const failed = new ZaloClient(null, store);
  const pending = failed.findByPhone("0900000000");
  failed.detach(new Error("session expired"));
  await assert.rejects(pending, /session expired/);
});

import { readSyncCursors } from "../src/zalo/client.ts";

function syncHarness() {
  const listener = Object.assign(new EventEmitter(), {
    calls: [] as unknown[][],
    requestOldMessages(...a: unknown[]) {
      this.calls.push(["messages", ...a]);
    },
    requestOldReactions(...a: unknown[]) {
      this.calls.push(["reactions", ...a]);
    },
  });
  const store = new Store();
  store.update((s) => ({ ...s, notify: "off" }));
  const client = new ZaloClient({ listener } as never, store) as unknown as {
    selfId: string;
    sync: { messages: Record<string, string>; reactions: Record<string, string> };
    syncedAt: number;
    attachListener: () => void;
    requestReactions: () => void;
    stop: () => void;
  };
  client.selfId = "100";
  client.attachListener();
  return { listener, client, store };
}

test("sync cursors are read from the cache defensively", () => {
  assert.deepEqual(readSyncCursors({ sync: { messages: { user: "123", group: "x" }, reactions: { group: "9" } } }), { messages: { user: "123" }, reactions: { group: "9" } });
  assert.deepEqual(readSyncCursors(null), { messages: {}, reactions: {} });
});

test("a recent sync resumes history and reactions from where it stopped; an old one starts over", () => {
  const { listener, client } = syncHarness();
  client.sync = { messages: { user: "500", group: "700" }, reactions: { user: "40" } };
  client.syncedAt = Date.now() - 60_000;
  listener.emit("connected");
  assert.deepEqual(listener.calls.slice(0, 2), [["messages", ThreadType.User, "500"], ["messages", ThreadType.Group, "700"]]);
  client.requestReactions();
  assert.deepEqual(listener.calls.slice(2), [["reactions", ThreadType.User, "40"], ["reactions", ThreadType.Group, undefined]]);
  client.stop();

  const old = syncHarness();
  old.client.sync = { messages: { user: "500" }, reactions: {} };
  old.client.syncedAt = Date.now() - 2 * 24 * 60 * 60 * 1000;
  old.listener.emit("connected");
  assert.deepEqual(old.listener.calls.slice(0, 2), [["messages", ThreadType.User, undefined], ["messages", ThreadType.Group, undefined]]);
  old.client.stop();
});

test("the history cursor follows the pages, and live messages move it only once history is in", () => {
  const { listener, client } = syncHarness();
  listener.emit("connected");
  listener.emit("message", raw({ msgId: "900" }));
  assert.equal(client.sync.messages.user, undefined);
  listener.emit("old_messages", [raw({ msgId: "610" }), raw({ msgId: "620" })], ThreadType.User);
  assert.equal(client.sync.messages.user, "620");
  listener.emit("message", raw({ msgId: "950" }));
  assert.equal(client.sync.messages.user, "950");
  client.stop();
});

test("live reactions before the reaction backlog is fetched don't move its cursor, on connect and on reconnect", () => {
  const { listener, client } = syncHarness();
  client.sync = { messages: {}, reactions: { user: "40" } };
  client.syncedAt = Date.now() - 60_000;
  const reaction = (msgId: string) => ({ isGroup: false, threadId: "7", data: { msgId, uidFrom: "7", ts: "1", content: { rMsg: [{ gMsgID: "55" }], rIcon: "/-heart" } } });
  for (const round of [1, 2]) {
    listener.emit("connected");
    listener.emit("reaction", reaction(String(80 + round)));
    assert.equal(client.sync.reactions.user, "40");
    listener.calls.length = 0;
    client.requestReactions();
    assert.deepEqual(listener.calls[0], ["reactions", ThreadType.User, "40"]);
    listener.emit("old_reactions", [], false);
    listener.emit("old_reactions", [], true);
    listener.emit("disconnected", 1000, "");
  }
  listener.emit("connected");
  client.requestReactions();
  listener.emit("old_reactions", [], false);
  listener.emit("reaction", reaction("90"));
  assert.equal(client.sync.reactions.user, "90");
  client.stop();
});

test("deleting your own message or chat before login finishes waits for your id", async () => {
  const store = new Store();
  const key = threadKey("user", "7");
  const source = { content: "x", msgType: "webchat", propertyExt: undefined, uidFrom: "0", msgId: "2", cliMsgId: "c2", ts: "1", ttl: 0 };
  store.update((s) => addMessages(s, [{ id: "2", cliMsgId: "c2", threadKey: key, senderName: "me", isSelf: true, ts: 2, text: "b", source }]));
  const client = new ZaloClient(null, store);
  const deleted: unknown[][] = [];
  const chats: unknown[][] = [];
  const message = store.getState().messages[key]![0]!;
  const one = client.deleteForMe(message);
  const all = client.deleteChat(key);
  client.attach({
    getOwnId: () => "100",
    deleteMessage: async (...a: unknown[]) => (deleted.push(a), { status: 0 }),
    deleteChat: async (...a: unknown[]) => (chats.push(a), { status: 0 }),
  } as never);
  await one;
  await all;
  assert.equal((deleted[0]![0] as { data: { uidFrom: string } }).data.uidFrom, "100");
  assert.equal((chats[0]![0] as { ownerId: string }).ownerId, "100");
});

test("group changes show as a line in the chat, rename the group, and don't count as unread", () => {
  const listener = new EventEmitter();
  const store = new Store();
  store.update((s) => ({ ...upsertThreads({ ...s, notify: "off" }, [{ id: "9", kind: "group", name: "Old" }]), read: { since: 0, chats: {} } }));
  const client = new ZaloClient({ listener } as never, store) as unknown as { selfId: string; attachListener: () => void; stop: () => void };
  client.selfId = "1";
  client.attachListener();
  listener.emit("group_event", { type: "join", act: "join", threadId: "9", isSelf: false, data: { sourceId: "2", time: "5000", updateMembers: [{ id: "4", dName: "Chi" }] } });
  listener.emit("group_event", { type: "update", act: "update", threadId: "9", isSelf: false, data: { sourceId: "4", time: "6000", groupName: "New" } });
  const list = store.getState().messages["group:9"]!;
  assert.deepEqual(list.map((m) => [m.system, m.text]), [[true, "Someone added Chi"], [true, "Chi renamed the group to “New”"]]);
  assert.equal(store.getState().threads["group:9"]?.name, "New");
  assert.equal(store.getState().unread["group:9"], undefined);
  client.stop();
});

test("stickers are looked up once in batches and labelled with their pack name", async () => {
  const listener = new EventEmitter();
  const calls: string[] = [];
  const api = {
    listener,
    getStickersDetail: async (ids: number[]) => (calls.push(`detail ${ids.join(",")}`), ids.map((id) => ({ id, cateId: 10398, stickerUrl: `https://zalo-api.zadn.vn/sticker/${id}`, stickerWebpUrl: null, text: "[^10398.1^]" }))),
    getStickerCategoryInfo: async (cateId: number) => (calls.push(`pack ${cateId}`), { id: cateId, name: "Tonton Friends" }),
  };
  const store = new Store();
  store.update((s) => ({ ...s, notify: "off" }));
  const client = new ZaloClient(api as never, store) as unknown as { selfId: string; attachListener: () => void; stop: () => void };
  client.selfId = "1";
  client.attachListener();
  const sticker = (msgId: string, id: number) => raw({ msgId, msgType: "chat.sticker", content: { id, catId: 10398, type: 7 } });
  listener.emit("old_messages", [sticker("1", 23037), sticker("2", 23038), sticker("3", 23037)], ThreadType.User);
  await new Promise((r) => setTimeout(r, 700));
  listener.emit("message", sticker("4", 23038));
  await new Promise((r) => setTimeout(r, 700));
  assert.deepEqual(calls, ["detail 23037,23038", "pack 10398"]);
  assert.deepEqual(store.getState().stickers["23037"], { text: "Tonton Friends", url: "https://zalo-api.zadn.vn/sticker/23037" });
  client.stop();
});

test("sticker search returns sendable choices with images and pack names, and sending adds the sticker", async () => {
  const sent: unknown[][] = [];
  const api = {
    searchSticker: async () => [
      { sticker_id: 5, cate_id: 9, type: 7 },
      { sticker_id: 6, cate_id: 9, type: 7 },
      { sticker_id: 5, cate_id: 9, type: 7 },
      { sticker_id: 7, cate_id: 9, type: 7 },
    ],
    getStickersDetail: async (ids: number[]) => ids.filter((id) => id !== 7).map((id) => ({ id, cateId: 9, stickerUrl: `https://s/${id}`, stickerWebpUrl: null })),
    getStickerCategoryInfo: async () => ({ name: "Tonton Friends" }),
    sendSticker: async (...a: unknown[]) => (sent.push(a), { msgId: 900 }),
  };
  const store = new Store();
  const client = new ZaloClient(api as never, store);
  const choices = await client.searchStickers("haha");
  assert.deepEqual(choices, [
    { id: 5, cateId: 9, type: 7, url: "https://s/5", pack: "Tonton Friends" },
    { id: 6, cateId: 9, type: 7, url: "https://s/6", pack: "Tonton Friends" },
  ]);
  await client.sendSticker(threadKey("group", "3"), choices[1]!);
  assert.deepEqual(sent[0], [{ id: 6, cateId: 9, type: 7 }, "3", ThreadType.Group]);
  const added = store.getState().messages["group:3"]![0]!;
  assert.deepEqual([added.id, added.isSelf, added.source?.msgType], ["900", true, "chat.sticker"]);
  assert.equal(store.getState().stickers["6"]?.text, "Tonton Friends");
});

test("muting a chat calls Zalo and updates the list; reloading mutes replaces old ones", async () => {
  const calls: unknown[][] = [];
  let entries = { chatEntries: [{ id: "7", duration: -1, startTime: 0 }], groupChatEntries: [] as unknown[] };
  const api = { setMute: async (...a: unknown[]) => (calls.push(a), ""), getMute: async () => entries };
  const store = new Store();
  const client = new ZaloClient(api as never, store) as unknown as { setMuted: (k: string, c: string) => Promise<void>; loadMuted: () => Promise<void> };
  await client.setMuted(threadKey("group", "9"), "4h");
  assert.deepEqual(calls[0], [{ action: 1, duration: 14400 }, "9", ThreadType.Group]);
  assert.ok(store.getState().muted["group:9"]! > Date.now());
  await client.setMuted(threadKey("group", "9"), "off");
  assert.deepEqual(calls[1], [{ action: 3 }, "9", ThreadType.Group]);
  assert.equal(store.getState().muted["group:9"], undefined);
  await client.loadMuted();
  assert.equal(store.getState().muted["user:7"], Infinity);
  entries = { chatEntries: [], groupChatEntries: [] };
  await client.loadMuted();
  assert.equal(store.getState().muted["user:7"], undefined);
});

test("a poll opens from its id, or by question from the group's board, and votes update the counts", async () => {
  const calls: unknown[][] = [];
  const pollDetail = { poll_id: 77, question: "Lunch?", options: [{ option_id: 1, content: "11h", votes: 0, voted: false, voters: [] }], allow_multi_choices: false, closed: false, expired_time: 0, is_anonymous: false };
  const api = {
    getPollDetail: async (id: number) => (calls.push(["detail", id]), pollDetail),
    getListBoard: async (_: unknown, groupId: string) => (calls.push(["board", groupId]), { items: [{ boardType: 3, data: pollDetail }], count: 1 }),
    votePoll: async (id: number, options: number[]) => (calls.push(["vote", id, options]), { options: [{ option_id: 1, content: "11h", votes: 1, voted: true, voters: ["1"] }] }),
  };
  const client = new ZaloClient(api as never, new Store());
  const message = (content: unknown) => ({ id: "5", threadKey: threadKey("group", "9"), senderName: "An", isSelf: false, ts: 0, text: "[poll] Lunch?", source: { content, msgType: "group.poll", propertyExt: undefined, uidFrom: "2", msgId: "5", cliMsgId: "6", ts: "0", ttl: 0 } });
  const byId = await client.poll(message({ title: "Lunch?", params: '{"pollId":77}' }));
  assert.equal(byId.id, 77);
  const byBoard = await client.poll(message({ title: "Lunch?" }));
  assert.equal(byBoard.id, 77);
  assert.deepEqual(calls.slice(0, 3), [["detail", 77], ["board", "9"], ["detail", 77]]);
  const after = await client.vote(byBoard, [1]);
  assert.deepEqual([after.options[0]!.votes, after.options[0]!.mine, after.total], [1, true, 1]);
  await assert.rejects(client.poll({ ...message({ title: "Other" }) }), /couldn't find/);
});

test("forwarding sends text as a message and photos as a fresh upload", async () => {
  const sends: unknown[][] = [];
  const api = { sendMessage: async (...a: unknown[]) => (sends.push(a), { message: { msgId: 11 }, attachment: [{ msgId: 12 }] }) };
  const store = new Store();
  store.update((s) => ({ ...s, connection: { state: "connected" } }));
  const client = new ZaloClient(api as never, store) as unknown as ZaloClient & { fetchImage: (url: string) => Promise<Buffer> };
  const fetched: string[] = [];
  client.fetchImage = async (url: string) => (fetched.push(url), Buffer.from("png"));
  const text = { id: "1", threadKey: "group:9", senderName: "An", isSelf: false, ts: 0, text: "hẹn 3 giờ", source: { content: "hẹn 3 giờ", msgType: "webchat", propertyExt: undefined, uidFrom: "2", msgId: "1", cliMsgId: "2", ts: "0", ttl: 0 } };
  await client.forward(text, threadKey("user", "7"));
  assert.deepEqual([(sends[0]![0] as { msg: string }).msg, sends[0]![1], sends[0]![2]], ["hẹn 3 giờ", "7", ThreadType.User]);
  const photo = { ...text, text: "[photo]", source: { ...text.source, msgType: "chat.photo", content: { href: "https://f.zdn.vn/p/a.jpg" } } };
  await client.forward(photo, threadKey("group", "3"));
  assert.deepEqual(fetched, ["https://f.zdn.vn/p/a.jpg"]);
  const upload = sends[1]![0] as { attachments: string[] };
  assert.match(upload.attachments[0]!, /photo\.jpg$/);
  assert.deepEqual([sends[1]![1], sends[1]![2]], ["3", ThreadType.Group]);
  await assert.rejects(client.forward({ ...text, source: { ...text.source, msgType: "chat.voice", content: {} } }, threadKey("user", "7")), /can't be forwarded/);
});

import { gifChoices } from "../src/zalo/client.ts";

test("GIF search results keep one https choice per id and fall back to the full GIF for previews", () => {
  const media = (url: string) => ({ width: 10, height: 10, url });
  const list = [
    { id: "1", original: media("https://g/1o.gif"), normal: media("https://g/1.gif"), hd: media("https://g/1h.gif"), preview: media("https://g/1p.png") },
    { id: "1", normal: media("https://g/dup.gif") },
    { id: "2", normal: media("http://g/2.gif") },
    { id: "3", original: media("https://g/3.gif"), preview: media("") },
    { normal: media("https://g/noid.gif") },
    null,
  ];
  assert.deepEqual(gifChoices(list), [
    { id: "1", url: "https://g/1.gif", previewUrl: "https://g/1p.png" },
    { id: "3", url: "https://g/3.gif", previewUrl: "https://g/3.gif" },
  ]);
  assert.deepEqual(gifChoices(undefined), []);
});

test("sending a GIF uploads it as a .gif file and refuses anything that isn't a GIF", async () => {
  const sends: unknown[][] = [];
  let seenOnDisk = "";
  const api = {
    sendMessage: async (...a: unknown[]) => {
      const path = (a[0] as { attachments: string[] }).attachments[0]!;
      seenOnDisk = (await import("node:fs")).readFileSync(path, "latin1").slice(0, 6);
      sends.push(a);
      return { message: null, attachment: [{ msgId: 21 }] };
    },
  };
  const store = new Store();
  const client = new ZaloClient(api as never, store) as unknown as ZaloClient & { fetchImage: (url: string) => Promise<Buffer> };
  let body = Buffer.from("GIF89a....");
  client.fetchImage = async () => body;
  const key = threadKey("user", "7");
  await client.sendGif(key, { id: "../x", url: "https://g/1.gif", previewUrl: "https://g/1.gif" });
  const path = (sends[0]![0] as { attachments: string[] }).attachments[0]!;
  assert.match(path, /[\\/]x\.gif$/);
  assert.equal(seenOnDisk, "GIF89a");
  assert.equal((await import("node:fs")).existsSync(path), false);
  assert.equal(store.getState().messages[key]!.at(-1)!.text, "[gif]");
  body = Buffer.from("<html>");
  await assert.rejects(client.sendGif(key, { id: "2", url: "https://g/2.gif", previewUrl: "https://g/2.gif" }), /isn't a GIF/);
  assert.equal(sends.length, 1);
});

import { mock } from "node:test";
import { CloseReason } from "zca-js";
import { retryDelay, shouldReconnect } from "../src/zalo/client.ts";

test("only unexpected closes reconnect, with a growing wait that tops out at a minute", () => {
  assert.equal(shouldReconnect(CloseReason.AbnormalClosure, false), true);
  assert.equal(shouldReconnect(5008, false), true);
  assert.equal(shouldReconnect(CloseReason.AbnormalClosure, true), false);
  assert.equal(shouldReconnect(CloseReason.DuplicateConnection, false), false);
  assert.equal(shouldReconnect(CloseReason.KickConnection, false), false);
  assert.equal(shouldReconnect(CloseReason.ManualClosure, false), false);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 50].map(retryDelay), [2000, 5000, 10_000, 30_000, 60_000, 60_000, 60_000]);
});

function fakeConnection() {
  class FakeListener extends EventEmitter {
    starts: unknown[] = [];
    ws: { terminate: () => void } | null = null;
    start(opts: unknown) {
      this.starts.push(opts);
      this.ws = { terminate: () => this.drop(CloseReason.AbnormalClosure) };
    }
    stop() {}
    requestOldMessages() {}
    requestOldReactions() {}
    drop(code: number) {
      this.ws = null;
      this.emit("disconnected", code, "");
      this.emit("closed", code, "");
    }
  }
  const listener = new FakeListener();
  const store = new Store();
  const client = new ZaloClient({ listener, getMute: async () => ({ chatEntries: [], groupChatEntries: [] }) } as never, store);
  return { listener, store, client };
}

test("a dropped connection retries on its own, backs off, and resets after staying up", () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { listener, store, client } = fakeConnection();
    (client as unknown as { attachListener: () => void }).attachListener();
    client.connect();
    assert.deepEqual(listener.starts, [{ retryOnClose: false }]);
    listener.emit("connected");
    listener.drop(CloseReason.AbnormalClosure);
    assert.equal(store.getState().connection.state, "closed");
    assert.equal(store.getState().connection.retryAt, Date.now() + 2000);
    mock.timers.tick(2000);
    assert.equal(listener.starts.length, 2);
    listener.drop(CloseReason.AbnormalClosure);
    assert.equal(store.getState().connection.retryAt, Date.now() + 5000);
    mock.timers.tick(5000);
    listener.emit("connected");
    for (let i = 0; i < 13; i++) mock.timers.tick(5000);
    listener.drop(CloseReason.AbnormalClosure);
    assert.equal(store.getState().connection.retryAt, Date.now() + 2000);
    client.connect();
    assert.equal(listener.starts.length, 4);
    mock.timers.tick(2000);
    assert.equal(listener.starts.length, 4);
    client.stop();
  } finally {
    mock.timers.reset();
  }
});

test("Zalo opened elsewhere and quitting don't reconnect", () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { listener, store, client } = fakeConnection();
    (client as unknown as { attachListener: () => void }).attachListener();
    client.connect();
    listener.emit("connected");
    listener.drop(CloseReason.DuplicateConnection);
    assert.equal(store.getState().connection.state, "closed");
    assert.equal(store.getState().connection.retryAt, undefined);
    for (let i = 0; i < 24; i++) mock.timers.tick(5000);
    assert.equal(listener.starts.length, 1);
    client.connect();
    listener.emit("connected");
    client.stop();
    listener.drop(CloseReason.ManualClosure);
    for (let i = 0; i < 24; i++) mock.timers.tick(5000);
    assert.equal(listener.starts.length, 2);
  } finally {
    mock.timers.reset();
  }
});

test("waking from sleep reconnects at once, whether the socket looked alive or a retry was waiting", () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { listener, store, client } = fakeConnection();
    (client as unknown as { attachListener: () => void }).attachListener();
    client.connect();
    listener.emit("connected");
    mock.timers.setTime(Date.now() + 10 * 60_000);
    mock.timers.tick(5000);
    assert.equal(listener.starts.length, 2);
    assert.equal(store.getState().connection.state, "connecting");
    listener.emit("connected");
    listener.drop(CloseReason.AbnormalClosure);
    listener.drop(CloseReason.AbnormalClosure);
    mock.timers.tick(2000);
    listener.drop(CloseReason.AbnormalClosure);
    const before = listener.starts.length;
    mock.timers.setTime(Date.now() + 10 * 60_000);
    mock.timers.tick(5000);
    assert.equal(listener.starts.length, before + 1);
    client.stop();
  } finally {
    mock.timers.reset();
  }
});

test("a reconnect that Zalo closes as a duplicate within seconds is retried twice, then left alone", () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { listener, store, client } = fakeConnection();
    (client as unknown as { attachListener: () => void }).attachListener();
    client.connect();
    listener.emit("connected");
    listener.drop(CloseReason.AbnormalClosure);
    mock.timers.tick(2000);
    listener.emit("connected");
    mock.timers.tick(1000);
    listener.drop(CloseReason.DuplicateConnection);
    assert.ok(store.getState().connection.retryAt);
    mock.timers.tick(5000);
    listener.emit("connected");
    listener.drop(CloseReason.DuplicateConnection);
    assert.ok(store.getState().connection.retryAt);
    mock.timers.tick(5000);
    mock.timers.tick(5000);
    listener.emit("connected");
    listener.drop(CloseReason.DuplicateConnection);
    assert.equal(store.getState().connection.retryAt, undefined);
    const starts = listener.starts.length;
    for (let i = 0; i < 24; i++) mock.timers.tick(5000);
    assert.equal(listener.starts.length, starts);
    client.connect();
    for (let i = 0; i < 3; i++) mock.timers.tick(5000);
    listener.emit("connected");
    listener.drop(CloseReason.DuplicateConnection);
    assert.equal(store.getState().connection.retryAt, undefined);
    client.stop();
  } finally {
    mock.timers.reset();
  }
});

test("unread marks load from Zalo on connect, and a failed change is undone", async () => {
  const calls: string[] = [];
  let fail = false;
  const listener = new EventEmitter() as EventEmitter & { requestOldMessages: () => void; requestOldReactions: () => void };
  listener.requestOldMessages = () => {};
  listener.requestOldReactions = () => {};
  const api = {
    listener,
    getMute: async () => ({ chatEntries: [], groupChatEntries: [] }),
    getUnreadMark: async () => ({ data: { convsUser: [{ id: 7 }], convsGroup: [{ id: 9 }] }, status: 0 }),
    addUnreadMark: async (id: string, type: number) => {
      calls.push(`add ${id} ${type}`);
      if (fail) throw new Error("nope");
      return {};
    },
    removeUnreadMark: async (id: string, type: number) => (calls.push(`remove ${id} ${type}`), {}),
  };
  const store = new Store();
  const client = new ZaloClient(api as never, store);
  (client as unknown as { attachListener: () => void }).attachListener();
  listener.emit("connected");
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(store.getState().marked, { "user:7": true, "group:9": true });
  await client.setUnreadMark("group:9", false);
  await client.setUnreadMark("user:3", true);
  assert.deepEqual(store.getState().marked, { "user:7": true, "user:3": true });
  fail = true;
  await assert.rejects(client.setUnreadMark("group:4", true), /nope/);
  assert.equal(store.getState().marked["group:4"], undefined);
  assert.deepEqual(calls, [`remove 9 ${ThreadType.Group}`, `add 3 ${ThreadType.User}`, `add 4 ${ThreadType.Group}`]);
  client.stop();
});

test("nicknames are read page by page and kept with the contacts", async () => {
  const pages: number[] = [];
  const page = (n: number, size: number) => Array.from({ length: size }, (_, i) => ({ userId: `${n}${i}`, alias: `A${n}-${i}` }));
  const api = { getAliasList: async (count: number, p: number) => (pages.push(p), { items: p === 1 ? page(1, count) : page(2, 3), updateTime: "0" }) };
  const client = new ZaloClient(api as never, new Store()) as unknown as { loadAliases: () => Promise<[string, string][] | null> };
  const aliases = await client.loadAliases();
  assert.deepEqual(pages, [1, 2]);
  assert.equal(aliases!.length, 103);
  const broken = new ZaloClient({ getAliasList: async () => { throw new Error("x"); } } as never, new Store()) as unknown as { loadAliases: () => Promise<unknown> };
  assert.equal(await broken.loadAliases(), null);
});

test("saving a photo writes it to Downloads under a dated name and never overwrites", async () => {
  const { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const home = mkdtempSync(join(tmpdir(), "zalo-tui-save-"));
  mkdirSync(join(home, "Downloads"));
  const oldHome = process.env.HOME;
  process.env.HOME = home;
  try {
    const client = new ZaloClient({} as never, new Store()) as unknown as ZaloClient & { fetchImage: () => Promise<Buffer> };
    client.fetchImage = async () => Buffer.from("jpegdata");
    const ts = new Date(2026, 11, 4, 9, 5, 7).getTime();
    const photo = { id: "1", threadKey: "user:7", senderName: "An", isSelf: false, ts, text: "[photo]", source: { content: { href: "https://f.zdn.vn/p/a.jpg" }, msgType: "chat.photo", propertyExt: undefined, uidFrom: "7", msgId: "1", cliMsgId: "2", ts: "0", ttl: 0 } };
    const first = await client.saveAttachment(photo as never);
    const second = await client.saveAttachment(photo as never);
    assert.equal(first, join(home, "Downloads", "zalo-20261204-090507.jpg"));
    assert.equal(second, join(home, "Downloads", "zalo-20261204-090507 (1).jpg"));
    assert.equal(readFileSync(first, "utf8"), "jpegdata");
    assert.equal(readdirSync(join(home, "Downloads")).length, 2);
    await assert.rejects(client.saveAttachment({ ...photo, text: "hi", source: { ...photo.source, msgType: "webchat", content: "hi" } } as never), /only photos and files/);
  } finally {
    process.env.HOME = oldHome;
    rmSync(home, { recursive: true, force: true });
  }
});

test("incoming replies keep the quoted message's ids", () => {
  const client = new ZaloClient(null, new Store()) as unknown as { quoteOf: (m: unknown) => unknown };
  const quote = { ownerId: "5", fromD: "Lan", msg: "mấy giờ?", attach: "", globalMsgId: 7_123_456_789_012, cliMsgId: 1_700_000_000_000, ts: 1, cliMsgType: 1, ttl: 0 };
  assert.deepEqual(client.quoteOf({ data: { quote } }), { from: "Lan", text: "mấy giờ?", msgId: "7123456789012", cliMsgId: "1700000000000" });
  assert.deepEqual(client.quoteOf({ data: { quote: { ...quote, globalMsgId: 0, cliMsgId: undefined } } }), { from: "Lan", text: "mấy giờ?" });
});

test("pinning a chat calls Zalo with its type and is undone if Zalo refuses", async () => {
  const calls: unknown[][] = [];
  let fail = false;
  const api = { setPinnedConversations: async (...a: unknown[]) => { calls.push(a); if (fail) throw new Error("limit"); return ""; } };
  const store = new Store();
  store.update((s) => ({ ...s, pinned: ["user:5"] }));
  const client = new ZaloClient(api as never, store);
  await client.setPinned("group:7", true);
  assert.deepEqual(store.getState().pinned, ["group:7", "user:5"]);
  fail = true;
  await assert.rejects(client.setPinned("user:9", true), /limit/);
  assert.deepEqual(store.getState().pinned, ["group:7", "user:5"]);
  assert.deepEqual(calls, [[true, "7", ThreadType.Group], [true, "9", ThreadType.User]]);
});

test("friend requests arrive live, leave when withdrawn, and accepting adds the chat", async () => {
  const calls: string[] = [];
  const listener = new EventEmitter() as EventEmitter & { requestOldMessages: () => void; requestOldReactions: () => void };
  const api = {
    listener,
    getUserInfo: async () => ({ changed_profiles: { "30_0": { displayName: "Ngọc Trâm" } } }),
    acceptFriendRequest: async (uid: string) => (calls.push(`accept ${uid}`), ""),
    rejectFriendRequest: async (uid: string) => (calls.push(`reject ${uid}`), ""),
    sendFriendRequest: async (msg: string, uid: string) => (calls.push(`send ${uid} ${msg}`), ""),
  };
  const store = new Store();
  const client = new ZaloClient(api as never, store);
  (client as unknown as { selfId: string; attachListener: () => void }).selfId = "100";
  (client as unknown as { attachListener: () => void }).attachListener();
  listener.emit("friend_event", { type: 2, isSelf: false, threadId: "100", data: { fromUid: "30", toUid: "100", src: 1, message: "Chào bạn" } });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(store.getState().requests.map((r) => [r.uid, r.name, r.message]), [["30", "Ngọc Trâm", "Chào bạn"]]);
  listener.emit("friend_event", { type: 3, isSelf: false, threadId: "100", data: { fromUid: "30", toUid: "100" } });
  assert.deepEqual(store.getState().requests, []);
  listener.emit("friend_event", { type: 2, isSelf: false, threadId: "100", data: { fromUid: "30", toUid: "100", src: 1, message: "" } });
  await client.acceptRequest("30");
  assert.deepEqual(store.getState().requests, []);
  assert.equal(store.getState().threads["user:30"]?.name, "Ngọc Trâm");
  await client.sendFriendRequest("user:31", "Xin chào");
  await assert.rejects(client.sendFriendRequest("group:5", "x"), /not a group/);
  assert.deepEqual(calls, ["accept 30", "send 31 Xin chào"]);
  client.stop();
});

test("a chat opened for someone whose name isn't known gets their name when it arrives", async () => {
  const lookups: unknown[] = [];
  const api = { getUserInfo: async (ids: unknown) => (lookups.push(ids), { changed_profiles: {} }) };
  const store = new Store();
  const client = new ZaloClient(api as never, store);
  const ingest = (client as unknown as { ingest: (m: unknown[], live: boolean) => void }).ingest.bind(client);
  const key = client.openDirect("999");
  assert.equal(store.getState().threads[key]?.placeholder, true);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(lookups, ["999"]);
  ingest([{ type: ThreadType.User, threadId: "999", isSelf: false, data: { msgId: "5", cliMsgId: "6", uidFrom: "999", dName: "Real Name", ts: String(Date.now()), msgType: "webchat", content: "hello" } }], true);
  assert.deepEqual([store.getState().threads[key]?.name, store.getState().threads[key]?.placeholder], ["Real Name", false]);
  store.update((s) => ({ ...s, people: { ...s.people, "7": "Lan" } }));
  const lan = client.openDirect("7", "ignored");
  const given = client.openDirect("8", "Given");
  assert.equal(store.getState().threads[lan]?.name, "Lan");
  assert.equal(store.getState().threads[given]?.name, "Given");
});

test("history synced from the phone lands in the chats with sender names and no duplicates", async () => {
  const listener = new EventEmitter();
  let options: Record<string, unknown> = {};
  const api = {
    listener,
    getUserInfo: async () => ({ changed_profiles: { "5_0": { displayName: "Lan" } } }),
    syncMessages: async (o: Record<string, unknown>) => {
      options = o;
      return {
        conversations: [{ threadId: "9", type: ThreadType.Group, lastTs: 2, lastMsgId: "2", lastCliMsgId: "c", respondedByMe: false, partition: "group/x", messages: [
          { msgId: "1", cliMsgId: "c1", uidFrom: "5", ts: 1000, msgType: 0, status: 4, content: "cũ" },
          { msgId: "2", cliMsgId: "c2", uidFrom: "5", ts: 2000, msgType: 0, status: 4, content: "mới" },
        ] }],
        errors: [{ partition: "oneone/y", code: 1 }],
      };
    },
  };
  const store = new Store();
  store.update((s) => addMessages({ ...s, connection: { state: "connected" } }, [{ id: "2", threadKey: "group:9", senderName: "Lan", isSelf: false, ts: 2000, text: "mới" }]));
  const client = new ZaloClient(api as never, store);
  (client as unknown as { selfId: string }).selfId = "100";
  const r = await client.syncHistory(30);
  assert.deepEqual(r, { chats: 1, messages: 2, failed: 1 });
  assert.equal(options.deviceName, "zalo-tui");
  const list = store.getState().messages["group:9"]!;
  assert.deepEqual(list.map((m) => [m.id, m.text, m.senderName]), [["1", "cũ", "Lan"], ["2", "mới", "Lan"]]);
  store.update((s) => ({ ...s, connection: { state: "closed" } }));
  await assert.rejects(client.syncHistory(1), /needs a connection/);
});
