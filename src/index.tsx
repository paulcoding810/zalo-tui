import { render } from "ink";
import pkg from "../package.json" with { type: "json" };
import { removePastedImages } from "./clipboardImage.ts";
import { detectLanguage, isLang, language, setLanguage, T } from "./i18n.ts";
import { GROUP_NOTIFY_MODES, NOTIFY_MODES, setNotificationClick } from "./notify.ts";
import { listenForOpenRequests, openChatCommand, runningInstance } from "./openRequest.ts";
import { Store } from "./store.ts";
import { trackTerminalFocus } from "./terminalFocus.ts";
import { trackMouseWheel } from "./terminalMouse.ts";
import { App } from "./ui/App.tsx";
import type { ZaloClient } from "./zalo/client.ts";
import { cachedUpdate, checkForUpdate, packageRoot, updateChecksDisabled, upgradeCommand } from "./update.ts";
import { ensureStateDir, loadSettings, profile, stateDir } from "./zalo/session.ts";

const settings = loadSettings();
setLanguage(isLang(settings.lang) ? settings.lang : detectLanguage(process.env));
const updatesOff = updateChecksDisabled(process.env, packageRoot());

if (process.argv.includes("--version") || process.argv.includes("-v")) {
  const newer = updatesOff ? null : cachedUpdate(stateDir, pkg.version);
  console.log(newer ? `${pkg.version} (${T.updateAvailable(newer, upgradeCommand(packageRoot()))})` : pkg.version);
  process.exit(0);
}

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(T.usage);
  process.exit(0);
}

if (profile.error) {
  console.error(profile.error === "missing" ? T.profileMissing : T.profileInvalid);
  process.exit(1);
}

const other = runningInstance(stateDir);
if (other) {
  console.error(T.alreadyRunning(other));
  process.exit(1);
}

const store = new Store();
const { notify, notifyGroups } = settings;
store.update((s) => ({ ...s, lang: language(), profile: profile.name }));
if (notify && NOTIFY_MODES.includes(notify)) store.update((s) => ({ ...s, notify }));
if (notifyGroups && GROUP_NOTIFY_MODES.includes(notifyGroups)) store.update((s) => ({ ...s, notifyGroups }));
const session: { client?: ZaloClient } = {};

const app = render(<App store={store} onClient={(c) => (session.client = c)} />, { alternateScreen: true, exitOnCtrlC: false });

const stopFocus = trackTerminalFocus((terminalFocused) => store.update((s) => ({ ...s, terminalFocused })));
const stopMouse = trackMouseWheel();
ensureStateDir();
setNotificationClick((key) => openChatCommand(key, stateDir), profile.name ?? undefined);
const stopOpenRequests = listenForOpenRequests(stateDir, (key) =>
  store.update((s) => ({ ...s, openRequest: { key, seq: (s.openRequest?.seq ?? 0) + 1 } })),
);
if (!updatesOff) {
  setTimeout(() => {
    void checkForUpdate(stateDir, pkg.version).then((update) => {
      if (update) store.update((s) => ({ ...s, update }));
    });
  }, 3000).unref();
}
process.on("exit", () => {
  removePastedImages();
  stopFocus();
  stopMouse();
  stopOpenRequests();
});
process.on("SIGINT", () => app.unmount());
process.on("SIGTERM", () => app.unmount());
process.on("SIGHUP", () => app.unmount());

await app.waitUntilExit();
stopFocus();
stopMouse();
session.client?.stop();
const { exitMessage } = store.getState();
if (exitMessage) console.log(exitMessage);
process.exit(0);
