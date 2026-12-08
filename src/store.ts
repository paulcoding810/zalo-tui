import { attachmentUrl, cleanText, messageText } from "./format.ts";
import type { FriendRequest } from "./friends.ts";
import { T, type Lang } from "./i18n.ts";
import { fold, matchesFolded } from "./search.ts";
import type { GroupNotify, NotifyMode } from "./notify.ts";

export const MAX_MESSAGES_PER_CHAT = 500;

export type ThreadKind = "user" | "group";

export type Thread = {
  key: string;
  id: string;
  kind: ThreadKind;
  name: string;
  aka?: string;
  lastTs: number;
  placeholder?: boolean;
};

export type ChatMessage = {
  id: string;
  cliMsgId?: string;
  senderId?: string;
  threadKey: string;
  senderName: string;
  isSelf: boolean;
  ts: number;
  text: string;
  recalled?: boolean;
  mentionsMe?: boolean;
  url?: string;
  quote?: { from: string; text: string; msgId?: string; cliMsgId?: string };
  source?: QuoteSource;
  system?: boolean;
};

export type QuoteSource = {
  content: unknown;
  msgType: string;
  propertyExt: unknown;
  uidFrom: string;
  msgId: string;
  cliMsgId: string;
  ts: string;
  ttl: number;
};

export type ReactionEntry = { icons: Record<string, number>; cleared: number };

export type Connection = {
  state: "idle" | "connecting" | "connected" | "closed";
  reason?: string;
  retryAt?: number;
};

export type State = {
  selfId: string;
  selfName: string;
  threads: Record<string, Thread>;
  messages: Record<string, ChatMessage[]>;
  reactions: Record<string, Record<string, ReactionEntry>>;
  people: Record<string, string>;
  muted: Record<string, number>;
  unread: Record<string, number>;
  marked: Record<string, true>;
  aliases: Record<string, string>;
  pinned: string[];
  requests: FriendRequest[];
  read: ReadState;
  divider: { key: string; ts: number } | null;
  activeKey: string | null;
  activeRead: boolean;
  connection: Connection;
  notify: NotifyMode;
  notifyGroups: GroupNotify;
  terminalFocused: boolean;
  openRequest: { key: string; seq: number } | null;
  update: string | null;
  lang: Lang;
  exitMessage: string | null;
  typing: Record<string, Record<string, number>>;
  seen: Record<string, SeenMark>;
  profile: string | null;
  stickers: Record<string, StickerInfo>;
};

export type ReadState = { since: number; chats: Record<string, number> };

export type SeenMark = { msgId: string; by: string[] };

export type StickerInfo = { text: string; url: string };

export function stickerId(m: Pick<ChatMessage, "source" | "recalled">): string | null {
  if (m.recalled || m.source?.msgType !== "chat.sticker") return null;
  const content = m.source.content;
  const id = content && typeof content === "object" ? (content as Record<string, unknown>).id : undefined;
  return typeof id === "number" || (typeof id === "string" && /^\d+$/.test(id)) ? String(id) : null;
}

export function addStickers(state: State, stickers: Record<string, StickerInfo>): State {
  return Object.keys(stickers).length ? { ...state, stickers: { ...state.stickers, ...stickers } } : state;
}

export const TYPING_MS = 7000;

export function threadKey(kind: ThreadKind, id: string): string {
  return `${kind}:${id}`;
}

export function parseKey(key: string): { kind: ThreadKind; id: string } {
  const i = key.indexOf(":");
  return { kind: key.slice(0, i) as ThreadKind, id: key.slice(i + 1) };
}

export function initialState(): State {
  return {
    selfId: "",
    selfName: "",
    threads: {},
    messages: {},
    reactions: {},
    people: {},
    muted: {},
    unread: {},
    marked: {},
    aliases: {},
    pinned: [],
    requests: [],
    read: { since: Infinity, chats: {} },
    divider: null,
    activeKey: null,
    activeRead: false,
    connection: { state: "idle" },
    notify: "full",
    notifyGroups: "all",
    terminalFocused: true,
    openRequest: null,
    update: null,
    lang: "en",
    exitMessage: null,
    typing: {},
    seen: {},
    profile: null,
    stickers: {},
  };
}

