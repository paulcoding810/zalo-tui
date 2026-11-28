import { Text } from "ink";
import type { GroupNotify, NotifyMode } from "../notify.ts";
import type { Connection } from "../store.ts";

const COLORS = { idle: "gray", connecting: "yellow", connected: "green", closed: "red" } as const;

type Props = {
  connection: Connection;
  selfName: string;
  focus: "list" | "input" | "messages";
  notify: NotifyMode;
  notifyGroups: GroupNotify;
  toast?: string;
  update?: string | null;
};

const NOTIFY_LABEL: Record<NotifyMode, string> = { full: "notify on", sender: "notify sender only", off: "notify off" };

export function StatusBar({ connection, selfName, focus, notify, notifyGroups, toast, update }: Props) {
  const label = connection.state === "closed" ? `disconnected: ${connection.reason ?? ""} · r reconnect` : connection.state;
  const hints =
    focus === "list"
      ? "j/k move · Enter open · / filter · ? help"
      : focus === "input"
        ? "Enter send · Alt+Enter new line · Esc back"
        : "r reply · e react · y copy · w who · d delete · o open · / search · ? help";
  return (
    <Text wrap="truncate-end">
      <Text color={COLORS[connection.state]}>● {label}</Text>
      {toast ? <Text color="yellow"> · {toast}</Text> : null}
      {update && !toast ? <Text color="yellow"> · {update} available: npm i -g zalo-tui</Text> : null}
      <Text dimColor> · {selfName} · {NOTIFY_LABEL[notify]}{notify !== "off" && notifyGroups === "mentions" ? " (groups: @me)" : ""} · {hints}</Text>
    </Text>
  );
}
