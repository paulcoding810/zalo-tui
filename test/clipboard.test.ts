import { test } from "node:test";
import assert from "node:assert/strict";
import { clipboardCommand, osc52 } from "../src/clipboard.ts";

const has = (...cmds: string[]) => (cmd: string) => cmds.includes(cmd);

test("the native clipboard is used locally, the terminal over SSH", () => {
  assert.deepEqual(clipboardCommand({ platform: "darwin", env: {}, has: has("pbcopy") }), ["pbcopy", []]);
  assert.equal(clipboardCommand({ platform: "darwin", env: { SSH_TTY: "/dev/ttys001" }, has: has("pbcopy") }), null);
  assert.deepEqual(clipboardCommand({ platform: "linux", env: { WAYLAND_DISPLAY: "w" }, has: has("wl-copy", "xclip") }), ["wl-copy", []]);
  assert.deepEqual(clipboardCommand({ platform: "linux", env: { DISPLAY: ":0" }, has: has("xclip") }), ["xclip", ["-selection", "clipboard"]]);
  assert.equal(clipboardCommand({ platform: "linux", env: {}, has: has("xclip") }), null);
});

test("OSC 52 carries the text as base64", () => {
  assert.equal(osc52("hi đây"), `\x1b]52;c;${Buffer.from("hi đây").toString("base64")}\x07`);
});
