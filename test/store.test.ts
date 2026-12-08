import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activitySnapshot,
  addMessages,
  applyActivity,
  applyReaction,
  initialState,
  markRecalled,
  openThread,
  reactionKey,
  reactionSummary,
  reactionOwners,
  rememberPeople,
  removeMessage,
  sortedThreads,
  threadKey,
  applyReadState,
  markRead,
  MAX_MESSAGES_PER_CHAT,
  applyCache,
  cacheSnapshot,
  dividerTs,
  upsertThreads,
  type ChatMessage,
} from "../src/store.ts";

const A = threadKey("user", "1");
const G = threadKey("group", "9");

function msg(id: string, key: string, ts: number, extra: Partial<ChatMessage> = {}): ChatMessage {
  return { id, threadKey: key, senderName: "An", isSelf: false, ts, text: id, ...extra };
}

function base() {
  return upsertThreads(initialState(), [
    { id: "1", kind: "user", name: "An" },
    { id: "2", kind: "user", name: "Binh" },
    { id: "9", kind: "group", name: "Team" },
  ]);
}

test("messages are deduped by id and sorted by time", () => {
  let s = addMessages(base(), [msg("b", A, 20), msg("a", A, 10)]);
  s = addMessages(s, [msg("a", A, 10), msg("c", A, 15)]);
  assert.deepEqual(s.messages[A]!.map((m) => m.id), ["a", "c", "b"]);
});

test("unread counts messages from others newer than the chat's read point", () => {
  let s = applyReadState(base(), { since: 5, chats: { [G]: 0 } });
  s = addMessages(s, [msg("1", A, 1), msg("2", A, 6), msg("3", A, 7), msg("4", G, 3), msg("5", G, 4, { isSelf: true }), msg("6", G, 8)]);
  assert.deepEqual(s.unread, { [A]: 2, [G]: 1 });
  s = markRecalled(s, A, "3");
  assert.equal(s.unread[A], 1);
  s = addMessages(s, [msg("7", A, 9, { isSelf: true })]);
  assert.equal(s.unread[A], undefined);
});

test("nothing is unread before the read state is loaded", () => {
  const s = addMessages(base(), [msg("1", A, 1)]);
  assert.deepEqual(s.unread, {});
});

test("previewing keeps unread; opening marks read and leaves a divider", () => {
  let s = applyReadState(base(), { since: 0, chats: {} });
  s = addMessages(s, [msg("1", A, 10), msg("2", A, 20)]);
  s = openThread(s, A, false);
  assert.equal(s.unread[A], 2);
  assert.equal(dividerTs(s), 0);
  s = addMessages(s, [msg("3", A, 30)]);
  assert.equal(s.unread[A], 3);
  s = openThread(s, A);
  assert.equal(s.unread[A], undefined);
  assert.equal(s.activeRead, true);
  assert.equal(dividerTs(s), 0);
  assert.ok(s.read.chats[A]! >= 30);
  s = addMessages(s, [msg("4", A, Date.now() + 60_000)]);
  assert.equal(s.unread[A], undefined);
  s = addMessages({ ...s, terminalFocused: false }, [msg("5", A, Date.now() + 120_000)]);
  assert.equal(s.unread[A], 1);
  s = openThread(s, G);
  assert.equal(dividerTs(s), null);
});

test("threads with activity come first, the rest alphabetically", () => {
  let s = addMessages(base(), [msg("x", G, 5), msg("y", A, 50)]);
  assert.deepEqual(sortedThreads(s).map((t) => t.name), ["An", "Team", "Binh"]);
  assert.deepEqual(sortedThreads(s, "bi").map((t) => t.name), ["Binh"]);
});

test("unknown threads are created from the message", () => {
  const stranger = threadKey("user", "77");
  const s = addMessages(base(), [msg("m", stranger, 1, { senderName: "Chi" })]);
  assert.equal(s.threads[stranger]!.name, "Chi");
  assert.equal(s.threads[stranger]!.placeholder, false);
  const self = addMessages(base(), [msg("n", threadKey("user", "88"), 1, { isSelf: true, senderName: "me" })]);
  assert.equal(self.threads[threadKey("user", "88")]!.placeholder, true);
});

