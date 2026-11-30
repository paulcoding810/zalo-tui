import { Box, Text } from "ink";
import { T } from "../i18n.ts";
import { reactionIcon, type ReactionOption, reactionName } from "../reactions.ts";
import { listWindow, Popup, type PopupFrame } from "./Popup.tsx";
import { paint } from "./theme.ts";

export const QUICK_REACTIONS = ["/-heart", "/-strong", ":>", ":o", ":-((", ":-h"];
export const QUICK_CELL_WIDTH = 6;
export const REACTION_LIST_TOP = 2;

export function reactionLayout(height: number): { showQuery: boolean; listRows: number; showFooter: boolean } {
  const inner = Math.max(0, height - 2);
  const showQuery = inner >= 2;
  const showFooter = inner >= 4;
  return { showQuery, showFooter, listRows: Math.max(0, inner - 1 - (showQuery ? 1 : 0) - (showFooter ? 1 : 0)) };
}

export function ReactionPopup({
  frame,
  query,
  cursor,
  results,
}: {
  frame: PopupFrame;
  query: string;
  cursor: number;
  results: ReactionOption[];
}) {
  const { showQuery, listRows, showFooter } = reactionLayout(frame.height);
  const start = listWindow(cursor, results.length, listRows);
  const visible = results.slice(start, start + listRows);
  return (
    <Popup frame={frame} title={T.reactTitle}>
      <Text wrap="truncate-end">{QUICK_REACTIONS.map((code, i) => `${i + 1} ${reactionIcon(code)}`.padEnd(QUICK_CELL_WIDTH - 1)).join(" ")}</Text>
      {showQuery ? (
        <Text wrap="truncate-end">
          <Text color={paint("yellow")}>/ {query}▏</Text>
          {query ? "" : <Text dimColor>{T.reactSearch}</Text>}
        </Text>
      ) : null}
      {listRows > 0 && visible.length === 0 ? <Text dimColor>{T.reactNoMatch}</Text> : null}
      {visible.map((r, i) => (
        <Text key={r.code} wrap="truncate-end" inverse={start + i === cursor}>
          {`${start + i === cursor ? "▶" : " "} ${r.emoji} ${reactionName(r)}`}
        </Text>
      ))}
      {showFooter ? (
        <>
          <Box flexGrow={1} />
          <Text dimColor wrap="truncate-end">
            {T.reactFooter}
          </Text>
        </>
      ) : null}
    </Popup>
  );
}
