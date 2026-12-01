import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = mkdtempSync(join(tmpdir(), "zalo-tui-contacts-"));
process.env.ZALO_TUI_HOME = home;
const { ZaloClient } = await import("../src/zalo/client.ts");
const { Store } = await import("../src/store.ts");

function fakeApi() {
  const calls: string[] = [];
  const listener = Object.assign(new EventEmitter(), { start() {}, stop() {}, requestOldMessages() {}, requestOldReactions() {} });
  const api = {
    listener,
    getOwnId: () => "100",
    getMute: async () => ({ chatEntries: [], groupChatEntries: [] }),
    fetchAccountInfo: async () => (calls.push("account"), { profile: { displayName: "Me" } }),
    getAllFriends: async () => (calls.push("friends"), [{ userId: "7", displayName: "An" }]),
    getAllGroups: async () => (calls.push("groups"), { gridVerMap: { "9": "1" } }),
    getGroupInfo: async () => (calls.push("groupInfo"), { gridInfoMap: { "9": { name: "Team" } } }),
  };
  return { api, calls };
}

test("contacts are fetched and saved when missing, then reused for a day without asking Zalo", async () => {
  rmSync(join(home, "contacts.json"), { force: true });
  const first = fakeApi();
  const store = new Store();
  const client = new ZaloClient(first.api as never, store);
  await client.init();
  client.stop();
  assert.deepEqual(first.calls.sort(), ["account", "friends", "groupInfo", "groups"]);
  const saved = JSON.parse(readFileSync(join(home, "contacts.json"), "utf8"));
  assert.deepEqual([saved.selfName, saved.friends, saved.groups], ["Me", [["7", "An"]], [["9", "Team"]]]);

  const second = fakeApi();
  const fresh = new Store();
  const again = new ZaloClient(second.api as never, fresh);
  again.preload();
  assert.equal(fresh.getState().threads["user:7"]?.name, "An");
  assert.equal(fresh.getState().selfName, "Me");
  await again.init();
  again.stop();
  assert.deepEqual(second.calls, []);
});

test("contacts older than a day, or fetched with a failure, are refreshed and not saved half-empty", async () => {
  const file = join(home, "contacts.json");
  writeFileSync(file, JSON.stringify({ savedAt: Date.now() - 2 * 24 * 3600_000, selfName: "Old", friends: [], groups: [] }));
  const stale = fakeApi();
  const client = new ZaloClient(stale.api as never, new Store());
  await client.init();
  client.stop();
  assert.ok(stale.calls.includes("friends"));
  assert.equal(JSON.parse(readFileSync(file, "utf8")).selfName, "Me");

  rmSync(file);
  const failing = fakeApi();
  failing.api.getAllFriends = async () => {
    throw new Error("offline");
  };
  const c2 = new ZaloClient(failing.api as never, new Store());
  await c2.init();
  c2.stop();
  assert.equal(existsSync(file), false);
});

test("quitting before login keeps the last real sync time, so an old resume point stays old", async () => {
  const cacheFile = join(home, "messages.json");
  const threeDaysAgo = Date.now() - 3 * 24 * 3600_000;
  writeFileSync(cacheFile, JSON.stringify({ version: 1, messages: {}, reactions: {}, people: {}, sync: { messages: { user: "5000" }, reactions: {}, at: threeDaysAgo } }));
  const early = new ZaloClient(null, new Store());
  early.preload();
  early.detach(new Error("expired"));
  early.stop();
  assert.equal(JSON.parse(readFileSync(cacheFile, "utf8")).sync.at, threeDaysAgo);

  const next = fakeApi();
  const calls: unknown[][] = [];
  next.api.listener.requestOldMessages = (...a: unknown[]) => void calls.push(a);
  const client = new ZaloClient(next.api as never, new Store());
  await client.init();
  next.api.listener.emit("connected");
  client.stop();
  assert.deepEqual(calls[0], [0, undefined]);
  assert.ok(JSON.parse(readFileSync(cacheFile, "utf8")).sync.at > threeDaysAgo);
});

test("a different account logging in doesn't inherit the previous account's contacts, chats or resume point", async () => {
  for (const name of ["contacts.json", "messages.json", "activity.json", "read.json", "drafts.json"]) rmSync(join(home, name), { force: true });
  writeFileSync(join(home, "activity.json"), JSON.stringify({ "user:7": { name: "An", ts: 5 } }));
  const a = fakeApi();
  const store = new Store();
  const first = new ZaloClient(a.api as never, store);
  await first.init();
  a.api.listener.emit("connected");
  first.stop();
  assert.equal(JSON.parse(readFileSync(join(home, "contacts.json"), "utf8")).owner, "100");

  const b = fakeApi();
  b.api.getOwnId = () => "200";
  b.api.fetchAccountInfo = async () => (b.calls.push("account"), { profile: { displayName: "Other" } });
  b.api.getAllFriends = async () => (b.calls.push("friends"), [{ userId: "8", displayName: "Binh" }]);
  const calls: unknown[][] = [];
  b.api.listener.requestOldMessages = (...args: unknown[]) => void calls.push(args);
  const second = new ZaloClient(b.api as never, store);
  await second.init();
  b.api.listener.emit("connected");
  second.stop();
  const state = store.getState();
  assert.ok(b.calls.includes("friends"));
  assert.equal(state.selfName, "Other");
  assert.equal(state.threads["user:7"], undefined);
  assert.equal(state.threads["user:8"]?.name, "Binh");
  assert.deepEqual(calls[0], [0, undefined]);
  assert.equal(JSON.parse(readFileSync(join(home, "contacts.json"), "utf8")).owner, "200");
});

test("a group renamed live keeps its new name after a restart, and the rename isn't announced twice", async () => {
  for (const name of ["contacts.json", "messages.json", "activity.json", "read.json"]) rmSync(join(home, name), { force: true });
  writeFileSync(join(home, "contacts.json"), JSON.stringify({ savedAt: Date.now(), owner: "100", selfName: "Me", friends: [], groups: [["9", "Old"]] }));
  const first = fakeApi();
  const store = new Store();
  const client = new ZaloClient(first.api as never, store);
  await client.init();
  first.api.listener.emit("group_event", { type: "update", act: "update", threadId: "9", isSelf: false, data: { sourceId: "2", groupName: "New", time: "1" } });
  client.stop();
  assert.deepEqual(JSON.parse(readFileSync(join(home, "contacts.json"), "utf8")).groups, [["9", "New"]]);

  const second = fakeApi();
  const fresh = new Store();
  const again = new ZaloClient(second.api as never, fresh);
  await again.init();
  assert.equal(fresh.getState().threads["group:9"]?.name, "New");
  second.api.listener.emit("group_event", { type: "update", act: "update", threadId: "9", isSelf: false, data: { sourceId: "2", groupName: "New", time: "2" } });
  again.stop();
  assert.equal((fresh.getState().messages["group:9"] ?? []).filter((m) => m.system).length, 1);
});