export function upsertThreads(state: State, threads: Omit<Thread, "key" | "lastTs">[]): State {
  const next = { ...state.threads };
  for (const t of threads) {
    const key = threadKey(t.kind, t.id);
    const existing = next[key];
    const name = cleanText(t.name);
    const alias = t.kind === "user" ? state.aliases[t.id] : undefined;
    next[key] = { ...t, name: alias || name, ...(alias && alias !== name ? { aka: name } : {}), key, lastTs: existing?.lastTs ?? 0, placeholder: t.placeholder ?? false };
    if (!alias || alias === name) delete next[key].aka;
  }
  return { ...state, threads: next };
}

export function applyAliases(state: State, aliases: Record<string, string>): State {
  const clean: Record<string, string> = {};
  for (const [uid, alias] of Object.entries(aliases)) {
    const a = cleanText(alias);
    if (a) clean[uid] = a;
  }
  const threads = { ...state.threads };
  for (const t of Object.values(state.threads)) {
    if (t.kind !== "user") continue;
    const real = t.aka ?? t.name;
    const alias = clean[t.id];
    const updated: Thread = { ...t, name: alias || real };
    if (alias && alias !== real) updated.aka = real;
    else delete updated.aka;
    threads[t.key] = updated;
  }
  return { ...state, aliases: clean, threads };
}

export function readPoint(state: Pick<State, "read" | "messages">, key: string): number {
  let point = state.read.chats[key] ?? state.read.since;
  for (const m of state.messages[key] ?? []) if (m.isSelf && m.ts > point) point = m.ts;
  return point;
}

function recount(state: State, keys: Iterable<string>): State {
  let unread = state.unread;
  for (const key of keys) {
    const point = readPoint(state, key);
    const count = (state.messages[key] ?? []).filter((m) => !m.isSelf && !m.recalled && !m.system && m.ts > point).length;
    if ((unread[key] ?? 0) === count) continue;
    if (unread === state.unread) unread = { ...unread };
    if (count > 0) unread[key] = count;
    else delete unread[key];
  }
  return unread === state.unread ? state : { ...state, unread };
}

function newestTs(state: State, key: string): number {
  const list = state.messages[key] ?? [];
  return list.length > 0 ? list[list.length - 1]!.ts : 0;
}

export function markRead(state: State, key: string, now: number = Date.now()): State {
  const newest = newestTs(state, key);
  const ts = Math.max(state.read.chats[key] ?? 0, newest || now);
  const next = { ...state, read: { ...state.read, chats: { ...state.read.chats, [key]: ts } } };
  return recount(next, [key]);
}

export function isUnread(state: Pick<State, "unread" | "marked">, key: string): boolean {
  return (state.unread[key] ?? 0) > 0 || !!state.marked[key];
}

export function setMarked(state: State, keys: string[], on: boolean): State {
  const marked = { ...state.marked };
  for (const key of keys) {
    if (on) marked[key] = true;
    else delete marked[key];
  }
  return { ...state, marked };
}

export function markAllRead(state: State, now: number = Date.now()): State {
  let next = state;
  for (const [key, count] of Object.entries(state.unread)) if (count > 0) next = markRead(next, key, now);
  return Object.keys(next.marked).length ? { ...next, marked: {} } : next;
}

export function applyReadState(state: State, read: ReadState): State {
  const chats: Record<string, number> = {};
  for (const [key, ts] of Object.entries(read.chats ?? {})) if (typeof ts === "number" && key.includes(":")) chats[key] = ts;
  const since = typeof read.since === "number" ? read.since : Date.now();
  return recount({ ...state, read: { since, chats } }, Object.keys(state.messages));
}

