import { Box, Text } from "ink";
import { T } from "../i18n.ts";
import type { RenderedQR } from "../qr.ts";

type Props = {
  qr: RenderedQR | null;
  status: string;
  notice?: string;
};

export function LoginScreen({ qr, status, notice }: Props) {
  return (
    <Box flexDirection="column" paddingX={1}>
      <Text bold color="cyan">
        {T.appTitle}
      </Text>
      {notice ? <Text color="yellow">{notice}</Text> : null}
      <Text>{T.scanPrompt}</Text>
      {qr && "text" in qr ? <Text>{qr.text}</Text> : null}
      {qr && "path" in qr ? <Text>{T.qrFallback(qr.path)}</Text> : null}
      {!qr ? <Text dimColor>{T.requestingQr}</Text> : null}
      <Text color="green">{status}</Text>
      <Text dimColor>{T.quitHint}</Text>
    </Box>
  );
}
