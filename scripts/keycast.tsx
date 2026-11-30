import { useEffect, useState } from "react";
import { Box, Text, useInput, useWindowSize, type Key } from "ink";
import stringWidth from "string-width";

type Token = { label: string; at: number; typed: boolean };

const SHOW_MS = 2500;
const MERGE_MS = 300;

export function keyLabel(input: string, key: Key): { label: string; typed: boolean } | null {
  if (key.return) return { label: "Enter", typed: false };
  if (key.escape) return { label: "Esc", typed: false };
  if (key.tab) return { label: key.shift ? "Shift+Tab" : "Tab", typed: false };
  if (key.backspace || key.delete) return { label: "⌫", typed: false };
  if (key.upArrow) return { label: "↑", typed: false };
  if (key.downArrow) return { label: "↓", typed: false };
  if (key.leftArrow) return { label: "←", typed: false };
  if (key.rightArrow) return { label: "→", typed: false };
  if (key.pageUp) return { label: "PgUp", typed: false };
  if (key.pageDown) return { label: "PgDn", typed: false };
  if (key.ctrl && input) return { label: `Ctrl+${input.toUpperCase()}`, typed: false };
  if (key.meta && input) return { label: `Alt+${input}`, typed: false };
  if (!input || input.startsWith("\x1b")) return null;
  return { label: input, typed: true };
}

export function pushToken(tokens: Token[], next: { label: string; typed: boolean }, now: number): Token[] {
  const last = tokens[tokens.length - 1];
  if (last && next.typed && last.typed && now - last.at < MERGE_MS) {
    return [...tokens.slice(0, -1), { label: last.label + next.label, at: now, typed: true }];
  }
  return [...tokens, { label: next.label, at: now, typed: next.typed }].slice(-6);
}

export function Keycast() {
  const [tokens, setTokens] = useState<Token[]>([]);
  const [, tick] = useState(0);
  const { columns } = useWindowSize();
  useInput((input, key) => {
    const next = keyLabel(input, key);
    if (next) setTokens((t) => pushToken(t, next, Date.now()));
  });
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, []);
  const now = Date.now();
  const shown = tokens.filter((t) => now - t.at < SHOW_MS);
  if (shown.length === 0) return null;
  const text = shown.map((t) => (t.typed && t.label.length > 1 ? `“${t.label}”` : t.label)).join("  ");
  const width = stringWidth(text) + 4;
  return (
    <Box position="absolute" marginTop={1} marginLeft={Math.max(0, columns - width - 2)}>
      <Box borderStyle="round" borderColor="magenta" paddingX={1} backgroundColor="default">
        <Text bold color="magenta">
          {text}
        </Text>
      </Box>
    </Box>
  );
}
