import { test } from "node:test";
import assert from "node:assert/strict";
import { formula } from "../scripts/homebrew-formula.mjs";

test("the Homebrew formula installs the npm tarball for a version", () => {
  const sha = "a".repeat(64);
  const rb = formula("1.2.3", sha);
  assert.match(rb, /url "https:\/\/registry\.npmjs\.org\/zalo-tui\/-\/zalo-tui-1\.2\.3\.tgz"/);
  assert.match(rb, new RegExp(`sha256 "${sha}"`));
  assert.match(rb, /depends_on "node"/);
  assert.match(rb, /std_npm_args/);
  assert.throws(() => formula("1.2", sha));
  assert.throws(() => formula("1.2.3", "nothex"));
});
