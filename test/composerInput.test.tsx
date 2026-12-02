import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { render } from "ink";
import { Composer } from "../src/ui/Composer.tsx";

class FakeStdin extends EventEmitter {
  isTTY = true;
  private queue: string[] = [];
  setRawMode() {}
  setEncoding() {}
  ref() {}
  unref() {}
  resume() {}
  pause() {}
  read(): string | null {
    return this.queue.shift() ?? null;
  }
  type(data: string) {
    this.queue.push(data);
    this.emit("readable");
  }
}

class FakeStdout extends EventEmitter {
  isTTY = true;
  columns = 60;
  rows = 10;
  write() {
    return true;
  }
}

const tick = () => new Promise((r) => setTimeout(r, 30));

test("a Vietnamese input method's backspace-and-replace burst edits the draft in order", async () => {
  const stdin = new FakeStdin();
  let drafts: Record<string, string> = {};
  const app = render(
    <Composer draftKey="user:1" active enabled width={60} maxRows={3} maxHeight={6} onHeight={() => {}} onSubmit={async () => true} onDraftsChange={(d) => (drafts = d)} />,
    { stdin: stdin as never, stdout: new FakeStdout() as never, debug: true, patchConsole: false, exitOnCtrlC: false },
  );
  for (const chunk of ["vie", "\x7fê", "t", "\x7f\x7fệt", " Nam"]) {
    stdin.type(chunk);
    await tick();
  }
  assert.equal(drafts["user:1"], "việt Nam");
  for (const chunk of ["\x1b[D", "\x1b[D", "\x1b[D", "\x7f\x7fXY"]) {
    stdin.type(chunk);
    await tick();
  }
  assert.equal(drafts["user:1"], "việXYNam");
  app.unmount();
});
