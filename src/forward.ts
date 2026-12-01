import { photoUrl } from "./image.ts";
import { stickerId, type ChatMessage, type StickerInfo } from "./store.ts";

export type ForwardPlan =
  | { kind: "text"; text: string }
  | { kind: "photo" | "file"; url: string; name: string }
  | { kind: "sticker"; id: number; cateId: number; type: number };

function content(m: ChatMessage): Record<string, unknown> {
  const c = m.source?.content;
  return c && typeof c === "object" ? (c as Record<string, unknown>) : {};
}

const MAX_NAME_BYTES = 200;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function bytes(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

function shorten(text: string, max: number): string {
  let out = "";
  for (const { segment } of graphemes.segment(text)) {
    if (bytes(out + segment) > max) break;
    out += segment;
  }
  return out;
}

export function safeName(name: string, fallback: string): string {
  const last = name.split(/[\\/]/).pop() ?? "";
  const clean = last.replace(/[\u0000-\u001f]/g, " ").trim();
  if (!clean || clean === "." || clean === "..") return fallback;
  if (bytes(clean) <= MAX_NAME_BYTES) return clean;
  const ext = clean.match(/(\.[A-Za-z0-9]{1,10})$/)?.[1] ?? "";
  const base = shorten(clean.slice(0, clean.length - ext.length), MAX_NAME_BYTES - bytes(ext) - bytes("…"));
  return `${base}…${ext}`;
}

function extension(url: string, fallback: string): string {
  try {
    const ext = new URL(url).pathname.match(/\.(jpe?g|png|gif|webp)$/i)?.[1];
    return ext ? ext.toLowerCase() : fallback;
  } catch {
    return fallback;
  }
}

export function forwardPlan(m: ChatMessage, stickers: Record<string, StickerInfo> = {}): ForwardPlan | null {
  if (m.recalled || m.system) return null;
  const type = m.source?.msgType ?? "webchat";
  if (type === "chat.sticker") {
    const id = stickerId(m);
    const c = content(m);
    return id ? { kind: "sticker", id: Number(id), cateId: Number(c.catId) || 0, type: Number(c.type) || 7 } : null;
  }
  if (type === "chat.photo" || type === "chat.gif" || type === "chat.doodle") {
    const url = photoUrl(m, stickers);
    return url ? { kind: "photo", url, name: `photo.${extension(url, type === "chat.gif" ? "gif" : "jpg")}` } : null;
  }
  if (type === "share.file") {
    const c = content(m);
    const url = typeof c.href === "string" && /^https?:\/\//.test(c.href) ? c.href : null;
    return url ? { kind: "file", url, name: safeName(typeof c.title === "string" ? c.title : "", "file") } : null;
  }
  if (type === "chat.recommended" || type === "chat.link") return m.url ? { kind: "text", text: m.url } : null;
  if (type === "webchat" && typeof m.source?.content === "string") return m.text.trim() ? { kind: "text", text: m.text } : null;
  if (!m.source && m.text.trim() && !m.text.startsWith("[")) return { kind: "text", text: m.text };
  return null;
}
