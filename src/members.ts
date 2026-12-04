import { fold } from "./search.ts";

export type MemberRole = "owner" | "admin" | "member";
export type Roster = { total: number; members: { uid: string; role: MemberRole }[] };
export type RosterRow = { uid: string; name: string; role: MemberRole; self: boolean; aka?: string };

const RANK: Record<MemberRole, number> = { owner: 0, admin: 1, member: 2 };

export function toRoster(info: unknown): Roster {
  const g = (info && typeof info === "object" ? info : {}) as Record<string, unknown>;
  const ids = (list: unknown): string[] => (Array.isArray(list) ? list.map((v) => String(v ?? "").split("_")[0]!).filter(Boolean) : []);
  const memberIds = ids(g.memberIds).length ? ids(g.memberIds) : ids(g.memVerList);
  const owner = String(g.creatorId ?? "");
  const admins = new Set(ids(g.adminIds));
  const uids = [...new Set(memberIds)];
  const members = uids.map((uid) => ({ uid, role: (uid === owner ? "owner" : admins.has(uid) ? "admin" : "member") as MemberRole }));
  const total = Number(g.totalMember);
  return { total: Number.isInteger(total) && total >= members.length ? total : members.length, members };
}

export function rosterRows(
  roster: Roster,
  selfId: string,
  nameOf: (uid: string) => string | null,
  filter: string,
  realNameOf: (uid: string) => string | null = () => null,
): RosterRow[] {
  const needle = fold(filter.trim());
  return roster.members
    .map((m) => {
      const name = nameOf(m.uid) ?? "";
      const real = realNameOf(m.uid);
      return { ...m, name, self: m.uid === selfId, ...(real && real !== name ? { aka: real } : {}) };
    })
    .filter((r) => !needle || fold(r.name).includes(needle) || (!!r.aka && fold(r.aka).includes(needle)))
    .sort((a, b) => RANK[a.role] - RANK[b.role] || Number(b.self) - Number(a.self) || (!a.name ? 1 : 0) - (!b.name ? 1 : 0) || a.name.localeCompare(b.name, "vi"));
}
