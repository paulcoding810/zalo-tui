import { render } from "ink";
import pkg from "../package.json" with { type: "json" };
import { removePastedImages } from "./clipboardImage.ts";
import { GROUP_NOTIFY_MODES, NOTIFY_MODES, setNotificationClick } from "./notify.ts";
import { listenForOpenRequests, openChatCommand } from "./openRequest.ts";
import { Store } from "./store.ts";
import { trackTerminalFocus } from "./terminalFocus.ts";
import { trackMouseWheel } from "./terminalMouse.ts";
import { App } from "./ui/App.tsx";
import type { ZaloClient } from "./zalo/client.ts";
import { cachedUpdate, checkForUpdate, packageRoot, updateChecksDisabled, upgradeCommand } from "./update.ts";
import { ensureStateDir, loadSettings, stateDir } from "./zalo/session.ts";

const updatesOff = updateChecksDisabled(process.env, packageRoot());

if (process.argv.includes("--version") || process.argv.includes("-v")) {
  const newer = updatesOff ? null : cachedUpdate(stateDir, pkg.version);
  console.log(newer ? `${pkg.version} (${newer} available: ${upgradeCommand(packageRoot())})` : pkg.version);
  process.exit(0);
}

const store = new Store();
const { notify, notifyGroups } = loadSettings();
if (notify && NOTIFY_MODES.includes(notify)) store.update((s) => ({ ...s, notify }));
if (notifyGroups && GROUP_NOTIFY_MODES.includes(notifyGroups)) store.update((s) => ({ ...s, notifyGroups }));
const session: { client?: ZaloClient } = {};

const app = render(<App store={store} onClient={(c) => (session.client = c)} />, { alternateScreen: true });

const stopFocus = trackTerminalFocus((terminalFocused) => store.update((s) => ({ ...s, terminalFocused })));
const stopMouse = trackMouseWheel();
ensureStateDir();
setNotificationClick((key) => openChatCommand(key, stateDir));
const stopOpenRequests = listenForOpenRequests(stateDir, (key) =>
  store.update((s) => ({ ...s, openRequest: { key, seq: (s.openRequest?.seq ?? 0) + 1 } })),
);
if (!updatesOff) {
  setTimeout(() => {
    void checkForUpdate(stateDir, pkg.version).then((update) => {
      if (update) store.update((s) => ({ ...s, update: `${update} available: ${upgradeCommand(packageRoot())}` }));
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

await app.waitUntilExit();
stopFocus();
stopMouse();
session.client?.stop();
process.exit(0);
