import { CloseReason, FriendEventType, MuteAction, type SyncProgress, MuteDuration, Reactions, ThreadType, type API, type Message, type Reaction, type SendMessageQuote, type Undo } from "zca-js";
import { T } from "../i18n.ts";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { forwardPlan } from "../forward.ts";
import { syncFrom, syncedToLive } from "../historySync.ts";
import { addRequest, removeRequest, requestsFromRecommendations } from "../friends.ts";
import { downloadsDir, freeName, saveName } from "../save.ts";
import { basename } from "node:path";
import { attachmentKind, type AttachmentRequest } from "../attachment.ts";
import { attachmentUrl, cleanText, messageText } from "../format.ts";
import { parseReactionContent } from "../reactions.ts";
import { metaAction, type MetaAction } from "./meta.ts";
import {
  cacheEnabled,
  CONTACTS_MAX_AGE_MS,
  deleteCache,
  loadActivity,
  loadCache,
  loadContacts,
  loadReadState,
  loadStickers,
  saveActivity,
  saveCache,
  saveContacts,
  saveReadState,
  saveStickers,
  wipeAccountData,
  wipeLocalData,
  type Contacts,
} from "./session.ts";
import { muteEnd, mutedUntil, notificationContent, notifySkipReason, showNotification, type MuteChoice } from "../notify.ts";
import { debugLog } from "../debug.ts";
import { mentionPositions, type Member } from "../mentions.ts";
import { toRoster, type Roster } from "../members.ts";
import { groupNotice } from "../groupEvents.ts";
import { pollIdOf, pollTitleOf, toPins, toPoll, type Pin, type Poll } from "../polls.ts";
import {
  activitySnapshot,
  addMessages,
  applyActivity,
  applyCache,
  cacheSnapshot,
  applyReadState,
  applyReaction,
  asRecalled,
  addStickers,
  clearChat,
  forgetAccount,
  markRecalled,
  removeMessage,
  parseKey,
  personName,
  realName,
  rememberPeople,
  expireTyping,
  markSeen,
  setConnection,
  applyAliases,
  setMarked,
  setPinned,
  pinnedKeys,
  setTyping,
  stopTyping,
  TYPING_MS,
  threadKey,
  upsertThreads,
  stickerId,
  type ChatMessage,
  type State,
  type StickerInfo,
  type Store,
} from "../store.ts";

const ATTACHMENT_TIMEOUT_MS = 90_000;
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
const MAX_FORWARD_FILE_BYTES = 100 * 1024 * 1024;
const CACHE_SAVE_MS = 15_000;
const HISTORY_PAGE = 50;
const MAX_HISTORY_PAGES = 30;
const REACTION_FALLBACK_MS = 3000;
const SYNC_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type Kind = "user" | "group";
export type SyncCursors = { messages: Partial<Record<Kind, string>>; reactions: Partial<Record<Kind, string>>; at?: number; owner?: string };

export function readSyncCursors(cache: unknown): SyncCursors {
  const sync = cache && typeof cache === "object" ? (cache as { sync?: unknown }).sync : undefined;
  const ids = (value: unknown): Partial<Record<Kind, string>> => {
    const out: Partial<Record<Kind, string>> = {};
    if (!value || typeof value !== "object") return out;
    for (const kind of ["user", "group"] as const) {
      const id = (value as Record<string, unknown>)[kind];
      if (typeof id === "string" && /^\d+$/.test(id)) out[kind] = id;
    }
    return out;
  };
  const raw = sync && typeof sync === "object" ? (sync as Record<string, unknown>) : {};
  const at = typeof raw.at === "number" && Number.isFinite(raw.at) ? raw.at : undefined;
  const owner = typeof raw.owner === "string" && raw.owner ? raw.owner : undefined;
  return { messages: ids(raw.messages), reactions: ids(raw.reactions), ...(at === undefined ? {} : { at }), ...(owner === undefined ? {} : { owner }) };
}

function laterId(a: string | undefined, b: string | null): string | undefined {
  if (!b) return a;
  return !a || isOlderId(a, b) ? b : a;
}

export type StickerChoice = { id: number; cateId: number; type: number; url: string; pack: string };
export type GifChoice = { id: string; url: string; previewUrl: string };

const MAX_GIF_BYTES = 20 * 1024 * 1024;

