import { test } from "node:test";
import assert from "node:assert/strict";
import { downloadsDir, freeName, saveName, tildePath } from "../src/save.ts";

test("files go to the XDG download folder, else ~/Downloads, else home", () => {
  const has = (paths: string[]) => (p: string) => paths.includes(p);
  assert.equal(downloadsDir({ XDG_DOWNLOAD_DIR: "$HOME/Tải về" }, "/h", has(["/h/Tải về", "/h/Downloads"])), "/h/Tải về");
  assert.equal(downloadsDir({ XDG_DOWNLOAD_DIR: "/gone" }, "/h", has(["/h/Downloads"])), "/h/Downloads");
  assert.equal(downloadsDir({}, "/h", has([])), "/h");
});

test("saved names keep files' own names, date photos, and never overwrite", () => {
  const ts = new Date(2026, 11, 4, 9, 5, 7).getTime();
  assert.equal(saveName({ kind: "photo", url: "https://x/a.png", name: "photo.png" }, ts), "zalo-20261204-090507.png");
  assert.equal(saveName({ kind: "file", url: "https://x/f", name: "Báo cáo.pdf" }, ts), "Báo cáo.pdf");
  const taken = new Set(["/d/Báo cáo.pdf", "/d/Báo cáo (1).pdf"]);
  assert.equal(freeName("/d", "Báo cáo.pdf", (p) => taken.has(p)), "Báo cáo (2).pdf");
  assert.equal(freeName("/d", "new.txt", (p) => taken.has(p)), "new.txt");
  assert.equal(tildePath("/h/Downloads/a.pdf", "/h"), "~/Downloads/a.pdf");
  assert.equal(tildePath("/other/a.pdf", "/h"), "/other/a.pdf");
});
