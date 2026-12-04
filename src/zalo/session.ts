import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { Lang } from "../i18n.ts";
import type { GroupNotify, NotifyMode } from "../notify.ts";
import type { Activity, ReadState } from "../store.ts";
import { imageSizeFromFile } from "image-size/fromFile";
import { statSync } from "node:fs";
import { Zalo, type API, type Credentials, type LoginQRCallback } from "zca-js";
import { profileArg } from "../profile.ts";

export const profile = profileArg(process.argv);

const baseDir =
  process.env.ZALO_TUI_HOME ?? (process.env.NODE_TEST_CONTEXT ? mkdtempSync(join(tmpdir(), "zalo-tui-test-")) : join(homedir(), ".config", "zalo-tui"));

export const stateDir = profile.name ? join(baseDir, "profiles", profile.name) : baseDir;
const credentialsPath = join(stateDir, "credentials.json");
export const qrPath = join(stateDir, "qr.png");
const settingsPath = join(stateDir, "settings.json");

export type Settings = { notify?: NotifyMode; notifyGroups?: GroupNotify; cache?: boolean; lang?: Lang };

export function loadSettings(): Settings {
  try {
    return JSON.parse(readFileSync(settingsPath, "utf8")) as Settings;
  } catch {
    return {};
  }
}

export function saveSettings(settings: Settings): void {
  ensureStateDir();
  writeFileSync(settingsPath, JSON.stringify({ ...loadSettings(), ...settings }), { mode: 0o600 });
}

const activityPath = join(stateDir, "activity.json");

export function loadActivity(): Activity {
  try {
    return JSON.parse(readFileSync(activityPath, "utf8")) as Activity;
  } catch {
    return {};
  }
}

export function saveActivity(activity: Activity): void {
  ensureStateDir();
  writeFileSync(activityPath, JSON.stringify(activity), { mode: 0o600 });
}

const cachePath = join(stateDir, "messages.json");

export function cacheEnabled(): boolean {
  return !process.env.ZALO_TUI_NO_CACHE && loadSettings().cache !== false;
}

export function loadCache(): unknown {
  try {
    return JSON.parse(readFileSync(cachePath, "utf8"));
  } catch {
    return null;
  }
}

export function saveCache(cache: unknown): void {
  ensureStateDir();
  writeFileSync(cachePath, JSON.stringify(cache), { mode: 0o600 });
}

export function deleteCache(): void {
  rmSync(cachePath, { force: true });
}

const contactsPath = join(stateDir, "contacts.json");

export const CONTACTS_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type Contacts = { savedAt: number; owner?: string; selfName: string; friends: [string, string][]; groups: [string, string][]; aliases?: [string, string][] };

function pairs(value: unknown): [string, string][] {
  return Array.isArray(value) ? value.filter((p): p is [string, string] => Array.isArray(p) && typeof p[0] === "string" && typeof p[1] === "string") : [];
}

export function loadContacts(): Contacts | null {
  try {
    const raw = JSON.parse(readFileSync(contactsPath, "utf8"));
    if (!raw || typeof raw.savedAt !== "number") return null;
    return { savedAt: raw.savedAt, ...(typeof raw.owner === "string" ? { owner: raw.owner } : {}), selfName: typeof raw.selfName === "string" ? raw.selfName : "", friends: pairs(raw.friends), groups: pairs(raw.groups), ...(Array.isArray(raw.aliases) ? { aliases: pairs(raw.aliases) } : {}) };
  } catch {
    return null;
  }
}

export function saveContacts(contacts: Contacts): void {
  ensureStateDir();
  writeFileSync(contactsPath, JSON.stringify(contacts), { mode: 0o600 });
}

const stickersPath = join(stateDir, "stickers.json");