export function gifChoices(list: unknown): GifChoice[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const choices: GifChoice[] = [];
  for (const g of list) {
    const id = String(g?.id ?? "");
    const url = g?.normal?.url || g?.original?.url || g?.hd?.url;
    if (!id || typeof url !== "string" || !/^https:\/\//.test(url) || seen.has(id)) continue;
    seen.add(id);
    const preview = g?.preview?.url;
    choices.push({ id, url, previewUrl: typeof preview === "string" && /^https:\/\//.test(preview) ? preview : url });
  }
  return choices;
}

export function isOlderId(a: string, b: string): boolean {
  return /^\d+$/.test(a) && /^\d+$/.test(b) && BigInt(a) < BigInt(b);
}

export function newestId(ids: string[]): string | null {
  let best: bigint | null = null;
  for (const id of ids) {
    if (!/^\d+$/.test(id)) continue;
    const value = BigInt(id);
    if (best === null || value > best) best = value;
  }
  return best === null ? null : String(best);
}

export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(T.timedOut(Math.round(ms / 1000)))), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function closeReason(code: number, reason: string, closedByUs: boolean): string {
  if (code === CloseReason.DuplicateConnection || code === CloseReason.KickConnection) {
    return T.zaloWebElsewhere;
  }
  if (code === CloseReason.ManualClosure && !closedByUs) {
    return T.zaloClosedElsewhere;
  }
  return T.closed(code, reason);
}

const RETRY_DELAYS_MS = [2000, 5000, 10_000, 30_000, 60_000];
const STABLE_MS = 60_000;
const QUICK_CLOSE_MS = 10_000;
const QUICK_RETRIES = 2;
const WAKE_CHECK_MS = 5000;
const WAKE_GAP_MS = 30_000;

export function shouldReconnect(code: number, closedByUs: boolean): boolean {
  if (closedByUs) return false;
  return code !== CloseReason.DuplicateConnection && code !== CloseReason.KickConnection && code !== CloseReason.ManualClosure;
}

export function retryDelay(attempt: number): number {
  return RETRY_DELAYS_MS[Math.min(Math.max(0, attempt), RETRY_DELAYS_MS.length - 1)]!;
}

function storedOwner(): string | undefined {
  return loadContacts()?.owner ?? readSyncCursors(loadCache()).owner;
}

export class ZaloClient {
  private resolving = new Set<string>();
  private historyLoaded = new Set<string>();
  private muted = new Map<string, number>();
  private lastNotified = new Map<string, number>();
  private lookedUp = new Set<string>();
  private rosters = new Map<string, Promise<Roster>>();
  private cursors = new Map<string, { lastMsgId: string; isOld: number; hasMore: boolean; limited?: boolean }>();
  private loadingOlder = new Set<string>();
  private selfId = "";
  private deleted = new Set<string>();
  private recalledIds = new Set<string>();
  private stopping = false;
  private historyPending = new Set<ThreadType>();
  private pages = new Map<string, { count: number; last: string }>();
  private reactionTimer: NodeJS.Timeout | null = null;
  private typingTimer: NodeJS.Timeout | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private wakeTimer: NodeJS.Timeout | null = null;
  private retryAttempt = 0;
  private connectedAt = 0;
  private restarting = false;
  private autoConnect = false;
  private quickRetries = 0;
  private lastTick = Date.now();
  private savedActivity = "";
  private savedRead = "";
  private cacheOn = cacheEnabled();
  private loggedOut = false;
  private cacheTimer: NodeJS.Timeout | null = null;
  private cachedFrom: Pick<State, "messages" | "reactions" | "people"> | null = null;
  private saveTimer: NodeJS.Timeout | null = null;
  private unsubscribe: (() => void) | null = null;
  private preloaded = false;
  private sync: SyncCursors = { messages: {}, reactions: {} };
  private syncedAt = 0;
  private resume = false;
  private reactionsPending = new Set<Kind>();
  private stickerQueue = new Set<string>();
  private stickersAsked = new Set<string>();
  private stickerTimer: NodeJS.Timeout | null = null;
  private packNames = new Map<number, string>();
  private namesLoaded = false;
  private api: API;
  private resolveApi!: (api: API) => void;
  private rejectApi!: (error: unknown) => void;
  private apiReady = new Promise<API>((resolve, reject) => {
    this.resolveApi = resolve;
    this.rejectApi = reject;
  });

  constructor(
    api: API | null,
    private store: Store,
  ) {
    this.apiReady.catch(() => {});
    this.api = api ?? this.waitingApi();
    if (api) this.resolveApi(api);
  }

  private waitingApi(): API {
    return new Proxy({} as API, {
      get: (_, prop) => {
        if (prop === "listener" || typeof prop !== "string") return undefined;
        return (...args: unknown[]) => this.apiReady.then((api) => (api as unknown as Record<string, (...a: unknown[]) => unknown>)[prop]!(...args));
      },
    });
  }

  attach(api: API): void {
    this.api = api;
    this.resolveApi(api);
  }

  detach(error: unknown): void {
    this.rejectApi(error);
  }

  preload(): void {
    if (this.preloaded) return;
    this.preloaded = true;
    const activity = loadActivity();
    this.savedActivity = JSON.stringify(activity);
    this.store.update((s) => setConnection(applyActivity(s, activity), { state: "connecting" }));
    const contacts = loadContacts();
    if (contacts) this.applyContacts(contacts);
    if (this.cacheOn) {
      const cache = loadCache();
      this.store.update((s) => applyCache(s, cache));
      this.sync = readSyncCursors(cache);
      this.syncedAt = this.sync.at ?? 0;
    }
    const read = loadReadState() ?? { since: Date.now(), chats: {} };
    this.store.update((s) => applyReadState(addStickers(s, loadStickers()), read));
    this.queueStickers(Object.values(this.store.getState().messages).flat());
  }

  private queueStickers(messages: ChatMessage[]): void {
    const known = this.store.getState().stickers;
    for (const m of messages) {
      const id = stickerId(m);
      if (id && !known[id] && !this.stickersAsked.has(id)) this.stickerQueue.add(id);
    }
    if (this.stickerQueue.size === 0 || this.stickerTimer) return;
    this.stickerTimer = setTimeout(() => {
      this.stickerTimer = null;
      void this.lookUpStickers();
    }, 500);
  }

  private async lookUpStickers(): Promise<void> {
    const ids = [...this.stickerQueue];
    this.stickerQueue.clear();
    for (const id of ids) this.stickersAsked.add(id);
    const found: Record<string, StickerInfo> = {};
    const packOf: Record<string, number> = {};
    for (const batch of chunk(ids, 20)) {
      const details = await this.api.getStickersDetail(batch.map(Number)).catch(() => null);
      for (const d of details ?? []) {
        const url = d?.stickerUrl || d?.stickerWebpUrl;
        if (!d || typeof url !== "string" || !url) continue;
        found[String(d.id)] = { text: "", url };
        if (Number.isInteger(d.cateId) && d.cateId > 0) packOf[String(d.id)] = d.cateId;
      }
    }
    for (const cateId of new Set(Object.values(packOf))) await this.packName(cateId);
    for (const [id, cateId] of Object.entries(packOf)) found[id]!.text = this.packNames.get(cateId) ?? "";
    debugLog(`stickers looked up: ${Object.keys(found).length} of ${ids.length}`);
    if (Object.keys(found).length === 0 || this.loggedOut) return;
    this.store.update((s) => addStickers(s, found));
    try {
      saveStickers(this.store.getState().stickers);
    } catch {}
  }

  private applyContacts(contacts: Contacts): void {
    this.store.update((s) => {
      const withAliases = contacts.aliases ? applyAliases(s, Object.fromEntries(contacts.aliases)) : s;
      const next = upsertThreads(withAliases, [
        ...contacts.friends.map(([id, name]) => ({ id, kind: "user" as const, name })),
        ...contacts.groups.map(([id, name]) => ({ id, kind: "group" as const, name })),
      ]);
      return contacts.selfName ? { ...next, selfName: cleanText(contacts.selfName) } : next;
    });
  }

  private toChatMessage(m: Message): ChatMessage {
    const kind = m.type === ThreadType.Group ? "group" : "user";
    const mentions = m.type === ThreadType.Group ? (m.data.mentions ?? []) : [];
    return {
      id: String(m.data.msgId),
      cliMsgId: m.data.cliMsgId ? String(m.data.cliMsgId) : undefined,
      senderId: String(m.data.uidFrom),
      threadKey: threadKey(kind, m.threadId),
      senderName: m.isSelf ? "me" : m.data.dName || m.data.uidFrom,
      isSelf: m.isSelf,
      ts: Number(m.data.ts) || Date.now(),
      text: messageText(m.data),
      mentionsMe: mentions.some((x) => x.uid === this.selfId || x.uid === "-1" || x.type === 1),
      url: attachmentUrl(m.data.content),
      quote: this.quoteOf(m),
      source: {
        content: m.data.content,
        msgType: m.data.msgType,
        propertyExt: m.data.propertyExt,
        uidFrom: m.isSelf ? this.selfId || String(m.data.uidFrom) : String(m.data.uidFrom),
        msgId: String(m.data.msgId),
        cliMsgId: String(m.data.cliMsgId ?? ""),
        ts: String(m.data.ts),
        ttl: Number(m.data.ttl) || 0,
      },
    };
  }

  private quoteOf(m: Message): ChatMessage["quote"] {
    const q = m.data.quote;
    if (!q) return undefined;
    const owner = String(q.ownerId ?? "");
    const state = this.store.getState();
    const from = owner && owner === this.selfId ? "me" : q.fromD || (owner && personName(state, owner)) || T.someone;
    const text = typeof q.msg === "string" && q.msg.trim() ? q.msg : q.attach ? "[attachment]" : "[message]";
    const id = (v: unknown) => (typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v)) ? String(v) : undefined);
    const msgId = id(q.globalMsgId);
    const cliMsgId = id(q.cliMsgId);
    return { from, text, ...(msgId && msgId !== "0" ? { msgId } : {}), ...(cliMsgId && cliMsgId !== "0" ? { cliMsgId } : {}) };
  }

  async init(): Promise<void> {
    const selfId = this.api.getOwnId();
    this.selfId = selfId;
    const owner = storedOwner();
    if (owner && owner !== selfId) this.forgetOtherAccount();
    this.store.update((s) => ({ ...s, selfId }));
    this.preload();
    this.unsubscribe = this.store.subscribe(() => this.scheduleSave());
    this.attachListener();
    this.connect();
    const saved = loadContacts();
    if (!saved || Date.now() - saved.savedAt >= CONTACTS_MAX_AGE_MS) await this.refreshContacts(selfId);
    else if (!saved.aliases) await this.addAliases(saved);
    this.namesLoaded = true;
    for (const t of Object.values(this.store.getState().threads)) if (t.placeholder) void this.resolveName(t.key);
  }

  private forgetOtherAccount(): void {
    debugLog("local data belongs to another account; clearing it");
    wipeAccountData();
    this.sync = { messages: {}, reactions: {} };
    this.syncedAt = 0;
    this.savedActivity = "";
    this.savedRead = "";
    this.cachedFrom = null;
    this.preloaded = false;
    this.store.update((s) => forgetAccount(s));
  }

  private rememberGroupName(groupId: string, name: string): void {
    const saved = loadContacts();
    if (!saved || this.loggedOut) return;
    const groups = saved.groups.some(([id]) => id === groupId)
      ? saved.groups.map(([id, old]): [string, string] => [id, id === groupId ? name : old])
      : [...saved.groups, [groupId, name] as [string, string]];
    try {
      saveContacts({ ...saved, groups });
    } catch {}
  }

  private async refreshContacts(selfId: string): Promise<void> {
    const [account, friends, groups] = await Promise.all([
      this.api.fetchAccountInfo().catch(() => null),
      this.api.getAllFriends().catch(() => null),
      this.api.getAllGroups().catch(() => null),
    ]);
    const selfName = cleanText(account?.profile.displayName || account?.profile.zaloName || selfId);
    const friendPairs: [string, string][] = (friends ?? []).map((f) => [f.userId, f.displayName || f.zaloName || f.userId]);
    const groupPairs = await this.loadGroups(Object.keys(groups?.gridVerMap ?? {}));
    const aliases = await this.loadAliases();
    const contacts: Contacts = { savedAt: Date.now(), owner: selfId, selfName, friends: friendPairs, groups: groupPairs.pairs, ...(aliases ? { aliases } : {}) };
    this.applyContacts(contacts);
    if (account && friends && groups && groupPairs.complete && !this.loggedOut) {
      try {
        saveContacts(contacts);
      } catch {}
    }
  }

  private async addAliases(saved: Contacts): Promise<void> {
    const aliases = await this.loadAliases();
    if (!aliases) return;
    const contacts = { ...saved, aliases };
    this.applyContacts(contacts);
    if (this.loggedOut) return;
    try {
      saveContacts(contacts);
    } catch {}
  }

  private async loadAliases(): Promise<[string, string][] | null> {
    const pairs: [string, string][] = [];
    const count = 100;
    try {
      for (let page = 1; page <= 50; page++) {
        const r = await withTimeout(this.api.getAliasList(count, page), REQUEST_TIMEOUT_MS);
        const items = r?.items ?? [];
        for (const item of items) if (item?.userId && item.alias) pairs.push([String(item.userId), String(item.alias)]);
        if (items.length < count) break;
      }
      return pairs;
    } catch {
      return pairs.length ? pairs : null;
    }
  }

  private async loadGroups(ids: string[]): Promise<{ pairs: [string, string][]; complete: boolean }> {
    const pairs: [string, string][] = [];
    let complete = true;
    for (const batch of chunk(ids, 50)) {
      const info = await this.api.getGroupInfo(batch).catch(() => null);
      if (!info) {
        complete = false;
        continue;
      }
      for (const id of batch) pairs.push([id, info.gridInfoMap[id]?.name || id]);
    }
    return { pairs, complete };
  }

  setCacheEnabled(enabled: boolean): void {
    this.cacheOn = enabled;
    if (enabled) {
      this.cachedFrom = null;
      this.saveCacheNow();
    } else {
      if (this.cacheTimer) clearTimeout(this.cacheTimer);
      this.cacheTimer = null;
      deleteCache();
    }
  }

  private saveCacheNow(): void {
    if (!this.cacheOn) return;
    const { messages, reactions, people } = this.store.getState();
    const from = this.cachedFrom;
    if (from && from.messages === messages && from.reactions === reactions && from.people === people) return;
    try {
      const at = this.store.getState().connection.state === "connected" ? Date.now() : this.syncedAt;
      const owner = this.selfId || this.sync.owner;
      saveCache({ ...cacheSnapshot(this.store.getState()), sync: { ...this.sync, at, ...(owner ? { owner } : {}) } });
      this.cachedFrom = { messages, reactions, people };
    } catch {}
  }

  private scheduleSave(): void {
    if (this.cacheOn && !this.cacheTimer) {
      this.cacheTimer = setTimeout(() => {
        this.cacheTimer = null;
        this.saveCacheNow();
      }, CACHE_SAVE_MS);
    }
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 2000);
  }

  private saveNow(): void {
    const state = this.store.getState();
    const json = JSON.stringify(activitySnapshot(state));
    if (json !== this.savedActivity) {
      try {
        saveActivity(JSON.parse(json));
        this.savedActivity = json;
      } catch {}
    }
    const read = JSON.stringify(state.read);
    if (read !== this.savedRead && Number.isFinite(state.read.since)) {
      try {
        saveReadState(state.read);
        this.savedRead = read;
      } catch {}
    }
  }

  private async loadMuted(): Promise<void> {
    try {
      const r = await this.api.getMute();
      const next = new Map<string, number>();
      for (const e of r.chatEntries ?? []) next.set(threadKey("user", String(e.id)), mutedUntil(e));
      for (const e of r.groupChatEntries ?? []) next.set(threadKey("group", String(e.id)), mutedUntil(e));
      this.muted = next;
      const muted = Object.fromEntries(next);
      this.store.update((s) => ({ ...s, muted }));
    } catch {}
  }

  private async loadRequests(): Promise<void> {
    try {
      const requests = requestsFromRecommendations(await this.api.getFriendRecommendations());
      this.store.update((s) => ({ ...s, requests }));
    } catch {}
  }

  private onFriendEvent(e: { type: number; data: unknown; isSelf: boolean }): void {
    if (e.type === FriendEventType.REQUEST && !e.isSelf) {
      const d = e.data as { fromUid?: string; message?: string };
      const uid = String(d.fromUid ?? "");
      if (!uid) return;
      const add = (name: string) => this.store.update((s) => ({ ...s, requests: addRequest(s.requests, { uid, name, message: d.message ?? "", ts: Date.now() }) }));
      const known = personName(this.store.getState(), uid);
      if (known) return add(known);
      void this.lookupPeople([uid]).finally(() => add(personName(this.store.getState(), uid) ?? ""));
      return;
    }
    if (e.type === FriendEventType.UNDO_REQUEST || e.type === FriendEventType.REJECT_REQUEST) {
      const d = e.data as { fromUid?: string; toUid?: string };
      for (const uid of [d.fromUid, d.toUid]) if (uid && uid !== this.selfId) this.store.update((s) => ({ ...s, requests: removeRequest(s.requests, String(uid)) }));
      return;
    }
    if (e.type === FriendEventType.ADD && typeof e.data === "string") this.becameFriends(e.data);
  }

  private becameFriends(uid: string, name?: string): void {
    const key = threadKey("user", uid);
    const known = realName(this.store.getState(), uid) || name;
    this.store.update((s) => {
      const next = { ...s, requests: removeRequest(s.requests, uid) };
      if (next.threads[key] && !next.threads[key]!.placeholder) return next;
      return upsertThreads(next, [{ id: uid, kind: "user", name: known || uid, placeholder: !known }]);
    });
    if (!known) void this.resolveName(key);
  }

  async acceptRequest(uid: string): Promise<void> {
    const request = this.store.getState().requests.find((r) => r.uid === uid);
    await withTimeout(this.api.acceptFriendRequest(uid), REQUEST_TIMEOUT_MS);
    this.becameFriends(uid, request?.name || undefined);
  }

  async declineRequest(uid: string): Promise<void> {
    await withTimeout(this.api.rejectFriendRequest(uid), REQUEST_TIMEOUT_MS);
    this.store.update((s) => ({ ...s, requests: removeRequest(s.requests, uid) }));
  }

  async sendFriendRequest(key: string, greeting: string): Promise<void> {
    const { kind, id } = parseKey(key);
    if (kind !== "user") throw new Error(T.addOnlyPeople);
    await withTimeout(this.api.sendFriendRequest(greeting, id), REQUEST_TIMEOUT_MS);
  }

  private async loadPins(): Promise<void> {
    try {
      const r = await this.api.getPinConversations();
      const pinned = pinnedKeys(r?.conversations);
      this.store.update((s) => ({ ...s, pinned }));
    } catch {}
  }

  async setPinned(key: string, on: boolean): Promise<void> {
    const { kind, id } = parseKey(key);
    const type = kind === "group" ? ThreadType.Group : ThreadType.User;
    const before = this.store.getState().pinned;
    this.store.update((s) => setPinned(s, key, on));
    try {
      await withTimeout(this.api.setPinnedConversations(on, id, type), REQUEST_TIMEOUT_MS);
    } catch (e) {
      this.store.update((s) => ({ ...s, pinned: before }));
      throw e;
    }
  }

  private async loadUnreadMarks(): Promise<void> {
    try {
      const r = await this.api.getUnreadMark();
      const marked: Record<string, true> = {};
      for (const e of r?.data?.convsUser ?? []) marked[threadKey("user", String(e.id))] = true;
      for (const e of r?.data?.convsGroup ?? []) marked[threadKey("group", String(e.id))] = true;
      this.store.update((s) => ({ ...s, marked }));
    } catch {}
  }

  async setUnreadMark(key: string, on: boolean): Promise<void> {
    const { kind, id } = parseKey(key);
    const type = kind === "group" ? ThreadType.Group : ThreadType.User;
    const was = !!this.store.getState().marked[key];
    this.store.update((s) => setMarked(s, [key], on));
    try {
      await withTimeout(on ? this.api.addUnreadMark(id, type) : this.api.removeUnreadMark(id, type), REQUEST_TIMEOUT_MS);
    } catch (e) {
      this.store.update((s) => setMarked(s, [key], was));
      throw e;
    }
  }

  async setMuted(key: string, choice: MuteChoice): Promise<void> {
    const { kind, id } = parseKey(key);
    const type = kind === "group" ? ThreadType.Group : ThreadType.User;
    const params =
      choice === "off"
        ? { action: MuteAction.UNMUTE }
        : { action: MuteAction.MUTE, duration: choice === "1h" ? MuteDuration.ONE_HOUR : choice === "4h" ? MuteDuration.FOUR_HOURS : choice === "8am" ? MuteDuration.UNTIL_8AM : MuteDuration.FOREVER };
    await withTimeout(this.api.setMute(params, id, type), REQUEST_TIMEOUT_MS);
    const until = muteEnd(choice);
    if (until) this.muted.set(key, until);
    else this.muted.delete(key);
    const muted = Object.fromEntries(this.muted);
    this.store.update((s) => ({ ...s, muted }));
  }

  private notify(messages: ChatMessage[]): void {
    const state = this.store.getState();
    const now = Date.now();
    for (const m of messages) {
      const kind = state.threads[m.threadKey]?.kind ?? "unknown";
      const skip =
        notifySkipReason(m, state, this.muted, now) ??
        (!m.mentionsMe && now - (this.lastNotified.get(m.threadKey) ?? 0) < 5000 ? "throttled" : null);
      debugLog(`notify ${kind} ${skip ? `skipped: ${skip}` : "shown"} (terminal ${state.terminalFocused ? "focused" : "unfocused"})`);
      if (skip) continue;
      this.lastNotified.set(m.threadKey, now);
      const { title, body } = notificationContent(m, state);
      showNotification(title, body, m.threadKey);
    }
  }

  private attachListener(): void {
    const { listener } = this.api;
    listener.on("connected", () => {
      this.connectedAt = Date.now();
      this.store.update((s) => setConnection(s, { state: "connected" }));
      void this.loadMuted();
      void this.loadUnreadMarks();
      void this.loadPins();
      void this.loadRequests();
      this.historyPending = new Set([ThreadType.User, ThreadType.Group]);
      this.reactionsPending = new Set(["user", "group"]);
      this.historyLoaded.clear();
      this.pages.clear();
      this.resume = this.syncedAt > 0 && Date.now() - this.syncedAt < SYNC_MAX_AGE_MS;
      const fromUser = this.resume ? this.sync.messages.user : undefined;
      const fromGroup = this.resume ? this.sync.messages.group : undefined;
      debugLog(`history from: user ${fromUser ? "last sync" : "start"}, group ${fromGroup ? "last sync" : "start"}`);
      listener.requestOldMessages(ThreadType.User, fromUser);
      listener.requestOldMessages(ThreadType.Group, fromGroup);
      if (this.reactionTimer) clearTimeout(this.reactionTimer);
      this.reactionTimer = setTimeout(() => this.requestReactions(), REACTION_FALLBACK_MS);
    });
    listener.on("disconnected", (code, reason) => {
      if (this.store.getState().connection.state === "connected") this.syncedAt = Date.now();
      this.store.update((s) => setConnection(s, { state: "connecting", reason: closeReason(code, reason, this.stopping) }));
    });
    listener.on("closed", (code, reason) => {
      if (this.store.getState().connection.state === "connected") this.syncedAt = Date.now();
      if (this.restarting && !this.stopping) {
        this.restarting = false;
        return this.connect(true);
      }
      const why = closeReason(code, reason, this.stopping);
      const lived = this.connectedAt ? Date.now() - this.connectedAt : 0;
      if (lived >= STABLE_MS) {
        this.retryAttempt = 0;
        this.quickRetries = 0;
      }
      this.connectedAt = 0;
      const settling = !this.stopping && this.autoConnect && lived < QUICK_CLOSE_MS && this.quickRetries < QUICK_RETRIES;
      if (settling && !shouldReconnect(code, false)) this.quickRetries++;
      else if (!shouldReconnect(code, this.stopping)) {
        this.store.update((s) => setConnection(s, { state: "closed", reason: why }));
        return;
      }
      const delay = retryDelay(this.retryAttempt++);
      debugLog(`connection closed (${code}); retrying in ${delay / 1000}s`);
      this.clearRetry();
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        this.connect(true);
      }, delay);
      this.store.update((s) => setConnection(s, { state: "closed", reason: why, retryAt: Date.now() + delay }));
    });
    listener.on("error", () => {});
    listener.on("friend_event", (e) => this.onFriendEvent(e as { type: number; data: unknown; isSelf: boolean }));
    listener.on("message", (m) => {
      this.ingest([m], true);
      const type = m.type === ThreadType.Group ? ThreadType.Group : ThreadType.User;
      if (!this.historyPending.has(type)) {
        const kind: Kind = type === ThreadType.Group ? "group" : "user";
        this.sync.messages[kind] = laterId(this.sync.messages[kind], String(m.data.msgId));
      }
    });
    listener.on("old_messages", (ms, type) => {
      debugLog(`history ${type === ThreadType.Group ? "group" : "user"}: ${ms.length} messages in ${new Set(ms.map((m) => m.threadId)).size} chats`);
      this.ingest(ms, false);
      const kind: Kind = type === ThreadType.Group ? "group" : "user";
      this.sync.messages[kind] = laterId(this.sync.messages[kind], newestId(ms.map((m) => String(m.data.msgId))));
      const next = this.nextPage(`messages:${type}`, ms);
      if (next) {
        if (this.reactionTimer) this.reactionTimer.refresh();
        return listener.requestOldMessages(type, next);
      }
      this.historyPending.delete(type);
      if (this.historyPending.size === 0) this.requestReactions();
    });
    listener.on("reaction", (r) => {
      this.ingestReactions([r]);
      const kind: Kind = r.isGroup ? "group" : "user";
      if (!this.reactionsPending.has(kind)) this.sync.reactions[kind] = laterId(this.sync.reactions[kind], String(r.data.msgId));
    });
    listener.on("old_reactions", (rs, isGroup) => {
      debugLog(`reactions ${isGroup ? "group" : "user"}: ${rs.length}`);
      this.ingestReactions(rs);
      const kind: Kind = isGroup ? "group" : "user";
      this.sync.reactions[kind] = laterId(this.sync.reactions[kind], newestId(rs.map((r) => String(r.data.msgId))));
      const next = this.nextPage(`reactions:${isGroup}`, rs);
      if (next) return listener.requestOldReactions(isGroup ? ThreadType.Group : ThreadType.User, next);
      this.reactionsPending.delete(kind);
    });
    listener.on("typing", (t) => {
      const uid = String(t.data.uid);
      if (!uid || uid === this.selfId) return;
      const key = threadKey(t.type === ThreadType.Group ? "group" : "user", String(t.threadId));
      this.store.update((s) => setTyping(s, key, uid, Date.now() + TYPING_MS));
      this.scheduleTypingExpiry();
    });
    listener.on("seen_messages", (seen) => {
      this.store.update((s) => {
        let next = s;
        for (const e of seen) {
          if (e.type === ThreadType.Group) {
            next = markSeen(next, threadKey("group", String(e.threadId)), [String(e.data.msgId)], e.data.seenUids.map(String));
            continue;
          }
          const ids = [String(e.data.msgId), String(e.data.realMsgId ?? "")];
          const own = threadKey("user", String(e.threadId));
          const key = next.messages[own]?.some((m) => ids.includes(m.id) || (!!m.cliMsgId && ids.includes(m.cliMsgId)))
            ? own
            : Object.keys(next.messages).find((k) => k.startsWith("user:") && next.messages[k]!.some((m) => m.isSelf && (ids.includes(m.id) || (!!m.cliMsgId && ids.includes(m.cliMsgId)))));
          if (key) next = markSeen(next, key, ids, [key.slice(5)]);
        }
        return next;
      });
    });
    listener.on("group_event", (e) => {
      const state = this.store.getState();
      const key = threadKey("group", String(e.threadId));
      const notice = groupNotice(
        { type: String(e.type), threadId: String(e.threadId), data: e.data as unknown as Record<string, unknown> },
        { selfId: this.selfId, nameOf: (uid) => personName(state, uid) },
        state.threads[key]?.name,
      );
      if (["join", "leave", "remove_member", "block_member", "add_admin", "remove_admin"].includes(String(e.type))) this.rosters.delete(key);
      debugLog(`group event ${e.type}: ${notice ? "shown" : "ignored"}`);
      if (!notice) return;
      const named: Record<string, string> = {};
      const updated = (e.data as { updateMembers?: unknown }).updateMembers;
      for (const m of Array.isArray(updated) ? updated : []) {
        if (m && typeof m === "object" && (m as { id?: unknown }).id && (m as { dName?: unknown }).dName) named[String((m as { id: unknown }).id)] = String((m as { dName: unknown }).dName);
      }
      const groupName = notice.rename ?? (notice.joinedSelf ? String((e.data as { groupName?: unknown }).groupName ?? "") : "");
      if (groupName) this.rememberGroupName(notice.groupId, groupName);
      this.store.update((s) => {
        let next = rememberPeople(s, named);
        if (groupName) next = upsertThreads(next, [{ id: notice.groupId, kind: "group", name: groupName }]);
        return addMessages(next, [{ id: notice.id, threadKey: key, senderName: "", isSelf: false, ts: notice.ts, text: notice.text, system: true }]);
      });
    });
    listener.on("undo", (u: Undo) => {
      const key = threadKey(u.isGroup ? "group" : "user", u.threadId);
      this.recalledIds.add(String(u.data.content.globalMsgId));
      this.store.update((s) => markRecalled(s, key, String(u.data.content.globalMsgId)));
    });
  }

  private scheduleTypingExpiry(): void {
    if (this.typingTimer) return;
    this.typingTimer = setTimeout(() => {
      this.typingTimer = null;
      this.store.update((s) => expireTyping(s, Date.now()));
      if (Object.keys(this.store.getState().typing).length) this.scheduleTypingExpiry();
    }, 1000);
  }

  private nextPage(stream: string, items: { data: { msgId: string } }[]): string | null {
    const page = this.pages.get(stream) ?? { count: 0, last: "" };
    page.count++;
    this.pages.set(stream, page);
    if (items.length < HISTORY_PAGE || page.count >= MAX_HISTORY_PAGES) return null;
    const newest = newestId(items.map((x) => String(x.data.msgId)));
    if (!newest || newest === page.last) return null;
    page.last = newest;
    return newest;
  }

  private requestReactions(): void {
    if (!this.reactionTimer) return;
    clearTimeout(this.reactionTimer);
    this.reactionTimer = null;
    this.reactionsPending = new Set(["user", "group"]);
    this.api.listener.requestOldReactions(ThreadType.User, this.resume ? this.sync.reactions.user : undefined);
    this.api.listener.requestOldReactions(ThreadType.Group, this.resume ? this.sync.reactions.group : undefined);
  }

  private ingestReactions(reactions: Reaction[]): void {
    this.store.update((s) => {
      let next = s;
      for (const r of reactions) {
        const key = threadKey(r.isGroup ? "group" : "user", r.threadId);
        const { msgIds, icon } = parseReactionContent(r.data.content);
        next = applyReaction(next, key, msgIds, r.data.uidFrom, icon, Number(r.data.ts) || Date.now());
      }
      return next;
    });
  }

  private ingest(messages: Message[], live: boolean): void {
    const regular: Message[] = [];
    const actions: { key: string; action: MetaAction }[] = [];
    for (const m of messages) {
      const action = metaAction(m.data.msgType, m.data.content);
      if (!action) {
        regular.push(m);
        continue;
      }
      for (const id of action.ids) (action.kind === "recall" ? this.recalledIds : this.deleted).add(id);
      actions.push({ key: threadKey(m.type === ThreadType.Group ? "group" : "user", m.threadId), action });
    }
    const converted = regular
      .map((m) => this.toChatMessage(m))
      .filter((m) => !this.deleted.has(m.id))
      .map((m) => (this.recalledIds.has(m.id) ? asRecalled(m) : m));
    const dropped = regular.length - converted.length;
    if (actions.length || dropped) {
      const ids = actions.reduce((n, a) => n + a.action.ids.length, 0);
      debugLog(`markers: ${actions.filter((a) => a.action.kind === "recall").length} recall, ${actions.filter((a) => a.action.kind === "delete").length} delete (${ids} ids); ${dropped} messages dropped as deleted`);
    }
    const before = this.store.getState().messages;
    const fresh = converted.filter((m) => !before[m.threadKey]?.some((x) => x.id === m.id));
    const senders: Record<string, string> = {};
    for (const m of regular) if (!m.isSelf && m.data.dName) senders[String(m.data.uidFrom)] = m.data.dName;
    this.store.update((s) => {
      let next = rememberPeople(addMessages(s, converted), senders);
      const unnamed = Object.entries(senders)
        .filter(([uid]) => next.threads[threadKey("user", uid)]?.placeholder)
        .map(([uid, name]) => ({ id: uid, kind: "user" as const, name }));
      if (unnamed.length) next = upsertThreads(next, unnamed);
      for (const { key, action } of actions) {
        for (const id of action.ids) next = action.kind === "recall" ? markRecalled(next, key, id) : removeMessage(next, key, id);
      }
      return next;
    });
    this.queueStickers(converted);
    if (live) {
      this.store.update((s) => fresh.reduce((next, m) => (m.senderId ? stopTyping(next, m.threadKey, m.senderId) : next), s));
      this.notify(fresh);
    }
    for (const key of new Set(converted.map((m) => m.threadKey))) {
      if (this.namesLoaded && this.store.getState().threads[key]?.placeholder) void this.resolveName(key);
    }
  }

  private async resolveName(key: string): Promise<void> {
    if (this.resolving.has(key)) return;
    this.resolving.add(key);
    const { kind, id } = parseKey(key);
    try {
      let name: string | undefined;
      if (kind === "group") {
        name = (await this.api.getGroupInfo(id)).gridInfoMap[id]?.name;
      } else {
        const p = (await this.api.getUserInfo(id)).changed_profiles[id];
        name = p?.displayName || p?.zaloName;
      }
      if (name) this.store.update((s) => upsertThreads(s, [{ id, kind, name }]));
    } catch {}
  }

  async lookupPeople(uids: string[]): Promise<void> {
    const state = this.store.getState();
    const missing = [...new Set(uids)].filter(
      (uid) => /^\d+$/.test(uid) && uid !== state.selfId && !realName(state, uid) && !this.lookedUp.has(uid),
    );
    if (missing.length === 0) return;
    for (const uid of missing) this.lookedUp.add(uid);
    try {
      const { changed_profiles } = await this.api.getUserInfo(missing);
      const names: Record<string, string> = {};
      for (const [key, p] of Object.entries(changed_profiles ?? {})) {
        const name = p?.displayName || p?.zaloName;
        if (name) names[key.split("_")[0]!] = name;
      }
      this.store.update((s) => rememberPeople(s, names));
    } catch {}
  }

  private clearRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private watchForWake(): void {
    if (this.wakeTimer) return;
    this.lastTick = Date.now();
    this.wakeTimer = setInterval(() => {
      const now = Date.now();
      const gap = now - this.lastTick;
      this.lastTick = now;
      if (gap >= WAKE_GAP_MS && !this.stopping) this.woke(gap);
    }, WAKE_CHECK_MS);
    this.wakeTimer.unref?.();
  }

  private woke(gap: number): void {
    debugLog(`resumed after ${Math.round(gap / 1000)}s`);
    const state = this.store.getState().connection.state;
    if (state === "connected") {
      const ws = (this.api.listener as unknown as { ws?: { terminate?: () => void } | null }).ws;
      this.restarting = true;
      if (ws?.terminate) ws.terminate();
      else this.api.listener.stop();
      return;
    }
    if (this.retryTimer) {
      this.clearRetry();
      this.connect(true);
    }
  }

  connect(auto = false): void {
    this.stopping = false;
    this.autoConnect = auto;
    if (!auto) this.quickRetries = 0;
    this.clearRetry();
    this.watchForWake();
    this.store.update((s) => setConnection(s, { state: "connecting" }));
    try {
      this.api.listener.start({ retryOnClose: false });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.store.update((s) => setConnection(s, { state: "closed", reason }));
    }
  }

  async loadHistory(key: string): Promise<void> {
    const { kind, id } = parseKey(key);
    if (kind !== "group" || this.historyLoaded.has(key)) return;
    this.historyLoaded.add(key);
    try {
      const page = await this.api.getCloudMessage(id);
      debugLog(`group history fetched: ${page.groupMsgs.length} messages (had ${this.store.getState().messages[key]?.length ?? 0})`);
      if (!this.cursors.has(key)) this.cursors.set(key, { lastMsgId: page.lastMsgId, isOld: page.isOld, hasMore: !!page.hasMore });
      this.ingest(page.groupMsgs, false);
    } catch (e) {
      debugLog(`group history failed: ${e instanceof Error ? e.message : String(e)}`);
      this.historyLoaded.delete(key);
    }
  }

  async loadOlder(key: string): Promise<"loaded" | "end" | "limit" | "unavailable" | "busy"> {
    const { kind, id } = parseKey(key);
    if (kind !== "group") return "unavailable";
    if (this.loadingOlder.has(key)) return "busy";
    this.loadingOlder.add(key);
    try {
      if (!this.cursors.has(key)) {
        this.historyLoaded.delete(key);
        await this.loadHistory(key);
      }
      let cursor = this.cursors.get(key);
      if (!cursor) return "unavailable";
      const oldestHeld = this.store.getState().messages[key]?.[0]?.id;
      if (oldestHeld && isOlderId(cursor.lastMsgId, oldestHeld)) {
        cursor = { lastMsgId: oldestHeld, isOld: 0, hasMore: true };
        this.cursors.set(key, cursor);
      }
      if (cursor.limited) return "limit";
      if (!cursor.hasMore || !cursor.lastMsgId) return "end";
      const page = await this.api.getCloudMessage(id, cursor.lastMsgId, { isOld: cursor.isOld });
      debugLog(`older group history: ${page.groupMsgs.length} messages, more: ${page.hasMore}`);
      const limited = page.groupMsgs.length === 0 && !!page.isFiltered;
      const stuck = page.groupMsgs.length === 0 && page.lastMsgId === cursor.lastMsgId;
      this.cursors.set(key, { lastMsgId: page.lastMsgId, isOld: page.isOld, hasMore: !!page.hasMore && !stuck && !limited, limited });
      this.ingest(page.groupMsgs, false);
      return page.groupMsgs.length > 0 ? "loaded" : limited ? "limit" : "end";
    } catch (e) {
      debugLog(`older group history failed: ${e instanceof Error ? e.message : String(e)}`);
      return "unavailable";
    } finally {
      this.loadingOlder.delete(key);
    }
  }

  async fetchImage(url: string, maxBytes = MAX_IMAGE_BYTES, timeoutMs = 20_000, tooBig: string = T.imageTooBig): Promise<Buffer> {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (Number(res.headers.get("content-length") ?? 0) > maxBytes) throw new Error(tooBig);
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > maxBytes) throw new Error(tooBig);
    return data;
  }

  async saveAttachment(message: ChatMessage, stickers: Record<string, StickerInfo> = {}): Promise<string> {
    const plan = forwardPlan(message, stickers);
    if (!plan || (plan.kind !== "photo" && plan.kind !== "file")) throw new Error(T.cantSave);
    const limit = plan.kind === "file" ? MAX_FORWARD_FILE_BYTES : MAX_IMAGE_BYTES;
    const data = await this.fetchImage(plan.url, limit, ATTACHMENT_TIMEOUT_MS, T.forwardTooBig(Math.round(limit / 1024 / 1024)));
    const dir = downloadsDir(process.env, homedir());
    for (let attempt = 0; ; attempt++) {
      const path = join(dir, freeName(dir, saveName(plan, message.ts)));
      try {
        writeFileSync(path, data, { flag: "wx" });
        return path;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST" || attempt > 3) throw e;
      }
    }
  }

  async forward(message: ChatMessage, target: string, stickers: Record<string, StickerInfo> = {}): Promise<void> {
    const plan = forwardPlan(message, stickers);
    if (!plan) throw new Error(T.cantForward);
    if (plan.kind === "text") return this.send(target, plan.text);
    if (plan.kind === "sticker") return this.sendSticker(target, { id: plan.id, cateId: plan.cateId, type: plan.type, url: "", pack: "" });
    const limit = plan.kind === "file" ? MAX_FORWARD_FILE_BYTES : MAX_IMAGE_BYTES;
    const data = await this.fetchImage(plan.url, limit, ATTACHMENT_TIMEOUT_MS, T.forwardTooBig(Math.round(limit / 1024 / 1024)));
    const dir = mkdtempSync(join(tmpdir(), "zalo-tui-fwd-"));
    try {
      const path = join(dir, plan.name);
      writeFileSync(path, data, { mode: 0o600 });
      await this.sendAttachment(target, { paths: [path], caption: "", kind: plan.kind, confirm: false });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  private async packName(cateId: number): Promise<string> {
    if (!this.packNames.has(cateId)) {
      const info = await this.api.getStickerCategoryInfo(cateId).catch(() => null);
      this.packNames.set(cateId, typeof info?.name === "string" ? cleanText(info.name) : "");
    }
    return this.packNames.get(cateId) ?? "";
  }

  async searchStickers(query: string, limit = 24): Promise<StickerChoice[]> {
    const hits = await withTimeout(this.api.searchSticker(query, limit), REQUEST_TIMEOUT_MS);
    const ids = [...new Set(hits.map((h) => h.sticker_id).filter((id) => Number.isInteger(id)))];
    if (ids.length === 0) return [];
    const urls = new Map<number, string>();
    for (const batch of chunk(ids, 20)) {
      const details = await withTimeout(this.api.getStickersDetail(batch), REQUEST_TIMEOUT_MS).catch(() => []);
      for (const d of details) {
        const url = d?.stickerUrl || d?.stickerWebpUrl;
        if (d && typeof url === "string" && url) urls.set(d.id, url);
      }
    }
    const choices: StickerChoice[] = [];
    const seen = new Set<number>();
    for (const h of hits) {
      const url = urls.get(h.sticker_id);
      if (!url || seen.has(h.sticker_id)) continue;
      seen.add(h.sticker_id);
      choices.push({ id: h.sticker_id, cateId: h.cate_id, type: h.type, url, pack: await this.packName(h.cate_id) });
    }
    this.store.update((s) => addStickers(s, Object.fromEntries(choices.map((c) => [String(c.id), { text: c.pack, url: c.url }]))));
    return choices;
  }

  async searchGifs(query: string): Promise<GifChoice[]> {
    const result = await withTimeout(this.api.searchGiphyGif(query, 0, 24), REQUEST_TIMEOUT_MS);
    return gifChoices(result?.data_list);
  }

  async sendGif(key: string, gif: GifChoice): Promise<void> {
    const data = await this.fetchImage(gif.url, MAX_GIF_BYTES, ATTACHMENT_TIMEOUT_MS, T.forwardTooBig(Math.round(MAX_GIF_BYTES / 1024 / 1024)));
    if (data.subarray(0, 4).toString("latin1") !== "GIF8") throw new Error(T.notAGif);
    const dir = mkdtempSync(join(tmpdir(), "zalo-tui-gif-"));
    try {
      const path = join(dir, `${gif.id.replace(/[^\w-]/g, "").slice(0, 60) || "giphy"}.gif`);
      writeFileSync(path, data, { mode: 0o600 });
      await this.sendAttachment(key, { paths: [path], caption: "", kind: "photo", confirm: false });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  async sendSticker(key: string, sticker: StickerChoice): Promise<void> {
    const { kind, id } = parseKey(key);
    const type = kind === "group" ? ThreadType.Group : ThreadType.User;
    const result = await withTimeout(this.api.sendSticker({ id: sticker.id, cateId: sticker.cateId, type: sticker.type }, id, type), REQUEST_TIMEOUT_MS);
    if (result?.msgId === undefined) throw new Error(T.zaloRejectedMessage);
    const msgId = String(result.msgId);
    this.store.update((s) =>
      addMessages(s, [
        {
          id: msgId,
          threadKey: key,
          senderName: "me",
          isSelf: true,
          ts: Date.now(),
          text: messageText({ msgType: "chat.sticker", content: { id: sticker.id, catId: sticker.cateId, type: sticker.type } }),
          source: { content: { id: sticker.id, catId: sticker.cateId, type: sticker.type }, msgType: "chat.sticker", propertyExt: undefined, uidFrom: this.selfId, msgId, cliMsgId: "", ts: String(Date.now()), ttl: 0 },
        },
      ]),
    );
  }

  async poll(message: ChatMessage): Promise<Poll> {
    let id = pollIdOf(message);
    if (!id) {
      const { kind, id: groupId } = parseKey(message.threadKey);
      if (kind !== "group") throw new Error(T.pollNotFound);
      const title = pollTitleOf(message);
      const board = await withTimeout(this.api.getListBoard({ count: 50 }, groupId), REQUEST_TIMEOUT_MS);
      const match = board.items.find((item) => item.boardType === 3 && (item.data as { question?: string }).question?.trim() === title);
      debugLog(`poll id not in message (keys: ${Object.keys((message.source?.content as object) ?? {}).join(",")}); board match: ${!!match}`);
      id = match ? (match.data as { poll_id: number }).poll_id : null;
      if (!id) throw new Error(T.pollNotFound);
    }
    return toPoll(await withTimeout(this.api.getPollDetail(id), REQUEST_TIMEOUT_MS));
  }

  async pins(key: string): Promise<Pin[]> {
    const { kind, id } = parseKey(key);
    if (kind !== "group") return [];
    const board = await withTimeout(this.api.getListBoard({ count: 30 }, id), REQUEST_TIMEOUT_MS);
    return toPins(board.items as { boardType: number; data: unknown }[]);
  }

  async vote(poll: Poll, optionIds: number[]): Promise<Poll> {
    const result = await withTimeout(this.api.votePoll(poll.id, optionIds), REQUEST_TIMEOUT_MS);
    const byId = new Map((result?.options ?? []).map((o) => [o.option_id, o]));
    const options = poll.options.map((o) => {
      const fresh = byId.get(o.id);
      return fresh ? { ...o, votes: Number(fresh.votes) || 0, mine: !!fresh.voted } : { ...o, mine: optionIds.includes(o.id) };
    });
    return { ...poll, options, total: options.reduce((n, o) => n + o.votes, 0) };
  }

  async findByPhone(phone: string): Promise<string | null> {
    const user = await this.api.findUser(phone);
    const uid = user?.uid ? String(user.uid) : "";
    if (!uid) return null;
    const name = user.display_name || user.zalo_name || phone;
    this.store.update((s) => upsertThreads(s, [{ id: uid, kind: "user", name }]));
    return threadKey("user", uid);
  }

  groupMembers(key: string): Promise<string[]> {
    return this.groupRoster(key).then((r) => r.members.map((m) => m.uid).filter((uid) => uid !== this.selfId));
  }

  groupRoster(key: string): Promise<Roster> {
    const cached = this.rosters.get(key);
    if (cached) return cached;
    const load = this.loadRoster(key);
    this.rosters.set(key, load);
    load.catch(() => this.rosters.delete(key));
    return load;
  }

  private async loadRoster(key: string): Promise<Roster> {
    const { kind, id } = parseKey(key);
    if (kind !== "group") return { total: 0, members: [] };
    const roster = toRoster((await withTimeout(this.api.getGroupInfo(id), REQUEST_TIMEOUT_MS)).gridInfoMap[id]);
    const state = this.store.getState();
    const missing = roster.members.map((m) => m.uid).filter((uid) => uid !== this.selfId && !realName(state, uid));
    for (const batch of chunk(missing, 50)) {
      const res = await this.api.getGroupMembersInfo(batch).catch(() => null);
      const names: Record<string, string> = {};
      for (const [k, p] of Object.entries(res?.profiles ?? {})) {
        const name = p?.displayName || p?.zaloName;
        if (name) names[(p?.id || k).split("_")[0]!] = name;
      }
      this.store.update((s) => rememberPeople(s, names));
    }
    return roster;
  }

  async syncHistory(days: number, onProgress?: (p: SyncProgress) => void): Promise<{ chats: number; messages: number; failed: number }> {
    if (this.store.getState().connection.state !== "connected") throw new Error(T.syncNeedsConnection);
    const result = await this.api.syncMessages({ from: syncFrom(days), deviceName: "zalo-tui", onProgress });
    const conversations = result.conversations ?? [];
    const senders = new Set<string>();
    for (const c of conversations) for (const m of c.messages) if (m.uidFrom && m.uidFrom !== this.selfId) senders.add(m.uidFrom);
    await this.lookupPeople([...senders]).catch(() => {});
    const state = this.store.getState();
    const live = syncedToLive(conversations, this.selfId, (uid) => realName(state, uid));
    this.ingest(live as unknown as Message[], false);
    return { chats: conversations.filter((c) => c.threadId && c.messages.length).length, messages: live.length, failed: result.errors?.length ?? 0 };
  }

  openDirect(uid: string, name?: string): string {
    const key = threadKey("user", uid);
    if (this.store.getState().threads[key]) return key;
    const known = realName(this.store.getState(), uid) || name;
    this.store.update((s) => upsertThreads(s, [{ id: uid, kind: "user", name: known || uid, placeholder: !known }]));
    if (!known) void this.resolveName(key);
    return key;
  }

  async send(key: string, text: string, replyTo?: ChatMessage, picks: Member[] = []): Promise<void> {
    const { kind, id } = parseKey(key);
    const type = kind === "group" ? ThreadType.Group : ThreadType.User;
    const quote = replyTo?.source && replyTo.source.cliMsgId ? (replyTo.source as SendMessageQuote) : undefined;
    if (replyTo && !quote) throw new Error(T.cantReplyYet);
    const mentions = kind === "group" ? mentionPositions(text, picks) : [];
    const result = await withTimeout(this.api.sendMessage({ msg: text, quote, mentions: mentions.length ? mentions : undefined }, id, type), REQUEST_TIMEOUT_MS);
    const msgId = result.message?.msgId;
    if (msgId === undefined) throw new Error(T.zaloRejectedMessage);
    const quoted = replyTo ? { from: replyTo.isSelf ? "me" : replyTo.senderName, text: replyTo.text, msgId: replyTo.id, ...(replyTo.cliMsgId ? { cliMsgId: replyTo.cliMsgId } : {}) } : undefined;
    this.store.update((s) =>
      addMessages(s, [{ id: String(msgId), threadKey: key, senderName: "me", isSelf: true, ts: Date.now(), text, quote: quoted }]),
    );
  }

  async sendAttachment(key: string, request: AttachmentRequest): Promise<void> {
    const { kind, id } = parseKey(key);
    const type = kind === "group" ? ThreadType.Group : ThreadType.User;
    if (request.kind === "file" && this.store.getState().connection.state !== "connected") {
      throw new Error(T.filesNeedConnection);
    }
    const result = await withTimeout(this.api.sendMessage({ msg: request.caption, attachments: request.paths }, id, type), ATTACHMENT_TIMEOUT_MS);
    const sent = result.attachment.map((a) => a?.msgId).filter((msgId) => msgId !== undefined);
    if (sent.length === 0) throw new Error(T.zaloRejectedAttachment);
    const now = Date.now();
    const local: ChatMessage[] = [];
    const captionSeparate = result.message?.msgId !== undefined && !!request.caption;
    if (captionSeparate) {
      local.push({ id: String(result.message!.msgId), threadKey: key, senderName: "me", isSelf: true, ts: now - 1, text: request.caption });
    }
    sent.forEach((msgId, i) => {
      const path = request.paths[i] ?? request.paths[0]!;
      const caption = !captionSeparate && i === 0 && request.caption ? ` ${request.caption}` : "";
      local.push({ id: String(msgId), threadKey: key, senderName: "me", isSelf: true, ts: now + i, text: /\.gif$/i.test(path) ? `[${T.label.gif}]${caption}` : `[${T.label[attachmentKind(path)]}] ${basename(path)}${caption}` });
    });
    this.store.update((s) => addMessages(s, local));
  }

  private destination(message: ChatMessage) {
    if (!message.cliMsgId) throw new Error(T.cantChangeYet);
    const { kind, id } = parseKey(message.threadKey);
    return { threadId: id, type: kind === "group" ? ThreadType.Group : ThreadType.User, cliMsgId: message.cliMsgId };
  }

  async recall(message: ChatMessage): Promise<void> {
    if (!message.isSelf) throw new Error(T.onlyOwnRecall);
    const { threadId, type, cliMsgId } = this.destination(message);
    await withTimeout(this.api.undo({ msgId: message.id, cliMsgId }, threadId, type), REQUEST_TIMEOUT_MS);
    this.recalledIds.add(message.id);
    this.store.update((s) => markRecalled(s, message.threadKey, message.id));
  }

  private async ownId(): Promise<string> {
    const api = await withTimeout(this.apiReady, REQUEST_TIMEOUT_MS);
    return this.selfId || api.getOwnId();
  }

  async deleteForMe(message: ChatMessage): Promise<void> {
    const { threadId, type, cliMsgId } = this.destination(message);
    const uidFrom = message.isSelf ? await this.ownId() : message.senderId;
    if (!uidFrom) throw new Error(T.senderUnknown);
    await withTimeout(this.api.deleteMessage({ data: { cliMsgId, msgId: message.id, uidFrom }, threadId, type }, true), REQUEST_TIMEOUT_MS);
    this.deleted.add(message.id);
    this.store.update((s) => removeMessage(s, message.threadKey, message.id));
  }

  async react(message: ChatMessage, icon: string): Promise<void> {
    if (!message.cliMsgId) throw new Error(T.cantReactYet);
    const { kind, id } = parseKey(message.threadKey);
    await withTimeout(
      this.api.addReaction(icon as Reactions, {
        data: { msgId: message.id, cliMsgId: message.cliMsgId },
        threadId: id,
        type: kind === "group" ? ThreadType.Group : ThreadType.User,
      }),
      REQUEST_TIMEOUT_MS,
    );
    this.store.update((s) => applyReaction(s, message.threadKey, [message.id], this.selfId, icon, Date.now()));
  }

  stop(): void {
    this.stopping = true;
    this.restarting = false;
    this.clearRetry();
    if (this.wakeTimer) clearInterval(this.wakeTimer);
    this.wakeTimer = null;
    if (this.reactionTimer) clearTimeout(this.reactionTimer);
    this.reactionTimer = null;
    if (this.typingTimer) clearTimeout(this.typingTimer);
    this.typingTimer = null;
    if (this.stickerTimer) clearTimeout(this.stickerTimer);
    this.stickerTimer = null;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.cacheTimer) clearTimeout(this.cacheTimer);
    this.cacheTimer = null;
    this.unsubscribe?.();
    if (!this.loggedOut) {
      this.saveNow();
      this.saveCacheNow();
    }
    try {
      this.api.listener.stop();
    } catch {}
  }

  async deleteChat(key: string): Promise<void> {
    const { kind, id } = parseKey(key);
    const list = this.store.getState().messages[key] ?? [];
    const last = [...list].reverse().find((m) => m.source?.cliMsgId && m.source.msgId);
    if (!last) throw new Error(T.deleteChatNoMessages);
    const ownerId = last.isSelf ? await this.ownId() : (last.senderId ?? last.source!.uidFrom);
    await withTimeout(
      this.api.deleteChat(
        { ownerId, cliMsgId: last.source!.cliMsgId, globalMsgId: last.source!.msgId },
        id,
        kind === "group" ? ThreadType.Group : ThreadType.User,
      ),
      REQUEST_TIMEOUT_MS,
    );
    for (const m of list) this.deleted.add(m.id);
    this.historyLoaded.add(key);
    this.store.update((s) => clearChat(s, key));
  }

  async logout(): Promise<boolean> {
    let endedOnServer = false;
    try {
      await this.api.logout();
      endedOnServer = true;
    } catch (e) {
      debugLog(`logout failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    this.loggedOut = true;
    this.stop();
    wipeLocalData();
    return endedOnServer;
  }
}
