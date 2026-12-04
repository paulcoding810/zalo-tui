export type FriendRequest = { uid: string; name: string; message: string; ts: number };

export function requestsFromRecommendations(response: unknown): FriendRequest[] {
  const items = (response as { recommItems?: unknown[] } | null)?.recommItems;
  if (!Array.isArray(items)) return [];
  const out: FriendRequest[] = [];
  for (const item of items) {
    const d = (item as { dataInfo?: Record<string, unknown> } | null)?.dataInfo;
    if (!d || Number(d.recommType) !== 2 || !d.userId) continue;
    const info = (d.recommInfo ?? {}) as Record<string, unknown>;
    out.push({
      uid: String(d.userId),
      name: String(d.displayName || d.zaloName || d.userId),
      message: typeof info.message === "string" ? info.message : "",
      ts: Number(d.recommTime) || 0,
    });
  }
  return out;
}

export function addRequest(list: FriendRequest[], request: FriendRequest): FriendRequest[] {
  return [request, ...list.filter((r) => r.uid !== request.uid)];
}

export function removeRequest(list: FriendRequest[], uid: string): FriendRequest[] {
  return list.some((r) => r.uid === uid) ? list.filter((r) => r.uid !== uid) : list;
}