test("upsert keeps activity time", () => {
  let s = addMessages(base(), [msg("y", A, 50)]);
  s = upsertThreads(s, [{ id: "1", kind: "user", name: "An Nguyen" }]);
  assert.equal(s.threads[A]!.lastTs, 50);
  assert.equal(s.threads[A]!.name, "An Nguyen");
});

test("recalled messages are flagged", () => {
  let s = addMessages(base(), [msg("a", A, 1)]);
  s = markRecalled(s, A, "a");
  assert.equal(s.messages[A]![0]!.recalled, true);
  assert.equal(markRecalled(s, A, "missing"), s);
});

test("activity round-trips and restores order across runs", () => {
  const doc = threadKey("user", "55");
  let s = addMessages(base(), [msg("a", G, 100), msg("b", doc, 200, { isSelf: true })]);
  s = upsertThreads(s, [{ id: "55", kind: "user", name: "My Documents" }]);
  const saved = JSON.parse(JSON.stringify(activitySnapshot(s)));
  assert.deepEqual(Object.keys(saved).sort(), [doc, G].sort());
  const fresh = applyActivity(base(), saved);
  assert.deepEqual(sortedThreads(fresh).map((t) => t.name), ["My Documents", "Team", "An", "Binh"]);
  assert.equal(fresh.threads[doc]!.placeholder, false);
  const newer = addMessages(base(), [msg("z", G, 500)]);
  assert.equal(applyActivity(newer, saved).threads[G]!.lastTs, 500);
  assert.equal(Object.keys(applyActivity(base(), { "bad": { name: "x", ts: 1 }, "x:1": { name: "y", ts: 2 } } as never).threads).length, 3);
});

test("reactions keep every icon a person adds until they remove them", () => {
  let s = base();
  const summary = (selfId = "") => reactionSummary(s.reactions[reactionKey(A, "m1")], selfId);
  s = applyReaction(s, A, ["m1"], "u1", "/-heart", 10);
  s = applyReaction(s, A, ["m1"], "u2", "/-heart", 11);
  s = applyReaction(s, A, ["m1"], "u3", "/-strong", 12);
  assert.deepEqual(summary(), [
    { icon: "/-heart", count: 2, mine: false },
    { icon: "/-strong", count: 1, mine: false },
  ]);
  assert.deepEqual(summary("u3").map((r) => r.mine), [false, true]);
  s = applyReaction(s, A, ["m1"], "u2", "/-strong", 20);
  s = applyReaction(s, A, ["m1"], "u2", "/-heart", 15);
  assert.deepEqual(summary("u2"), [
    { icon: "/-heart", count: 2, mine: true },
    { icon: "/-strong", count: 2, mine: true },
  ]);
  s = applyReaction(s, A, ["m1"], "u1", ":>", 25);
  s = applyReaction(s, A, ["m1"], "u1", "", 30);
  s = applyReaction(s, A, ["m1"], "u1", "/-heart", 28);
  assert.deepEqual(summary("u1").filter((r) => r.mine), []);
  s = applyReaction(s, A, ["m1"], "u1", ":-((", 31);
  assert.deepEqual(summary("u1").filter((r) => r.mine).map((r) => r.icon), [":-(("]);
  const unchanged = applyReaction(s, A, ["m1"], "u2", "/-strong", 20);
  assert.equal(unchanged, s);
  assert.deepEqual(reactionSummary(undefined), []);
});


test("a duplicate message fills in a missing client id", () => {
  let s = addMessages(base(), [msg("a", A, 1)]);
  s = addMessages(s, [msg("a", A, 1, { cliMsgId: "c1", text: "other" })]);
  assert.equal(s.messages[A]!.length, 1);
  assert.equal(s.messages[A]![0]!.cliMsgId, "c1");
  assert.equal(s.messages[A]![0]!.text, "a");
});

test("removing a message drops only that message", () => {
  let s = addMessages(base(), [msg("a", A, 1), msg("b", A, 2)]);
  s = removeMessage(s, A, "a");
  assert.deepEqual(s.messages[A]!.map((m) => m.id), ["b"]);
  assert.equal(removeMessage(s, A, "missing"), s);
});

