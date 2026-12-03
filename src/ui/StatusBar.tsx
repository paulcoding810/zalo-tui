import { useEffect, useState } from "react";
import { Text } from "ink";
import stringWidth from "string-width";
import { T } from "../i18n.ts";
import { packageRoot, upgradeCommand } from "../update.ts";
import type { GroupNotify, NotifyMode } from "../notify.ts";
import type { Connection } from "../store.ts";
import { paint } from "./theme.ts";

const COLORS = { idle: "gray", connecting: "yellow", connected: "green", closed: "red" } as const;

type Props = {
  connection: Connection;
  selfName: string;
  focus: "list" | "input" | "messages";
  notify: NotifyMode;
  notifyGroups: GroupNotify;
  toast?: string;
  update?: string | null;
  columns: number;
  profile?: string | null;
};

export function statusTail(options: { lead: string; selfName: string; notice: string; hints: string; columns: number }): string {
  const { lead, selfName, columns } = options;
  let notice: string | null = options.notice;
  let name: string | null = selfName || null;
  const hints = options.hints.split(" · ");
  const tail = () => [name, notice, hints.join(" · ")].filter(Boolean).map((p) => ` · ${p}`).join("");
  const fits = () => stringWidth(lead + tail()) <= columns;
  if (!fits()) name = null;
  while (!fits() && hints.length > 1) hints.splice(hints.length - 2, 1);
  if (!fits()) notice = null;
  return tail();
}

export function connectionLabel(connection: Connection, now: number): string {
  if (connection.state !== "closed") return T.connection[connection.state];
  const hint = connection.retryAt ? T.retryingIn(Math.max(1, Math.ceil((connection.retryAt - now) / 1000))) : T.reconnectHint;
  return `${T.connection.closed}: ${connection.reason ?? ""} · ${hint}`;
}

export function StatusBar({ connection, selfName, focus, notify, notifyGroups, toast, update, columns, profile }: Props) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!connection.retryAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [connection.retryAt]);
  const label = connectionLabel(connection, now);
  const hints = focus === "list" ? T.hintsList : focus === "input" ? T.hintsInput : T.hintsMessages;
  const extra = toast ? ` · ${toast}` : update ? ` · ${T.updateAvailable(update, upgradeCommand(packageRoot()))}` : "";
  const notice = `${T.notifyLabel[notify]}${notify !== "off" && notifyGroups === "mentions" ? T.groupsMentionsOnly : ""}`;
  const tag = profile ? ` [${profile}]` : "";
  const tail = statusTail({ lead: `● ${label}${tag}${extra}`, selfName, notice, hints, columns });
  return (
    <Text wrap="truncate-end">
      <Text color={paint(COLORS[connection.state])}>● {label}</Text>
      {tag ? <Text bold color={paint("magenta")}>{tag}</Text> : null}
      {extra ? <Text color={paint("yellow")}>{extra}</Text> : null}
      <Text dimColor>{tail}</Text>
    </Text>
  );
}
