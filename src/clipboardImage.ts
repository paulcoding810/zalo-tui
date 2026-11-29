import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type ClipboardImage = { path: string; cleanup: () => void } | { error: string };

const MAC_SCRIPT = [
  "on run argv",
  "try",
  "set png to the clipboard as «class PNGf»",
  "on error",
  'return "none"',
  "end try",
  "set fh to open for access (POSIX file (item 1 of argv)) with write permission",
  "set eof fh to 0",
  "write png to fh",
  "close access fh",
  'return "ok"',
  "end run",
];

export type ImageReader = { command: string; args: string[]; stdoutIsImage: boolean };

export function imageReader(platform: NodeJS.Platform, env: Record<string, string | undefined>, path: string): ImageReader | string {
  if (env.SSH_TTY || env.SSH_CONNECTION) return "pasting images isn't available over SSH";
  if (platform === "darwin") return { command: "osascript", args: [...MAC_SCRIPT.flatMap((line) => ["-e", line]), path], stdoutIsImage: false };
  if (platform === "linux" && env.WAYLAND_DISPLAY) return { command: "wl-paste", args: ["--no-newline", "--type", "image/png"], stdoutIsImage: true };
  if (platform === "linux" && env.DISPLAY) return { command: "xclip", args: ["-selection", "clipboard", "-t", "image/png", "-o"], stdoutIsImage: true };
  return "pasting images needs macOS, or wl-paste or xclip on Linux";
}

function run(reader: ImageReader): Promise<{ ok: boolean; stdout: Buffer }> {
  return new Promise((resolve) => {
    execFile(reader.command, reader.args, { encoding: "buffer", maxBuffer: 64 * 1024 * 1024, timeout: 10_000 }, (error, stdout) =>
      resolve({ ok: !error, stdout: stdout as Buffer }),
    );
  });
}

const pending = new Set<string>();

export function removePastedImages(): void {
  for (const dir of pending) rmSync(dir, { recursive: true, force: true });
  pending.clear();
}

export async function readClipboardImage(): Promise<ClipboardImage> {
  const dir = mkdtempSync(join(tmpdir(), "zalo-tui-paste-"));
  const path = join(dir, "clipboard.png");
  pending.add(dir);
  const cleanup = () => {
    rmSync(dir, { recursive: true, force: true });
    pending.delete(dir);
  };
  const reader = imageReader(process.platform, process.env, path);
  if (typeof reader === "string") {
    cleanup();
    return { error: reader };
  }
  const { ok, stdout } = await run(reader);
  if (reader.stdoutIsImage && ok && stdout.length > 0) writeFileSync(path, stdout, { mode: 0o600 });
  const isPng = (() => {
    try {
      return statSync(path).size > 8;
    } catch {
      return false;
    }
  })();
  if (!ok || !isPng || (!reader.stdoutIsImage && stdout.toString().trim() !== "ok")) {
    cleanup();
    return { error: ok || reader.stdoutIsImage ? "no image on the clipboard" : `couldn't read the clipboard (${reader.command})` };
  }
  return { path, cleanup };
}
