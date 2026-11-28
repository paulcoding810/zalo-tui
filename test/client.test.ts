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
import { Store, rememberPeople, threadKey } from "../src/store.ts";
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
  assert.deepEqual(store.getState().messages[key]![0]!.quote, { from: "Bao", text: "yes agreed" });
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

import { newestId } from "../src/zalo/client.ts";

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
