import { homedir } from "node:os";
import { T } from "./i18n.ts";
import { basename, extname } from "node:path";

export const PHOTO_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

export type AttachmentRequest = {
  paths: string[];
  caption: string;
  kind: "photo" | "file";
  confirm: boolean;
};

export type ParseResult = AttachmentRequest | { error: string } | null;

function readPath(input: string): { path: string; rest: string; quoted: boolean } | null {
  const text = input.trimStart();
  if (!text) return null;
  const quote = text[0];
  if (quote === "'" || quote === '"') {
    const end = text.indexOf(quote, 1);
    if (end === -1) return null;
    return { path: text.slice(1, end), rest: text.slice(end + 1), quoted: true };
  }
  let path = "";
  let i = 0;
  for (; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\\" && i + 1 < text.length) {
      path += text[++i];
      continue;
    }
    if (/\s/.test(c)) break;
    path += c;
  }
  return { path, rest: text.slice(i), quoted: false };
}

function readExisting(input: string, exists: (path: string) => boolean, home: string): { path: string; rest: string } | null {
  const first = readPath(input);
  if (!first || !first.path) return null;
  let path = expandHome(first.path, home);
  if (exists(path)) return { path, rest: first.rest };
  if (first.quoted) return null;
  let rest = first.rest;
  for (let extra = 0; extra < 8; extra++) {
    const next = /^(\s+)(\S+)/.exec(rest);
    if (!next) break;
    path = `${path}${next[1]}${next[2]}`;
    rest = rest.slice(next[0].length);
    if (exists(path)) return { path, rest };
  }
  return null;
}

function readPaths(input: string, exists: (path: string) => boolean, home: string): { paths: string[]; caption: string } | null {
  const paths: string[] = [];
  let rest = input;
  while (paths.length < 20) {
    const next = readExisting(rest, exists, home);
    if (!next) break;
    paths.push(next.path);
    rest = next.rest;
  }
  return paths.length ? { paths, caption: rest.trim() } : null;
}

function kindOf(paths: string[]): "photo" | "file" {
  return paths.every((p) => attachmentKind(p) === "photo") ? "photo" : "file";
}

function expandHome(path: string, home: string): string {
  if (path === "~") return home;
  return path.startsWith("~/") ? home + path.slice(1) : path;
}

export function attachmentKind(path: string): "photo" | "file" {
  return PHOTO_EXTENSIONS.includes(extname(path).slice(1).toLowerCase()) ? "photo" : "file";
}

export function parseAttachment(
  text: string,
  exists: (path: string) => boolean,
  home: string = homedir(),
): ParseResult {
  const command = /^\/(photo|file)(?:\s+|$)/.exec(text);
  if (command) {
    const args = text.slice(command[0].length);
    const first = readPath(args);
    if (!first || !first.path) return { error: T.attachmentUsage(command[1]!) };
    const parsed = readPaths(args, exists, home);
    if (!parsed) return { error: T.fileNotFound(first.path) };
    const kind = command[1] === "photo" ? "photo" : "file";
    const notPhoto = parsed.paths.find((p) => attachmentKind(p) !== "photo");
    if (kind === "photo" && notPhoto) return { error: T.notAPhoto(PHOTO_EXTENSIONS.join(", "), basename(notPhoto)) };
    return { paths: parsed.paths, caption: parsed.caption, kind, confirm: false };
  }
  const trimmed = text.trim();
  if (!trimmed.startsWith("/") && !trimmed.startsWith("~") && !trimmed.startsWith("'/") && !trimmed.startsWith('"/')) {
    return null;
  }
  const parsed = readPaths(trimmed, exists, home);
  if (!parsed) return null;
  return { paths: parsed.paths, caption: parsed.caption, kind: kindOf(parsed.paths), confirm: true };
}