export function addMessages(state: State, incoming: ChatMessage[]): State {
  if (incoming.length === 0) return state;
  const messages = { ...state.messages };
  const threads = { ...state.threads };
  const touched = new Set<string>();

  for (const raw of incoming) {
    const msg = {
      ...raw,
      text: cleanText(raw.text),
      senderName: cleanText(raw.senderName),
      quote: raw.quote
        ? {
            from: cleanText(raw.quote.from),
            text: cleanText(raw.quote.text),
            ...(raw.quote.msgId ? { msgId: raw.quote.msgId } : {}),
            ...(raw.quote.cliMsgId ? { cliMsgId: raw.quote.cliMsgId } : {}),
          }
        : undefined,
    };
    const list = touched.has(msg.threadKey) ? messages[msg.threadKey]! : [...(messages[msg.threadKey] ?? [])];
    touched.add(msg.threadKey);
    messages[msg.threadKey] = list;
    const existing = list.findIndex((m) => m.id === msg.id);
    if (existing !== -1) {
      const old = list[existing]!;
      const serverTs = old.isSelf && msg.source && !old.source && msg.ts !== old.ts;
      if ((msg.cliMsgId && !old.cliMsgId) || (msg.source && !old.source)) {
        list[existing] = { ...old, cliMsgId: old.cliMsgId ?? msg.cliMsgId, source: old.source ?? msg.source, ts: serverTs ? msg.ts : old.ts };
      }
      continue;
    }
    list.push(msg);

    const { kind, id } = parseKey(msg.threadKey);
    const thread = threads[msg.threadKey];
    if (!thread) {
      const name = kind === "user" && !msg.isSelf ? msg.senderName : id;
      threads[msg.threadKey] = { key: msg.threadKey, id, kind, name, lastTs: msg.ts, placeholder: name === id };
    } else if (msg.ts > thread.lastTs) {
      threads[msg.threadKey] = { ...thread, lastTs: msg.ts };
    }
  }

  for (const key of touched) {
    messages[key]!.sort((a, b) => a.ts - b.ts);
    if (key !== state.activeKey && messages[key]!.length > MAX_MESSAGES_PER_CHAT) messages[key] = messages[key]!.slice(-MAX_MESSAGES_PER_CHAT);
  }
  let next: State = { ...state, messages, threads };
  if (state.activeKey && state.activeRead && state.terminalFocused && touched.has(state.activeKey)) next = markRead(next, state.activeKey, 0);
  return recount(next, touched);
}

export function pinnedKeys(conversations: unknown): string[] {
  if (!Array.isArray(conversations)) return [];
  const keys: string[] = [];
  for (const c of conversations) {
    const m = /^([ug])(\d+)$/.exec(String(c));
    if (m) keys.push(threadKey(m[1] === "g" ? "group" : "user", m[2]!));
  }
  return [...new Set(keys)];
}

export function setPinned(state: State, key: string, on: boolean): State {
  const rest = state.pinned.filter((k) => k !== key);
  return { ...state, pinned: on ? [key, ...rest] : rest };
}

export function quotedMessage(messages: ChatMessage[], reply: ChatMessage): ChatMessage | null {
  const q = reply.quote;
  if (!q) return null;
  if (q.msgId || q.cliMsgId) return messages.find((m) => (!!q.msgId && m.id === q.msgId) || (!!q.cliMsgId && m.cliMsgId === q.cliMsgId)) ?? null;
  return messages.filter((m) => m.ts < reply.ts && !m.recalled && m.text === q.text).at(-1) ?? null;
}

export function asRecalled(m: ChatMessage): ChatMessage {
  const { source: _source, url: _url, quote: _quote, ...rest } = m;
  return { ...rest, text: "", recalled: true };
}

export function markRecalled(state: State, key: string, msgId: string): State {
  const list = state.messages[key];
  if (!list || !list.some((m) => m.id === msgId)) return state;
  return recount({
    ...state,
    messages: { ...state.messages, [key]: list.map((m) => (m.id === msgId ? asRecalled(m) : m)) },
  }, [key]);
}

export function reactionKey(threadKey: string, msgId: string): string {
  return `${threadKey}|${msgId}`;
}

export function applyReaction(
  state: State,
  threadKey: string,
  msgIds: string[],
  uid: string,
  icon: string,
  ts: number,
): State {
  let reactions = state.reactions;
  for (const msgId of msgIds) {
    const key = reactionKey(threadKey, msgId);
    const current = reactions[key] ?? {};
    const entry = current[uid] ?? { icons: {}, cleared: -Infinity };
    let updated: ReactionEntry;
    if (icon) {
      if (ts <= entry.cleared || (entry.icons[icon] ?? -Infinity) >= ts) continue;
      updated = { ...entry, icons: { ...entry.icons, [icon]: ts } };
    } else {
      if (ts <= entry.cleared) continue;
      updated = { icons: Object.fromEntries(Object.entries(entry.icons).filter(([, at]) => at > ts)), cleared: ts };
    }
    const next = { ...current, [uid]: updated };
    reactions = { ...reactions, [key]: next };
  }
  return reactions === state.reactions ? state : { ...state, reactions };
}

