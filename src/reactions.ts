import { Reactions } from "zca-js";
import { language } from "./i18n.ts";
import { fold } from "./search.ts";

const EMOJI: Record<string, string> = {
  HEART: "❤", LIKE: "👍", HAHA: "😆", WOW: "😮", CRY: "😭", ANGRY: "😡", KISS: "😘", TEARS_OF_JOY: "😂",
  SHIT: "💩", ROSE: "🌹", BROKEN_HEART: "💔", DISLIKE: "👎", LOVE: "😍", CONFUSED: "😕", WINK: "😉", FADE: "🥀",
  SUN: "☀", BIRTHDAY: "🎂", BOMB: "💣", OK: "👌", PEACE: "✌", THANKS: "🤝", PUNCH: "👊", SHARE: "↪",
  PRAY: "🙏", NO: "🙅", BAD: "😖", LOVE_YOU: "🥰", SAD: "😓", VERY_SAD: "😢", COOL: "😎", NERD: "🤓",
  BIG_SMILE: "😁", SUNGLASSES: "🕶", NEUTRAL: "😐", SAD_FACE: "☹", BYE: "👋", SLEEPY: "😴", WIPE: "😅",
  DIG: "🤪", ANGUISH: "😫", HANDCLAP: "👏", ANGRY_FACE: "😠", F_CHAIR: "🪑", L_CHAIR: "🪑", R_CHAIR: "🪑",
  SILENT: "🤐", SURPRISE: "😲", EMBARRASSED: "😳", AFRAID: "😨", SAD2: "😞", BIG_LAUGH: "🤣", RICH: "🤑", BEER: "🍺",
};

const NAMES: Record<string, string> = { SHIT: "poop" };

const VI_NAMES: Record<string, string> = {
  HEART: "tim", LIKE: "thích", HAHA: "haha", WOW: "ngạc nhiên", CRY: "khóc", ANGRY: "giận", KISS: "hôn",
  TEARS_OF_JOY: "cười ra nước mắt", SHIT: "phân", ROSE: "hoa hồng", BROKEN_HEART: "tim vỡ", DISLIKE: "không thích",
  LOVE: "yêu", CONFUSED: "bối rối", WINK: "nháy mắt", FADE: "hoa héo", SUN: "mặt trời", BIRTHDAY: "sinh nhật",
  BOMB: "bom", OK: "ok", PEACE: "hòa bình", THANKS: "cảm ơn", PUNCH: "đấm", SHARE: "chia sẻ", PRAY: "cầu nguyện",
  NO: "không", BAD: "tệ", LOVE_YOU: "thương", SAD: "buồn", VERY_SAD: "rất buồn", COOL: "ngầu", NERD: "mọt sách",
  BIG_SMILE: "cười tươi", SUNGLASSES: "kính râm", NEUTRAL: "bình thường", SAD_FACE: "mặt buồn", BYE: "tạm biệt",
  SLEEPY: "buồn ngủ", WIPE: "lau mồ hôi", DIG: "lè lưỡi", ANGUISH: "khổ sở", HANDCLAP: "vỗ tay", ANGRY_FACE: "bực mình",
  SILENT: "im lặng", SURPRISE: "bất ngờ", EMBARRASSED: "ngượng", AFRAID: "sợ", SAD2: "thất vọng", BIG_LAUGH: "cười lớn",
  RICH: "giàu", BEER: "bia",
};

export type ReactionOption = { code: string; name: string; emoji: string; vi?: string };

export const REACTIONS: ReactionOption[] = Object.entries(Reactions)
  .filter(([key, code]) => key !== "NONE" && typeof code === "string" && code)
  .map(([key, code]) => ({ code: code as string, name: NAMES[key] ?? key.toLowerCase().replace(/_/g, " "), emoji: EMOJI[key] ?? code, vi: VI_NAMES[key] }));

export function reactionName(r: ReactionOption): string {
  return language() === "vi" && r.vi ? r.vi : r.name;
}

const BY_CODE = new Map(REACTIONS.map((r) => [r.code, r]));

export function reactionIcon(code: string): string {
  return BY_CODE.get(code)?.emoji ?? code;
}

export function parseReactionContent(content: unknown): { msgIds: string[]; icon: string } {
  let value: unknown = content;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return { msgIds: [], icon: "" };
    }
  }
  if (!value || typeof value !== "object") return { msgIds: [], icon: "" };
  const { rMsg, rIcon } = value as { rMsg?: unknown; rIcon?: unknown };
  const msgIds = Array.isArray(rMsg)
    ? rMsg.map((x) => (x && typeof x === "object" ? (x as { gMsgID?: unknown }).gMsgID : undefined)).filter((id) => id !== undefined && id !== null).map(String)
    : [];
  return { msgIds, icon: typeof rIcon === "string" ? rIcon : "" };
}

export function searchReactions(query: string): ReactionOption[] {
  const q = fold(query.trim());
  if (!q) return REACTIONS;
  const names = (r: ReactionOption) => [r.name, ...(r.vi ? [fold(r.vi)] : [])];
  const starts = REACTIONS.filter((r) => names(r).some((n) => n.startsWith(q) || n.split(" ").some((w) => w.startsWith(q))));
  const contains = REACTIONS.filter((r) => !starts.includes(r) && names(r).some((n) => n.includes(q)));
  return [...starts, ...contains];
}
