import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const KEY = /^(user|group):\d+$/;

export function openRequestFile(dir: string, pid: number = process.pid): string {
  return join(dir, `open-${pid}`);
}

export function runningMarker(dir: string, pid: number = process.pid): string {
  return join(dir, `running-${pid}`);
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function openChatCommand(key: string, dir: string, pid: number = process.pid): string | null {
  if (!KEY.test(key)) return null;
  const marker = shellQuote(runningMarker(dir, pid));
  return `[ -e ${marker} ] && printf %s ${key} > ${shellQuote(openRequestFile(dir, pid))} && kill -USR2 ${pid}`;
}

export function readOpenRequest(file: string): string | null {
  let key: string;
  try {
    key = readFileSync(file, "utf8").trim();
  } catch {
    return null;
  }
  rmSync(file, { force: true });
  return KEY.test(key) ? key : null;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function parseElapsed(value: string): number | null {
  const m = /^\s*(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)\s*$/.exec(value);
  if (!m) return null;
  const [, days, hours, minutes, seconds] = m;
  return (((Number(days ?? 0) * 24 + Number(hours ?? 0)) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000;
}

function ps(pid: number, field: string): string | null {
  try {
    return execFileSync("ps", ["-p", String(pid), "-o", `${field}=`], { encoding: "utf8" });
  } catch {
    return null;
  }
}

export function isInstance(pid: number, startedAt: number | null, now: number = Date.now()): boolean {
  if (!isAlive(pid)) return false;
  if (startedAt === null) {
    const command = ps(pid, "command");
    return command === null || /zalo-tui|src\/index\.tsx/.test(command);
  }
  const elapsed = ps(pid, "etime");
  if (elapsed === null) return true;
  const ms = parseElapsed(elapsed);
  return ms === null || Math.abs(now - ms - startedAt) <= 3000;
}

function markerStart(file: string): number | null {
  try {
    const value = Number(readFileSync(file, "utf8").trim());
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function runningInstance(dir: string, alive: (pid: number, startedAt: number | null) => boolean = isInstance): number | null {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  for (const name of names) {
    const match = /^running-(\d+)$/.exec(name);
    const pid = match ? Number(match[1]) : 0;
    if (!pid || pid === process.pid) continue;
    if (alive(pid, markerStart(join(dir, name)))) return pid;
    rmSync(join(dir, name), { force: true });
  }
  return null;
}

export function removeStaleRequests(dir: string): void {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const match = /^(?:open|running)-(\d+)$/.exec(name);
    if (match && Number(match[1]) !== process.pid && !isAlive(Number(match[1]))) rmSync(join(dir, name), { force: true });
  }
}

export function listenForOpenRequests(dir: string, onOpen: (key: string) => void): () => void {
  const file = openRequestFile(dir);
  const marker = runningMarker(dir);
  removeStaleRequests(dir);
  const handler = () => {
    const key = readOpenRequest(file);
    if (key) onOpen(key);
  };
  process.on("SIGUSR2", handler);
  try {
    writeFileSync(marker, String(Math.round(Date.now() - process.uptime() * 1000)), { mode: 0o600 });
  } catch {}
  return () => {
    process.off("SIGUSR2", handler);
    rmSync(marker, { force: true });
    rmSync(file, { force: true });
  };
}
