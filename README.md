# zalo-tui

[![npm version](https://img.shields.io/npm/v/zalo-tui)](https://www.npmjs.com/package/zalo-tui) [![npm downloads](https://img.shields.io/npm/dm/zalo-tui)](https://www.npmjs.com/package/zalo-tui)

A terminal client for Zalo personal accounts, built on [zca-js](https://github.com/RFS-ADRENO/zca-js) and [Ink](https://github.com/vadimdemedes/ink).

**English** · [Tiếng Việt](https://github.com/paulcoding810/zalo-tui/blob/main/README.vi.md)

<img alt="demo" src="https://github.com/user-attachments/assets/d7c8146d-3239-4380-a386-71d50bcbde8e" />

> [!WARNING]
> This uses an **unofficial** Zalo API. Zalo does not support it, and using it may get your account locked or banned. Use it at your own risk, and don't use it for bulk or automated messaging.

## Features

- Friends and groups, recent chats first, chats pinned on your phone on top, and the nicknames you gave contacts.
- Catch up fast: jump to the next unread chat, mark chats unread, or mark everything read.
- Multi-line messages, quote replies, @mentions, reactions, recall, delete and forward (to several chats at once); drafts are kept and marked.
- See who is typing and who has seen your last message. The app never tells others what you've read or typed.
- View photos and stickers right in the terminal and save them; send files by dragging them in (several at once), `Tab`-completing a path, or pasting an image with `Ctrl+V`; find a sticker with `/sticker` or a GIF with `/gif`.
- Groups: see who joined, left or renamed the group and what was pinned, list members with `/members` and pinned messages with `/pins`, and vote in polls and see who voted.
- Search messages across chats, accents optional, and find someone new by phone number; see and answer friend requests.
- Reconnects on its own after a network drop or sleep.
- Desktop notifications; mute a chat with `M`, and click a notification to open the chat.
- English or Vietnamese, keyboard first (vim-style keys), with mouse support.

## Getting started

You need Node.js 22 or newer, on macOS or Linux (macOS is the main target).

```sh
npm install -g zalo-tui     # or: brew install paulcoding810/tap/zalo-tui
zalo-tui
```

Scan the QR code with Zalo on your phone and confirm the login there. The session is remembered. For a second account, run `zalo-tui --profile work`: it has its own login and data, and both can run at once.

1. Move through chats with `j`/`k`; the highlighted chat is previewed on the right.
2. `Enter` opens it to type. `Enter` sends; `Esc` goes back.
3. `l` moves into the messages: pick one with `j`/`k`, then `r` reply, `e` react, `f` forward, `y` copy, or `v` view a photo, sticker or poll.
4. `?` lists every key, `s` opens settings, and `Ctrl+C` clears the message box, then quits.

Ghostty, iTerm2, WezTerm and Kitty work best. Photos show sharp in Ghostty and Kitty and as a coloured-block preview elsewhere (`ZALO_TUI_IMAGES=kitty|blocks|off` to choose; Linux needs ImageMagick). `NO_COLOR=1` turns colours off.

## Keys

The everyday ones; `?` in the app lists them all.

| Where | Keys |
|---|---|
| Chat list | `j`/`k` move · `Enter` open · `l`/`Tab` messages · `/` filter by name or text, or a phone number to look up · `u` next unread · `U` mark read/unread · `A` mark all read · `P` pin · `M` mute · `F` friend requests · `x` delete the chat (for you) · `s` settings · `n` notifications · `m` group alerts · `r` reconnect |
| Messages | `j`/`k` select · `g`/`G` oldest/newest (past the oldest loads older group messages) · `r` reply · `q` go to the quoted message · `e` react · `f` forward (`Tab` picks several chats) · `v` view a photo, sticker or poll (`w` who voted) · `s` save a photo or file · `y`/`Y` copy text/link · `w` who reacted · `d` recall or delete · `o` open · `/` search, `n`/`N` · `Esc` back |
| Message box | `Enter` send · `Alt+Enter` new line · `Ctrl+V` paste image · `@` mention · `Ctrl+W` delete word · `Esc` back |
| Anywhere | `PgUp`/`PgDn` or wheel scroll · click to select · `Shift`-drag selects text · `?` help |

`#` marks a group, a dimmed name a muted chat, `⇡` a pinned chat, `✎` an unsent draft and `●` a chat marked unread. Previewing a chat doesn't mark it read; opening it does. Filtering by message text opens the chat with in-chat search ready, so `n`/`N` step through the matches. Copying works over SSH too, through the terminal's clipboard.

## Commands

Type `/` in the message box to see them; `Tab` completes.

| Command | |
|---|---|
| `/photo <path> [caption]` · `/file <path> [caption]` | send a photo or file; `Tab` completes the path (or just drag files in; the app asks first) |
| `/paste [caption]` | send the clipboard image (macOS, or Linux with `wl-paste`/`xclip`) |
| `/sticker <word>` · `/gif <word>` | find a sticker or GIF; `j`/`k` browse with a preview, `Enter` sends |
| `/pins` · `/members` | a group's pinned messages, polls and notes · its members (`Enter` starts a chat) |
| `/requests` · `/add [greeting]` | friend requests you've received · send one to the person in this chat |
| `/sync [days]` | fetch older messages from your phone; confirm on the phone (default 14 days) |
| `/settings` | notifications, group alerts, cache and language |
| `/cache on\|off` · `/lang en\|vi` | message cache · interface language |
| `/delete` | delete the open chat, for you only |
| `/logout` | end the Zalo session and delete this app's data except settings |
| `//text` | send text that starts with `/` |

## Notifications

New messages notify you unless the chat is open in the focused terminal or muted. `M` mutes the highlighted chat (1 hour, 4 hours, until 8 AM or until you unmute), the same mute your phone sees; @mentions still get through. `n` cycles on, sender only and off; `m` limits groups to @mentions. On macOS, with [terminal-notifier](https://github.com/julienXX/terminal-notifier) installed (`brew install terminal-notifier`), clicking a notification opens that chat; otherwise `osascript` is used, and `notify-send` on Linux.

## Your data

Everything lives in `~/.config/zalo-tui/` (or `$ZALO_TUI_HOME`), readable only by you; each `--profile` gets its own folder under `profiles/`.

| File | Contents |
|---|---|
| `credentials.json` | your session: anyone with it can use your account. `/logout` ends it; deleting the file alone doesn't. |
| `messages.json` | the last 200 messages of your 100 most active chats, unencrypted. `/cache off` or `ZALO_TUI_NO_CACHE=1` turns it off. |
| `contacts.json` | friends, the nicknames you gave them, group names and your name, refreshed once a day |
| `stickers.json` | sticker images and pack names, looked up once |
| `drafts.json`, `read.json`, `activity.json`, `settings.json` | drafts, read positions, chat order, preferences |
| `api-version.json`, `update-check.json` | Zalo's API version and the newest npm version, each checked once a day |

Installed from npm, the app checks `registry.npmjs.org` once a day for a newer version and mentions it in the status bar; it never updates itself. `ZALO_TUI_NO_UPDATE_CHECK=1` turns that off. `ZALO_TUI_DEBUG=1` writes `debug.log` with counts only, no names or text.

`/sync` decrypts what your phone sends with Zalo Web's own WebAssembly module, which zca-js downloads from `chat.zalo.me` and runs inside the app. Unlike in a browser, that code runs with your user's access to files. Nothing is downloaded or run unless you type `/sync`.

## Limitations

- Zalo allows one web session: opening Zalo Web or PC elsewhere disconnects the app (`r` reconnects), and a second copy of zalo-tui won't start.
- History reaches back about 5 days unless you `/sync` older messages from your phone, and search only covers loaded messages.
- Voice and video show as placeholders, and animated stickers show one frame.
- Group changes and pins made while the app is closed aren't shown; Zalo only sends them live.
- Forwarded messages arrive as new messages, without Zalo's "forwarded" label.
- With macOS's built-in Vietnamese Telex on, letter keys like `j`/`k` don't reach the app until a word is finished; use the arrow keys, or switch to ABC (`Ctrl+Space`) to navigate. Unikey, EVKey and OpenKey work as usual.

## Development

```sh
pnpm install
pnpm start       # run from source
pnpm demo        # the UI with made-up chats, no account needed
pnpm test
pnpm typecheck
pnpm build       # bundle to dist/; link bin/zalo-tui.js to run it
```

The demo GIF is recorded with [vhs](https://github.com/charmbracelet/vhs): `vhs docs/demo.tape` writes `docs/demo.gif` (not committed; `ZALO_TUI_KEYCAST=1` shows the keys pressed). Upload it to a GitHub issue and replace the link above.

**Releasing:** add a section to `CHANGELOG.md`, set the same `version` in `package.json`, and push to `main`. The Release workflow publishes to npm with provenance, creates a GitHub release from that section, and updates the formula in [paulcoding810/homebrew-tap](https://github.com/paulcoding810/homebrew-tap) (needs the `HOMEBREW_TAP_TOKEN` secret).

## License

MIT
