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

import { ChatList } from "../src/ui/ChatList.tsx";
import type { Thread } from "../src/store.ts";

test("chats with an unsent draft are marked in the list, beside any unread count", async () => {
  let out = "";
  const stdout = Object.assign(new FakeStdout(), { write: (s: string) => ((out += s), true) });
  const threads: Thread[] = [
    { key: "user:1", id: "1", kind: "user", name: "Lan", lastTs: 0 } as Thread,
    { key: "user:2", id: "2", kind: "user", name: "Minh", lastTs: 0 } as Thread,
    { key: "group:3", id: "3", kind: "group", name: "Nhà", lastTs: 0 } as Thread,
  ];
  const app = render(
    <ChatList threads={threads} selected={0} activeKey={null} unread={{ "group:3": 2 }} drafts={new Set(["user:2", "group:3"])} filter="" filtering={false} focused width={24} height={5} />,
    { stdin: new FakeStdin() as never, stdout: stdout as never, debug: true, patchConsole: false, exitOnCtrlC: false },
  );
  await tick();
  app.unmount();
  const lines = out.replace(/\x1b\[[0-9;]*m/g, "").split("\n");
  const row = (name: string) => lines.find((l) => l.includes(name)) ?? "";
  assert.doesNotMatch(row("Lan"), /✎/);
  assert.match(row("Minh"), /Minh\s+✎ │$/);
  assert.match(row("Nhà"), /#Nhà\s+✎ 2 │$/);
});

test("Tab after /file completes the path from the folder and lists choices when several match", async () => {
  const stdin = new FakeStdin();
  let drafts: Record<string, string> = {};
  let claims = false;
  const folder = [
    { name: "Báo cáo tháng 11.pdf", dir: false },
    { name: "Báo cáo tháng 12.pdf", dir: false },
    { name: "Ảnh", dir: true },
  ];
  const app = render(
    <Composer
      draftKey="user:1"
      active
      enabled
      width={60}
      maxRows={3}
      maxHeight={8}
      onHeight={() => {}}
      onSubmit={async () => true}
      onDraftsChange={(d) => (drafts = d)}
      onClaimsTab={(c) => (claims = c)}
      home="/h"
      listDirectory={(dir) => (dir === "/h/Downloads/" ? folder : null)}
    />,
    { stdin: stdin as never, stdout: new FakeStdout() as never, debug: true, patchConsole: false, exitOnCtrlC: false },
  );
  stdin.type("/file ~/Downloads/a");
  await tick();
  assert.equal(claims, true);
  stdin.type("\t");
  await tick();
  assert.equal(drafts["user:1"], "/file ~/Downloads/Ảnh/");
  for (const chunk of ["\u007f\u007f\u007f\u007fbao", "\t"]) {
    stdin.type(chunk);
    await tick();
  }
  assert.equal(drafts["user:1"], "/file ~/Downloads/Báo cáo tháng 1");
  for (const chunk of ["\u001b[B", "\t"]) {
    stdin.type(chunk);
    await tick();
  }
  assert.equal(drafts["user:1"], "/file ~/Downloads/Báo cáo tháng 12.pdf");
  app.unmount();
});

test("on a /file line, Tab is only kept by the box when there is something to complete", async () => {
  const stdin = new FakeStdin();
  let claims = false;
  const app = render(
    <Composer
      draftKey="user:1"
      active
      enabled
      width={60}
      maxRows={3}
      maxHeight={8}
      onHeight={() => {}}
      onSubmit={async () => true}
      onClaimsTab={(c) => {
        claims = c;
      }}
      home="/h"
      listDirectory={(dir) => (dir === "/h/" ? [{ name: "Downloads", dir: true }] : null)}
    />,
    { stdin: stdin as never, stdout: new FakeStdout() as never, debug: true, patchConsole: false, exitOnCtrlC: false },
  );
  stdin.type("/file ~/zz");
  await tick();
  assert.equal(claims, false);
  stdin.type("\u007f\u007fDo");
  await tick();
  assert.equal(claims, true);
  app.unmount();
});
