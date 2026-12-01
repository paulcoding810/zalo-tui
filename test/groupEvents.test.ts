import { test } from "node:test";
import assert from "node:assert/strict";
import { groupNotice } from "../src/groupEvents.ts";

const names = { selfId: "1", nameOf: (uid: string) => ({ "2": "An", "3": "Bình" })[uid] ?? null };
const event = (type: string, data: Record<string, unknown>) => ({ type, threadId: "9", data: { time: "1000", ...data } });
const member = (id: string, dName = "") => ({ id, dName });

test("joins, adds, leaves and removals read as sentences", () => {
  assert.equal(groupNotice(event("join", { sourceId: "2", updateMembers: [member("4", "Chi")] }), names)?.text, "An added Chi");
  assert.equal(groupNotice(event("join", { sourceId: "4", updateMembers: [member("4", "Chi")] }), names)?.text, "Chi joined the group");
  assert.equal(groupNotice(event("join", { sourceId: "2", updateMembers: [member("4", "Chi"), member("1")] }), names)?.text, "An added Chi and you");
  assert.equal(groupNotice(event("leave", { sourceId: "3", updateMembers: [member("3")] }), names)?.text, "Bình left the group");
  assert.equal(groupNotice(event("remove_member", { sourceId: "1", updateMembers: [member("3")] }), names)?.text, "You removed Bình");
  assert.equal(
    groupNotice(event("join", { sourceId: "2", updateMembers: ["4", "5", "6", "7"].map((id) => member(id, `P${id}`)) }), names)?.text,
    "An added P4, P5 and 2 others",
  );
});

test("admin changes, renames, photos and pins are covered; unknown and no-op events are ignored", () => {
  assert.equal(groupNotice(event("add_admin", { sourceId: "2", updateMembers: [member("3")] }), names)?.text, "An made Bình an admin");
  const renamed = groupNotice(event("update", { sourceId: "2", groupName: "Đội mới" }), names, "Đội cũ");
  assert.deepEqual([renamed?.text, renamed?.rename], ["An renamed the group to “Đội mới”", "Đội mới"]);
  assert.equal(groupNotice(event("update", { sourceId: "2", groupName: "Đội cũ" }), names, "Đội cũ"), null);
  assert.equal(groupNotice(event("update_avatar", { sourceId: "3" }), names)?.text, "Bình changed the group photo");
  assert.equal(groupNotice({ type: "new_pin_topic", threadId: "9", data: { actorId: "1" } }, names)?.text, "You pinned a message");
  assert.equal(groupNotice(event("update_setting", { sourceId: "2" }), names), null);
  assert.equal(groupNotice(event("join", { sourceId: "2", updateMembers: [member("1")] }), names)?.joinedSelf, true);
});

test("the same event always gets the same id, so it isn't shown twice", () => {
  const a = groupNotice(event("leave", { updateMembers: [member("3")] }), names);
  const b = groupNotice(event("leave", { updateMembers: [member("3")] }), names);
  assert.equal(a?.id, b?.id);
  assert.equal(a?.ts, 1000);
});

test("pins show what was pinned, whether params arrive as an object or a JSON string", () => {
  const pin = (type: string, topic: unknown) => groupNotice({ type, threadId: "9", data: { actorId: "2", topic } }, names)?.text;
  assert.equal(pin("new_pin_topic", { type: 2, params: { title: "Deploy window is Thu 22:00" } }), "An pinned “Deploy window is Thu 22:00”");
  assert.equal(pin("new_pin_topic", { type: 2, params: JSON.stringify({ title: "Họp lúc\n9 giờ" }) }), "An pinned “Họp lúc 9 giờ”");
  assert.equal(pin("new_pin_topic", { type: 3, params: { pollId: 1, title: "Ăn trưa mấy giờ?" } }), "An pinned a poll: Ăn trưa mấy giờ?");
  assert.equal(pin("new_pin_topic", { type: 0, params: "{\"title\":\"Rules\"}" }), "An pinned a note: Rules");
  assert.equal(pin("unpin_topic", { type: 2, params: { title: "x".repeat(80) } }), `An unpinned “${"x".repeat(59)}…”`);
  assert.equal(pin("new_pin_topic", { type: 2, params: "not json" }), "An pinned a message");
  assert.equal(pin("update_pin_topic", { type: 2, params: { title: "Mới" } }), "An pinned “Mới”");
});
