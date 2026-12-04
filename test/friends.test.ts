import { test } from "node:test";
import assert from "node:assert/strict";
import { addRequest, removeRequest, requestsFromRecommendations } from "../src/friends.ts";

test("received friend requests are picked out of Zalo's recommendations", () => {
  const items = [
    { recommItemType: 1, dataInfo: { userId: "1", displayName: "Suggested", recommType: 1, recommInfo: { message: "" } } },
    { recommItemType: 1, dataInfo: { userId: "2", displayName: "", zaloName: "Trâm", recommType: 2, recommTime: 5, recommInfo: { message: "Chào bạn" } } },
    { recommItemType: 1, dataInfo: { recommType: 2 } },
    null,
  ];
  assert.deepEqual(requestsFromRecommendations({ recommItems: items }), [{ uid: "2", name: "Trâm", message: "Chào bạn", ts: 5 }]);
  assert.deepEqual(requestsFromRecommendations(null), []);
});

test("a repeated request moves to the top and answered ones leave the list", () => {
  const a = { uid: "1", name: "A", message: "", ts: 1 };
  const b = { uid: "2", name: "B", message: "", ts: 2 };
  assert.deepEqual(addRequest([a, b], { ...b, message: "again" }).map((r) => r.message), ["again", ""]);
  assert.deepEqual(removeRequest([a, b], "1"), [b]);
  const list = [a];
  assert.equal(removeRequest(list, "9"), list);
});