export function loadStickers(): Record<string, { text: string; url: string }> {
  try {
    const raw = JSON.parse(readFileSync(stickersPath, "utf8"));
    const out: Record<string, { text: string; url: string }> = {};
    for (const [id, v] of Object.entries(raw ?? {})) {
      const e = v as { text?: unknown; url?: unknown };
      if (/^\d+$/.test(id) && typeof e?.url === "string") out[id] = { text: typeof e.text === "string" ? e.text : "", url: e.url };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveStickers(stickers: Record<string, { text: string; url: string }>): void {
  ensureStateDir();
  writeFileSync(stickersPath, JSON.stringify(stickers), { mode: 0o600 });
}

const draftsPath = join(stateDir, "drafts.json");

export function loadDrafts(): Record<string, string> {
  try {
    const value = JSON.parse(readFileSync(draftsPath, "utf8")) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(value).filter(([key, text]) => key.includes(":") && typeof text === "string" && text)) as Record<string, string>;
  } catch {
    return {};
  }
}

export function saveDrafts(drafts: Record<string, string>): void {
  try {
    if (Object.keys(drafts).length === 0) return rmSync(draftsPath, { force: true });
    ensureStateDir();
    writeFileSync(draftsPath, JSON.stringify(drafts), { mode: 0o600 });
  } catch {}
}

const readPath = join(stateDir, "read.json");

export function loadReadState(): ReadState | null {
  try {
    const value = JSON.parse(readFileSync(readPath, "utf8")) as ReadState;
    return value && typeof value.since === "number" && value.chats && typeof value.chats === "object" ? value : null;
  } catch {
    return null;
  }
}

export function saveReadState(read: ReadState): void {
  ensureStateDir();
  writeFileSync(readPath, JSON.stringify(read), { mode: 0o600 });
}

export function ensureStateDir(): void {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  chmodSync(stateDir, 0o700);
}

export function loadCredentials(): Credentials | null {
  if (!existsSync(credentialsPath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(credentialsPath, "utf8")) as Credentials;
    return parsed.imei && parsed.cookie && parsed.userAgent ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCredentials(credentials: Credentials): void {
  ensureStateDir();
  writeFileSync(credentialsPath, JSON.stringify(credentials), { mode: 0o600 });
  chmodSync(credentialsPath, 0o600);
}

export function clearCredentials(): void {
  rmSync(credentialsPath, { force: true });
}

async function imageMetadataGetter(filePath: string) {
  try {
    const { width, height } = await imageSizeFromFile(filePath);
    if (!width || !height) return null;
    return { width, height, size: statSync(filePath).size };
  } catch {
    return null;
  }
}

const apiVersionPath = join(stateDir, "api-version.json");
const API_VERSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type ApiVersion = { apiType: number; apiVersion: number; checkedAt: number };

export function freshApiVersion(saved: unknown, now: number = Date.now()): { apiType: number; apiVersion: number } | null {
  if (!saved || typeof saved !== "object") return null;
  const { apiType, apiVersion, checkedAt } = saved as Partial<ApiVersion>;
  const valid = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;
  if (!valid(apiType) || !valid(apiVersion) || typeof checkedAt !== "number") return null;
  if (now - checkedAt > API_VERSION_MAX_AGE_MS || checkedAt > now) return null;
  return { apiType, apiVersion };
}

function loadApiVersion(): { apiType: number; apiVersion: number } | null {
  try {
    return freshApiVersion(JSON.parse(readFileSync(apiVersionPath, "utf8")));
  } catch {
    return null;
  }
}

function rememberApiVersion(api: API, reused: boolean): void {
  if (reused) return;
  const ctx = api.getContext() as { API_TYPE?: number; API_VERSION?: number };
  if (!ctx.API_TYPE || !ctx.API_VERSION) return;
  try {
    ensureStateDir();
    const saved: ApiVersion = { apiType: ctx.API_TYPE, apiVersion: ctx.API_VERSION, checkedAt: Date.now() };
    writeFileSync(apiVersionPath, JSON.stringify(saved), { mode: 0o600 });
  } catch {}
}

function createZalo(version: { apiType: number; apiVersion: number } | null): Zalo {
  return new Zalo({ selfListen: true, checkUpdate: false, logging: false, imageMetadataGetter, ...version });
}

export async function restore(credentials: Credentials): Promise<API> {
  const version = loadApiVersion();
  const api = await createZalo(version).login(credentials);
  rememberApiVersion(api, !!version);
  return api;
}

export async function loginWithQR(callback: LoginQRCallback): Promise<API> {
  ensureStateDir();
  const version = loadApiVersion();
  const api = await createZalo(version).loginQR({ qrPath }, callback);
  rememberApiVersion(api, !!version);
  return api;
}

const LOCAL_DATA = [
  "credentials.json",
  "stickers.json",
  "messages.json",
  "read.json",
  "activity.json",
  "contacts.json",
  "drafts.json",
  "api-version.json",
  "update-check.json",
  "debug.log",
  "qr.png",
];

const ACCOUNT_DATA = ["messages.json", "contacts.json", "activity.json", "read.json", "drafts.json"];

export function wipeAccountData(): void {
  for (const name of ACCOUNT_DATA) rmSync(join(stateDir, name), { force: true });
}

export function wipeLocalData(): void {
  for (const name of LOCAL_DATA) rmSync(join(stateDir, name), { force: true });
}
