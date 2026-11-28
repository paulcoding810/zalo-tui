# zalo-tui

A terminal client for Zalo personal accounts, built on [zca-js](https://github.com/RFS-ADRENO/zca-js) and [Ink](https://github.com/vadimdemedes/ink).

> [!WARNING]
> This uses an **unofficial** Zalo API. Zalo does not support it, and using it may get your account locked or banned. Use it at your own risk, and don't use it for bulk or automated messaging.

## Features

- Log in by scanning a QR code; the session is remembered.
- Chat list with friends and groups, recent chats first, unread counts and a name filter.
- Read and send messages; links are clickable and open with `o`.
- Send photos and files (drag a file into the terminal, paste an image with `Ctrl+V`, or `/photo` and `/file`).
- Quote replies, @mentions in groups, and search through loaded messages.
- Reactions (all of Zalo's built-in ones), recall, and delete for yourself.
- Desktop notifications, respecting muted chats; groups can be limited to @mentions.
- Keyboard first (vim-style keys), with mouse clicks and wheel scrolling.

## Requirements

- Node.js 22 or newer.
- macOS is the main target. Notifications and opening links use `osascript` and `open`; on Linux they fall back to `notify-send` and `xdg-open`, which are untested. Windows is not supported.
- Optional on macOS: with [terminal-notifier](https://github.com/julienXX/terminal-notifier) installed (`brew install terminal-notifier`), clicking a notification brings your terminal to the front and opens that chat, and each chat keeps only its latest notification.
- A terminal with true mouse and focus reporting works best (Ghostty, iTerm2, WezTerm, Kitty).

## Install

```sh
npm install -g zalo-tui
```

## Install from source

```sh
git clone https://github.com/paulcoding810/zalo-tui.git
cd zalo-tui
pnpm install
pnpm build
ln -s "$PWD/bin/zalo-tui.js" ~/.local/bin/zalo-tui
```

Run `pnpm build` again after pulling changes.

## Usage

Run `zalo-tui`, then open Zalo on your phone, use its QR scanner on the code shown, and confirm the login on the phone.

Type `/help` or press `?` inside the app to see all keys. `zalo-tui --version` prints the installed version.

| Where | Keys |
|---|---|
| Chat list | `j`/`k` or `↑`/`↓` move · `g`/`G` top/bottom · `Ctrl+d`/`Ctrl+u` half page · `/` filter by name or message text (`↑`/`↓` move while typing, `Enter` opens at the match, `Esc` clears; a phone number with no match is looked up on Zalo to start a new chat) · `Enter` or `i` open and type · `l` or `Tab` messages · `n` notifications: on, sender only (no message text) or off · `m` group alerts: all or @mentions · `r` reconnect |
| Messages | `j`/`k` select · `g`/`G` top/bottom · `Ctrl+d`/`Ctrl+u` half page · `/` search this chat, then `n`/`N` older/newer match · `k` or `g` at the top loads older group messages · `r` reply · `e` react · `y` copy text (`Y` copies the link) · `w` who reacted · `d` recall or delete · `o` open photo, file or link · `Enter` or `i` type · `h`, `Esc` or `Tab` chats |
| Popups | who reacted: `↑`/`↓` scroll, `Esc` or `q` close · help: `j`/`k` or `PgUp`/`PgDn` scroll |
| React popup | `1`–`6` quick reactions (or click them) · type to search all · `↑`/`↓` `Enter` pick · `0` remove yours · `Esc` close |
| Message box | `Enter` send · `Alt+Enter` (or `Shift+Enter` where the terminal reports it) new line; pasted text keeps its line breaks · `Esc` back · arrows move · `Ctrl+a`/`Ctrl+e` or `Home`/`End` start/end · `Ctrl+w` or `Alt+Backspace` delete word · `Ctrl+u` delete to start · `@` in a group suggests members to mention, `@All` for everyone (`↑`/`↓`, `Enter` or `Tab` picks, `Esc` dismisses) |
| Anywhere | `PgUp`/`PgDn` or wheel scroll messages (the wheel over the chat list moves the selection) · click to open a chat, select a message or type · `Shift`-drag selects text · `Ctrl+C` quit |

In the chat list, `#` marks a group and a dimmed name a muted chat. `(↑12)` in a pane title means you've scrolled up 12 lines, and `↗` after a message marks a link that `o` opens.

Commands in the message box:

| Command | |
|---|---|
| `/photo <path> [caption]` | send a photo (jpg, png, webp) |
| `/file <path> [caption]` | send any other file |
| `/paste [caption]` | send the image on the clipboard (`Ctrl+V` in the message box does the same, using what you've typed as the caption); macOS, or Linux with `wl-paste` or `xclip`, not over SSH |
| `//text` | send text that starts with `/` |
| `/cache on` · `/cache off` | keep or stop keeping a local message cache (off deletes it) |
| `/help` | show help |

Paths can start with `~/`, be quoted, or use `\ ` for spaces. A path on its own, for example from dragging a file into the terminal, asks before sending it.

Moving through the chat list previews the highlighted chat; it only counts as read once you open it (`Enter`, `l`, a click, or typing). Each chat keeps its own unsent draft.

## Your data

Everything is stored in `~/.config/zalo-tui/`, readable only by you:

| File | Contents |
|---|---|
| `credentials.json` | your logged-in session. Anyone with this file can use your account. Delete it to log out. |
| `settings.json` | notification preferences |
| `messages.json` | recent messages (the last 200 in each of your 100 most active chats), their reactions and people's names, so chats show their history right away and direct chats keep it across restarts. Turn it off with `/cache off` (this also deletes the file) or `ZALO_TUI_NO_CACHE=1`. |
| `api-version.json` | the Zalo Web API version, checked at most once a day so most logins skip downloading Zalo Web |
| `update-check.json` | the newest version on npm, checked at most once a day (see below) |
| `read.json` | how far you've read in each chat, so unread counts survive restarts |
| `activity.json` | each chat's last activity time and name, used to keep the list order |
| `open-<pid>` | briefly, while a notification click asks the running app to open a chat |
| `debug.log` | only with `ZALO_TUI_DEBUG=1`: why each message did or didn't notify (no names or text) |

The message cache stores message text unencrypted, in the same folder as your session. Backups and anything else that copies `~/.config` will include it.

Set `ZALO_TUI_HOME` to use a different folder.

### Updates

Installed from npm, the app asks `registry.npmjs.org` for the newest version at most once a day and, if there is one, says so in the status bar and in `zalo-tui --version`. It never updates itself; run `npm i -g zalo-tui` when you want to. The request sends nothing but the package name (npm sees your IP address, as with any install). Set `ZALO_TUI_NO_UPDATE_CHECK=1` or `NO_UPDATE_NOTIFIER=1` to turn it off. Running from a git checkout never checks.

## Limitations

- Zalo allows one web session at a time. Opening Zalo Web or PC elsewhere disconnects the app; press `r` in the chat list to reconnect.
- History reaches back about 5 days. Groups load older pages when you go past the top, until Zalo stops sharing them with a web session (about 5 days); direct chats only have what Zalo sends at startup plus the local cache. Older messages are on your phone.
- Stickers show as `[sticker]` and can't be sent. Voice, video and polls show as placeholders.
- Search only covers messages the app has loaded; Zalo has no message search API.

## Development

```sh
pnpm start       # run from source
pnpm test        # unit tests
pnpm typecheck
pnpm build       # bundle to dist/
```

### Releasing

Add a section for the new version to `CHANGELOG.md`, set the same `version` in `package.json`, and push to `main`. The Release workflow checks that the two match, runs the checks, publishes to npm with provenance, and creates a GitHub release from that changelog section. It does nothing if that version is already on npm.

## License

MIT
