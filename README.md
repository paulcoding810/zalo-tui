# zalo-tui

A terminal client for Zalo personal accounts, built on [zca-js](https://github.com/RFS-ADRENO/zca-js) and [Ink](https://github.com/vadimdemedes/ink).

**English** · [Tiếng Việt](https://github.com/paulcoding810/zalo-tui/blob/main/README.vi.md)

<img width="1280" height="620" alt="zalo-tui demo: browsing chats, reacting and replying with a quote" src="https://github.com/user-attachments/assets/e11a8648-87b1-4b6a-8277-1130b70128f9" />

> [!WARNING]
> This uses an **unofficial** Zalo API. Zalo does not support it, and using it may get your account locked or banned. Use it at your own risk, and don't use it for bulk or automated messaging.

## Features

- Chat list of friends and groups, recent chats first, with unread counts that survive restarts.
- Read and send messages, multi-line messages, quote replies and @mentions; see who is typing and who has seen your last message. The app never tells others what you've read or typed.
- Photos and files: view photos right in the terminal with `v`; send by dragging a file in, pasting an image with `Ctrl+V`, or with `/photo` and `/file`.
- Reactions, recall and delete for yourself; copy a message with `y`.
- Search messages, and find someone new by phone number.
- Desktop notifications that respect muted chats; click one to open the chat.
- Keyboard first (vim-style keys), with mouse clicks and wheel scrolling.

## Getting started

You need Node.js 22 or newer, on macOS or Linux. macOS is the main target; Linux works but is less tested, and Windows isn't supported.

```sh
npm install -g zalo-tui
zalo-tui
```

Or with Homebrew: `brew install paulcoding810/tap/zalo-tui`. `zalo-tui --help` lists the options.

A QR code appears. Open Zalo on your phone, scan it with Zalo's QR scanner, and confirm the login on the phone. The session is remembered, so next time the app opens straight to your chats.

The basics:

1. Move through chats with `j`/`k` (or the arrow keys); the highlighted chat is previewed on the right.
2. Press `Enter` to open it and type. `Enter` sends; `Esc` goes back.
3. Press `l` to move into the messages, pick one with `j`/`k`, then `r` to reply, `e` to react or `y` to copy.
4. Press `?` at any time for every key. `Ctrl+C` clears the message box, and quits when it's empty; unsent drafts are kept for next time.

<img width="1280" height="620" alt="zalo-tui with a group chat open: reactions, a quote reply and the new-messages line" src="https://github.com/user-attachments/assets/5bfa00b0-1f41-49b9-91f1-82765dd44314" />

The app speaks English or Vietnamese: it follows your system language (`LANG`), and `/lang vi` or `/lang en` switches and remembers it.

A terminal with mouse and focus reporting works best: Ghostty, iTerm2, WezTerm or Kitty. Set `NO_COLOR=1` for a colourless interface; the selected line stays highlighted and the focused pane gets a bold border.

Photos open with `v`. In Ghostty and Kitty they show at full resolution; other terminals, and tmux, get a coloured-block preview, and `o` opens the original. Set `ZALO_TUI_IMAGES` to `kitty`, `blocks` or `off` to choose. On Linux, previews need ImageMagick.

### From source

```sh
git clone https://github.com/paulcoding810/zalo-tui.git
cd zalo-tui
pnpm install
pnpm build
ln -s "$PWD/bin/zalo-tui.js" ~/.local/bin/zalo-tui
```

Run `pnpm build` again after pulling changes.

## Keys

The everyday ones; `?` in the app lists them all.

| Where | Keys |
|---|---|
| Chat list | `j`/`k` move · `Enter` open and type · `l` or `Tab` messages · `/` filter by name or message text (for a phone number, `Enter` looks it up on Zalo; `↓` picks a matching chat instead) · `x` delete the chat (your copy only) · `s` settings · `n` notifications · `m` group alerts · `r` reconnect |
| Messages | `j`/`k` select · `g`/`G` oldest/newest (going past the oldest loads older group messages) · `r` reply · `e` react · `v` view a photo (`j`/`k` the next one) · `y` copy (`Y` the link) · `w` who reacted · `d` recall or delete · `o` open a photo, file or link · `/` search, then `n`/`N` · `h` or `Esc` back |
| Message box | `Enter` send · `Alt+Enter` new line · `Ctrl+V` paste an image · `@` mention someone in a group · `Ctrl+W` delete a word · `Esc` back (the draft is kept) |
| Anywhere | `PgUp`/`PgDn` or the mouse wheel scroll · click to open, select or type · `Shift`-drag selects text · `?` help · `Ctrl+C` clear the box, then quit |

In the chat list, `#` marks a group and a dimmed name a muted chat. Moving through the list only previews a chat; it counts as read once you open it.

## Commands

Type these in the message box; typing `/` lists them, and `Tab` completes the highlighted one:

| Command | |
|---|---|
| `/photo <path> [caption]` | send a photo (jpg, png, webp) |
| `/file <path> [caption]` | send any other file |
| `/paste [caption]` | send the image on the clipboard, like `Ctrl+V` (macOS, or Linux with `wl-paste` or `xclip`; not over SSH) |
| `/cache on` · `/cache off` | keep or stop keeping the local message cache (off deletes it) |
| `/lang en` · `/lang vi` | interface language |
| `/settings` | notifications, group alerts, cache and language in one place (also `s` in the chat list) |
| `/delete` | delete the open chat, for you only (the others keep their copy) |
| `/logout` | log out of Zalo (ending the session on Zalo's side) and delete this app's data except settings |
| `//text` | send text that starts with `/` |
| `/help` | show help |

Paths can start with `~/`, be quoted, or use `\ ` for spaces. Dragging files into the terminal pastes their paths; the app asks before sending them, and anything you type after them becomes the caption.

## Notifications

New messages raise a desktop notification unless the chat is open and the terminal is focused, or the chat is muted in Zalo.

- `n` cycles notifications between on, sender only (no message text) and off.
- `m` switches groups between every message and only when you're @mentioned.
- On macOS, install [terminal-notifier](https://github.com/julienXX/terminal-notifier) (`brew install terminal-notifier`) and clicking a notification brings your terminal to the front and opens that chat. Without it, notifications use `osascript`; on Linux, `notify-send`.

## Your data

Everything is stored in `~/.config/zalo-tui/`, readable only by you. Set `ZALO_TUI_HOME` to use a different folder.

| File | Contents |
|---|---|
| `credentials.json` | your logged-in session. Anyone with this file can use your account. Use `/logout` to sign out; deleting the file only removes the local copy, and the session stays valid on Zalo's side until you sign the device out from your phone. |
| `messages.json` | recent messages, reactions and names (the last 200 messages in each of your 100 most active chats), so chats open with their history. Turn it off with `/cache off`, which deletes it, or `ZALO_TUI_NO_CACHE=1`. |
| `drafts.json` | unsent drafts, so they survive quitting |
| `read.json` | how far you've read in each chat |
| `activity.json` | each chat's name and last activity, for the list order |
| `settings.json` | notification, cache and language preferences |
| `api-version.json` | the Zalo Web API version, rechecked once a day |
| `update-check.json` | the newest version on npm, rechecked once a day |
| `debug.log` | only with `ZALO_TUI_DEBUG=1`: counts and notification decisions, no names or text |

The message cache stores message text unencrypted, next to your session. Backups and anything else that copies `~/.config` will include it.

**Updates.** Installed from npm, the app asks `registry.npmjs.org` for the newest version at most once a day, and if there is one, says so in the status bar and in `zalo-tui --version`. It never updates itself. The request sends nothing but the package name. Set `ZALO_TUI_NO_UPDATE_CHECK=1` or `NO_UPDATE_NOTIFIER=1` to turn it off; running from a git checkout never checks.

## Limitations

- Zalo allows one web session at a time. Opening Zalo Web or PC elsewhere disconnects the app; press `r` to reconnect. For the same reason, a second copy of zalo-tui refuses to start while one is running.
- History reaches back about 5 days, as far as Zalo shares with a web session. Older messages are on your phone.
- Stickers show as `[sticker]` and can't be sent. Voice and video messages show as placeholders.
- Search only covers loaded messages; Zalo has no message search API.

## Development

```sh
pnpm start       # run from source
pnpm demo        # run the UI with made-up chats, no Zalo account needed
pnpm test        # unit tests
pnpm typecheck
pnpm build       # bundle to dist/
```

The images above are recorded from `pnpm demo` with [vhs](https://github.com/charmbracelet/vhs): `vhs docs/demo.tape` writes `docs/demo.gif` and `docs/screenshot.png` (not committed). The tape sets `ZALO_TUI_KEYCAST=1`, which makes the demo show the keys being pressed in the top-right corner. To update them, upload the new files to a GitHub issue or comment and replace the image links.

### Releasing

Add a section for the new version to `CHANGELOG.md`, set the same `version` in `package.json`, and push to `main`. The Release workflow checks that the two match, runs the checks, publishes to npm with provenance, and creates a GitHub release from that changelog section. It does nothing if that version is already on npm. It then updates the formula in [paulcoding810/homebrew-tap](https://github.com/paulcoding810/homebrew-tap), using the `HOMEBREW_TAP_TOKEN` secret (a token that can push to that repo); without the secret it skips that step.

## License

MIT
