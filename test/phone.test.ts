import { test } from "node:test";
import assert from "node:assert/strict";
import { phoneQuery } from "../src/phone.ts";

test("phone numbers are recognised and put in Zalo's international form", () => {
  assert.equal(phoneQuery("0903 212 345"), "84903212345");
  assert.equal(phoneQuery("+84 903-212-345"), "84903212345");
  assert.equal(phoneQuery("84903212345"), "84903212345");
  assert.equal(phoneQuery("(090) 321.2345"), "84903212345");
  assert.equal(phoneQuery("12345"), null);
  assert.equal(phoneQuery("Bao 0903"), null);
  assert.equal(phoneQuery(""), null);
});
