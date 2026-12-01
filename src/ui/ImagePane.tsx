import { useEffect, useState } from "react";
import { Box, Text } from "ink";
import { T } from "../i18n.ts";
import { kittyDelete, renderImage, type ImageMode, type RenderedImage } from "../image.ts";
import { paint } from "./theme.ts";

type Props = {
  url: string;
  index: number;
  total: number;
  width: number;
  height: number;
  mode: Exclude<ImageMode, "off">;
  truecolor: boolean;
  fetchImage: (url: string) => Promise<Buffer>;
  write?: (data: string) => void;
  title?: string;
};

const cache = new Map<string, Promise<Buffer>>();

function load(url: string, fetchImage: (url: string) => Promise<Buffer>): Promise<Buffer> {
  const hit = cache.get(url);
  if (hit) return hit;
  const data = fetchImage(url);
  cache.set(url, data);
  data.catch(() => cache.delete(url));
  while (cache.size > 8) cache.delete(cache.keys().next().value!);
  return data;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function ImagePane({ url, index, total, width, height, mode, truecolor, fetchImage, write = (d) => process.stdout.write(d), title }: Props) {
  const [image, setImage] = useState<RenderedImage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cols = Math.max(1, width - 4);
  const rows = Math.max(1, height);

  useEffect(() => {
    let cancelled = false;
    let shown: RenderedImage | null = null;
    setError(null);
    load(url, fetchImage)
      .then((data) => renderImage(data, mode, cols, rows, truecolor))
      .then((rendered) => {
        if (cancelled) return;
        shown = rendered;
        if (rendered.transmit) write(rendered.transmit);
        setImage(rendered);
      })
      .catch((e) => {
        if (!cancelled) setError(T.imageFailed(errorText(e)));
      });
    return () => {
      cancelled = true;
      if (shown?.id !== undefined) write(kittyDelete(shown.id));
      setImage(null);
    };
  }, [url, cols, rows, mode]);

  return (
    <Box flexDirection="column" flexGrow={1} width={width} height={height + 2} borderStyle="round" borderColor={paint("cyan")}>
      <Box position="absolute" marginTop={-1} marginLeft={1}>
        <Text bold wrap="truncate-end">
          {title ?? T.imageTitle(index, total)}
        </Text>
      </Box>
      <Box flexDirection="column" flexGrow={1} alignItems="center" justifyContent="center">
        {error ? <Text color={paint("yellow")}>{error}</Text> : null}
        {!error && !image ? <Text dimColor>{T.imageLoading}</Text> : null}
        {!error && image ? image.lines.map((line, i) => <Text key={i}>{line}</Text>) : null}
      </Box>
    </Box>
  );
}
