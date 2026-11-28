import { test } from "node:test";
import assert from "node:assert/strict";
import { imageReader } from "../src/clipboardImage.ts";

test("the clipboard image reader fits the platform", () => {
  const mac = imageReader("darwin", {}, "/tmp/x/clipboard.png");
  assert.ok(typeof mac !== "string" && mac.command === "osascript" && mac.args.at(-1) === "/tmp/x/clipboard.png" && !mac.stdoutIsImage);
  assert.deepEqual(imageReader("linux", { WAYLAND_DISPLAY: "w" }, "p"), { command: "wl-paste", args: ["--no-newline", "--type", "image/png"], stdoutIsImage: true });
  assert.equal((imageReader("linux", { DISPLAY: ":0" }, "p") as { command: string }).command, "xclip");
  assert.match(imageReader("darwin", { SSH_TTY: "/dev/x" }, "p") as string, /SSH/);
  assert.match(imageReader("win32", {}, "p") as string, /macOS/);
});
