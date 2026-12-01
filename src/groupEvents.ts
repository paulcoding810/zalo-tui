import { T } from "./i18n.ts";

export type GroupEventInput = {
  type: string;
  threadId: string;
  data: Record<string, unknown>;
};

export type GroupNotice = { groupId: string; id: string; ts: number; text: string; rename?: string; joinedSelf?: boolean };

type Names = { selfId: string; nameOf: (uid: string) => string | null };

function str(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function members(data: Record<string, unknown>): { id: string; name: string }[] {
  const list = Array.isArray(data.updateMembers) ? data.updateMembers : [];
  return list
    .map((m) => (m && typeof m === "object" ? { id: str((m as Record<string, unknown>).id), name: str((m as Record<string, unknown>).dName) } : { id: str(m), name: "" }))
    .filter((m) => m.id);
}

function who(uid: string, fallback: string, names: Names, subject: boolean): string {
  if (uid && uid === names.selfId) return subject ? T.groupYou : T.groupYouObject;
  return fallback || (uid && names.nameOf(uid)) || T.someone;
}

function list(people: { id: string; name: string }[], names: Names): string {
  const labels = people.map((p) => who(p.id, p.name, names, false));
  return labels.length <= 3 ? T.joinNames(labels) : T.joinNames([...labels.slice(0, 2), T.othersCount(labels.length - 2)]);
}

function topicParams(topic: unknown): Record<string, unknown> {
  const params = topic && typeof topic === "object" ? (topic as Record<string, unknown>).params : undefined;
  if (typeof params === "string") {
    try {
      const parsed = JSON.parse(params);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return params && typeof params === "object" ? (params as Record<string, unknown>) : {};
}

function oneLine(text: string, max = 60): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : chars.join("");
}

function pinned(actor: string, topic: unknown, unpin: boolean): string {
  const kind = topic && typeof topic === "object" ? Number((topic as Record<string, unknown>).type) : NaN;
  const title = oneLine(str(topicParams(topic).title));
  if (kind === 3) return unpin ? T.groupUnpinnedPoll(actor, title) : T.groupPinnedPoll(actor, title);
  if (kind === 0) return unpin ? T.groupUnpinnedNote(actor, title) : T.groupPinnedNote(actor, title);
  if (title) return unpin ? T.groupUnpinnedText(actor, title) : T.groupPinnedText(actor, title);
  return unpin ? T.groupUnpinned(actor) : T.groupPinned(actor);
}

export function groupNotice(event: GroupEventInput, names: Names, currentName?: string): GroupNotice | null {
  const data = event.data ?? {};
  const groupId = str(event.threadId || data.groupId || data.group_id);
  if (!groupId) return null;
  const ts = Number(data.time) || Date.now();
  const actorId = str(data.sourceId || data.actorId || data.creatorId);
  const actor = who(actorId, "", names, true);
  const affected = members(data);
  const all = list(affected, names);
  const byOthers = affected.filter((m) => m.id !== actorId);
  let text: string | null = null;
  let rename: string | undefined;
  switch (event.type) {
    case "join":
      text = byOthers.length && actorId ? T.groupAdded(actor, list(byOthers, names)) : T.groupJoined(all || actor);
      break;
    case "leave":
      text = T.groupLeft(all || actor);
      break;
    case "remove_member":
      text = T.groupRemoved(actor, all);
      break;
    case "block_member":
      text = T.groupBlocked(actor, all);
      break;
    case "add_admin":
      text = T.groupAdminAdded(actor, all);
      break;
    case "remove_admin":
      text = T.groupAdminRemoved(actor, all);
      break;
    case "update": {
      const name = str(data.groupName).trim();
      if (name && name !== currentName) {
        text = T.groupRenamed(actor, name);
        rename = name;
      }
      break;
    }
    case "update_avatar":
      text = T.groupPhoto(actor);
      break;
    case "new_pin_topic":
    case "update_pin_topic":
      text = pinned(actor, data.topic, false);
      break;
    case "unpin_topic":
      text = pinned(actor, data.topic, true);
      break;
  }
  if (!text) return null;
  text = text.charAt(0).toLocaleUpperCase() + text.slice(1);
  const joinedSelf = event.type === "join" && affected.some((m) => m.id === names.selfId);
  return { groupId, id: `event:${event.type}:${ts}:${affected.map((m) => m.id).join(",") || actorId}`, ts, text, ...(rename ? { rename } : {}), ...(joinedSelf ? { joinedSelf } : {}) };
}
