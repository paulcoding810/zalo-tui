import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import type { ForwardPlan } from "./forward.ts";

export function downloadsDir(env: NodeJS.ProcessEnv, home: string, exists: (path: string) => boolean = existsSync): string {
  const xdg = env.XDG_DOWNLOAD_DIR?.replace(/^\$HOME(?=\/|$)/, home);
  if (xdg && exists(xdg)) return xdg;
  const downloads = join(home, "Downloads");
  return exists(downloads) ? downloads : home;
}

function stamp(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function saveName(plan: Extract<ForwardPlan, { url: string }>, ts: number): string {
  if (plan.kind === "file") return plan.name;
  return `zalo-${stamp(ts)}${extname(plan.name) || ".jpg"}`;
}

export function freeName(dir: string, name: string, exists: (path: string) => boolean = existsSync): string {
  if (!exists(join(dir, name))) return name;
  const ext = extname(name);
  const base = name.slice(0, name.length - ext.length);
  for (let i = 1; i < 1000; i++) {
    const next = `${base} (${i})${ext}`;
    if (!exists(join(dir, next))) return next;
  }
  return `${base} (${Date.now()})${ext}`;
}

export function tildePath(path: string, home: string): string {
  return path === home || path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}
