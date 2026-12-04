import { ThreadType } from "zca-js";

export const SYNC_MSG_TYPES: Record<number, string> = {
  0: "webchat",
  3: "chat.photo",
  10: "chat.sticker",
  12: "chat.recommended",
  15: "chat.recommended",
  23: "chat.gif",
  26: "group.poll",
};

const SKIPPED_TYPES = new Set([20]);

export type SyncedAttach = { type?: string; params?: string; title?: string; href?: string; thumb?: string; description?: string; catId?: number; id?: number; action?: string; childNumber?: number };

export type SyncedMessageInput = {
  msgId: string;
  cliMsgId: string;
  uidFrom: string | null;
  ts: number;
  msgType: number;
  content: string;
  meta?: {
    attachs?: SyncedAttach[];
    mentions?: { uid: string; pos: number; len: number; type: number }[];
    quote?: { attach: string; ownerId: string; ts: number; fromD: string; cliMsgId: string; globalMsgId: string; msg: string; cliMsgType: number };
  };
};

export type SyncedConversationInput = { threadId: string | null; type: ThreadType; messages: SyncedMessageInput[] };

export type LiveShape = {
  type: ThreadType;
  threadId: string;
  isSelf: boolean;
  data: {
    msgId: string;
    cliMsgId: string;
    uidFrom: string;
    dName: string;
    ts: string;
    msgType: string;
    content: unknown;
    mentions?: { uid: string; pos: number; len: number; type: number }[];
    quote?: Record<string, unknown>;
    ttl: number;
  };
};

function contentOf(msgType: string, m: SyncedMessageInput): unknown {
  if (msgType === "webchat") return m.content;
  const attachs = m.meta?.attachs ?? [];
  const attach = attachs.find((a) => a.type === "l.a.child.full") ?? attachs[0];
  if (msgType === "chat.sticker") return { id: Number(attach?.id) || 0, catId: Number(attach?.catId) || 0, type: Number(attach?.type) || 7 };
  if (msgType === "group.poll") return { title: m.content, params: attach?.params ?? "" };
  return {
    title: attach?.title ?? "",
    description: attach?.description ?? "",
    href: attach?.href ?? "",
    thumb: attach?.thumb ?? "",
    params: attach?.params ?? "",
    action: attach?.action ?? "",
    childnumber: attach?.childNumber ?? 0,
    type: attach?.type ?? "",
  };
}

export function syncedToLive(conversations: SyncedConversationInput[], selfId: string, nameOf: (uid: string) => string | null): LiveShape[] {
  const out: LiveShape[] = [];
  for (const c of conversations) {
    if (!c.threadId) continue;
    for (const m of c.messages) {
      if (!m.uidFrom) continue;
      const id = m.msgId && m.msgId !== "0" ? m.msgId : m.cliMsgId;
      if (!id) continue;
      if (SKIPPED_TYPES.has(m.msgType)) continue;
      const msgType = SYNC_MSG_TYPES[m.msgType] ?? "webchat";
      const isSelf = m.uidFrom === selfId;
      const q = m.meta?.quote;
      out.push({
        type: c.type,
        threadId: c.threadId,
        isSelf,
        data: {
          msgId: id,
          cliMsgId: m.cliMsgId,
          uidFrom: isSelf ? "0" : m.uidFrom,
          dName: isSelf ? "" : nameOf(m.uidFrom) ?? "",
          ts: String(m.ts),
          msgType,
          content: contentOf(msgType, m),
          ...(m.meta?.mentions?.length ? { mentions: m.meta.mentions } : {}),
          ...(q ? { quote: { ownerId: q.ownerId, fromD: q.fromD, msg: q.msg, attach: q.attach, globalMsgId: q.globalMsgId, cliMsgId: q.cliMsgId, ts: q.ts } } : {}),
          ttl: 0,
        },
      });
    }
  }
  return out;
}

export function syncFrom(days: number, now: number = Date.now()): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d.getTime();
}
