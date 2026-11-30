import { Box, Text, useWindowSize } from "ink";
import stringWidth from "string-width";
import { T } from "../i18n.ts";
import type { RenderedQR } from "../qr.ts";
import { paint } from "./theme.ts";

type Props = {
  qr: RenderedQR | null;
  status: string;
  notice?: string;
};

export type LoginLayout = "full" | "compact" | "too-small";

export function loginLayout(qrText: string, columns: number, rows: number, chrome: number): { layout: LoginLayout; width: number; height: number } {
  const lines = qrText.split("\n");
  const width = Math.max(...lines.map((l) => stringWidth(l))) + 2;
  const height = lines.length;
  if (width > columns) return { layout: "too-small", width, height: height + 1 };
  if (height + chrome <= rows) return { layout: "full", width, height };
  if (height + 1 <= rows) return { layout: "compact", width, height: height + 1 };
  return { layout: "too-small", width, height: height + 1 };
}

export function LoginScreen({ qr, status, notice }: Props) {
  const { columns, rows } = useWindowSize();
  const chrome = 4 + (notice ? 1 : 0);
  const fit = qr?.text ? loginLayout(qr.text, columns, rows, chrome) : null;
  if (qr?.text && fit && fit.layout === "compact") {
    return (
      <Box flexDirection="column" paddingX={1}>
        <Text>{qr.text}</Text>
        <Text color={paint("green")} wrap="truncate-end">{status || T.scanPrompt}</Text>
      </Box>
    );
  }
  return (
    <Box flexDirection="column" paddingX={1}>
      <Text bold color={paint("cyan")}>
        {T.appTitle}
      </Text>
      {notice ? <Text color={paint("yellow")}>{notice}</Text> : null}
      <Text>{T.scanPrompt}</Text>
      {qr?.text && fit?.layout === "full" ? <Text>{qr.text}</Text> : null}
      {qr?.text && fit?.layout === "too-small" ? <Text color={paint("yellow")}>{T.qrTooSmall(fit.width, fit.height, qr.path)}</Text> : null}
      {qr && !qr.text ? <Text>{T.qrFallback(qr.path)}</Text> : null}
      {!qr ? <Text dimColor>{T.requestingQr}</Text> : null}
      <Text color={paint("green")}>{status}</Text>
      <Text dimColor>{T.quitHint}</Text>
    </Box>
  );
}
