import type { ChatMessage } from "./store.ts";

export type Poll = {
  id: number;
  question: string;
  options: { id: number; text: string; votes: number; mine: boolean; voters: string[] }[];
  multi: boolean;
  closed: boolean;
  anonymous: boolean;
  total: number;
};

function parse(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export function isPoll(m: Pick<ChatMessage, "source" | "recalled">): boolean {
  return !m.recalled && m.source?.msgType === "group.poll";
}

export function pollIdOf(m: Pick<ChatMessage, "source">): number | null {
  const content = parse(m.source?.content);
  const params = parse(content.params);
  for (const value of [params.pollId, params.poll_id, content.pollId, content.poll_id, params.id]) {
    const id = Number(value);
    if (Number.isInteger(id) && id > 0) return id;
  }
  return null;
}

export function pollTitleOf(m: Pick<ChatMessage, "source">): string {
  const content = parse(m.source?.content);
  return typeof content.title === "string" ? content.title.trim() : "";
}

export function toPoll(detail: {
  poll_id: number;
  question: string;
  options: { option_id: number; content: string; votes: number; voted: boolean; voters?: unknown[] }[];
  allow_multi_choices: boolean;
  closed: boolean;
  expired_time?: number;
  is_anonymous: boolean;
}): Poll {
  const anonymous = !!detail.is_anonymous;
  const options = (detail.options ?? []).map((o) => ({
    id: o.option_id,
    text: String(o.content ?? ""),
    votes: Number(o.votes) || 0,
    mine: !!o.voted,
    voters: anonymous || !Array.isArray(o.voters) ? [] : [...new Set(o.voters.map((v) => String(v ?? "").split("_")[0]!).filter(Boolean))],
  }));
  const expired = !!detail.expired_time && detail.expired_time > 0 && detail.expired_time < Date.now();
  return {
    id: detail.poll_id,
    question: String(detail.question ?? ""),
    options,
    multi: !!detail.allow_multi_choices,
    closed: !!detail.closed || expired,
    anonymous,
    total: options.reduce((n, o) => n + o.votes, 0),
  };
}

export function nextVote(poll: Poll, optionId: number): number[] {
  const mine = poll.options.filter((o) => o.mine).map((o) => o.id);
  if (!poll.multi) return mine.length === 1 && mine[0] === optionId ? [] : [optionId];
  return mine.includes(optionId) ? mine.filter((id) => id !== optionId) : [...mine, optionId];
}

export type Pin = { kind: "message" | "poll" | "note"; title: string; sender: string; msgId?: string; poll?: Poll };

export function toPins(items: { boardType: number; data: unknown }[]): Pin[] {
  const pins: Pin[] = [];
  for (const item of items ?? []) {
    const data = (item.data ?? {}) as Record<string, unknown>;
    if (item.boardType === 3) {
      const poll = toPoll(data as Parameters<typeof toPoll>[0]);
      pins.push({ kind: "poll", title: poll.question, sender: "", poll });
      continue;
    }
    const params = parse(data.params);
    const title = typeof params.title === "string" ? params.title.replace(/\s+/g, " ").trim() : "";
    if (item.boardType === 1) pins.push({ kind: "note", title, sender: "" });
    else if (item.boardType === 2) {
      const msgId = params.global_msg_id ?? params.msg_id;
      pins.push({ kind: "message", title, sender: typeof params.senderName === "string" ? params.senderName : "", ...(msgId ? { msgId: String(msgId) } : {}) });
    }
  }
  return pins;
}
