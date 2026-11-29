import { parseAttachment, type AttachmentRequest } from "./attachment.ts";
import { isLang, T, type Lang } from "./i18n.ts";

export type InputAction =
  | { kind: "text"; text: string }
  | { kind: "attachment"; request: AttachmentRequest }
  | { kind: "help" }
  | { kind: "cache"; enabled: boolean }
  | { kind: "paste"; caption: string }
  | { kind: "lang"; lang: Lang }
  | { kind: "error"; message: string };

export const COMMANDS = ["photo", "file", "help", "cache", "paste", "lang"];

export function classifyInput(text: string, isFile: (path: string) => boolean, home?: string): InputAction {
  if (text.startsWith("//")) return { kind: "text", text: text.slice(1) };
  const attachment = parseAttachment(text, isFile, home);
  if (attachment) return "error" in attachment ? { kind: "error", message: attachment.error } : { kind: "attachment", request: attachment };
  const command = /^\/([a-z]+)(?:\s|$)/i.exec(text);
  if (!command) return { kind: "text", text };
  if (command[1]!.toLowerCase() === "help") return { kind: "help" };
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
