import { Box, Text, useInput, usePaste } from "ink";
import { T } from "../i18n.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { commandSuggestions, type CommandSuggestion } from "../commands.ts";
import { EVERYONE, filterMembers, mentionQuery, type Member } from "../mentions.ts";
import { composerLines, composerWindow, cursorLine, verticalMove, wordStart } from "./composerLayout.ts";
import { paint } from "./theme.ts";
import { readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { completePath, completedDraft, pathArgument, type DirEntry, type PathCompletion } from "../attachment.ts";

function listDir(dir: string): DirEntry[] | null {
  try {
    return readdirSync(dir, { withFileTypes: true }).map((e) => {
      let isDir = e.isDirectory();
      if (!isDir && e.isSymbolicLink()) {
        try {
          isDir = statSync(join(dir, e.name)).isDirectory();
        } catch {}
      }
      return { name: e.name, dir: isDir };
    });
  } catch {
    return null;
  }
}

type Draft = { chars: string[]; cursor: number; picks: Member[] };

type Props = {
  draftKey: string | null;
  active: boolean;
  enabled: boolean;
  error?: string;
  width: number;
  maxRows: number;
  maxHeight: number;
  onHeight: (rows: number) => void;
  members?: Member[] | null;
  onMentionStart?: () => void;
  onSuggesting?: (open: boolean) => void;
  onClaimsTab?: (claims: boolean) => void;
  listDirectory?: (dir: string) => DirEntry[] | null;
  home?: string;
  onSending?: (sending: boolean) => void;
  onSubmit: (text: string, picks: Member[]) => Promise<boolean>;
  initialDrafts?: Record<string, string>;
  discard?: { key: string; seq: number } | null;
  onDraftsChange?: (drafts: Record<string, string>) => void;
};

export function Composer({
  draftKey,
  active,
  enabled,
  error,
  width,
  maxRows,
  maxHeight,
  onHeight,
  members,
  onMentionStart,
  onSuggesting,
  onClaimsTab,
  listDirectory = listDir,
  home = homedir(),
  onSending,
  onSubmit,
  initialDrafts = {},
  onDraftsChange,
  discard = null,
}: Props) {
  const [chars, setChars] = useState<string[]>(() => Array.from((draftKey && initialDrafts[draftKey]) || ""));
  const [cursor, setCursor] = useState(() => Array.from((draftKey && initialDrafts[draftKey]) || "").length);
  const [picks, setPicks] = useState<Member[]>([]);
  const live = useRef({ chars, cursor });
  live.current = { chars, cursor };
  const edit = (change: (chars: string[], cursor: number) => { chars: string[]; cursor: number }) => {
    const next = change(live.current.chars, live.current.cursor);
    live.current = next;
    setChars(next.chars);
    setCursor(next.cursor);
  };
  const [suggestion, setSuggestion] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [commandDismissed, setCommandDismissed] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [paths, setPaths] = useState<{ completion: PathCompletion; draft: string } | null>(null);
  const drafts = useRef(
    new Map<string, Draft>(
      Object.entries(initialDrafts)
        .filter(([key, text]) => key !== draftKey && text)
        .map(([key, text]) => [key, { chars: Array.from(text), cursor: Array.from(text).length, picks: [] }]),
    ),
  );
  const currentKey = useRef(draftKey);

  useEffect(() => {
    if (currentKey.current === draftKey) return;
    if (currentKey.current) {
      if (chars.length) drafts.current.set(currentKey.current, { chars, cursor, picks });
      else drafts.current.delete(currentKey.current);
    }
    const next = (draftKey && drafts.current.get(draftKey)) || { chars: [], cursor: 0, picks: [] };
    setChars(next.chars);
    setCursor(next.cursor);
    setPicks(next.picks);
    setDismissed(null);
    currentKey.current = draftKey;
  }, [draftKey]);

  useEffect(() => {
    if (!discard) return;
    drafts.current.delete(discard.key);
    if (currentKey.current === discard.key) {
      setChars([]);
      setCursor(0);
      setPicks([]);
    } else {
      setChars((c) => [...c]);
    }
  }, [discard?.seq]);

  useEffect(() => {
    const all: Record<string, string> = {};
    for (const [key, draft] of drafts.current) if (key !== currentKey.current && draft.chars.length) all[key] = draft.chars.join("");
    if (currentKey.current && chars.length) all[currentKey.current] = chars.join("");
    onDraftsChange?.(all);
  }, [chars, draftKey]);

  const insert = (text: string) => {
    const add = Array.from(text.replace(/\r\n?/g, "\n"));
    edit((c, at) => ({ chars: [...c.slice(0, at), ...add, ...c.slice(at)], cursor: at + add.length }));
  };

  const lines = composerLines(chars, width - 3);
  const cursorRow = cursorLine(lines, cursor);

  const draft = chars.join("");
  const commands = active && commandDismissed !== draft ? commandSuggestions(draft) : [];
  const query = members && active && commands.length === 0 ? mentionQuery(chars, cursor) : null;
  const mentions = query && dismissed !== query.start ? filterMembers([...members!, EVERYONE], query.query) : [];
  const pathList = paths && paths.draft === draft ? paths.completion : null;
  const suggestions: { key: string; label: string; detail: string }[] = pathList
    ? pathList.matches.map((m) => ({ key: m.name, label: `${m.name}${m.dir ? "/" : ""}`, detail: "" }))
    : commands.length > 0
      ? commands.map((c) => ({ key: c.text, label: `/${c.text}${c.args ? ` ${c.args}` : ""}`, detail: c.desc }))
      : mentions.map((m) => ({ key: m.uid, label: `@${m.name}`, detail: m.alias ?? "" }));
  const chosen = Math.min(suggestion, Math.max(0, suggestions.length - 1));
  const status = sending ? ` ${T.sending}` : error ? ` ${error}` : "";
  const budget = Math.max(1, maxHeight - (status ? 1 : 0));
  const suggestionRows = Math.min(suggestions.length, Math.max(0, budget - 1));
  const suggestionTop = Math.min(Math.max(0, chosen - suggestionRows + 1), Math.max(0, suggestions.length - suggestionRows));
  const suggesting = suggestionRows > 0;
  const view = composerWindow(lines, cursor, Math.max(1, Math.min(maxRows, budget - suggestionRows)));
  useEffect(() => {
    if (!query) setDismissed(null);
  }, [!!query]);
  useEffect(() => {
    if (query) onMentionStart?.();
  }, [query?.start]);
  useEffect(() => {
    setSuggestion(0);
  }, [query?.start, query?.query, commands.length > 0 ? draft : ""]);
  useEffect(() => {
    onSuggesting?.(suggesting);
  }, [suggesting]);
  const atEnd = cursor === chars.length;
  const completion = useMemo(() => (active && atEnd && pathArgument(draft) ? completePath(draft, home, listDirectory) : null), [active, atEnd, draft]);
  const claimsTab = active && (!!pathList || (completion?.matches.length ?? 0) > 0);
  useEffect(() => {
    onClaimsTab?.(claimsTab);
  }, [claimsTab]);
  useEffect(() => {
    if (paths && paths.draft !== draft) setPaths(null);
  }, [draft]);
  useEffect(() => {
    onSending?.(sending);
  }, [sending]);

  const completeCommand = (command: CommandSuggestion) => {
    const add = Array.from(`/${command.text}${command.takesArg ? " " : ""}`);
    setChars(add);
    setCursor(add.length);
  };

  const accept = (member: Member) => {
    if (!query) return;
    const add = Array.from(`@${member.name} `);
    setChars((c) => [...c.slice(0, query.start), ...add, ...c.slice(cursor)]);
    setCursor(query.start + add.length);
    setPicks((p) => [...p, member]);
  };

  usePaste(insert, { isActive: active && !sending });

  useInput(
    (input, key) => {
      if (key.ctrl && input === "c") {
        if (live.current.chars.length === 0) return;
        edit(() => ({ chars: [], cursor: 0 }));
        setPicks([]);
        return;
      }
      if (key.tab && !pathList && pathArgument(live.current.chars.join("")) && live.current.cursor === live.current.chars.length) {
        const current = live.current.chars.join("");
        const completion = completePath(current, home, listDirectory);
        if (!completion || completion.matches.length === 0) return;
        const next = completion.matches.length === 1 ? completedDraft(completion, completion.matches[0]) : completedDraft(completion);
        const nextChars = Array.from(next);
        edit(() => ({ chars: nextChars, cursor: nextChars.length }));
        if (completion.matches.length > 1) {
          setSuggestion(0);
          setPaths({ completion, draft: next });
        }
        return;
      }
      if (suggesting) {
        if (key.upArrow) return setSuggestion(Math.max(0, chosen - 1));
        if (key.downArrow) return setSuggestion(Math.min(suggestions.length - 1, chosen + 1));
        if (pathList) {
          if (key.tab || (key.return && !key.shift && !key.meta)) {
            const nextChars = Array.from(completedDraft(pathList, pathList.matches[chosen]));
            setPaths(null);
            return edit(() => ({ chars: nextChars, cursor: nextChars.length }));
          }
          if (key.escape) return setPaths(null);
        } else if (commands.length > 0) {
          const command = commands[chosen]!;
          const complete = draft.trim() === `/${command.text}`;
          if (key.tab || (key.return && !key.shift && !key.meta && !complete)) return completeCommand(command);
          if (key.escape) return setCommandDismissed(draft);
        } else {
          if ((key.return && !key.shift && !key.meta) || key.tab) return accept(mentions[chosen]!);
          if (key.escape) return setDismissed(query!.start);
        }
      }
      if (key.return && (key.shift || key.meta)) return insert("\n");
      if (key.return || (key.ctrl && input === "v")) {
        const draft = live.current.chars.join("").trim();
        const text = key.return ? draft : `/paste ${draft}`.trim();
        if (!text || !enabled) return;
        const sentFrom = currentKey.current;
        setSending(true);
        void onSubmit(text, picks).then((ok) => {
          setSending(false);
          if (!ok) return;
          if (currentKey.current === sentFrom) {
            setChars([]);
            setCursor(0);
            setPicks([]);
          } else if (sentFrom) {
            drafts.current.delete(sentFrom);
          }
        });
        return;
      }
      if (key.leftArrow) return edit((c, at) => ({ chars: c, cursor: Math.max(0, at - 1) }));
      if (key.rightArrow) return edit((c, at) => ({ chars: c, cursor: Math.min(c.length, at + 1) }));
      if (key.home || (key.ctrl && input === "a")) return edit((c) => ({ chars: c, cursor: 0 }));
      if (key.end || (key.ctrl && input === "e")) return edit((c) => ({ chars: c, cursor: c.length }));
      if (key.ctrl && input === "u") return edit((c, at) => ({ chars: c.slice(at), cursor: 0 }));
      if ((key.ctrl && input === "w") || (key.meta && (key.backspace || key.delete))) {
        return edit((c, at) => {
          const start = wordStart(c, at);
          return { chars: [...c.slice(0, start), ...c.slice(at)], cursor: start };
        });
      }
      if (key.upArrow || key.downArrow) {
        const next = verticalMove(lines, chars, cursor, key.upArrow ? -1 : 1);
        if (next !== null) setCursor(next);
        return;
      }
      if (key.backspace || key.delete) {
        return edit((c, at) => (at === 0 ? { chars: c, cursor: at } : { chars: [...c.slice(0, at - 1), ...c.slice(at)], cursor: at - 1 }));
      }
      if (key.ctrl || key.meta || key.tab || key.escape || key.upArrow || key.downArrow) return;
      if (key.pageUp || key.pageDown) return;
      if (input) insert(input);
    },
    { isActive: active && !sending },
  );

  const placeholder = chars.length === 0 && !active;
  const visibleRows = placeholder ? 1 : view.rows;
  const height = visibleRows + (status ? 1 : 0) + suggestionRows;
  useEffect(() => {
    onHeight(height);
  }, [height]);

  return (
    <Box flexDirection="column">
      {suggestions.slice(suggestionTop, suggestionTop + suggestionRows).map((item, j) => {
        const i = suggestionTop + j;
        return (
          <Text key={item.key} wrap="truncate-end">
            <Text color={paint("cyan")}>{i === chosen ? "▶ " : "  "}</Text>
            <Text inverse={i === chosen}>{item.label}</Text>
            {item.detail ? <Text dimColor>{`  ${item.detail}`}</Text> : null}
            {j === 0 ? <Text dimColor>{`  · ${commands.length > 0 ? T.commandHint : T.mentionHint}`}</Text> : null}
          </Text>
        );
      })}
      {placeholder ? (
        <Text wrap="truncate-end">
          <Text color={paint("gray")}>{"> "}</Text>
          <Text dimColor>{enabled ? T.composerIdle : T.composerDisabled}</Text>
        </Text>
      ) : (
        lines.slice(view.top, view.top + view.rows).map((line, i) => {
          const row = view.top + i;
          const hasCursor = active && row === cursorRow;
          const text = chars.slice(line.start, line.end).join("");
          const offset = cursor - line.start;
          const at = hasCursor ? (chars[cursor] === undefined || chars[cursor] === "\n" ? " " : chars[cursor]!) : "";
          return (
            <Text key={row} wrap="truncate-end">
              <Text color={paint(active ? "cyan" : "gray")}>{row === 0 ? "> " : view.top > 0 && i === 0 ? "↑ " : "  "}</Text>
              {hasCursor ? (
                <>
                  {Array.from(text).slice(0, offset).join("")}
                  <Text inverse>{at}</Text>
                  {Array.from(text).slice(offset + 1).join("")}
                </>
              ) : (
                text
              )}
            </Text>
          );
        })
      )}
      {status ? (
        <Text color={paint(sending ? undefined : "red")} dimColor={sending} wrap="truncate-end">
          {status}
        </Text>
      ) : null}
    </Box>
  );
}
