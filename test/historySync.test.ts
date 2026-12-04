import { test } from "node:test";
import assert from "node:assert/strict";
import { ThreadType } from "zca-js";
import { syncFrom, syncedToLive } from "../src/historySync.ts";
import { messageText } from "../src/format.ts";
import { photoUrl } from "../src/image.ts";
import { pollIdOf } from "../src/polls.ts";

const base = { cliMsgId: "c", ts: 1000, status: 4 };
const meta = (attach: Record<string, unknown>) => ({ attachs: [attach], mentions: [] });

test("messages from the phone become the same shape as live ones, using the phone's type numbers", () => {
  const live = syncedToLive(
    [
      {
        threadId: "9",
        type: ThreadType.Group,
        messages: [
          { ...base, msgId: "1", uidFrom: "5", msgType: 0, content: "chào" },
          { ...base, msgId: "2", uidFrom: "100", msgType: 0, content: "hi", meta: { attachs: [], mentions: [{ uid: "5", pos: 0, len: 3, type: 0 }] } },
          { ...base, msgId: "3", uidFrom: "5", msgType: 3, content: "", meta: meta({ href: "https://p.zdn.vn/a.jpg", thumb: "https://p.zdn.vn/t.jpg", params: '{"width":10,"height":10}' }) },
          { ...base, msgId: "4", uidFrom: "5", msgType: 10, content: "[Sticker]", meta: meta({ id: 23, catId: 7, type: "7", extInfo: "" }) },
          { ...base, msgId: "5", uidFrom: "5", msgType: 23, content: "[GIF]", meta: meta({ href: "https://g.zdn.vn/a.gif", thumb: "https://g.zdn.vn/a.png" }) },
          { ...base, msgId: "6", uidFrom: "5", msgType: 15, content: "", meta: { attachs: [{ type: "l.a.header.only", href: "https://h", title: "head" }, { type: "l.a.child.full", href: "https://child", title: "Child" }], mentions: [] } },
          { ...base, msgId: "7", uidFrom: "5", msgType: 26, content: "Lan created a poll: Lunch?", meta: meta({ params: '{"pollId":77}' }) },
          { ...base, msgId: "8", uidFrom: "5", msgType: 20, content: "Lan added Minh", meta: meta({ params: "{}" }) },
          { ...base, msgId: "0", cliMsgId: "55", uidFrom: "5", msgType: 0, content: "no global id" },
          { ...base, msgId: "10", uidFrom: null, msgType: 0, content: "unknown sender" },
          { ...base, msgId: "11", uidFrom: "5", msgType: 0, content: "re", meta: { attachs: [], mentions: [], quote: { attach: "", ownerId: "100", ts: 1, fromD: "me", cliMsgId: "c2", globalMsgId: "2", msg: "hi", cliMsgType: 1 } } },
          { ...base, msgId: "12", uidFrom: "5", msgType: 53, content: "a card", meta: meta({ zinstantData: "x" }) },
        ],
      },
      { threadId: null, type: ThreadType.User, messages: [{ ...base, msgId: "13", uidFrom: "5", msgType: 0, content: "lost" }] },
    ],
    "100",
    (uid) => (uid === "5" ? "Lan" : null),
  );
  assert.deepEqual(live.map((m) => m.data.msgId), ["1", "2", "3", "4", "5", "6", "7", "55", "11", "12"]);
  const by = (id: string) => live.find((m) => m.data.msgId === id)!;
  assert.deepEqual([by("1").data.dName, by("1").isSelf, by("1").type], ["Lan", false, ThreadType.Group]);
  assert.deepEqual([by("2").isSelf, by("2").data.uidFrom, by("2").data.mentions?.length], [true, "0", 1]);
  const chat = (id: string) => ({ id, threadKey: "group:9", senderName: "Lan", isSelf: false, ts: 0, text: messageText(by(id).data as never), source: { content: by(id).data.content, msgType: by(id).data.msgType, propertyExt: undefined, uidFrom: "5", msgId: id, cliMsgId: "c", ts: "0", ttl: 0 } });
  assert.equal(photoUrl(chat("3") as never), "https://p.zdn.vn/a.jpg");
  assert.deepEqual(by("4").data.content, { id: 23, catId: 7, type: 7 });
  assert.equal(by("4").data.msgType, "chat.sticker");
  assert.equal(photoUrl(chat("5") as never), "https://g.zdn.vn/a.gif");
  assert.equal((by("6").data.content as { href: string }).href, "https://child");
  assert.equal(pollIdOf(chat("7") as never), 77);
  assert.equal(by("11").data.quote?.globalMsgId, "2");
  assert.deepEqual([by("12").data.msgType, by("12").data.content], ["webchat", "a card"]);
});

test("syncing N days starts at midnight N days ago", () => {
  const now = new Date(2026, 11, 4, 15, 30).getTime();
  assert.equal(syncFrom(14, now), new Date(2026, 10, 20).getTime());
});
