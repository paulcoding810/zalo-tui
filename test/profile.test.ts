import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { profileArg } from "../src/profile.ts";

test("--profile takes a name in either form and rejects missing or unsafe names", () => {
  assert.deepEqual(profileArg(["node", "zalo-tui"]), { name: null });
  assert.deepEqual(profileArg(["node", "zalo-tui", "--profile", "work"]), { name: "work" });
  assert.deepEqual(profileArg(["node", "zalo-tui", "--profile=work.2"]), { name: "work.2" });
  assert.deepEqual(profileArg(["node", "zalo-tui", "--profile"]), { name: null, error: "missing" });
  assert.deepEqual(profileArg(["node", "zalo-tui", "--profile", "--help"]), { name: null, error: "missing" });
  assert.deepEqual(profileArg(["node", "zalo-tui", "--profile", "../x"]), { name: null, error: "invalid" });
  assert.deepEqual(profileArg(["node", "zalo-tui", "--profile", ".hidden"]), { name: null, error: "invalid" });
});

function run(args: string[]) {
  const home = mkdtempSync(join(tmpdir(), "zalo-tui-profile-"));
  const script = `const s = await import(${JSON.stringify(new URL("../src/zalo/session.ts", import.meta.url).pathname)}); console.log(s.stateDir);`;
  const out = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script, "--", ...args], {
    env: { ...process.env, ZALO_TUI_HOME: home, NODE_TEST_CONTEXT: "" },
    encoding: "utf8",
  });
  return { home, dir: out.stdout.trim() };
}

test("each profile keeps its data in its own folder", () => {
  const plain = run([]);
  assert.equal(plain.dir, plain.home);
  const work = run(["--profile", "work"]);
  assert.equal(work.dir, join(work.home, "profiles", "work"));
});