test("reaction owners list newest first with names from people, friends or nothing", () => {
  let s = upsertThreads(base(), [{ id: "u2", kind: "user", name: "Friend" }]);
  s = { ...s, selfId: "me" };
  s = rememberPeople(s, { u1: "Member\u0007", u3: "u3", u4: "" });
  s = applyReaction(s, A, ["m1"], "u1", "/-heart", 10);
  s = applyReaction(s, A, ["m1"], "u1", "/-strong", 30);
  s = applyReaction(s, A, ["m1"], "u2", ":>", 20);
  s = applyReaction(s, A, ["m1"], "me", "/-heart", 25);
  s = applyReaction(s, A, ["m1"], "u3", ":-((", 5);
  s = applyReaction(s, A, ["m1"], "u5", "/-heart", 1);
  s = applyReaction(s, A, ["m1"], "u5", "", 2);
  assert.deepEqual(
    reactionOwners(s.reactions[reactionKey(A, "m1")], s).map((o) => [o.uid, o.name, o.icons, o.mine]),
    [
      ["u1", "Member", ["/-heart", "/-strong"], false],
      ["me", "You", ["/-heart"], true],
      ["u2", "Friend", [":>"], false],
      ["u3", null, [":-(("], false],
    ],
  );
  assert.equal(rememberPeople(s, { u1: "Member" }), s);
});

test("read points come from server times, so a fast local clock can't hide new messages", () => {
  let s = applyReadState(base(), { since: 0, chats: {} });
  s = addMessages(s, [msg("1", A, 1000)]);
  s = markRead(s, A, 999_999);
  assert.equal(s.read.chats[A], 1000);
  s = addMessages(s, [msg("2", A, 1500)]);
  assert.equal(s.unread[A], 1);
  s = addMessages(s, [msg("me", A, 999_999, { isSelf: true })]);
  assert.equal(s.unread[A], undefined);
  s = addMessages(s, [msg("me", A, 1600, { isSelf: true, source: { content: "", msgType: "webchat", propertyExt: undefined, uidFrom: "0", msgId: "me", cliMsgId: "c", ts: "1600", ttl: 0 } })]);
  s = addMessages(s, [msg("3", A, 1700)]);
  assert.equal(s.unread[A], 1);
});

test("each chat keeps only its newest messages", () => {
  let s = base();
  s = addMessages(s, Array.from({ length: MAX_MESSAGES_PER_CHAT + 20 }, (_, i) => msg(`m${i}`, A, i + 1)));
  const list = s.messages[A]!;
  assert.equal(list.length, MAX_MESSAGES_PER_CHAT);
  assert.equal(list[0]!.id, "m20");
  s = addMessages(s, [msg("old", A, 0)]);
  assert.equal(s.messages[A]![0]!.id, "m20");
});

test("the message cache round-trips through JSON and merges under fresh data", () => {
  let s = { ...base(), selfId: "me" };
  s = applyReadState(s, { since: 0, chats: {} });
  s = addMessages(s, [msg("a", A, 1), msg("b", A, 2, { quote: { from: "me", text: "q" } }), msg("g", G, 3)]);
  s = applyReaction(s, A, ["a"], "u1", "/-heart", 5);
  s = rememberPeople(s, { u1: "Lan" });
  const json = JSON.parse(JSON.stringify(cacheSnapshot(s, 1, 1)));
  assert.deepEqual(Object.keys(json.messages), [G]);
  const full = JSON.parse(JSON.stringify(cacheSnapshot(s)));
  assert.equal(full.reactions[reactionKey(A, "a")].u1.cleared, null);
  let fresh = applyReadState(base(), { since: 0, chats: {} });
  fresh = applyCache(fresh, full);
  assert.deepEqual(fresh.messages[A]!.map((m) => m.id), ["a", "b"]);
  assert.deepEqual(fresh.messages[A]![1]!.quote, { from: "me", text: "q" });
  assert.equal(fresh.reactions[reactionKey(A, "a")]!.u1!.cleared, -Infinity);
  assert.equal(fresh.people.u1, "Lan");
  assert.equal(fresh.unread[A], 2);
  assert.equal(applyCache(fresh, { version: 2 }), fresh);
  assert.equal(applyCache(fresh, null), fresh);
  const junk = applyCache(base(), { version: 1, messages: { [A]: [{ id: 1 }, msg("ok", G, 1)], bad: [] }, reactions: { x: { u: { icons: null } } }, people: { u: 5 } });
  assert.equal(junk.messages[A], undefined);
});

