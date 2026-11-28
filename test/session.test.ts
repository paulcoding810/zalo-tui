import { test } from "node:test";
import assert from "node:assert/strict";
import { freshApiVersion } from "../src/zalo/session.ts";

test("a remembered Zalo API version is reused for a day", () => {
  const now = 1_000_000_000_000;
  const saved = { apiType: 30, apiVersion: 698, checkedAt: now - 60_000 };
  assert.deepEqual(freshApiVersion(saved, now), { apiType: 30, apiVersion: 698 });
  assert.equal(freshApiVersion({ ...saved, checkedAt: now - 25 * 3600_000 }, now), null);
  assert.equal(freshApiVersion({ ...saved, checkedAt: now + 60_000 }, now), null);
  assert.equal(freshApiVersion({ ...saved, apiVersion: 0 }, now), null);
  assert.equal(freshApiVersion(null, now), null);
});
