import { spawn } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { delimiter, join } from "node:path";

export type ClipboardEnv = { platform: NodeJS.Platform; env: Record<string, string | undefined>; has: (cmd: string) => boolean };

export function clipboardCommand({ platform, env, has }: ClipboardEnv): [string, string[]] | null {
  if (env.SSH_TTY || env.SSH_CONNECTION) return null;
  if (platform === "darwin" && has("pbcopy")) return ["pbcopy", []];
  if (platform === "linux") {
    if (env.WAYLAND_DISPLAY && has("wl-copy")) return ["wl-copy", []];
    if (env.DISPLAY && has("xclip")) return ["xclip", ["-selection", "clipboard"]];
    if (env.DISPLAY && has("xsel")) return ["xsel", ["--clipboard", "--input"]];
  }
  return null;
}

export function osc52(text: string): string {
  return `\x1b]52;c;${Buffer.from(text, "utf8").toString("base64")}\x07`;
}

function onPath(cmd: string): boolean {
  return (process.env.PATH ?? "").split(delimiter).some((dir) => {
    try {
      accessSync(join(dir, cmd), constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

export function copyToClipboard(text: string): Promise<"clipboard" | "terminal"> {
  const command = clipboardCommand({ platform: process.platform, env: process.env, has: onPath });
  if (!command) {
    process.stdout.write(osc52(text));
    return Promise.resolve("terminal");
  }
  return new Promise((resolve) => {
    const child = spawn(command[0], command[1], { stdio: ["pipe", "ignore", "ignore"] });
    const fallback = () => {
      process.stdout.write(osc52(text));
      resolve("terminal");
    };
    child.on("error", fallback);
    child.on("close", (code) => (code === 0 ? resolve("clipboard") : fallback()));
    child.stdin.end(text);
  });
}