test("cached non-text messages are re-rendered from their saved content", () => {
  const source = { content: { action: "recommened.calltime", title: "sendBubbleMessage", href: "", params: '{"isCaller":0,"duration":65}' }, msgType: "chat.recommended", propertyExt: undefined, uidFrom: "1", msgId: "c", cliMsgId: "cc", ts: "1", ttl: 0 };
  const cache = { version: 1, messages: { [A]: [msg("c", A, 1, { text: "[link] sendBubbleMessage", url: "https://x", source })] }, reactions: {}, people: {} };
  const s = applyCache(base(), JSON.parse(JSON.stringify(cache)));
  assert.equal(s.messages[A]![0]!.text, "[incoming call] 1:05");
  assert.equal(s.messages[A]![0]!.url, undefined);
});

test("recalling a message drops its text everywhere, including the cache", () => {
  const source = { content: "my pin is 1234", msgType: "webchat", propertyExt: undefined, uidFrom: "1", msgId: "p", cliMsgId: "cp", ts: "1", ttl: 0 };
  let s = applyReadState(base(), { since: 0, chats: {} });
  s = addMessages(s, [msg("p", A, 1, { text: "my pin is 1234", source, url: "https://x", quote: { from: "An", text: "q" } })]);
  s = markRecalled(s, A, "p");
  const m = s.messages[A]![0]!;
  assert.deepEqual([m.recalled, m.text, m.source, m.url, m.quote], [true, "", undefined, undefined, undefined]);
  assert.equal(JSON.stringify(cacheSnapshot(s)).includes("1234"), false);
  const old = { version: 1, messages: { [A]: [{ ...msg("q", A, 1, { text: "secret 99", source: { ...source, content: "secret 99" } }), recalled: true }] }, reactions: {}, people: {} };
  const loaded = applyCache(base(), old);
  assert.equal(loaded.messages[A]![0]!.text, "");
  assert.equal(JSON.stringify(cacheSnapshot(loaded)).includes("secret"), false);
});

import { markAllRead, setMarked } from "../src/store.ts";

test("marking all read clears every count and every unread mark, and nothing else", () => {
  let s = initialState();
  s = { ...s, read: { since: 0, chats: {} } };
  s = addMessages(s, [
    { id: "1", threadKey: "user:1", senderName: "A", isSelf: false, ts: 10, text: "hi" },
    { id: "2", threadKey: "group:2", senderName: "B", isSelf: false, ts: 20, text: "yo" },
  ]);
  s = setMarked(s, ["user:9"], true);
  assert.deepEqual([s.unread["user:1"], s.unread["group:2"], s.marked["user:9"]], [1, 1, true]);
  const after = markAllRead(s, 100);
  assert.deepEqual([after.unread["user:1"] ?? 0, after.unread["group:2"] ?? 0, after.marked], [0, 0, {}]);
  assert.deepEqual(setMarked(setMarked(s, ["x"], true), ["x"], false).marked, { "user:9": true });
});

import { applyAliases, personName, upsertThreads as upsert } from "../src/store.ts";

test("nicknames from the phone name chats and people, and the real name still finds the chat", () => {
  let s = upsert(initialState(), [
    { id: "1", kind: "user", name: "Trần Văn Hùng" },
    { id: "2", kind: "user", name: "Lan" },
    { id: "3", kind: "group", name: "Nhà" },
  ]);
  s = applyAliases(s, { "1": "Sếp Hùng", "3": "ignored for groups", "9": "Mẹ" });
  assert.equal(s.threads["user:1"]!.name, "Sếp Hùng");
  assert.equal(s.threads["user:1"]!.aka, "Trần Văn Hùng");
  assert.equal(s.threads["group:3"]!.name, "Nhà");
  assert.equal(personName(s, "9"), "Mẹ");
  assert.deepEqual(sortedThreads(s, "tran van").map((t) => t.key), ["user:1"]);
  assert.deepEqual(sortedThreads(s, "sep").map((t) => t.key), ["user:1"]);
  s = upsert(s, [{ id: "1", kind: "user", name: "Trần Văn Hùng (new)" }]);
  assert.deepEqual([s.threads["user:1"]!.name, s.threads["user:1"]!.aka], ["Sếp Hùng", "Trần Văn Hùng (new)"]);
  s = applyAliases(s, {});
  assert.deepEqual([s.threads["user:1"]!.name, s.threads["user:1"]!.aka], ["Trần Văn Hùng (new)", undefined]);
});

