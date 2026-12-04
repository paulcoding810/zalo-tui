import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  listenForOpenRequests,
  openChatCommand,
  openRequestFile,
  readOpenRequest,
  removeStaleRequests,
  runningMarker,
  runningInstance,
} from "../src/openRequest.ts";

test("only chat keys become click commands", () => {
  assert.equal(openChatCommand("user:1; rm -rf ~", "/x", 1), null);
  assert.equal(
    openChatCommand("group:12", "/a'b", 7),
    `[ -e '/a'\\''b/running-7' ] && printf %s group:12 > '/a'\\''b/open-7' && kill -USR2 7`,
  );
});

test("a click command opens the chat in this process and cleans up", async () => {
  process.report.reportOnSignal = false;
  const dir = mkdtempSync(join(tmpdir(), "zalo tui's "));
  let stop = () => {};
  const opened = new Promise<string>((resolve) => {
    stop = listenForOpenRequests(dir, resolve);
  });
  assert.equal(existsSync(runningMarker(dir)), true);
  execFileSync("/bin/sh", ["-c", openChatCommand("group:42", dir)!]);
  assert.equal(await opened, "group:42");
  assert.equal(existsSync(openRequestFile(dir)), false);
  stop();
  assert.equal(existsSync(runningMarker(dir)), false);
});

test("a click after the app quit signals nothing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zalo-tui-"));
  const other = spawn("sleep", ["5"]);
  const exited = new Promise<string | null>((resolve) => other.on("exit", (_code, signal) => resolve(signal)));
  try {
    execFileSync("/bin/sh", ["-c", openChatCommand("user:1", dir, other.pid!)!]);
  } catch {}
  assert.equal(existsSync(openRequestFile(dir, other.pid!)), false);
  other.kill("SIGTERM");
  assert.equal(await exited, "SIGTERM");
});

test("leftovers from dead runs are removed at startup", () => {
  const dir = mkdtempSync(join(tmpdir(), "zalo-tui-"));
  const dead = 2 ** 22 + 12345;
  writeFileSync(runningMarker(dir, dead), "");
  writeFileSync(openRequestFile(dir, dead), "user:1");
  writeFileSync(runningMarker(dir, process.ppid), "");
  removeStaleRequests(dir);
  assert.equal(existsSync(runningMarker(dir, dead)), false);
  assert.equal(existsSync(openRequestFile(dir, dead)), false);
  assert.equal(existsSync(runningMarker(dir, process.ppid)), true);
});

test("bad request files are ignored and removed", () => {
  const file = join(mkdtempSync(join(tmpdir(), "zalo-tui-")), "open-1");
  writeFileSync(file, "nonsense");
  assert.equal(readOpenRequest(file), null);
  assert.equal(existsSync(file), false);
  assert.equal(readOpenRequest(file), null);
});

test("a live marker from another process means the app is already running", () => {
  const dir = mkdtempSync(join(tmpdir(), "zalo-tui-"));
  assert.equal(runningInstance(dir), null);
  writeFileSync(runningMarker(dir, process.pid), "");
  assert.equal(runningInstance(dir), null);
  writeFileSync(runningMarker(dir, 4242), "");
  assert.equal(runningInstance(dir, (pid) => pid === 4242), 4242);
  assert.equal(runningInstance(dir, () => false), null);
  assert.equal(existsSync(runningMarker(dir, 4242)), false);
});

import { isInstance, parseElapsed } from "../src/openRequest.ts";

test("elapsed times from ps parse in all their forms", () => {
  assert.equal(parseElapsed("00:07"), 7000);
  assert.equal(parseElapsed(" 01:02:03\n"), 3723000);
  assert.equal(parseElapsed("2-00:00:01"), 172801000);
  assert.equal(parseElapsed("soon"), null);
});

test("a marker whose process id now belongs to a different process is cleared, not obeyed", async () => {
  const startedAt = Date.now();
  const other = spawn(process.execPath, ["-e", "setTimeout(() => {}, 20000)"], { stdio: "ignore" });
  try {
    await new Promise((r) => setTimeout(r, 300));
    const pid = other.pid!;
    assert.equal(isInstance(pid, startedAt), true);
    assert.equal(isInstance(pid, startedAt - 3_600_000), false);
    const dir = mkdtempSync(join(tmpdir(), "zalo-tui-"));
    writeFileSync(runningMarker(dir, pid), String(startedAt - 3_600_000));
    assert.equal(runningInstance(dir), null);
    assert.equal(existsSync(runningMarker(dir, pid)), false);
    writeFileSync(runningMarker(dir, pid), String(startedAt));
    assert.equal(runningInstance(dir), pid);
    writeFileSync(runningMarker(dir, pid), "");
    assert.equal(runningInstance(dir), null);
  } finally {
    other.kill();
  }
});

import { canOpenBrowser } from "../src/open.ts";

test("links aren't claimed opened over SSH or on Linux without a display", () => {
  assert.equal(canOpenBrowser({}, "darwin"), true);
  assert.equal(canOpenBrowser({ SSH_CONNECTION: "1 2 3 4" }, "darwin"), false);
  assert.equal(canOpenBrowser({ SSH_TTY: "/dev/ttys001" }, "linux"), false);
  assert.equal(canOpenBrowser({}, "linux"), false);
  assert.equal(canOpenBrowser({ WAYLAND_DISPLAY: "wayland-0" }, "linux"), true);
  assert.equal(canOpenBrowser({ DISPLAY: ":0" }, "linux"), true);
});
