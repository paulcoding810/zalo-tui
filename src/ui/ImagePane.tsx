import { useEffect, useState } from "react";
import { Box, Text } from "ink";
import { T } from "../i18n.ts";
import { kittyDelete, renderImage, type ImageMode, type RenderedImage } from "../image.ts";
import { paint } from "./theme.ts";
import stringWidth from "string-width";
import { fitWidth } from "../format.ts";
import { TERMINAL_BACKGROUND } from "./Popup.tsx";

export type ImageArea = { left: number; top: number; width: number; height: number };

type Props = {
  url: string;
  index: number;
  total: number;
  area: ImageArea;
  mode: Exclude<ImageMode, "off">;
  truecolor: boolean;
  fetchImage: (url: string) => Promise<Buffer>;
  write?: (data: string) => void;
  title?: string;
};

const MIN_WIDTH = 30;
const PLACEHOLDER_ROWS = 1;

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

const SNAP = 2;

export function imageFrame(area: ImageArea, content: { cols: number; rows: number } | null, title = ""): ImageArea {
  let width = Math.min(area.width, Math.max(MIN_WIDTH, (content?.cols ?? 0) + 4, stringWidth(title.trim()) + 6));
  let height = Math.min(area.height, (content?.rows ?? PLACEHOLDER_ROWS) + 2);
  if (area.width - width <= SNAP) width = area.width;
  if (area.height - height <= SNAP) height = area.height;
  return {
    left: area.left + Math.max(0, Math.floor((area.width - width) / 2)),
    top: area.top + Math.max(0, Math.floor((area.height - height) / 2)),
    width,
    height,
  };
}

export function ImagePane({ url, index, total, area, mode, truecolor, fetchImage, write = (d) => process.stdout.write(d), title }: Props) {
  const [image, setImage] = useState<RenderedImage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cols = Math.max(1, area.width - 4);
  const rows = Math.max(1, area.height - 2);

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

  const heading = title ?? T.imageTitle(index, total);
  const frame = imageFrame(area, !error && image ? image : null, heading);
  return (
    <Box
      position="absolute"
      marginLeft={frame.left}
      marginTop={frame.top}
      width={frame.width}
      height={frame.height}
      flexDirection="column"
      borderStyle="round"
      borderColor={paint("cyan")}
      backgroundColor={TERMINAL_BACKGROUND}
    >
      <Box position="absolute" marginTop={-1} marginLeft={1}>
        <Text bold>{` ${fitWidth(heading.trim(), Math.max(1, frame.width - 6))} `}</Text>
      </Box>
      <Box flexDirection="column" flexGrow={1} alignItems="center" justifyContent="center">
        {error ? <Text color={paint("yellow")} wrap="truncate-end">{error}</Text> : null}
        {!error && !image ? <Text dimColor>{T.imageLoading}</Text> : null}
        {!error && image ? image.lines.map((line, i) => <Text key={i}>{line}</Text>) : null}
      </Box>
    </Box>
  );
}
