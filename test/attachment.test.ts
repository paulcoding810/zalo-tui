import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAttachment } from "../src/attachment.ts";

const files = new Set([
  "/Users/me/Pictures/a.jpg",
  "/Users/me/Pictures/b.png",
  "/Users/me/My Photos/bãi biển.PNG",
  "/Users/me/doc.pdf",
  "/Users/me/report final.pdf",
]);
const exists = (p: string) => files.has(p);
const parse = (text: string) => parseAttachment(text, exists, "/Users/me");

test("plain text is not an attachment", () => {
  assert.equal(parse("hello"), null);
  assert.equal(parse("/nope/missing.jpg"), null);
  assert.equal(parse("/etc is where config lives"), null);
});

test("a dragged-in path asks for confirmation", () => {
  assert.deepEqual(parse("/Users/me/Pictures/a.jpg "), { paths: ["/Users/me/Pictures/a.jpg"], caption: "", kind: "photo", confirm: true });
  assert.deepEqual(parse("/Users/me/My\\ Photos/bãi\\ biển.PNG"), {
    paths: ["/Users/me/My Photos/bãi biển.PNG"],
    caption: "",
    kind: "photo",
    confirm: true,
  });
  assert.deepEqual(parse("'/Users/me/doc.pdf'"), { paths: ["/Users/me/doc.pdf"], caption: "", kind: "file", confirm: true });
});

test("several dropped files, a typed caption, or an unescaped space never go out as text", () => {
  assert.deepEqual(parse("/Users/me/Pictures/a.jpg /Users/me/Pictures/b.png "), {
    paths: ["/Users/me/Pictures/a.jpg", "/Users/me/Pictures/b.png"],
    caption: "",
    kind: "photo",
    confirm: true,
  });
  assert.deepEqual(parse("/Users/me/Pictures/a.jpg /Users/me/My\\ Photos/bãi\\ biển.PNG is nice"), {
    paths: ["/Users/me/Pictures/a.jpg", "/Users/me/My Photos/bãi biển.PNG"],
    caption: "is nice",
    kind: "photo",
    confirm: true,
  });
  assert.deepEqual(parse("/Users/me/Pictures/a.jpg /Users/me/doc.pdf"), {
    paths: ["/Users/me/Pictures/a.jpg", "/Users/me/doc.pdf"],
    caption: "",
    kind: "file",
    confirm: true,
  });
  assert.deepEqual(parse("/Users/me/report final.pdf"), { paths: ["/Users/me/report final.pdf"], caption: "", kind: "file", confirm: true });
  assert.deepEqual(parse("~/report final.pdf for you"), { paths: ["/Users/me/report final.pdf"], caption: "for you", kind: "file", confirm: true });
});

test("commands send directly, with caption, several files and ~", () => {
  assert.deepEqual(parse("/photo ~/Pictures/a.jpg đẹp quá"), {
    paths: ["/Users/me/Pictures/a.jpg"],
    caption: "đẹp quá",
    kind: "photo",
    confirm: false,
  });
  assert.deepEqual(parse("/photo ~/Pictures/a.jpg ~/Pictures/b.png"), {
    paths: ["/Users/me/Pictures/a.jpg", "/Users/me/Pictures/b.png"],
    caption: "",
    kind: "photo",
    confirm: false,
  });
  assert.deepEqual(parse('/file "/Users/me/My Photos/bãi biển.PNG"'), {
    paths: ["/Users/me/My Photos/bãi biển.PNG"],
    caption: "",
    kind: "file",
    confirm: false,
  });
});

test("command errors are reported", () => {
  assert.deepEqual(parse("/photo"), { error: "usage: /photo <path> [caption]" });
  assert.deepEqual(parse("/photo ~/x.jpg"), { error: "file not found: ~/x.jpg" });
  assert.deepEqual(parse("/photo ~/doc.pdf"), { error: "not a photo (jpg, jpeg, png, webp): doc.pdf" });
  assert.deepEqual(parse("/photo ~/Pictures/a.jpg ~/doc.pdf"), { error: "not a photo (jpg, jpeg, png, webp): doc.pdf" });
});
