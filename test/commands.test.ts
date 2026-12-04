import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyInput, commandSuggestions } from "../src/commands.ts";

const isFile = (p: string) => p === "/Users/me/a.jpg";
const classify = (t: string) => classifyInput(t, isFile, "/Users/me");

test("ordinary text is sent as is", () => {
  assert.deepEqual(classify("xin chào"), { kind: "text", text: "xin chào" });
  assert.deepEqual(classify("/Users/me/missing.jpg"), { kind: "text", text: "/Users/me/missing.jpg" });
  assert.deepEqual(classify("/ nothing"), { kind: "text", text: "/ nothing" });
});

test("double slash sends text starting with a slash", () => {
  assert.deepEqual(classify("//help"), { kind: "text", text: "/help" });
  assert.deepEqual(classify("//shrug ¯\\_(ツ)_/¯"), { kind: "text", text: "/shrug ¯\\_(ツ)_/¯" });
});

test("known commands are recognised, unknown ones are not sent", () => {
  assert.deepEqual(classify("/help"), { kind: "help" });
  assert.deepEqual(classify("/HELP me"), { kind: "help" });
  assert.equal(classify("/photo ~/a.jpg").kind, "attachment");
  assert.equal(classify("/Users/me/a.jpg").kind, "attachment");
  const unknown = classify("/foto ~/a.jpg");
  assert.equal(unknown.kind, "error");
  assert.match((unknown as { message: string }).message, /unknown command \/foto/);
  assert.equal(classify("/photo ~/missing.jpg").kind, "error");
});

test("/cache turns the message cache on or off", () => {
  assert.deepEqual(classifyInput("/cache off", () => false), { kind: "cache", enabled: false });
  assert.deepEqual(classifyInput("/cache ON", () => false), { kind: "cache", enabled: true });
  assert.equal(classifyInput("/cache", () => false).kind, "error");
});

test("/paste sends the clipboard image with an optional caption", () => {
  assert.deepEqual(classifyInput("/paste", () => false), { kind: "paste", caption: "" });
  assert.deepEqual(classifyInput("/paste look at this", () => false), { kind: "paste", caption: "look at this" });
});

test("typing / suggests matching commands, not for // or paths", () => {
  const texts = (draft: string) => commandSuggestions(draft).map((c) => c.text);
  assert.deepEqual(texts("/"), ["photo", "file", "paste", "sticker", "gif", "cache on", "cache off", "lang vi", "lang en", "settings", "pins", "members", "requests", "sync", "add", "delete", "logout", "help"]);
  assert.deepEqual(texts("/se"), ["settings"]);
  assert.deepEqual(texts("/p"), ["photo", "paste", "pins"]);
  assert.deepEqual(texts("/st"), ["sticker"]);
  assert.deepEqual(texts("/cache "), ["cache on", "cache off"]);
  assert.deepEqual(texts("/LANG v"), ["lang vi"]);
  assert.deepEqual(texts("/help"), ["help"]);
  assert.deepEqual(texts("/photo ~/a.png"), []);
  assert.deepEqual(texts("//p"), []);
  assert.deepEqual(texts("/Users/me/a.png"), []);
  assert.deepEqual(texts("hi /p"), []);
});

test("/logout is a command and is suggested", () => {
  assert.deepEqual(classifyInput("/logout", () => false), { kind: "logout" });
  assert.ok(commandSuggestions("/lo").some((c) => c.text === "logout"));
});

test("/delete deletes the open chat", () => {
  assert.deepEqual(classifyInput("/delete", () => false), { kind: "deleteChat" });
});

import { stepSetting, type SettingValues } from "../src/ui/SettingsPane.tsx";

test("/settings opens settings, and each setting steps through its choices both ways", () => {
  assert.deepEqual(classifyInput("/settings", () => false), { kind: "settings" });
  const v: SettingValues = { notify: "full", groups: "all", cache: true, lang: "en", cacheLocked: false };
  assert.equal(stepSetting("notify", v, 1), "sender");
  assert.equal(stepSetting("notify", v, -1), "off");
  assert.equal(stepSetting("groups", v, 1), "mentions");
  assert.equal(stepSetting("cache", v, 1), "off");
  assert.equal(stepSetting("lang", v, -1), "vi");
});

test("/sticker needs a word to search for", () => {
  assert.deepEqual(classifyInput("/sticker haha", () => false), { kind: "sticker", query: "haha" });
  assert.deepEqual(classifyInput("/sticker  chào buổi sáng ", () => false), { kind: "sticker", query: "chào buổi sáng" });
  assert.equal(classifyInput("/sticker", () => false).kind, "error");
});

test("/pins lists the group's pins", () => {
  assert.deepEqual(classifyInput("/pins", () => false), { kind: "pins" });
});

test("/gif needs a word to search for", () => {
  assert.deepEqual(classifyInput("/gif haha", () => false), { kind: "gif", query: "haha" });
  assert.deepEqual(classifyInput("/GIF  chúc mừng ", () => false), { kind: "gif", query: "chúc mừng" });
  assert.equal(classifyInput("/gif", () => false).kind, "error");
  assert.deepEqual(commandSuggestions("/gi").map((c) => c.text), ["gif"]);
});

test("/members lists the open group's members", () => {
  assert.deepEqual(classifyInput("/members", () => false), { kind: "members" });
  assert.deepEqual(commandSuggestions("/me").map((c) => c.text), ["members"]);
});

test("/requests opens received requests and /add sends one with an optional greeting", () => {
  assert.deepEqual(classifyInput("/requests", () => false), { kind: "requests" });
  assert.deepEqual(classifyInput("/add", () => false), { kind: "addFriend", greeting: "" });
  assert.deepEqual(classifyInput("/add  Chào anh, em là Lan ", () => false), { kind: "addFriend", greeting: "Chào anh, em là Lan" });
});

test("/sync takes an optional number of days", () => {
  assert.deepEqual(classifyInput("/sync", () => false), { kind: "sync", days: 14 });
  assert.deepEqual(classifyInput("/sync 30", () => false), { kind: "sync", days: 30 });
  assert.equal(classifyInput("/sync 0", () => false).kind, "error");
  assert.equal(classifyInput("/sync lots", () => false).kind, "error");
});
