import { test } from "node:test";
import assert from "node:assert/strict";
import { addMessages, clearChat, expireTyping, initialState, markSeen, rememberPeople, seenLabel, setTyping, stopTyping, typingNames, upsertThreads, type ChatMessage } from "../src/store.ts";

const base = () => {
  let s = upsertThreads({ ...initialState(), selfId: "me" }, [
    { id: "1", kind: "user", name: "An" },
    { id: "9", kind: "group", name: "Team" },
  ]);
  s = rememberPeople(s, { a: "An", b: "Bình", c: "Chi" });
  const m = (id: string, key: string, self: boolean, ts: number): ChatMessage => ({ id, cliMsgId: `c${id}`, threadKey: key, senderName: self ? "me" : "An", senderId: self ? "me" : "a", isSelf: self, ts, text: id });
  return addMessages(s, [m("1", "user:1", true, 1), m("2", "user:1", false, 2), m("3", "user:1", true, 3), m("g1", "group:9", true, 1)]);
};

test("typing shows until it expires or the person's message arrives", () => {
  let s = setTyping(base(), "group:9", "a", 1000);
  s = setTyping(s, "group:9", "b", 2000);
  assert.deepEqual(typingNames(s, "group:9", 500), ["An", "Bình"]);
  assert.deepEqual(typingNames(s, "group:9", 1500), ["Bình"]);
  s = expireTyping(s, 1500);
  assert.deepEqual(Object.keys(s.typing["group:9"]!), ["b"]);
  s = stopTyping(s, "group:9", "b");
  assert.equal(s.typing["group:9"], undefined);
  assert.equal(expireTyping(s, 3000), s);
});

test("seen marks only your latest message, by its server or client id", () => {
  let s = markSeen(base(), "user:1", ["c1"], ["1"]);
  assert.equal(seenLabel(s, "user:1"), null);
  s = markSeen(s, "user:1", ["3"], ["1"]);
  assert.equal(seenLabel(s, "user:1")?.msgId, "3");
  assert.equal(markSeen(s, "user:1", ["2"], ["1"]), s);
  assert.equal(markSeen(s, "user:1", ["1"], ["1"]).seen["user:1"]?.msgId, "3");
  assert.equal(clearChat(s, "user:1").seen["user:1"], undefined);
});

test("group seen collects viewers and leaves you out", () => {
  let s = markSeen(base(), "group:9", ["g1"], ["a", "me"]);
  s = markSeen(s, "group:9", ["g1"], ["b", "c", "a"]);
  assert.deepEqual(s.seen["group:9"]?.by, ["a", "b", "c"]);
  assert.match(seenLabel(s, "group:9")!.text, /An, Bình, Chi/);
  assert.equal(markSeen(base(), "group:9", ["g1"], ["me"]).seen["group:9"], undefined);
});