import { quotedMessage } from "../src/store.ts";

test("a reply finds the message it quotes by id, or by text for older cached replies", () => {
  const m = (id: string, ts: number, text: string, extra = {}) => ({ id, threadKey: "group:1", senderName: "A", isSelf: false, ts, text, ...extra });
  const list = [m("10", 1, "mấy giờ?", { cliMsgId: "c10" }), m("11", 2, "mấy giờ?"), m("12", 3, "3h", { quote: { from: "A", text: "mấy giờ?", msgId: "10" } })];
  assert.equal(quotedMessage(list, list[2]!)?.id, "10");
  assert.equal(quotedMessage(list, { ...list[2]!, quote: { from: "A", text: "x", cliMsgId: "c10" } })?.id, "10");
  assert.equal(quotedMessage(list, { ...list[2]!, quote: { from: "A", text: "mấy giờ?" } })?.id, "11");
  assert.equal(quotedMessage(list, { ...list[2]!, quote: { from: "A", text: "x", msgId: "99" } }), null);
  assert.equal(quotedMessage(list, list[0]!), null);
});

import { pinnedKeys, setPinned } from "../src/store.ts";

test("pinned chats come first in Zalo's order, and pinning puts a chat at the top", () => {
  assert.deepEqual(pinnedKeys(["u5", "g7", "x1", "u5", 3]), ["user:5", "group:7"]);
  assert.deepEqual(pinnedKeys(undefined), []);
  let s = upsert(initialState(), [
    { id: "1", kind: "user", name: "Busy" },
    { id: "5", kind: "user", name: "Mẹ" },
    { id: "7", kind: "group", name: "Nhà" },
  ]);
  s = addMessages({ ...s, read: { since: 0, chats: {} } }, [{ id: "m", threadKey: "user:1", senderName: "B", isSelf: false, ts: 50, text: "hi" }]);
  s = { ...s, pinned: pinnedKeys(["g7", "u5"]) };
  assert.deepEqual(sortedThreads(s).map((t) => t.key), ["group:7", "user:5", "user:1"]);
  s = setPinned(s, "user:1", true);
  assert.deepEqual(s.pinned, ["user:1", "group:7", "user:5"]);
  s = setPinned(s, "group:7", false);
  assert.deepEqual(sortedThreads(s).map((t) => t.key), ["user:1", "user:5", "group:7"]);
  assert.deepEqual(sortedThreads(s, "nh").map((t) => t.key), ["group:7"]);
});

import { realName } from "../src/store.ts";

test("the real name stays available beside a nickname, for anything sent to others", () => {
  let s = upsert(initialState(), [{ id: "1", kind: "user", name: "Trần Hùng" }]);
  s = applyAliases({ ...s, people: { "2": "Lan" } }, { "1": "Sếp", "2": "Chị Lan" });
  assert.equal(personName(s, "1"), "Sếp");
  assert.equal(realName(s, "1"), "Trần Hùng");
  assert.equal(personName(s, "2"), "Chị Lan");
  assert.equal(realName(s, "2"), "Lan");
  assert.equal(realName(s, "9"), null);
});


test("a chat saved under the unknown-name label is looked up again on the next start", () => {
  const s = applyActivity(initialState(), { "user:5": { name: "(name unknown)", ts: 1 }, "user:6": { name: "Lan", ts: 2 } } as never);
  assert.deepEqual([s.threads["user:5"]?.name, s.threads["user:5"]?.placeholder], ["5", true]);
  assert.equal(s.threads["user:6"]?.placeholder, false);
});

import { isUnread } from "../src/store.ts";

test("a chat counts as unread with new messages or a mark, and reading it clears the count", () => {
  let s = addMessages({ ...initialState(), read: { since: 0, chats: {} } }, [{ id: "1", threadKey: "user:1", senderName: "A", isSelf: false, ts: 10, text: "hi" }]);
  s = setMarked(s, ["user:2"], true);
  assert.deepEqual([isUnread(s, "user:1"), isUnread(s, "user:2"), isUnread(s, "user:3")], [true, true, false]);
  s = markRead(s, "user:1");
  assert.equal(isUnread(s, "user:1"), false);
});
