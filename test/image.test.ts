import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { fitCells, halfBlocks, imageMode, kittyDelete, kittyPlaceholders, kittyTransmit, photoUrl, renderImage } from "../src/image.ts";
import type { ChatMessage } from "../src/store.ts";

const message = (msgType: string, content: unknown, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: "1",
  threadKey: "user:1",
  senderName: "An",
  isSelf: false,
  ts: 1,
  text: "[photo]",
  source: { content, msgType, propertyExt: undefined, uidFrom: "1", msgId: "1", cliMsgId: "2", ts: "1", ttl: 0 },
  ...extra,
});

test("photos are found by message type, preferring the full-size link", () => {
  assert.equal(photoUrl(message("chat.photo", { href: "https://f.zdn.vn/a.jpg", thumb: "https://f.zdn.vn/t.jpg" })), "https://f.zdn.vn/a.jpg");
  assert.equal(photoUrl(message("chat.photo", { href: "", thumb: "https://f.zdn.vn/t.jpg" })), "https://f.zdn.vn/t.jpg");
  assert.equal(photoUrl(message("share.file", { href: "https://f.zdn.vn/a.pdf" })), null);
  assert.equal(photoUrl(message("chat.photo", { href: "javascript:alert(1)" })), null);
  assert.equal(photoUrl(message("chat.photo", { href: "https://f.zdn.vn/a.jpg" }, { recalled: true })), null);
});

test("sharp images in Kitty and Ghostty, coloured blocks elsewhere, and an override", () => {
  assert.equal(imageMode({ TERM_PROGRAM: "ghostty" }), "kitty");
  assert.equal(imageMode({ TERM: "xterm-kitty" }), "kitty");
  assert.equal(imageMode({ TERM_PROGRAM: "ghostty", TMUX: "/tmp/t" }), "blocks");
  assert.equal(imageMode({ TERM_PROGRAM: "Apple_Terminal" }), "blocks");
  assert.equal(imageMode({ TERM_PROGRAM: "ghostty", ZALO_TUI_IMAGES: "off" }), "off");
});

test("images fit the pane keeping their shape, with cells twice as tall as wide", () => {
  assert.deepEqual(fitCells(400, 200, 80, 30), { cols: 80, rows: 20 });
  assert.deepEqual(fitCells(200, 400, 80, 30), { cols: 30, rows: 30 });
  assert.deepEqual(fitCells(1, 1, 3, 1), { cols: 2, rows: 1 });
});

test("kitty output transmits in chunks, places by placeholder cells and deletes by id", () => {
  const sent = kittyTransmit(42, Buffer.alloc(5000, 1), 3, 2);
  const commands = sent.split("\x1b\\").filter(Boolean);
  assert.equal(commands.length, 2);
  assert.match(commands[0]!, /^\x1b_Ga=T,U=1,f=100,q=2,i=42,c=3,r=2,m=1;/);
  assert.match(commands[1]!, /^\x1b_Gm=0,q=2;/);
  const rows = kittyPlaceholders(42, 2, 2);
  assert.equal(rows[1], "\x1b[38;5;42m\u{10EEEE}̍̅\u{10EEEE}̍̍\x1b[39m");
  assert.equal(kittyDelete(42), "\x1b_Ga=d,d=I,i=42,q=2\x1b\\");
});

test("half blocks put the top pixel in the foreground and the bottom one behind it", () => {
  const png = new PNG({ width: 1, height: 2 });
  png.data.set([255, 0, 0, 255, 0, 0, 255, 255]);
  assert.deepEqual(halfBlocks(png, true), ["\x1b[38;2;255;0;0m\x1b[48;2;0;0;255m▀\x1b[0m"]);
  assert.deepEqual(halfBlocks(png, false), ["\x1b[38;5;196m\x1b[48;5;21m▀\x1b[0m"]);
});

test("a real image renders to the size it was fitted to", { skip: process.platform !== "darwin" }, async () => {
  const png = new PNG({ width: 240, height: 120 });
  png.data.fill(200);
  const data = PNG.sync.write(png);
  const blocks = await renderImage(data, "blocks", 20, 10, true);
  assert.deepEqual([blocks.cols, blocks.rows, blocks.lines.length], [20, 5, 5]);
  const kitty = await renderImage(data, "kitty", 20, 10, true);
  assert.equal(kitty.lines.length, 5);
  assert.ok(kitty.transmit?.startsWith("\x1b_Ga=T"));
});

test("stickers open in the viewer once their image is known", () => {
  const sticker = message("chat.sticker", { id: 23037, catId: 10398, type: 7 });
  assert.equal(photoUrl(sticker), null);
  assert.equal(photoUrl(sticker, { "23037": { text: "Tonton Friends", url: "https://zalo-api.zadn.vn/s/23037" } }), "https://zalo-api.zadn.vn/s/23037");
});

import { naturalCols, naturalRows } from "../src/image.ts";
import { imageFrame } from "../src/ui/ImagePane.tsx";

test("small images aren't blown up: a sticker gets about a third of a wide pane", () => {
  assert.equal(naturalCols(160), 27);
  assert.equal(naturalRows(160), 14);
  assert.equal(naturalCols(1), 1);
});

test("the viewer box hugs the image, fits its title, centres in the pane, and snaps to the pane when nearly full", () => {
  const area = { left: 30, top: 0, width: 80, height: 26 };
  assert.deepEqual(imageFrame(area, { cols: 27, rows: 14 }), { left: 54, top: 5, width: 31, height: 16 });
  assert.deepEqual(imageFrame(area, { cols: 27, rows: 14 }, " sticker 1/3 · Mèo · Enter sends · Esc "), { left: 48, top: 5, width: 43, height: 16 });
  assert.deepEqual(imageFrame(area, { cols: 75, rows: 23 }), area);
  assert.deepEqual(imageFrame(area, null), { left: 55, top: 11, width: 30, height: 3 });
  assert.deepEqual(imageFrame(area, { cols: 200, rows: 90 }, "x".repeat(300)), area);
});
