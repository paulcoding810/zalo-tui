import type { ChatMessage } from "./store.ts";

export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

const folded = new WeakMap<ChatMessage, string>();

function searchable(m: ChatMessage): string {
  let text = folded.get(m);
  if (text === undefined) {
    text = fold(m.url ? `${m.text}\n${m.url}` : m.text);
    folded.set(m, text);
  }
  return text;
}

export function matchesFolded(m: ChatMessage, foldedQuery: string): boolean {
  return !!foldedQuery && !m.recalled && searchable(m).includes(foldedQuery);
}

export function messageMatches(m: ChatMessage, query: string): boolean {
  return matchesFolded(m, fold(query.trim()));
}

export function searchMessages(messages: ChatMessage[], query: string): string[] {
  return messages.filter((m) => messageMatches(m, query)).map((m) => m.id);
}

export function stepMatch(matches: string[], messages: ChatMessage[], fromId: string | null, direction: -1 | 1): string | null {
  if (matches.length === 0) return null;
  const order = new Map(messages.map((m, i) => [m.id, i]));
  const from = fromId !== null && order.has(fromId) ? order.get(fromId)! : direction < 0 ? messages.length : -1;
  if (direction < 0) {
    for (let i = matches.length - 1; i >= 0; i--) if (order.get(matches[i]!)! < from) return matches[i]!;
    return matches[matches.length - 1]!;
  }
  for (const id of matches) if (order.get(id)! > from) return id;
  return matches[0]!;
}
