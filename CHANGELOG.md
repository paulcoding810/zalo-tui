# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

A release is made by adding a section for the new version below and bumping `version` in `package.json` to match, then pushing to `main`.

## [Unreleased]

### Added

- Paste an image from the clipboard with `Ctrl+V` in the message box (or `/paste [caption]`); it asks before sending, like a dragged-in file. Works on macOS, and on Linux with `wl-paste` or `xclip`.
- New versions are announced in the status bar and `--version`, checked against npm at most once a day. Nothing is installed automatically; `ZALO_TUI_NO_UPDATE_CHECK=1` or `NO_UPDATE_NOTIFIER=1` turns the check off, and source checkouts never check.
- Start a chat with someone who isn't in your list: type their phone number in the chat filter and press Enter to look them up on Zalo.
- Going past the top of a group (`k` or `g` on the oldest message) loads older messages, as far back as Zalo shares with a web session (about 5 days). Direct chats say that older history isn't available.
- `y` copies the selected message's text (`Y` its link) without the wrapping and borders a mouse selection picks up. It uses the system clipboard, or the terminal's (OSC 52) over SSH.
- Local message cache (`messages.json`): chats show their recent messages at startup, and direct chats keep history across restarts. On by default; `/cache off` turns it off and deletes it, `ZALO_TUI_NO_CACHE=1` disables it for one run.

### Changed

- The README has a demo recording, a shorter getting-started guide and a Vietnamese translation. `pnpm demo` runs the interface with made-up chats.
- The 💩 reaction is listed as "poop".
- Help, the README and popups now cover keys that worked but weren't listed (sender-only notifications, `Alt+Backspace`, `Shift+Enter`, help paging, `q` to close, `@All`, pasting multi-line text), and help explains the symbols used on screen. Muted chats are dimmed in the chat list.
- Startup takes about half a second instead of two and a half: the Zalo Web API version that zca-js looks up at every login is remembered for a day.
- Browsing the chat list no longer fetches every group you pass; a group is fetched when you open it or rest on it for a second.
- Updated zca-js to 2.4.0, which detects Zalo Web's current API version at login instead of using a fixed, older one.

### Fixed

- Quitting while a pasted image waited for confirmation left the image in the temp folder; it's now removed on exit.
- A phone number that appeared in a message couldn't be looked up, because the filter matched that chat instead. For a phone number, `Enter` now always offers the lookup, and `↓` picks a matching chat.
- Loading older group messages could skip a block of messages after a long session trimmed the chat; it now continues from the oldest message shown.
- Recalled messages no longer keep their text in memory or in the message cache, and never notify. Recalled messages already in the cache are cleaned when it next loads.
- `r` reconnects from the messages pane too, as the status bar says. Polls show as `[poll]` and contact cards as `[contact]` instead of their raw type, and an empty direct chat explains that only recent history is available.
- After a chat filter that matched nothing, `i` or `Tab` still opened the chat previewed before it, so a message meant for someone new could go to that chat. The message pane now clears while the filter hides the open chat, and `i`, `l` and `Tab` say so instead.
- Calls showed as `[link] sendBubbleMessage`; they now show as `[incoming call] 3:05`, `[outgoing call]` or `[missed call]`.
- Group chats were missing their latest messages and reactions after a restart. Zalo's startup history starts days back; the app now pages forward through it (messages and reactions) until it reaches the present. Opening a group also loads its newest messages from Zalo's cloud message service, since the old group history endpoint is gone.

## [0.2.0] - 2026-11-28

Unread tracking starts when you first run this version: messages from before the upgrade aren't counted as unread.

### Added

- `zalo-tui --version` (or `-v`) prints the installed version.
- `w` on a message shows who reacted with what, newest first.
- Search: `/` in the messages pane searches the open chat (`n`/`N` step through matches), and the chat list filter also finds chats by message text. Accents are optional, so "hoa don" finds "hóa đơn". Only loaded messages are searched.
- @mentions: typing `@` in a group suggests members; picked names are sent as real mentions, so those people get a mention alert. `@All` mentions everyone.
- `r` replies to the selected message with a quote, and replies from others show the message they quote.
- Multi-line messages: `Alt+Enter` adds a line, the message box grows up to five lines (the message pane shrinks to make room), and `↑`/`↓` move between lines. `Ctrl+w` deletes a word.

### Changed

- Group messages now notify like direct messages, as in the Zalo app; muted groups stay silent. Press `m` in the chat list to notify only when you're @mentioned (mentions then notify even in muted groups).
- On macOS, notifications use terminal-notifier when it's installed: clicking one brings the terminal to the front and opens that chat, and each chat keeps only its latest notification.

### Fixed

- Unread counts are no longer lost by moving through the chat list: a highlighted chat is only previewed, and it counts as read once you open it (Enter, `l`, a click, or typing). Messages that arrived while the app was closed now count as unread, and a "new messages" line marks where they start.
- A message now shows every reaction a person adds, not only their latest one.
- Long drafts wrap instead of being cut off, so the cursor stays visible after `Home` or `Ctrl+a`, including with emoji and other wide characters.
- A link whose title is its URL no longer shows the URL twice.
- Help scrolls with `j`/`k` in small terminals instead of overlapping, lists keys that were missing, and no longer mentions an `m` key in the react popup that didn't exist.
- Shorter status bar hints that fit the terminal.

## [0.1.0] - 2026-11-24

### Added

- QR code login with a remembered session.
- Chat list of friends and groups, recent chats first, with unread counts, a name filter and the order kept between runs.
- Message pane that follows the highlighted chat, with word wrapping, per-chat drafts and scrollback.
- Sending text, photos and files, by path, drag and drop, `/photo` or `/file`.
- Reactions with a searchable popup of all Zalo reactions, shown under each message with your own highlighted.
- Recall your own messages and delete any message for yourself.
- Clickable links, and `o` to open photos, files and links.
- Desktop notifications for direct messages and @mentions, respecting muted chats and terminal focus.
- Vim-style keys, mouse clicks and wheel scrolling, and a `/help` panel.
- Reconnect after another Zalo session takes over.
