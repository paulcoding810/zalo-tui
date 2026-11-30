import { Box, Text } from "ink";
import { T } from "../i18n.ts";
import { paint } from "./theme.ts";

type HelpLine = { title: string } | { key: string; text: string };

function helpLines(): HelpLine[] {
  return T.help.flatMap(([title, rows]) => [{ title }, ...rows.map(([key, text]) => ({ key, text }))]);
}

export function helpLineCount(): number {
  return helpLines().length;
}

export function HelpPane({ width, height, offset }: { width: number; height: number; offset: number }) {
  const LINES = helpLines();
  const keyWidth = Math.max(...T.help.flatMap(([, rows]) => rows.map(([k]) => Array.from(k).length))) + 2;
  const start = Math.max(0, Math.min(offset, LINES.length - height));
  const more = start + height < LINES.length;
  return (
    <Box flexDirection="column" flexGrow={1} width={width} height={height + 2} borderStyle="round" borderColor={paint("cyan")}>
      <Box position="absolute" marginTop={-1} marginLeft={1}>
        <Text bold>{T.helpTitle(start > 0 || more)}</Text>
      </Box>
      {LINES.slice(start, start + height).map((line, i) =>
        "title" in line ? (
          <Text key={i} color={paint("cyan")} bold wrap="truncate-end">
            {line.title}
          </Text>
        ) : (
          <Text key={i} wrap="truncate-end">
            {"  "}
            <Text color={paint("yellow")}>{line.key.padEnd(keyWidth)}</Text>
            {line.text}
          </Text>
        ),
      )}
    </Box>
  );
}
