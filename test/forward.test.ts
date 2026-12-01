import { test } from "node:test";
import assert from "node:assert/strict";
import { forwardPlan } from "../src/forward.ts";
import type { ChatMessage } from "../src/store.ts";

const m = (msgType: string, content: unknown, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: "1",
  threadKey: "group:9",
  senderName: "An",
  isSelf: false,
  ts: 0,
  text: typeof content === "string" ? content : `[${msgType}]`,
  source: { content, msgType, propertyExt: undefined, uidFrom: "2", msgId: "1", cliMsgId: "2", ts: "0", ttl: 0 },
  ...extra,
});

test("text, links, photos, files and stickers each forward their own way", () => {
  assert.deepEqual(forwardPlan(m("webchat", "hẹn 3 giờ")), { kind: "text", text: "hẹn 3 giờ" });
  assert.deepEqual(forwardPlan(m("chat.recommended", { href: "https://x.vn/a" }, { url: "https://x.vn/a" })), { kind: "text", text: "https://x.vn/a" });
  assert.deepEqual(forwardPlan(m("chat.photo", { href: "https://f.zdn.vn/p/abc.png" })), { kind: "photo", url: "https://f.zdn.vn/p/abc.png", name: "photo.png" });
  assert.deepEqual(forwardPlan(m("chat.photo", { href: "https://f.zdn.vn/p/abc" })), { kind: "photo", url: "https://f.zdn.vn/p/abc", name: "photo.jpg" });
  assert.deepEqual(forwardPlan(m("share.file", { href: "https://f.zdn.vn/f/1", title: "báo cáo Q4.pdf" })), { kind: "file", url: "https://f.zdn.vn/f/1", name: "báo cáo Q4.pdf" });
  assert.deepEqual(forwardPlan(m("chat.sticker", { id: 23037, catId: 10398, type: 7 })), { kind: "sticker", id: 23037, cateId: 10398, type: 7 });
});

test("unsafe file names are cleaned, and things that can't be forwarded say so", () => {
  assert.equal((forwardPlan(m("share.file", { href: "https://f/1", title: "../../etc/passwd" })) as { name: string }).name, "passwd");
  assert.equal((forwardPlan(m("share.file", { href: "https://f/1", title: ".." })) as { name: string }).name, "file");
  assert.equal(forwardPlan(m("chat.voice", { href: "https://f/v" })), null);
  assert.equal(forwardPlan(m("group.poll", { title: "Lunch?" })), null);
  assert.equal(forwardPlan(m("webchat", "hi", { recalled: true })), null);
  assert.equal(forwardPlan({ id: "e", threadKey: "group:9", senderName: "", isSelf: false, ts: 0, text: "An added Chi", system: true }), null);
  assert.equal(forwardPlan(m("share.file", { href: "javascript:alert(1)", title: "x" })), null);
});

import { safeName } from "../src/forward.ts";

test("long file names keep their extension and stay within the file system's limit", () => {
  const a = safeName("a".repeat(250) + ".pdf", "file");
  assert.ok(a.endsWith("….pdf") && Buffer.byteLength(a) <= 200);
  const vi = safeName("ệ".repeat(118) + ".pdf", "file");
  assert.ok(vi.endsWith("….pdf") && Buffer.byteLength(vi) <= 200);
  const emoji = safeName("👨‍👩‍👧".repeat(30) + ".docx", "file");
  assert.ok(emoji.endsWith("….docx") && Buffer.byteLength(emoji) <= 200);
  assert.ok(!/\uFFFD/.test(emoji));
  assert.equal(safeName("báo cáo Q4.pdf", "file"), "báo cáo Q4.pdf");
});
