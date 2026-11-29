import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DAY_MS = 24 * 60 * 60 * 1000;
const REGISTRY_URL = "https://registry.npmjs.org/zalo-tui/latest";

export type UpdateCheck = { checkedAt: number; latest: string };

export function newerVersion(latest: string, current: string): boolean {
  const parse = (v: string) => {
    const match = /^(\d+)\.(\d+)\.(\d+)(-.+)?$/.exec(v.trim());
    return match ? { parts: match.slice(1, 4).map(Number), pre: !!match[4] } : null;
  };
  const a = parse(latest);
  const b = parse(current);
  if (!a || !b || a.pre) return false;
  for (let i = 0; i < 3; i++) if (a.parts[i] !== b.parts[i]) return a.parts[i]! > b.parts[i]!;
  return b.pre;
}

export function updateChecksDisabled(env: Record<string, string | undefined>, packageRoot: string): boolean {
  return !!(env.ZALO_TUI_NO_UPDATE_CHECK || env.NO_UPDATE_NOTIFIER || env.CI) || existsSync(join(packageRoot, ".git"));
}

export function upgradeCommand(root: string): string {
  return /[\\/]Cellar[\\/]zalo-tui[\\/]/.test(root) ? "brew upgrade zalo-tui" : "npm i -g zalo-tui";
}

export function packageRoot(): string {
  return fileURLToPath(new URL("..", import.meta.url));
}

function readCheck(path: string): UpdateCheck | null {
  try {
    const value = JSON.parse(readFileSync(path, "utf8")) as UpdateCheck;
    return typeof value.checkedAt === "number" && typeof value.latest === "string" ? value : null;
  } catch {
    return null;
  }
}

export function cachedUpdate(stateDir: string, current: string): string | null {
  const check = readCheck(join(stateDir, "update-check.json"));
  return check && newerVersion(check.latest, current) ? check.latest : null;
}

export async function checkForUpdate(
  stateDir: string,
  current: string,
  fetcher: typeof fetch = fetch,
  now: number = Date.now(),
): Promise<string | null> {
  const path = join(stateDir, "update-check.json");
  const previous = readCheck(path);
  if (previous && now - previous.checkedAt < DAY_MS && previous.checkedAt <= now) {
    return newerVersion(previous.latest, current) ? previous.latest : null;
  }
  try {
    const response = await fetcher(REGISTRY_URL, { signal: AbortSignal.timeout(3000), headers: { accept: "application/json" } });
    if (!response.ok) return null;
    const latest = String(((await response.json()) as { version?: unknown }).version ?? "");
    if (!/^\d+\.\d+\.\d+/.test(latest)) return null;
    writeFileSync(path, JSON.stringify({ checkedAt: now, latest } satisfies UpdateCheck), { mode: 0o600 });
    return newerVersion(latest, current) ? latest : null;
  } catch {
    return null;
  }
}
