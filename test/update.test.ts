import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cachedUpdate, checkForUpdate, newerVersion, updateChecksDisabled, upgradeCommand } from "../src/update.ts";

test("versions compare numerically and ignore prereleases on npm", () => {
  assert.equal(newerVersion("0.10.0", "0.9.9"), true);
  assert.equal(newerVersion("0.2.0", "0.2.0"), false);
  assert.equal(newerVersion("0.1.9", "0.2.0"), false);
  assert.equal(newerVersion("0.3.0-beta.1", "0.2.0"), false);
  assert.equal(newerVersion("0.3.0", "0.3.0-beta.1"), true);
  assert.equal(newerVersion("garbage", "0.2.0"), false);
});

test("checks are off for source checkouts and when opted out", () => {
  const root = mkdtempSync(join(tmpdir(), "zalo-tui-pkg-"));
  assert.equal(updateChecksDisabled({}, root), false);
  assert.equal(updateChecksDisabled({ NO_UPDATE_NOTIFIER: "1" }, root), true);
  assert.equal(updateChecksDisabled({ ZALO_TUI_NO_UPDATE_CHECK: "1" }, root), true);
  assert.equal(updateChecksDisabled({ CI: "true" }, root), true);
  mkdirSync(join(root, ".git"));
  assert.equal(updateChecksDisabled({}, root), true);
});

test("npm is asked at most once a day and failures stay quiet", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zalo-tui-update-"));
  let calls = 0;
  const registry = (version: string) => (async () => (calls++, new Response(JSON.stringify({ version })))) as unknown as typeof fetch;
  const now = 1_800_000_000_000;
  assert.equal(await checkForUpdate(dir, "0.2.0", registry("0.3.0"), now), "0.3.0");
  assert.equal(await checkForUpdate(dir, "0.2.0", registry("9.9.9"), now + 3600_000), "0.3.0");
  assert.equal(calls, 1);
  assert.equal(cachedUpdate(dir, "0.2.0"), "0.3.0");
  assert.equal(cachedUpdate(dir, "0.3.0"), null);
  assert.equal(await checkForUpdate(dir, "0.3.0", registry("0.3.0"), now + 2 * 86400_000), null);
  assert.equal(calls, 2);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "update-check.json"), "utf8")), { checkedAt: now + 2 * 86400_000, latest: "0.3.0" });
  const failing = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
  assert.equal(await checkForUpdate(dir, "0.3.0", failing, now + 5 * 86400_000), null);
});

test("Homebrew installs are told to use brew", () => {
  assert.equal(upgradeCommand("/opt/homebrew/Cellar/zalo-tui/0.3.0/libexec/lib/node_modules/zalo-tui/"), "brew upgrade zalo-tui");
  assert.equal(upgradeCommand("/usr/local/Cellar/zalo-tui/0.4.0/libexec/lib/node_modules/zalo-tui"), "brew upgrade zalo-tui");
  assert.equal(upgradeCommand("/opt/homebrew/lib/node_modules/zalo-tui/"), "npm i -g zalo-tui");
});
