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

import { commonStart, completePath, completedDraft } from "../src/attachment.ts";

test("path completion matches folder entries without caring about accents, and fills in what they share", () => {
  const dirs: Record<string, { name: string; dir: boolean }[]> = {
    "/h/Downloads/": [
      { name: "Báo cáo tháng 11.pdf", dir: false },
      { name: "Báo cáo tháng 12.pdf", dir: false },
      { name: "ảnh", dir: true },
      { name: "anh.png", dir: false },
      { name: ".secret", dir: false },
    ],
  };
  const list = (d: string) => dirs[d] ?? null;
  const c = completePath("/file ~/Downloads/bao", "/h", list)!;
  assert.deepEqual(c.matches.map((m) => m.name), ["Báo cáo tháng 11.pdf", "Báo cáo tháng 12.pdf"]);
  assert.equal(completedDraft(c), "/file ~/Downloads/Báo cáo tháng 1");
  assert.equal(completedDraft(c, c.matches[1]), "/file ~/Downloads/Báo cáo tháng 12.pdf");
  const folder = completePath("/file ~/Downloads/anh", "/h", list)!;
  assert.deepEqual(folder.matches.map((m) => m.name), ["ảnh", "anh.png"]);
  assert.equal(completedDraft(folder, folder.matches[0]), "/file ~/Downloads/ảnh/");
  assert.deepEqual(completePath("/photo ~/Downloads/", "/h", list)!.matches.map((m) => m.name), ["ảnh", "anh.png"]);
  assert.deepEqual(completePath("/file ~/Downloads/.s", "/h", list)!.matches.map((m) => m.name), [".secret"]);
  assert.deepEqual(completePath("/file ~/Nope/x", "/h", list)!.matches, []);
  assert.equal(completePath("hello", "/h", list), null);
  assert.equal(commonStart(["abc", "abd", "ab"]), "ab");
});

test("completion works on the last path of the line and turns a bare ~ into the home folder", () => {
  const dirs: Record<string, { name: string; dir: boolean }[]> = {
    "/h/": [{ name: "a.png", dir: false }, { name: "Downloads", dir: true }],
    "/h/Downloads/": [{ name: "b c.pdf", dir: false }],
  };
  const list = (d: string) => dirs[d] ?? null;
  const home = completePath("/file ~", "/h", list)!;
  assert.equal(completedDraft(home, home.matches[0]), "/file ~/");
  const second = completePath("/file ~/a.png ~/Dow", "/h", list)!;
  assert.equal(completedDraft(second, second.matches[0]), "/file ~/a.png ~/Downloads/");
  const spaced = completePath("/file ~/Downloads/b c.pdf ~/a", "/h", list)!;
  assert.equal(completedDraft(spaced, spaced.matches[0]), "/file ~/Downloads/b c.pdf ~/a.png");
  const inside = completePath("/file ~/Downloads/b c", "/h", list)!;
  assert.equal(completedDraft(inside, inside.matches[0]), "/file ~/Downloads/b c.pdf");
  assert.deepEqual(completePath('/file "~/Dow', "/h", list)!.matches, []);
});
