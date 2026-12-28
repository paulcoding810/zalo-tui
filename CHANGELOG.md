# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

A release is made by adding a section for the new version below and bumping `version` in `package.json` to match, then pushing to `main`.

## [Unreleased]

## [0.6.1] - 2026-12-28

### Added

- `/sync [days]` fetches older messages from your phone after you confirm there (14 days by default, up to 365), so history is no longer limited to about 5 days. Photos, stickers, GIFs, links, polls, mentions and replies come through like live messages.

### Changed

- `U` toggles a chat between read and unread: on an unread chat it marks it read (nobody is told), otherwise it marks it unread.

## [0.6.0] - 2026-12-04

### Added

- Catch up faster: `u` jumps to the next unread chat, `U` marks a chat unread (your phone sees it too), and `A` marks every chat read on this computer without telling anyone.
- Chats pinned on your phone stay at the top of the list, marked `⇡`; `P` pins or unpins.
- Nicknames you gave contacts on your phone are shown everywhere, and chats can still be found by real name. Mentions always use the real name, so nicknames stay private.
- Friend requests show up live and at startup; `F` or `/requests` lists them to accept (`a`), decline (`d`) or open a chat. `/add [greeting]` sends a request to the person whose chat is open.
- `/gif <word>` finds and sends a GIF.
- `/members` lists a group's members, owner and admins first; `Enter` starts a chat.
- `w` in a poll shows who picked an option.
- `s` saves a received photo or file to Downloads, and `q` on a reply jumps to the message it quotes.
- Forward to several chats at once: `Tab` picks them in the forward popup.
- `Tab` completes file paths after `/file` and `/photo`.
- Chats with an unsent draft are marked `✎`.

### Changed

- The app reconnects on its own after a network drop or sleep, retrying with a growing wait, and no longer takes the connection back from Zalo Web or PC opened elsewhere (`r` does that).
- Photos and stickers open in a box sized to the image, over the chat, instead of filling the pane.

### Fixed

- Vietnamese input methods that correct letters as you type (Unikey, EVKey, OpenKey) now type correctly in the message box, search and popup filters. With Apple's Telex, a hint explains that letter keys can't reach the app while navigating.
- Over SSH or without a display, `o` says so instead of claiming the link opened.

## [0.5.1] - 2026-12-01

### Fixed

- A new message no longer switches the open chat, or moves the forward picker to a different chat.
- Stickers and pins found while you switch chats are dropped instead of going to the previous chat; the sticker picker names where it sends.
- The mouse wheel no longer changes chats behind an open popup.
- Group renames survive a restart, notifications from two profiles no longer replace each other, and long popup titles fit.
- Forwarded files keep their extension, and a poll with no options no longer crashes the app.

## [0.5.0] - 2026-12-01

### Added

- Forward a message with `f`: text, links, photos, files and stickers.
- Stickers: pack names, viewing with `v`, and sending with `/sticker <word>`.
- Groups: lines for members joining, leaving or being added, renames and pins (with what was pinned), `/pins` to list pinned messages, polls and notes, and voting in polls with `v`.
- Mute or unmute a chat with `M`; mutes made on the phone now apply after a reconnect.
- `--profile <name>` runs another Zalo account with its own login and data.

### Fixed

- An @mention in a muted chat now notifies in both group alert modes.

## [0.4.1] - 2026-12-01

### Changed

- The chat list appears in under a second, from local data, while the app logs in.
- Restarts fetch only the messages and reactions since the last sync, and reuse contacts for a day, so startup sends far fewer requests.

### Fixed

- Data saved by one Zalo account is cleared when a different account logs in.

## [0.4.0] - 2026-12-01

### Added

- View photos in the terminal with `v`: sharp in Ghostty and Kitty, coloured blocks elsewhere.
- See who is typing and who has seen your last message.
- Vietnamese interface (`/lang vi`), a settings screen (`s` or `/settings`), and command suggestions when typing `/`.
- Delete a chat for yourself (`x` or `/delete`), and `/logout`.
- Drafts survive restarts, several dropped files send at once, and `NO_COLOR` is respected.

### Changed

- `Ctrl+C` clears the message box first and asks before dropping drafts.
- A second copy refuses to start instead of disconnecting the first.
- The chat filter lists name matches first.

### Fixed

- Sends that Zalo never answers time out instead of hanging.
- Emoji and wide characters no longer break the chat list, and the status bar and login QR fit small terminals.

## [0.3.0] - 2026-11-29

### Added

- Message cache: chats open with their recent history, and direct chats keep it across restarts. `/cache off` turns it off and deletes it.
- Load older group messages by going past the top of a chat (Zalo shares about 5 days).
- `y` copies a message's text, `Y` its link.
- `Ctrl+V` (or `/paste`) sends the image on the clipboard.
- Start a chat with someone new by typing their phone number in the chat filter.
- The status bar mentions when a newer version is on npm (checked once a day; `NO_UPDATE_NOTIFIER=1` turns it off).

### Changed

- Startup takes about half a second instead of two and a half.
- Updated zca-js to 2.4.0.
- Muted chats are dimmed, help covers every key, and the README has a demo and a Vietnamese translation.

### Fixed

- Group chats were missing their latest messages and reactions after a restart.
- Calls show as `[incoming call] 3:05`, `[outgoing call]` or `[missed call]` instead of `[link] sendBubbleMessage`.
- After a chat filter that matched nothing, typing could still go to the chat previewed before it.
- `r` reconnects from the messages pane too; polls and contact cards get readable labels.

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
