import { parseAttachment, type AttachmentRequest } from "./attachment.ts";
import { isLang, T, type Lang } from "./i18n.ts";

export type InputAction =
  | { kind: "text"; text: string }
  | { kind: "attachment"; request: AttachmentRequest }
  | { kind: "help" }
  | { kind: "cache"; enabled: boolean }
  | { kind: "paste"; caption: string }
  | { kind: "lang"; lang: Lang }
  | { kind: "logout" }
  | { kind: "deleteChat" }
  | { kind: "settings" }
  | { kind: "sticker"; query: string }
  | { kind: "gif"; query: string }
  | { kind: "pins" }
  | { kind: "members" }
  | { kind: "requests" }
  | { kind: "sync"; days: number }
  | { kind: "addFriend"; greeting: string }
  | { kind: "error"; message: string };

export const COMMANDS = ["photo", "file", "help", "cache", "paste", "lang", "logout", "delete", "settings", "sticker", "gif", "pins", "members", "requests", "add", "sync"];

export function classifyInput(text: string, isFile: (path: string) => boolean, home?: string): InputAction {
  if (text.startsWith("//")) return { kind: "text", text: text.slice(1) };
  const attachment = parseAttachment(text, isFile, home);
  if (attachment) return "error" in attachment ? { kind: "error", message: attachment.error } : { kind: "attachment", request: attachment };
  const command = /^\/([a-z]+)(?:\s|$)/i.exec(text);
  if (!command) return { kind: "text", text };
  if (command[1]!.toLowerCase() === "help") return { kind: "help" };
  if (command[1]!.toLowerCase() === "logout") return { kind: "logout" };
  if (command[1]!.toLowerCase() === "delete") return { kind: "deleteChat" };
  if (command[1]!.toLowerCase() === "settings") return { kind: "settings" };
  if (command[1]!.toLowerCase() === "pins") return { kind: "pins" };
  if (command[1]!.toLowerCase() === "members") return { kind: "members" };
  if (command[1]!.toLowerCase() === "requests") return { kind: "requests" };
  if (command[1]!.toLowerCase() === "sync") {
    const arg = text.slice(command[0].length).trim();
    if (!arg) return { kind: "sync", days: 14 };
    const days = Number(arg);
    return Number.isInteger(days) && days >= 1 && days <= 365 ? { kind: "sync", days } : { kind: "error", message: T.syncUsage };
  }
  if (command[1]!.toLowerCase() === "add") return { kind: "addFriend", greeting: text.slice(command[0].length).trim() };
  if (command[1]!.toLowerCase() === "sticker") {
    const query = text.slice(command[0].length).trim();
    return query ? { kind: "sticker", query } : { kind: "error", message: T.stickerUsage };
  }
  if (command[1]!.toLowerCase() === "gif") {
    const query = text.slice(command[0].length).trim();
    return query ? { kind: "gif", query } : { kind: "error", message: T.gifUsage };
  }
  if (command[1]!.toLowerCase() === "paste") return { kind: "paste", caption: text.slice(command[0].length).trim() };
  if (command[1]!.toLowerCase() === "cache") {
    const arg = text.slice(command[0].length).trim().toLowerCase();
    if (arg === "on" || arg === "off") return { kind: "cache", enabled: arg === "on" };
    return { kind: "error", message: T.cacheUsage };
  }
  if (command[1]!.toLowerCase() === "lang") {
    const arg = text.slice(command[0].length).trim().toLowerCase();
    return isLang(arg) ? { kind: "lang", lang: arg } : { kind: "error", message: T.langUsage };
  }
  return { kind: "error", message: T.unknownCommand(command[1]!) };
}

export type CommandSuggestion = { text: string; args: string; desc: string; takesArg: boolean };

const SUGGESTIONS: { text: string; args: string; desc: keyof typeof T.commandDesc; takesArg: boolean }[] = [
  { text: "photo", args: "<path> [caption]", desc: "photo", takesArg: true },
  { text: "file", args: "<path> [caption]", desc: "file", takesArg: true },
  { text: "paste", args: "[caption]", desc: "paste", takesArg: true },
  { text: "sticker", args: "<word>", desc: "sticker", takesArg: true },
  { text: "gif", args: "<word>", desc: "gif", takesArg: true },
  { text: "cache on", args: "", desc: "cacheOn", takesArg: false },
  { text: "cache off", args: "", desc: "cacheOff", takesArg: false },
  { text: "lang vi", args: "", desc: "langVi", takesArg: false },
  { text: "lang en", args: "", desc: "langEn", takesArg: false },
  { text: "settings", args: "", desc: "settings", takesArg: false },
  { text: "pins", args: "", desc: "pins", takesArg: false },
  { text: "members", args: "", desc: "members", takesArg: false },
  { text: "requests", args: "", desc: "requests", takesArg: false },
  { text: "sync", args: "[days]", desc: "sync", takesArg: true },
  { text: "add", args: "[greeting]", desc: "addFriend", takesArg: true },
  { text: "delete", args: "", desc: "deleteChat", takesArg: false },
  { text: "logout", args: "", desc: "logout", takesArg: false },
  { text: "help", args: "", desc: "help", takesArg: false },
];

export function commandSuggestions(draft: string): CommandSuggestion[] {
  if (!draft.startsWith("/") || draft.startsWith("//") || draft.includes("\n")) return [];
  const typed = draft.slice(1).toLowerCase();
  return SUGGESTIONS.filter((c) => c.text.startsWith(typed) && !(c.takesArg && typed.length > c.text.length)).map((c) => ({
    text: c.text,
    args: c.args,
    desc: T.commandDesc[c.desc],
    takesArg: c.takesArg,
  }));
}
