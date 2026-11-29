import { test } from "node:test";
import assert from "node:assert/strict";
import stringWidth from "string-width";
import { detectLanguage, LANGS, setLanguage, stringsFor, T } from "../src/i18n.ts";
import { classifyInput } from "../src/commands.ts";
import { messageText } from "../src/format.ts";
import { REACTIONS, reactionName, searchReactions } from "../src/reactions.ts";

test("the language follows the locale, Vietnamese for vi_*", () => {
  assert.equal(detectLanguage({ LANG: "vi_VN.UTF-8" }), "vi");
  assert.equal(detectLanguage({ LANG: "en_US.UTF-8", LC_ALL: "vi_VN" }), "vi");
  assert.equal(detectLanguage({ LANG: "vietnam" }), "en");
  assert.equal(detectLanguage({}), "en");
});

test("both languages define the same strings and help sections", () => {
  const [en, vi] = LANGS.map(stringsFor);
  assert.deepEqual(Object.keys(vi!).sort(), Object.keys(en!).sort());
  assert.deepEqual(Object.keys(vi!.label).sort(), Object.keys(en!.label).sort());
  assert.equal(vi!.help.length, en!.help.length);
  vi!.help.forEach(([, rows], i) => assert.equal(rows.length, en!.help[i]![1].length));
});

test("status bar hints fit a normal terminal in both languages", () => {
  for (const s of LANGS.map(stringsFor)) {
    for (const hint of [s.hintsList, s.hintsInput, s.hintsMessages]) assert.ok(stringWidth(hint) <= 85, hint);
  }
});

test("switching language changes labels and /lang parses", () => {
  setLanguage("vi");
  try {
    assert.equal(messageText({ msgType: "chat.photo", content: { title: "" } }), "[ảnh]");
    assert.equal(T.recalled, "[đã thu hồi]");
  } finally {
    setLanguage("en");
  }
  assert.equal(messageText({ msgType: "chat.photo", content: { title: "" } }), "[photo]");
  assert.deepEqual(classifyInput("/lang vi", () => false), { kind: "lang", lang: "vi" });
  assert.equal(classifyInput("/lang fr", () => false).kind, "error");
});

test("reactions can be found by their Vietnamese or English name", () => {
  const heart = REACTIONS.find((r) => r.name === "heart")!;
  assert.equal(searchReactions("tim")[0], heart);
  assert.equal(searchReactions("heart")[0], heart);
  assert.ok(searchReactions("cuoi").some((r) => r.name === "tears of joy"));
  setLanguage("vi");
  try {
    assert.equal(reactionName(heart), "tim");
  } finally {
    setLanguage("en");
  }
  assert.equal(reactionName(heart), "heart");
});
