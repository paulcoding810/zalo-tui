import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { imageSize } from "image-size";
import { PNG } from "pngjs";
import { stickerId, type ChatMessage, type StickerInfo } from "./store.ts";

export type ImageMode = "kitty" | "blocks" | "off";

export type RenderedImage = { lines: string[]; cols: number; rows: number; transmit?: string; id?: number };

const PHOTO_TYPES = new Set(["chat.photo", "chat.doodle", "chat.gif"]);
const MAX_PIXELS = 1200;
const PLACEHOLDER = "\u{10EEEE}";
const DIACRITICS = "0305 030D 030E 0310 0312 033D 033E 033F 0346 034A 034B 034C 0350 0351 0352 0357 035B 0363 0364 0365 0366 0367 0368 0369 036A 036B 036C 036D 036E 036F 0483 0484 0485 0486 0487 0592 0593 0594 0595 0597 0598 0599 059C 059D 059E 059F 05A0 05A1 05A8 05A9 05AB 05AC 05AF 05C4 0610 0611 0612 0613 0614 0615 0616 0617 0657 0658 0659 065A 065B 065D 065E 06D6 06D7 06D8 06D9 06DA 06DB 06DC 06DF 06E0 06E1 06E2 06E4 06E7 06E8 06EB 06EC 0730 0732 0733 0735 0736 073A 073D 073F 0740 0741 0743 0745 0747 0749 074A 07EB 07EC 07ED 07EE 07EF 07F0 07F1 07F3 0816 0817 0818 0819 081B 081C 081D 081E 081F 0820 0821 0822 0823 0825 0826 0827 0829 082A 082B 082C 082D 0951 0953 0954 0F82 0F83 0F86 0F87 135D 135E 135F 17DD 193A 1A17 1A75 1A76 1A77 1A78 1A79 1A7A 1A7B 1A7C 1B6B 1B6D 1B6E 1B6F 1B70 1B71 1B72 1B73 1CD0 1CD1 1CD2 1CDA 1CDB 1CE0 1DC0 1DC1 1DC3 1DC4 1DC5 1DC6 1DC7 1DC8 1DC9 1DCB 1DCC 1DD1 1DD2 1DD3 1DD4 1DD5 1DD6 1DD7 1DD8 1DD9 1DDA 1DDB 1DDC 1DDD 1DDE 1DDF 1DE0 1DE1 1DE2 1DE3 1DE4 1DE5 1DE6 1DFE 20D0 20D1 20D4 20D5 20D6 20D7 20DB 20DC 20E1 20E7 20E9 20F0 2CEF 2CF0 2CF1 2DE0 2DE1 2DE2 2DE3 2DE4 2DE5 2DE6 2DE7 2DE8 2DE9 2DEA 2DEB 2DEC 2DED 2DEE 2DEF 2DF0 2DF1 2DF2 2DF3 2DF4 2DF5 2DF6 2DF7 2DF8 2DF9 2DFA 2DFB 2DFC 2DFD 2DFE 2DFF A66F A67C A67D A6F0 A6F1 A8E0 A8E1 A8E2 A8E3 A8E4 A8E5 A8E6 A8E7 A8E8 A8E9 A8EA A8EB A8EC A8ED A8EE A8EF A8F0 A8F1 AAB0 AAB2 AAB3 AAB7 AAB8 AABE AABF AAC1 FE20 FE21 FE22 FE23 FE24 FE25 FE26 10A0F 10A38 1D185 1D186 1D187 1D188 1D189 1D1AA 1D1AB 1D1AC 1D1AD 1D242 1D243 1D244".split(" ").map((h) => String.fromCodePoint(parseInt(h, 16)));

function webUrl(value: unknown): string | null {
  return typeof value === "string" && /^https?:\/\/\S+$/.test(value.trim()) ? value.trim() : null;
}

export function photoUrl(m: ChatMessage, stickers: Record<string, StickerInfo> = {}): string | null {
  const sticker = stickerId(m);
  if (sticker) return webUrl(stickers[sticker]?.url);
  if (m.recalled || !m.source || !PHOTO_TYPES.has(m.source.msgType)) return null;
  const content = m.source.content;
  if (!content || typeof content !== "object") return null;
  const c = content as Record<string, unknown>;
  return webUrl(c.href) ?? webUrl(c.hdUrl) ?? webUrl(c.thumb);
}

export function imageMode(env: NodeJS.ProcessEnv): ImageMode {
  const forced = env.ZALO_TUI_IMAGES;
  if (forced === "kitty" || forced === "blocks" || forced === "off") return forced;
  if (env.TMUX || env.STY) return "blocks";
  if (env.TERM === "xterm-kitty" || env.KITTY_WINDOW_ID || env.TERM_PROGRAM === "ghostty" || env.GHOSTTY_RESOURCES_DIR) return "kitty";
  return "blocks";
}

const NATURAL_CELL_WIDTH = 6;
const NATURAL_CELL_HEIGHT = 12;

export function naturalCols(width: number): number {
  return Math.max(1, Math.ceil(width / NATURAL_CELL_WIDTH));
}