export type ReactionCount = { icon: string; count: number; mine: boolean };

export function reactionSummary(entries: Record<string, ReactionEntry> | undefined, selfId = ""): ReactionCount[] {
  const counts = new Map<string, ReactionCount>();
  for (const [uid, { icons }] of Object.entries(entries ?? {})) {
    for (const icon of Object.keys(icons)) {
      const entry = counts.get(icon) ?? { icon, count: 0, mine: false };
      entry.count += 1;
      if (selfId && uid === selfId) entry.mine = true;
      counts.set(icon, entry);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.icon.localeCompare(b.icon));
}

export type ReactionOwner = { uid: string; name: string | null; icons: string[]; ts: number; mine: boolean };

export function personName(state: Pick<State, "people" | "threads"> & { aliases?: Record<string, string> }, uid: string): string | null {
  return state.aliases?.[uid] ?? realName(state, uid);
}

export function realName(state: Pick<State, "people" | "threads">, uid: string): string | null {
  const thread = state.threads[`user:${uid}`];
  if (thread?.aka) return thread.aka;
  return state.people[uid] ?? (state.threads[`user:${uid}`]?.placeholder ? null : state.threads[`user:${uid}`]?.name ?? null);
}

export function reactionOwners(
  entries: Record<string, ReactionEntry> | undefined,
  state: Pick<State, "people" | "threads" | "selfId">,
): ReactionOwner[] {
  const owners: ReactionOwner[] = [];
  for (const [uid, { icons }] of Object.entries(entries ?? {})) {
    const sorted = Object.entries(icons).sort((a, b) => a[1] - b[1]);
    if (sorted.length === 0) continue;
    const mine = !!state.selfId && uid === state.selfId;
    owners.push({ uid, name: mine ? T.you : personName(state, uid), icons: sorted.map(([icon]) => icon), ts: sorted[sorted.length - 1]![1], mine });
  }
  return owners.sort((a, b) => b.ts - a.ts || a.uid.localeCompare(b.uid));
}

export function rememberPeople(state: State, names: Record<string, string>): State {
  const changed = Object.entries(names).map(([uid, name]) => [uid, cleanText(name)] as const).filter(([uid, name]) => uid && name && name !== uid && state.people[uid] !== name);
  if (changed.length === 0) return state;
  return { ...state, people: { ...state.people, ...Object.fromEntries(changed) } };
}

export function clearChat(state: State, key: string): State {
  const messages = { ...state.messages };
  delete messages[key];
  const prefix = `${key}|`;
  const reactions = Object.fromEntries(Object.entries(state.reactions).filter(([k]) => !k.startsWith(prefix)));
  const unread = { ...state.unread };
  delete unread[key];
  const thread = state.threads[key];
  const threads = thread ? { ...state.threads, [key]: { ...thread, lastTs: 0 } } : state.threads;
  const seen = { ...state.seen };
  delete seen[key];
  const typing = { ...state.typing };
  delete typing[key];
  return { ...state, messages, reactions, unread, threads, seen, typing, divider: state.divider?.key === key ? null : state.divider };
}

export function setTyping(state: State, key: string, uid: string, until: number): State {
  return { ...state, typing: { ...state.typing, [key]: { ...state.typing[key], [uid]: until } } };
}

export function stopTyping(state: State, key: string, uid: string): State {
  if (!state.typing[key]?.[uid]) return state;
  const forChat = { ...state.typing[key] };
  delete forChat[uid];
  const typing = { ...state.typing };
  if (Object.keys(forChat).length) typing[key] = forChat;
  else delete typing[key];
  return { ...state, typing };
}

export function expireTyping(state: State, now: number): State {
  let changed = false;
  const typing: State["typing"] = {};
  for (const [key, people] of Object.entries(state.typing)) {
    const live = Object.fromEntries(Object.entries(people).filter(([, until]) => until > now));
    if (Object.keys(live).length !== Object.keys(people).length) changed = true;
    if (Object.keys(live).length) typing[key] = live;
  }
  return changed ? { ...state, typing } : state;
}

export function typingNames(state: Pick<State, "typing" | "people" | "threads">, key: string, now: number): string[] {
  return Object.entries(state.typing[key] ?? {})
    .filter(([, until]) => until > now)
    .map(([uid]) => personName(state, uid) ?? T.someone);
}

export function markSeen(state: State, key: string, ids: string[], by: string[]): State {
  const list = state.messages[key] ?? [];
  const match = new Set(ids.filter(Boolean));
  const target = [...list].reverse().find((m) => m.isSelf && (match.has(m.id) || (!!m.cliMsgId && match.has(m.cliMsgId))));
  if (!target) return state;
  const viewers = by.filter((uid) => uid && uid !== state.selfId);
  if (viewers.length === 0) return state;
  const previous = state.seen[key];
  const merged = previous?.msgId === target.id ? [...new Set([...previous.by, ...viewers])] : viewers;
  if (previous && previous.msgId !== target.id && list.findIndex((m) => m.id === previous.msgId) > list.indexOf(target)) return state;
  return { ...state, seen: { ...state.seen, [key]: { msgId: target.id, by: merged } } };
}

export function seenLabel(state: Pick<State, "seen" | "messages" | "people" | "threads">, key: string): { msgId: string; text: string } | null {
  const mark = state.seen[key];
  if (!mark) return null;
  const list = state.messages[key] ?? [];
  const lastSelf = [...list].reverse().find((m) => m.isSelf && !m.recalled);
  if (!lastSelf || lastSelf.id !== mark.msgId) return null;
  if (state.threads[key]?.kind !== "group") return { msgId: mark.msgId, text: T.seen };
  const names = mark.by.map((uid) => personName(state, uid) ?? T.someone);
  return { msgId: mark.msgId, text: T.seenBy(names) };
}

export function forgetAccount(state: State): State {
  return {
    ...state,
    selfId: "",
    selfName: "",
    threads: {},
    messages: {},
    reactions: {},
    people: {},
    muted: {},
    unread: {},
    marked: {},
    aliases: {},
    pinned: [],
    requests: [],
    read: { since: Infinity, chats: {} },
    divider: null,
    activeKey: null,
    activeRead: false,
    typing: {},
    seen: {},
  };
}

export function removeMessage(state: State, key: string, msgId: string): State {
  const list = state.messages[key];
  if (!list || !list.some((m) => m.id === msgId)) return state;
  return recount({ ...state, messages: { ...state.messages, [key]: list.filter((m) => m.id !== msgId) } }, [key]);
}

export function openThread(state: State, key: string, read = true): State {
  const opened = { ...state, activeKey: key, activeRead: read };
  if (!read) return opened;
  const divider = state.unread[key] ? { key, ts: readPoint(state, key) } : state.divider?.key === key ? state.divider : null;
  return markRead({ ...opened, divider }, key);
}

export function dividerTs(state: State): number | null {
  const key = state.activeKey;
  if (!key) return null;
  if (state.divider?.key === key) return state.divider.ts;
  return state.unread[key] ? readPoint(state, key) : null;
}

export function setConnection(state: State, connection: Connection): State {
  return { ...state, connection };
}

export type Activity = Record<string, { name: string; ts: number }>;

export function activitySnapshot(state: State): Activity {
  const out: Activity = {};
  for (const t of Object.values(state.threads)) if (t.lastTs > 0) out[t.key] = { name: t.name, ts: t.lastTs };
  return out;
}

const UNKNOWN_NAMES = new Set(["(name unknown)", "(chưa rõ tên)"]);

export function applyActivity(state: State, activity: Activity): State {
  const threads = { ...state.threads };
  for (const [key, entry] of Object.entries(activity)) {
    if (!entry || typeof entry.ts !== "number" || !key.includes(":")) continue;
    const existing = threads[key];
    if (existing) {
      if (entry.ts > existing.lastTs) threads[key] = { ...existing, lastTs: entry.ts };
      continue;
    }
    const { kind, id } = parseKey(key);
    if (kind !== "user" && kind !== "group") continue;
    const name = cleanText(entry.name || "") || id;
    const unknown = name === id || (kind === "user" && UNKNOWN_NAMES.has(name));
    threads[key] = { key, id, kind, name: unknown ? id : name, lastTs: entry.ts, placeholder: unknown };
  }
  return { ...state, threads };
}

export type MessageCache = {
  version: 1;
  messages: Record<string, ChatMessage[]>;
  reactions: Record<string, Record<string, { icons: Record<string, number>; cleared: number | null }>>;
  people: Record<string, string>;
};

export function cacheSnapshot(state: State, perChat = 200, chats = 100): MessageCache {
  const keys = Object.keys(state.messages)
    .filter((key) => (state.messages[key]?.length ?? 0) > 0)
    .sort((a, b) => (state.threads[b]?.lastTs ?? 0) - (state.threads[a]?.lastTs ?? 0))
    .slice(0, chats);
  const messages: MessageCache["messages"] = {};
  const reactions: MessageCache["reactions"] = {};
  for (const key of keys) {
    const list = state.messages[key]!.slice(-perChat);
    messages[key] = list;
    for (const m of list) {
      const entries = state.reactions[reactionKey(key, m.id)];
      if (!entries) continue;
      reactions[reactionKey(key, m.id)] = Object.fromEntries(
        Object.entries(entries).map(([uid, e]) => [uid, { icons: e.icons, cleared: Number.isFinite(e.cleared) ? e.cleared : null }]),
      );
    }
  }
  return { version: 1, messages, reactions, people: state.people };
}

function rerender(m: ChatMessage): ChatMessage {
  if (m.recalled) return asRecalled(m);
  const content = m.source?.content;
  if (!content || typeof content !== "object") return m;
  const data = { msgType: m.source!.msgType, content: content as Record<string, unknown> };
  return { ...m, text: messageText(data), url: attachmentUrl(data.content) };
}

function validMessage(m: unknown, key: string): m is ChatMessage {
  if (!m || typeof m !== "object") return false;
  const x = m as Record<string, unknown>;
  return typeof x.id === "string" && x.threadKey === key && typeof x.ts === "number" && typeof x.text === "string" && typeof x.senderName === "string" && typeof x.isSelf === "boolean";
}

export function applyCache(state: State, cache: unknown): State {
  if (!cache || typeof cache !== "object" || (cache as MessageCache).version !== 1) return state;
  const data = cache as Partial<MessageCache>;
  const incoming: ChatMessage[] = [];
  for (const [key, list] of Object.entries(data.messages ?? {})) {
    const { kind } = parseKey(key);
    if ((kind !== "user" && kind !== "group") || !Array.isArray(list)) continue;
    for (const m of list) if (validMessage(m, key)) incoming.push(rerender(m));
  }
  let next = addMessages(state, incoming);
  const reactions = { ...next.reactions };
  for (const [rkey, entries] of Object.entries(data.reactions ?? {})) {
    if (reactions[rkey] || !entries || typeof entries !== "object") continue;
    const restored: Record<string, ReactionEntry> = {};
    for (const [uid, e] of Object.entries(entries)) {
      if (!e || typeof e !== "object" || !e.icons || typeof e.icons !== "object") continue;
      restored[uid] = { icons: e.icons, cleared: typeof e.cleared === "number" ? e.cleared : -Infinity };
    }
    reactions[rkey] = restored;
  }
  next = { ...next, reactions };
  const people = data.people && typeof data.people === "object" ? Object.fromEntries(Object.entries(data.people).filter(([, v]) => typeof v === "string")) : {};
  return rememberPeople(next, people);
}

export function sortedThreads(state: State, filter = ""): Thread[] {
  const q = fold(filter.trim());
  const list = Object.values(state.threads).filter(
    (t) => !q || fold(t.name).includes(q) || (!!t.aka && fold(t.aka).includes(q)) || (state.messages[t.key] ?? []).some((m) => matchesFolded(m, q)),
  );
  const byName = new Set(q ? list.filter((t) => fold(t.name).includes(q) || (!!t.aka && fold(t.aka).includes(q))).map((t) => t.key) : []);
  const pin = (key: string) => {
    const i = state.pinned.indexOf(key);
    return i === -1 ? Infinity : i;
  };
  return list.sort((a, b) => {
    if (byName.has(a.key) !== byName.has(b.key)) return byName.has(a.key) ? -1 : 1;
    if (pin(a.key) !== pin(b.key)) return pin(a.key) - pin(b.key);
    if (a.lastTs !== b.lastTs) return b.lastTs - a.lastTs;
    return a.name.localeCompare(b.name);
  });
}

export class Store {
  private state: State = initialState();
  private listeners = new Set<() => void>();

  getState = (): State => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  update(fn: (state: State) => State): void {
    const next = fn(this.state);
    if (next === this.state) return;
    this.state = next;
    for (const l of this.listeners) l();
  }
}
