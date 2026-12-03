import { test } from "node:test";
import assert from "node:assert/strict";
import { isPoll, nextVote, pollIdOf, pollTitleOf, toPoll } from "../src/polls.ts";

const pollMsg = (content: unknown) => ({ source: { content, msgType: "group.poll", propertyExt: undefined, uidFrom: "2", msgId: "1", cliMsgId: "2", ts: "0", ttl: 0 } });

test("a poll message's id is found in params, as an object or a JSON string", () => {
  assert.equal(pollIdOf(pollMsg({ title: "Lunch?", params: JSON.stringify({ pollId: 77 }) })), 77);
  assert.equal(pollIdOf(pollMsg({ title: "Lunch?", params: { poll_id: "78" } })), 78);
  assert.equal(pollIdOf(pollMsg({ title: "Lunch?" })), null);
  assert.equal(pollTitleOf(pollMsg({ title: " Lunch? " })), "Lunch?");
  assert.equal(isPoll({ ...pollMsg({}), recalled: false }), true);
  assert.equal(isPoll({ ...pollMsg({}), recalled: true }), false);
});

const detail = (multi: boolean, voted: number[]) =>
  toPoll({
    poll_id: 77,
    question: "Lunch Saturday?",
    options: [1, 2, 3].map((id) => ({ option_id: id, content: `${10 + id}h`, votes: id, voted: voted.includes(id) })),
    allow_multi_choices: multi,
    closed: false,
    expired_time: 0,
    is_anonymous: false,
  });

test("polls carry options, counts, your vote, and expiry closes them", () => {
  const p = detail(false, [2]);
  assert.deepEqual(p.options.map((o) => [o.text, o.votes, o.mine]), [["11h", 1, false], ["12h", 2, true], ["13h", 3, false]]);
  assert.equal(p.total, 6);
  assert.equal(toPoll({ ...{ poll_id: 1, question: "", options: [], allow_multi_choices: false, closed: false, is_anonymous: false }, expired_time: Date.now() - 1000 }).closed, true);
});

test("voting picks one option, toggles on multi-choice polls, and choosing your current option clears it", () => {
  assert.deepEqual(nextVote(detail(false, []), 1), [1]);
  assert.deepEqual(nextVote(detail(false, [2]), 1), [1]);
  assert.deepEqual(nextVote(detail(false, [2]), 2), []);
  assert.deepEqual(nextVote(detail(true, [2]), 1), [2, 1]);
  assert.deepEqual(nextVote(detail(true, [1, 2]), 2), [1]);
});

import { toPins } from "../src/polls.ts";

test("a group's board becomes pinned messages, polls and notes", () => {
  const pins = toPins([
    { boardType: 2, data: { params: { title: "Deploy  Thu\n22:00", senderName: "An", global_msg_id: 555 } } },
    { boardType: 3, data: { poll_id: 7, question: "Lunch?", options: [], allow_multi_choices: false, closed: false, is_anonymous: false } },
    { boardType: 1, data: { params: { title: "Group rules" } } },
  ]);
  assert.deepEqual(pins.map((p) => [p.kind, p.title, p.sender, p.msgId]), [
    ["message", "Deploy Thu 22:00", "An", "555"],
    ["poll", "Lunch?", "", undefined],
    ["note", "Group rules", "", undefined],
  ]);
  assert.equal(pins[1]!.poll?.id, 7);
});

test("each option keeps who picked it, unless the poll is anonymous", () => {
  const base = {
    poll_id: 5,
    question: "Q",
    options: [
      { option_id: 1, content: "a", votes: 2, voted: true, voters: ["100", "7_0", "7"] },
      { option_id: 2, content: "b", votes: 0, voted: false },
    ],
    allow_multi_choices: false,
    closed: false,
    is_anonymous: false,
  };
  assert.deepEqual(toPoll(base).options.map((o) => o.voters), [["100", "7"], []]);
  assert.deepEqual(toPoll({ ...base, is_anonymous: true }).options.map((o) => o.voters), [[], []]);
});
