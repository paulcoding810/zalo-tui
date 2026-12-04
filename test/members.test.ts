import { test } from "node:test";
import assert from "node:assert/strict";
import { rosterRows, toRoster } from "../src/members.ts";

test("a group's roster marks the owner and admins and keeps the full member count", () => {
  const roster = toRoster({ creatorId: "1", adminIds: ["2"], memberIds: ["1", "2", "3", "3", "9"], totalMember: 120 });
  assert.equal(roster.total, 120);
  assert.deepEqual(roster.members, [
    { uid: "1", role: "owner" },
    { uid: "2", role: "admin" },
    { uid: "3", role: "member" },
    { uid: "9", role: "member" },
  ]);
  assert.deepEqual(toRoster({ memVerList: ["5_0", "6_1"] }), { total: 2, members: [{ uid: "5", role: "member" }, { uid: "6", role: "member" }] });
  assert.deepEqual(toRoster(undefined), { total: 0, members: [] });
});

test("members sort owner, admins, you, then by name, and filter ignoring accents", () => {
  const roster = toRoster({ creatorId: "1", adminIds: ["2"], memberIds: ["4", "3", "2", "1", "me", "5"] });
  const names: Record<string, string> = { "1": "Owner", "2": "Admin", "3": "Đức", "4": "An", me: "Me" };
  const rows = (filter = "") => rosterRows(roster, "me", (uid) => names[uid] ?? null, filter).map((r) => `${r.role}:${r.name || "?"}${r.self ? "*" : ""}`);
  assert.deepEqual(rows(), ["owner:Owner", "admin:Admin", "member:Me*", "member:An", "member:Đức", "member:?"]);
  assert.deepEqual(rows("duc"), ["member:Đức"]);
  assert.deepEqual(rows("zz"), []);
});

test("the members filter finds people by nickname or real name", () => {
  const roster = toRoster({ memberIds: ["a", "b"] });
  const shown: Record<string, string> = { a: "Sếp khó tính", b: "Tuấn" };
  const real: Record<string, string> = { a: "Minh Anh", b: "Tuấn" };
  const rows = (filter: string) => rosterRows(roster, "me", (u) => shown[u] ?? null, filter, (u) => real[u] ?? null);
  assert.deepEqual(rows("minh").map((r) => [r.name, r.aka]), [["Sếp khó tính", "Minh Anh"]]);
  assert.deepEqual(rows("sep").map((r) => r.uid), ["a"]);
  assert.equal(rows("tuan")[0]!.aka, undefined);
});