export function naturalRows(height: number): number {
  return Math.max(1, Math.ceil(height / NATURAL_CELL_HEIGHT));
}

export function fitCells(width: number, height: number, maxCols: number, maxRows: number): { cols: number; rows: number } {
  const aspect = width / Math.max(1, height);
  let cols = maxCols;
  let rows = Math.round(cols / aspect / 2);
  if (rows > maxRows) {
    rows = maxRows;
    cols = Math.round(rows * 2 * aspect);
  }
  return { cols: Math.max(1, Math.min(maxCols, cols)), rows: Math.max(1, Math.min(maxRows, rows)) };
}

function run(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: 20_000 }, (error) => (error ? reject(error) : resolve()));
  });
}

async function convert(input: Buffer, width: number, height: number): Promise<Buffer> {
  const dir = mkdtempSync(join(tmpdir(), "zalo-tui-img-"));
  try {
    const source = join(dir, "in");
    const target = join(dir, "out.png");
    writeFileSync(source, input);
    if (process.platform === "darwin") {
      await run("/usr/bin/sips", ["-s", "format", "png", "-z", String(height), String(width), source, "--out", target]);
    } else {
      const resize = [`${source}[0]`, "-resize", `${width}x${height}!`, `png:${target}`];
      await run("magick", resize).catch(() => run("convert", resize));
    }
    return readFileSync(target);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function channel(n: number): number {
  return n < 48 ? 0 : n < 115 ? 1 : Math.min(5, Math.floor((n - 35) / 40));
}

function color(png: PNG, x: number, y: number, truecolor: boolean, layer: 38 | 48): string {
  if (y >= png.height) return layer === 38 ? "\x1b[39m" : "\x1b[49m";
  const i = (y * png.width + x) * 4;
  const a = png.data[i + 3]! / 255;
  const [r, g, b] = [0, 1, 2].map((k) => Math.round(png.data[i + k]! * a));
  if (truecolor) return `\x1b[${layer};2;${r};${g};${b}m`;
  return `\x1b[${layer};5;${16 + 36 * channel(r!) + 6 * channel(g!) + channel(b!)}m`;
}

export function halfBlocks(png: PNG, truecolor: boolean): string[] {
  const lines: string[] = [];
  for (let y = 0; y < png.height; y += 2) {
    let line = "";
    let fg = "";
    let bg = "";
    for (let x = 0; x < png.width; x++) {
      const top = color(png, x, y, truecolor, 38);
      const bottom = color(png, x, y + 1, truecolor, 48);
      line += (top === fg ? "" : top) + (bottom === bg ? "" : bottom) + "▀";
      fg = top;
      bg = bottom;
    }
    lines.push(line + "\x1b[0m");
  }
  return lines;
}

export function kittyTransmit(id: number, png: Buffer, cols: number, rows: number): string {
  const data = png.toString("base64");
  const parts: string[] = [];
  for (let i = 0; i < data.length; i += 4096) parts.push(data.slice(i, i + 4096));
  if (parts.length === 0) parts.push("");
  return parts
    .map((part, i) => {
      const more = i < parts.length - 1 ? 1 : 0;
      const keys = i === 0 ? `a=T,U=1,f=100,q=2,i=${id},c=${cols},r=${rows},m=${more}` : `m=${more},q=2`;
      return `\x1b_G${keys};${part}\x1b\\`;
    })
    .join("");
}

export function kittyDelete(id: number): string {
  return `\x1b_Ga=d,d=I,i=${id},q=2\x1b\\`;
}

export function kittyPlaceholders(id: number, cols: number, rows: number): string[] {
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = `\x1b[38;5;${id}m`;
    for (let c = 0; c < cols; c++) line += PLACEHOLDER + DIACRITICS[r]! + DIACRITICS[c]!;
    lines.push(line + "\x1b[39m");
  }
  return lines;
}

export const MAX_CELLS = DIACRITICS.length;

let nextId = 0;

export async function renderImage(data: Buffer, mode: Exclude<ImageMode, "off">, maxCols: number, maxRows: number, truecolor: boolean): Promise<RenderedImage> {
  const size = imageSize(data);
  if (!size.width || !size.height) throw new Error("unknown image size");
  const { cols, rows } = fitCells(size.width, size.height, Math.min(maxCols, MAX_CELLS, naturalCols(size.width)), Math.min(maxRows, MAX_CELLS, naturalRows(size.height)));
  if (mode === "kitty") {
    const scale = Math.min(1, MAX_PIXELS / Math.max(size.width, size.height));
    const png = await convert(data, Math.max(1, Math.round(size.width * scale)), Math.max(1, Math.round(size.height * scale)));
    const id = (nextId++ % 200) + 40;
    return { lines: kittyPlaceholders(id, cols, rows), cols, rows, transmit: kittyTransmit(id, png, cols, rows), id };
  }
  const png = PNG.sync.read(await convert(data, cols, rows * 2));
  return { lines: halfBlocks(png, truecolor), cols, rows };
}
