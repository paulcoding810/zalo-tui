import { test } from "node:test";
import assert from "node:assert/strict";
import { statusTail } from "../src/ui/StatusBar.tsx";
import { loginLayout } from "../src/ui/LoginScreen.tsx";
import stringWidth from "string-width";

test("the status bar keeps ? help visible at 80 columns by dropping the least useful parts first", () => {
  const lead = "● connected";
  const hints = "r reply · e react · y copy · w who · d delete · o open · / search · ? help";
  const tail = statusTail({ lead, selfName: "Nguyễn Văn Một", notice: "notify on", hints, columns: 80 });
  assert.ok(stringWidth(lead + tail) <= 80);
  assert.ok(tail.endsWith("? help"));
  assert.ok(!tail.includes("Nguyễn"));
  assert.ok(tail.includes("r reply"));
  const wide = statusTail({ lead, selfName: "Me", notice: "notify on", hints, columns: 200 });
  assert.equal(wide, ` · Me · notify on · ${hints}`);
  const narrow = statusTail({ lead, selfName: "Me", notice: "notify on", hints, columns: 24 });
  assert.equal(narrow, " · ? help");
});

test("the login screen shows the QR in full, compact, or asks for a bigger window", () => {
  const qr = Array.from({ length: 25 }, () => "█".repeat(50)).join("\n");
  assert.equal(loginLayout(qr, 80, 40, 4).layout, "full");
  assert.equal(loginLayout(qr, 80, 27, 4).layout, "compact");
  assert.equal(loginLayout(qr, 80, 20, 4).layout, "too-small");
  assert.equal(loginLayout(qr, 40, 40, 4).layout, "too-small");
});

import { colorsOff } from "../src/ui/theme.ts";

test("NO_COLOR turns colours off unless FORCE_COLOR asks for them", () => {
  assert.equal(colorsOff({}), false);
  assert.equal(colorsOff({ NO_COLOR: "" }), false);
  assert.equal(colorsOff({ NO_COLOR: "1" }), true);
  assert.equal(colorsOff({ NO_COLOR: "1", FORCE_COLOR: "1" }), false);
});
