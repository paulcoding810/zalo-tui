import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = mkdtempSync(join(tmpdir(), "zalo-tui-logout-"));
process.env.ZALO_TUI_HOME = home;
const { ZaloClient } = await import("../src/zalo/client.ts");
const { Store } = await import("../src/store.ts");

const files = ["credentials.json", "messages.json", "read.json", "activity.json", "contacts.json", "drafts.json", "api-version.json", "update-check.json", "settings.json"];

function seed() {
  for (const name of files) writeFileSync(join(home, name), "{}");
}

function fakeApi(logout: () => Promise<unknown>) {
  let stopped = 0;
  return { api: { logout, listener: { stop: () => stopped++ } }, stopped: () => stopped };
}

test("/logout ends the Zalo session and deletes everything but settings", async () => {
  seed();
  const { api, stopped } = fakeApi(async () => ({ status: true }));
  const client = new ZaloClient(api as never, new Store());
  assert.equal(await client.logout(), true);
  assert.deepEqual(readdirSync(home), ["settings.json"]);
  assert.ok(stopped() >= 1);
  client.stop();
  assert.deepEqual(readdirSync(home), ["settings.json"]);
});

test("if Zalo can't be reached, local data is still deleted and the caller is told", async () => {
  seed();
  const { api } = fakeApi(async () => {
    throw new Error("offline");
  });
  const client = new ZaloClient(api as never, new Store());
  assert.equal(await client.logout(), false);
  assert.equal(existsSync(join(home, "credentials.json")), false);
  assert.equal(existsSync(join(home, "messages.json")), false);
});
