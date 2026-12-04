import { Box, Text } from "ink";
import { fitWidth } from "../format.ts";
import { T } from "../i18n.ts";
import type { Thread } from "../store.ts";
import { paint, frame } from "./theme.ts";

type Props = {
  threads: Thread[];
  selected: number;
  activeKey: string | null;
  unread: Record<string, number>;
  muted?: Record<string, number>;
  drafts?: Set<string>;
  marked?: Record<string, true>;
  pinned?: string[];
  filter: string;
  filtering: boolean;
  focused: boolean;
  width: number;
  height: number;
  lookup?: boolean;
  info?: { current: { start: number; headerRows: number } };
};

const NO_DRAFTS = new Set<string>();

export function ChatList({ threads, selected, activeKey, unread, muted = {}, drafts = NO_DRAFTS, marked = {}, pinned = [], filter, filtering, focused, width, height, lookup = false, info }: Props) {
  const showFilter = filtering || filter.length > 0;
  const headerRows = (showFilter ? 1 : 0) + (lookup ? 1 : 0);
  const rows = Math.max(1, height - headerRows);
  const start = Math.min(Math.max(0, selected - Math.floor(rows / 2)), Math.max(0, threads.length - rows));
  const visible = threads.slice(start, start + rows);
  if (info) info.current = { start, headerRows };
  const inner = width - 4;
  const now = Date.now();

  return (
    <Box
      flexDirection="column"
      width={width}
      height={height + 2}
      {...frame(focused)}
    >
      {showFilter ? (
        <Text color={paint("yellow")} wrap="truncate-end">
          / {filter}
          {filtering ? "▏" : ""}
        </Text>
      ) : null}
      {lookup ? (
        <Text color={paint("cyan")} wrap="truncate-end">
          {visible.length ? T.lookupHintWithChats : T.lookupHint}
        </Text>
      ) : null}
      {visible.length === 0 && !lookup ? <Text dimColor wrap="truncate-end">{T.noChats}</Text> : null}
      {visible.map((t, i) => {
        const index = start + i;
        const count = unread[t.key] ?? 0;
        const badge = count > 0 ? ` ${count > 99 ? "99+" : count}` : marked[t.key] ? " ●" : "";
        const draft = drafts.has(t.key) ? " ✎" : "";
        const pin = pinned.includes(t.key) ? " ⇡" : "";
        const label = `${t.kind === "group" ? "#" : " "}${t.name}`;
        const room = Math.max(1, inner - 1 - badge.length - draft.length - pin.length);
        const name = fitWidth(label, room);
        const isSelected = index === selected && !lookup;
        const isMuted = (muted[t.key] ?? 0) > now;
        return (
          <Box key={t.key} width={inner + 1} height={1} overflow="hidden">
            <Text color={paint(isSelected ? "cyan" : undefined)}>{isSelected ? "▶" : " "}</Text>
            <Text
              bold={count > 0 || !!marked[t.key] || t.key === activeKey}
              inverse={isSelected && focused}
              dimColor={isMuted && !(isSelected && focused)}
              wrap="truncate-end"
            >
              {name}
            </Text>
            <Box flexGrow={1} />
            {pin ? <Text dimColor>{pin}</Text> : null}
            {draft ? <Text dimColor>{draft}</Text> : null}
            {badge ? <Text color={paint("red")}>{badge}</Text> : null}
          </Box>
        );
      })}
    </Box>
  );
}
