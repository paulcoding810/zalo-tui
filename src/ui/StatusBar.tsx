import { Text } from "ink";
import { T } from "../i18n.ts";
import { packageRoot, upgradeCommand } from "../update.ts";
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


export function StatusBar({ connection, selfName, focus, notify, notifyGroups, toast, update }: Props) {
  const label =
    connection.state === "closed"
      ? `${T.connection.closed}: ${connection.reason ?? ""} · ${T.reconnectHint}`
      : T.connection[connection.state];
  const hints =
    focus === "list"
      ? T.hintsList
      : focus === "input"
        ? T.hintsInput
        : T.hintsMessages;
  return (
    <Text wrap="truncate-end">
      <Text color={COLORS[connection.state]}>● {label}</Text>
      {toast ? <Text color="yellow"> · {toast}</Text> : null}
      {update && !toast ? <Text color="yellow"> · {T.updateAvailable(update, upgradeCommand(packageRoot()))}</Text> : null}
      <Text dimColor> · {selfName} · {T.notifyLabel[notify]}{notify !== "off" && notifyGroups === "mentions" ? T.groupsMentionsOnly : ""} · {hints}</Text>
    </Text>
  );
}
