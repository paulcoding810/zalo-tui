import { Box, Text } from "ink";
import { T, type Lang } from "../i18n.ts";
import type { GroupNotify, NotifyMode } from "../notify.ts";
import { NOTIFY_MODES } from "../notify.ts";
import { paint } from "./theme.ts";

export type SettingKey = "notify" | "groups" | "cache" | "lang";
export type SettingValues = { notify: NotifyMode; groups: GroupNotify; cache: boolean; lang: Lang; cacheLocked: boolean };

export const SETTING_KEYS: SettingKey[] = ["notify", "groups", "cache", "lang"];

const CHOICES: Record<SettingKey, string[]> = {
  notify: [...NOTIFY_MODES],
  groups: ["all", "mentions"],
  cache: ["on", "off"],
  lang: ["en", "vi"],
};

export function currentChoice(key: SettingKey, v: SettingValues): string {
  return key === "notify" ? v.notify : key === "groups" ? v.groups : key === "cache" ? (v.cache ? "on" : "off") : v.lang;
}

export function stepSetting(key: SettingKey, v: SettingValues, delta: number): string {
  const choices = CHOICES[key];
  const i = choices.indexOf(currentChoice(key, v));
  return choices[(i + delta + choices.length) % choices.length]!;
}

export function SettingsPane({ width, height, values, cursor }: { width: number; height: number; values: SettingValues; cursor: number }) {
  const labelWidth = Math.max(...SETTING_KEYS.map((k) => Array.from(T.settingRows[k]![0]).length)) + 2;
  return (
    <Box flexDirection="column" flexGrow={1} width={width} height={height + 2} borderStyle="round" borderColor={paint("cyan")}>
      <Box position="absolute" marginTop={-1} marginLeft={1}>
        <Text bold wrap="truncate-end">
          {T.settingsTitle}
        </Text>
      </Box>
      {SETTING_KEYS.map((key, i) => {
        const [label, names] = T.settingRows[key]!;
        const current = currentChoice(key, values);
        const locked = key === "cache" && values.cacheLocked;
        return (
          <Text key={key} wrap="truncate-end">
            <Text inverse={i === cursor}>{` ${label.padEnd(labelWidth)}`}</Text>
            {"  "}
            {locked ? (
              <Text dimColor>{T.cacheForcedOff}</Text>
            ) : (
              CHOICES[key].map((choice, j) => (
                <Text key={choice} bold={choice === current} color={paint(choice === current ? "cyan" : undefined)} dimColor={choice !== current}>
                  {`${j ? " · " : ""}${choice === current ? "● " : "○ "}${names[choice]}`}
                </Text>
              ))
            )}
          </Text>
        );
      })}
      <Text> </Text>
      <Text dimColor wrap="truncate-end">
        {` ${T.settingsNote}`}
      </Text>
    </Box>
  );
}
