import { Box, Text, useApp, useInput, useWindowSize } from "ink";
import { SyncDeviceStatus } from "zca-js";
import { useEffect, useMemo, useRef, useState } from "react";
import { LoginQRCallbackEventType } from "zca-js";
import { statSync } from "node:fs";
import { basename } from "node:path";
import type { AttachmentRequest } from "../attachment.ts";
import { classifyInput } from "../commands.ts";
import { renderQR, type RenderedQR } from "../qr.ts";
import { fitWidth, fitWidthEnd, messageLinks } from "../format.ts";
import { reactionIcon, searchReactions } from "../reactions.ts";
import { nextNotifyMode, type GroupNotify, type MuteChoice, type NotifyMode } from "../notify.ts";
import { canOpenBrowser, openUrl } from "../open.ts";
import { copyToClipboard } from "../clipboard.ts";
import { setLanguage, T, type Lang } from "../i18n.ts";
import { readClipboardImage } from "../clipboardImage.ts";
import { phoneQuery } from "../phone.ts";
import { fold, searchMessages, stepMatch } from "../search.ts";
import { dividerTs, isUnread, markAllRead, markRead, quotedMessage, openThread, personName, realName, reactionKey, reactionOwners, seenLabel, sortedThreads, typingNames, type ChatMessage, type Store } from "../store.ts";
import type { Member } from "../mentions.ts";
import { ZaloClient } from "../zalo/client.ts";
import { cacheEnabled, loadCredentials, loginWithQR, qrPath, restore, saveCredentials, saveSettings, loadDrafts, saveDrafts } from "../zalo/session.ts";
import { ChatList } from "./ChatList.tsx";
import { Composer } from "./Composer.tsx";
import { LoginScreen } from "./LoginScreen.tsx";
import { MessagePane, paneLayout } from "./MessagePane.tsx";
import { helpLineCount, HelpPane } from "./HelpPane.tsx";
import { listWindow, placePopup, popupContentAt } from "./Popup.tsx";
import { ChoicePopup, choicePopupHeight, visibleChoices } from "./ChoicePopup.tsx";
import { QUICK_CELL_WIDTH, QUICK_REACTIONS, REACTION_LIST_TOP, ReactionPopup, reactionLayout } from "./ReactionPopup.tsx";
import { inputMethodTyping, navStep, nextUnread } from "./nav.ts";
import { onClick, onWheel } from "../terminalMouse.ts";
import { hitTest } from "./hitTest.ts";
import { StatusBar } from "./StatusBar.tsx";
import { ImagePane } from "./ImagePane.tsx";
import { SETTING_KEYS, SettingsPane, stepSetting, type SettingValues } from "./SettingsPane.tsx";
import { imageMode, photoUrl } from "../image.ts";
import type { GifChoice, StickerChoice } from "../zalo/client.ts";
import { isPoll, nextVote, type Pin, type Poll } from "../polls.ts";
import { rosterRows, type Roster } from "../members.ts";
import { homedir } from "node:os";
import { forwardPlan } from "../forward.ts";
import { tildePath } from "../save.ts";
import { StoreContext, useStoreState } from "./useStore.ts";
import { paint } from "./theme.ts";

type Focus = "list" | "input" | "messages";

const PREVIEW_DELAY_MS = 300;
const PREVIEW_FETCH_MS = 1200;

function deleteOptions(isSelf: boolean): { key: string; label: string; mode: "recall" | "delete" }[] {
  const forMe = { key: "d", label: T.deleteForMe, mode: "delete" as const };
  return isSelf ? [{ key: "r", label: T.recallForEveryone, mode: "recall" as const }, forMe] : [forMe];
}
const WHEEL_LINES = 3;


type Phase = "restoring" | "login" | "loading" | "chat" | "error";

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

type PendingAttachment = { key: string; text: string; picks: Member[]; request: AttachmentRequest; size: number };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function App({ store, onClient }: { store: Store; onClient: (client: ZaloClient) => void }) {
  const [phase, setPhase] = useState<Phase>("restoring");
  const [attempt, setAttempt] = useState(0);
  const [qr, setQr] = useState<RenderedQR | null>(null);
  const [status, setStatus] = useState("");
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState("");
  const [client, setClient] = useState<ZaloClient | null>(null);

  useEffect(() => {
    let cancelled = false;
    const enter = async (api: Awaited<ReturnType<typeof restore>>) => {
      setPhase("loading");
      const c = new ZaloClient(api, store);
      onClient(c);
      await c.init();
      if (cancelled) return;
      setClient(c);
      setPhase("chat");
    };

    (async () => {
      const saved = attempt === 0 ? loadCredentials() : null;
      if (saved) {
        const early = new ZaloClient(null, store);
        early.preload();
        onClient(early);
        setClient(early);
        setPhase("chat");
        const api = await restore(saved).catch((e: unknown) => {
          early.detach(e);
          return null;
        });
        if (cancelled) return;
        if (api) {
          early.attach(api);
          await early.init();
          return;
        }
        setClient(null);
        setNotice(T.sessionExpired);
      }
      setPhase("login");
      setQr(null);
      setStatus("");
      const api = await loginWithQR(async (event) => {
        switch (event.type) {
          case LoginQRCallbackEventType.QRCodeGenerated:
            setStatus(T.waitingScan);
            setQr(await renderQR(event.data.image, qrPath));
            break;
          case LoginQRCallbackEventType.QRCodeExpired:
            setStatus(T.qrExpired);
            setQr(null);
            event.actions.retry();
            break;
          case LoginQRCallbackEventType.QRCodeScanned:
            setStatus(T.scannedBy(event.data.display_name));
            break;
          case LoginQRCallbackEventType.QRCodeDeclined:
            setStatus(T.loginDeclined);
            break;
          case LoginQRCallbackEventType.GotLoginInfo:
            saveCredentials({ cookie: event.data.cookie, imei: event.data.imei, userAgent: event.data.userAgent });
            setStatus(T.loggedIn);
            break;
        }
      });
      await enter(api);
    })().catch((e) => {
      if (cancelled) return;
      setError(errorMessage(e));
      setPhase("error");
    });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const { exit } = useApp();
  useInput((input, key) => {
    if (key.ctrl && input === "c" && phase !== "chat") return exit();
    if (phase === "error" && input === "r") {
      setError("");
      setAttempt((a) => a + 1);
    }
  });

  if (phase === "restoring") return <Text dimColor>{T.restoring}</Text>;
  if (phase === "login") return <LoginScreen qr={qr} status={status} notice={notice} />;
  if (phase === "error") return <ErrorScreen message={error} />;
  if (phase === "loading" || !client) return <Text dimColor>{T.loadingChats}</Text>;
  return (
    <StoreContext.Provider value={store}>
      <ChatScreen store={store} client={client} />
    </StoreContext.Provider>
  );
}

function ErrorScreen({ message }: { message: string }) {
  return (
    <Box flexDirection="column" paddingX={1}>
      <Text color={paint("red")}>{T.loginFailed(message)}</Text>
      <Text dimColor>{T.retryHint}</Text>
    </Box>
  );
}

const OWNERS_WIDTH = 40;
const IMAGE_MODE = imageMode(process.env);
const TRUECOLOR = /truecolor|24bit/i.test(process.env.COLORTERM ?? "") || IMAGE_MODE === "kitty" || ["iTerm.app", "WezTerm", "vscode"].includes(process.env.TERM_PROGRAM ?? "");

export function ChatScreen({ store, client }: { store: Store; client: ZaloClient }) {
  const state = useStoreState();
  const { columns, rows } = useWindowSize();
  const [focus, setFocusState] = useState<Focus>("list");
  const [returnFocus, setReturnFocus] = useState<"list" | "messages">("list");
  const setFocus = (next: Focus) => {
    if (next === "input" && focus !== "input") setReturnFocus(focus === "messages" ? "messages" : "list");
    setFocusState(next);
  };
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [toast, setToast] = useState<string>();
  const [picker, setPicker] = useState<{ query: string; cursor: number } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteCursor, setDeleteCursor] = useState(0);
  const [showHelp, setShowHelpState] = useState(false);
  const [helpOffset, setHelpOffset] = useState(0);
  const setShowHelp = (value: boolean) => {
    setHelpOffset(0);
    setShowHelpState(value);
  };
  const [linkChoices, setLinkChoices] = useState<string[] | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [forwarding, setForwarding] = useState<{ msg: ChatMessage; filter: string; cursor: number; keys: string[]; picked?: string[] } | null>(null);
  const forwardKeys = (filter: string) => sortedThreads(store.getState(), filter).map((t) => t.key);
  const [pinList, setPinList] = useState<{ key: string; pins: Pin[]; cursor: number } | null>(null);
  const [requestCursor, setRequestCursor] = useState<number | null>(null);
  const seenRequests = useRef<Set<string> | null>(null);
  const syncing = useRef(false);
  useEffect(() => {
    const uids = state.requests.map((r) => r.uid);
    if (seenRequests.current === null) {
      if (state.connection.state !== "connected") return;
      seenRequests.current = new Set(uids);
      if (uids.length) flash(T.pendingRequests(uids.length), 6000);
      return;
    }
    const fresh = state.requests.filter((r) => !seenRequests.current!.has(r.uid));
    seenRequests.current = new Set(uids);
    if (fresh.length) flash(T.newRequest(fresh[0]!.name), 8000);
  }, [state.requests]);
  const [memberList, setMemberList] = useState<{ key: string; roster: Roster; filter: string; cursor: number } | null>(null);
  const [pollView, setPollView] = useState<{ msgId: string; poll: Poll; cursor: number; voters?: number } | null>(null);
  const [muteFor, setMuteFor] = useState<{ key: string; cursor: number } | null>(null);
  const [mediaPick, setMediaPick] = useState<
    ({ kind: "sticker"; choices: StickerChoice[] } | { kind: "gif"; choices: GifChoice[] }) & { key: string; cursor: number } | null
  >(null);
  const [settingsCursor, setSettingsCursor] = useState<number | null>(null);
  const [cacheOn, setCacheOn] = useState(() => cacheEnabled());
  const [composerSending, setComposerSending] = useState(false);
  const [linkCursor, setLinkCursor] = useState(0);
  const [ownersCursor, setOwnersCursor] = useState<number | null>(null);
  const [pending, setPending] = useState<PendingAttachment | null>(null);
  const resolvePending = useRef<((ok: boolean) => void) | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [filtering, setFiltering] = useState(false);
  const [scroll, setScroll] = useState(0);
  const [follow, setFollow] = useState(true);
  const followRef = useRef(true);
  const paneInfo = useRef<{ offset: number; max: number; rows: (string | null)[] }>({ offset: 0, max: 0, rows: [] });
  const listInfo = useRef({ start: 0, headerRows: 0 });
  const setFollowing = (value: boolean) => {
    followRef.current = value;
    setFollow(value);
  };
  const scrollBy = (delta: number) => {
    const base = followRef.current ? paneInfo.current.offset : undefined;
    setFollowing(false);
    setScroll((s) => Math.min(paneInfo.current.max, Math.max(0, (base ?? s) + delta)));
  };
  const [sendError, setSendError] = useState<string>();

  const threads = useMemo(() => sortedThreads(state, filter), [state.threads, state.pinned, filter, filter.trim() ? state.messages : null]);
  const found = threads.findIndex((t) => t.key === (selectedKey ?? state.activeKey));
  const [filterPicked, setFilterPicked] = useState(false);
  useEffect(() => setFilterPicked(false), [filter]);
  const lookupMode = !!phoneQuery(filter) && (!filterPicked || threads.length === 0);
  const activeListed = !lookupMode && !!state.activeKey && threads.some((t) => t.key === state.activeKey);
  const selected = found === -1 ? 0 : found;
  const shownKey = activeListed || !filter.trim() ? state.activeKey : null;
  const active = shownKey ? state.threads[shownKey] ?? null : null;
  const messages = shownKey ? state.messages[shownKey] ?? [] : [];
  const photos = useMemo(() => messages.filter((m) => photoUrl(m, state.stickers)), [messages, state.stickers]);
  const viewIndex = viewing ? photos.findIndex((m) => m.id === viewing) : -1;
  const viewed = viewIndex === -1 ? undefined : photos[viewIndex];
  useEffect(() => {
    if (viewing && (!viewed || focus !== "messages")) setViewing(null);
  }, [viewing, !!viewed, focus]);

  const [composerRows, setComposerRows] = useState(1);
  const { exit } = useApp();
  const initialDrafts = useMemo(() => loadDrafts(), []);
  const draftsRef = useRef<Record<string, string>>(initialDrafts);
  const draftsTimer = useRef<NodeJS.Timeout | null>(null);
  const quitArmedUntil = useRef(0);
  const inputMethodHinted = useRef(false);
  const draftKeysOf = (drafts: Record<string, string>) => Object.keys(drafts).filter((k) => drafts[k]!.trim()).sort().join("\n");
  const [draftKeys, setDraftKeys] = useState(() => draftKeysOf(initialDrafts));
  const drafted = useMemo(() => new Set(draftKeys ? draftKeys.split("\n") : []), [draftKeys]);
  const onDraftsChange = (drafts: Record<string, string>) => {
    draftsRef.current = drafts;
    setDraftKeys(draftKeysOf(drafts));
    if (draftsTimer.current) return;
    draftsTimer.current = setTimeout(() => {
      draftsTimer.current = null;
      saveDrafts(draftsRef.current);
    }, 1000);
  };
  useEffect(
    () => () => {
      if (draftsTimer.current) clearTimeout(draftsTimer.current);
      saveDrafts(draftsRef.current);
    },
    [],
  );
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [discard, setDiscard] = useState<{ key: string; seq: number } | null>(null);
  const deleteChat = (key: string) => {
    client
      .deleteChat(key)
      .then(() => {
        setDiscard((d) => ({ key, seq: (d?.seq ?? 0) + 1 }));
        store.update((s) => (s.read.chats[key] ? { ...s, read: { ...s.read, chats: Object.fromEntries(Object.entries(s.read.chats).filter(([k]) => k !== key)) } } : s));
        flash(T.deleteChatDone);
      })
      .catch((e) => flash(T.deleteChatFailed(errorMessage(e))));
  };
  const logOut = async () => {
    flash(T.loggingOut);
    if (draftsTimer.current) clearTimeout(draftsTimer.current);
    draftsTimer.current = null;
    draftsRef.current = {};
    const endedOnServer = await client.logout();
    draftsRef.current = {};
    store.update((s) => ({ ...s, exitMessage: endedOnServer ? T.loggedOutDone : T.loggedOutLocalOnly }));
    exit();
  };
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [composerTab, setComposerTab] = useState(false);
  const [memberIds, setMemberIds] = useState<Record<string, string[]>>({});
  const [search, setSearch] = useState<{ query: string; editing: boolean; key: string | null } | null>(null);
  const muteOptions = (key: string): MuteChoice[] =>
    (state.muted[key] ?? 0) > Date.now() ? ["off", "1h", "4h", "8am", "always"] : ["1h", "4h", "8am", "always"];
  useEffect(() => {
    if (mediaPick && mediaPick.key !== state.activeKey) setMediaPick(null);
    if (pinList && pinList.key !== state.activeKey) setPinList(null);
    if (memberList && memberList.key !== state.activeKey) setMemberList(null);
  }, [state.activeKey]);
  const pickTitle = (pick: NonNullable<typeof mediaPick>): string => {
    const chat = state.threads[pick.key]?.name ?? "";
    return pick.kind === "gif"
      ? T.gifTitle(pick.cursor + 1, pick.choices.length, chat)
      : T.stickerTitle(pick.cursor + 1, pick.choices.length, pick.choices[pick.cursor]!.pack, chat);
  };
  const overlayOpen = !!forwarding || !!pinList || !!memberList || requestCursor !== null || !!pollView || !!muteFor || showHelp || settingsCursor !== null || !!confirmDelete || confirmLogout || !!mediaPick;
  const replyBar = !!replyTo && replyTo.threadKey === state.activeKey && !pending;
  const searchBar = !!search && !pending;
  const paneHeight = Math.max(3, rows - 3 - (pending || confirmLogout || confirmDelete ? 1 : composerRows) - (replyBar ? 1 : 0) - (searchBar ? 1 : 0));
  const sidebarWidth = Math.max(18, Math.min(32, Math.floor(columns / 3)));
  const pageSize = Math.max(1, paneHeight - 2);

  const msgIndex = messages.findIndex((m) => m.id === selectedMsgId);
  const popupOpen = picker !== null || deleting || linkChoices !== null || ownersCursor !== null;
  const popupTargetGone = popupOpen && msgIndex === -1;
  useEffect(() => {
    if (!popupTargetGone) return;
    setPicker(null);
    setDeleting(false);
    setLinkChoices(null);
    setOwnersCursor(null);
  }, [popupTargetGone]);
  const selectedMsg = focus === "messages" ? messages[msgIndex === -1 ? messages.length - 1 : msgIndex] : undefined;
  const owners = selectedMsg && !selectedMsg.recalled ? reactionOwners(state.reactions[reactionKey(selectedMsg.threadKey, selectedMsg.id)], state) : [];
  const ownersOpen = ownersCursor !== null && owners.length > 0;
  useEffect(() => {
    if (ownersCursor !== null && owners.length === 0) setOwnersCursor(null);
  }, [ownersCursor !== null && owners.length === 0]);

  useEffect(() => {
    const request = state.openRequest;
    if (!request || !store.getState().threads[request.key]) return;
    setShowHelp(false);
    setPicker(null);
    setDeleting(false);
    setLinkChoices(null);
    setOwnersCursor(null);
    setSettingsCursor(null);
    setMediaPick(null);
    setMuteFor(null);
    setPollView(null);
    setPinList(null);
    setMemberList(null);
    setForwarding(null);
    setConfirmDelete(null);
    setConfirmLogout(false);
    setViewing(null);
    if (pending) finishPending("cancel");
    setFiltering(false);
    setFilter("");
    open(request.key, true);
  }, [state.openRequest]);

  const flash = (text: string, ms = 2500) => {
    setToast(text);
    setTimeout(() => setToast((t) => (t === text ? undefined : t)), ms);
  };

  const open = (key: string, focusInput: boolean, read = true) => {
    setSelectedKey(key);
    if (focusInput) setFocus("input");
    const current = store.getState();
    if (key === current.activeKey) {
      if (read && !current.activeRead) store.update((s) => openThread(s, key));
      if (read && current.marked[key]) void client.setUnreadMark(key, false).catch(() => {});
      return;
    }
    store.update((s) => openThread(s, key, read));
    if (read && store.getState().marked[key]) void client.setUnreadMark(key, false).catch(() => {});
    setScroll(0);
    setFollowing(true);
    setSelectedMsgId(null);
    setSendError(undefined);
  };

  const typers = shownKey ? typingNames(state, shownKey, Date.now()) : [];
  const typingText = typers.length === 0 ? undefined : active?.kind === "group" ? T.typing(typers) : T.typingDirect;
  const pane = paneLayout({
    messages,
    reactions: state.reactions,
    selfId: state.selfId,
    dividerTs: dividerTs(state),
    seen: shownKey ? seenLabel(state, shownKey) : null,
    stickers: state.stickers,
    aliases: state.aliases,
    scroll,
    selectedId: selectedMsg?.id ?? null,
    followSelection: follow,
    width: columns - sidebarWidth,
    height: paneHeight,
  });
  paneInfo.current = { offset: pane.offset, max: pane.max, rows: pane.rows };

  const popupFrameFor = (width: number, height: number) =>
    placePopup(paneInfo.current.rows, selectedMsg?.id ?? null, sidebarWidth, columns - sidebarWidth, width, height, Math.min(height, 6));

  const wheel = useRef<(direction: -1 | 1, x: number) => void>(() => {});
  wheel.current = (direction, x) => {
    if (popupOpen || overlayOpen || pending || viewing) return;
    if (x <= sidebarWidth) {
      if (filtering || threads.length === 0) return;
      if (focus !== "list") setFocus("list");
      setSelectedKey(threads[Math.min(threads.length - 1, Math.max(0, selected + direction))]?.key ?? null);
    } else {
      scrollBy(direction < 0 ? WHEEL_LINES : -WHEEL_LINES);
    }
  };
  useEffect(() => onWheel((e) => wheel.current(e.direction, e.x)), []);

  const click = useRef<(x: number, y: number) => void>(() => {});
  click.current = (x, y) => {
    if (viewing) return setViewing(null);
    if (picker) {
      const frame = popupFrameFor(40, 14);
      const at = popupContentAt(frame, x, y);
      if (!at) return setPicker(null);
      if (at.row === 0) {
        const quick = QUICK_REACTIONS[Math.floor(at.col / QUICK_CELL_WIDTH)];
        if (quick) react(quick);
        return;
      }
      const results = searchReactions(picker.query);
      const { listRows } = reactionLayout(frame.height);
      const index = listWindow(picker.cursor, results.length, listRows) + at.row - REACTION_LIST_TOP;
      if (at.row >= REACTION_LIST_TOP && at.row < REACTION_LIST_TOP + listRows && results[index]) react(results[index].code);
      return;
    }
    if (linkChoices) {
      const frame = popupFrameFor(56, choicePopupHeight(linkChoices.length));
      const at = popupContentAt(frame, x, y);
      if (!at) return setLinkChoices(null);
      const index = visibleChoices(frame, linkChoices.length, linkCursor)[at.row];
      const url = index === undefined ? undefined : linkChoices[index];
      if (url) openLink(url);
      return;
    }
    if (ownersOpen) {
      if (!popupContentAt(popupFrameFor(OWNERS_WIDTH, choicePopupHeight(owners.length)), x, y)) setOwnersCursor(null);
      return;
    }
    if (deleting) {
      const options = deleteOptions(selectedMsg?.isSelf ?? false);
      const frame = popupFrameFor(34, choicePopupHeight(options.length));
      const at = popupContentAt(frame, x, y);
      if (!at) return setDeleting(false);
      const index = visibleChoices(frame, options.length, deleteCursor)[at.row];
      const option = index === undefined ? undefined : options[index];
      if (option) removeSelected(option.mode);
      return;
    }
    if (pending || overlayOpen) return;
    const hit = hitTest(
      {
        sidebarWidth,
        paneHeight,
        listStart: listInfo.current.start,
        listHeaderRows: listInfo.current.headerRows,
        threadCount: threads.length,
        paneRows: paneInfo.current.rows,
      },
      x,
      y,
    );
    if (!hit) return;
    if (hit.kind === "chat") {
      const t = threads[hit.index];
      if (t) open(t.key, false);
      setFocus("list");
    } else if (hit.kind === "message") {
      setFollowing(true);
      setSelectedMsgId(hit.msgId);
      setFocus("messages");
    } else if (active) {
      setFocus("input");
    }
  };
  useEffect(() => onClick((e) => click.current(e.x, e.y)), []);

  const activeUnread = state.activeKey ? (state.unread[state.activeKey] ?? 0) : 0;
  const lastFocus = useRef(focus);
  useEffect(() => {
    const entered = focus !== "list" && lastFocus.current === "list";
    lastFocus.current = focus;
    const s = store.getState();
    if (!s.activeKey || !s.terminalFocused) return;
    if ((entered && !s.activeRead) || (s.activeRead && activeUnread > 0)) store.update((x) => openThread(x, s.activeKey!));
  }, [focus, state.activeKey, state.activeRead, state.terminalFocused, activeUnread]);

  useEffect(() => {
    const key = state.activeKey;
    if (!key) return;
    if (state.activeRead) {
      void client.loadHistory(key);
      return;
    }
    const timer = setTimeout(() => void client.loadHistory(key), PREVIEW_FETCH_MS);
    return () => clearTimeout(timer);
  }, [state.activeKey, state.activeRead]);

  const highlighted = lookupMode ? null : threads[selected]?.key ?? null;
  useEffect(() => {
    if (!highlighted || focus !== "list" || highlighted === store.getState().activeKey) return;
    const timer = setTimeout(() => open(highlighted, false, false), PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [highlighted, focus]);

  const matches = useMemo(() => (search?.query.trim() ? searchMessages(messages, search.query) : []), [messages, search?.query]);
  const jumpTo = (id: string | null) => {
    if (!id) return flash(T.noMatches);
    setFollowing(true);
    setSelectedMsgId(id);
  };
  const openFromList = (key: string) => {
    const name = state.threads[key]?.name ?? "";
    const query = filter.trim();
    const hits = query && !fold(name).includes(fold(query)) ? searchMessages(state.messages[key] ?? [], query) : [];
    if (hits.length === 0) return open(key, true);
    open(key, false);
    setFocus("messages");
    setFilter("");
    setSearch({ query, editing: false, key });
    setFollowing(true);
    setSelectedMsgId(hits[hits.length - 1]!);
  };
  useEffect(() => setSearch((s) => (s && s.key !== state.activeKey ? null : s)), [state.activeKey]);

  const members = useMemo((): Member[] | null => {
    const key = state.activeKey;
    if (!key || state.threads[key]?.kind !== "group") return null;
    const seen = new Set<string>();
    const out: Member[] = [];
    const add = (uid: string) => {
      if (!uid || uid === state.selfId || seen.has(uid)) return;
      const name = realName(state, uid);
      if (!name) return;
      seen.add(uid);
      const alias = state.aliases[uid];
      out.push(alias && alias !== name ? { uid, name, alias } : { uid, name });
    };
    for (const m of [...(state.messages[key] ?? [])].reverse()) if (!m.isSelf && m.senderId) add(m.senderId);
    for (const uid of memberIds[key] ?? []) add(uid);
    return out;
  }, [state.activeKey, state.messages, state.people, state.threads, state.aliases, memberIds]);
  const loadMembers = () => {
    const key = state.activeKey;
    if (!key || state.threads[key]?.kind !== "group" || memberIds[key]) return;
    client
      .groupMembers(key)
      .then((uids) => setMemberIds((m) => ({ ...m, [key]: uids })))
      .catch(() => flash(T.membersFailed));
  };

  const loadOlder = (key: string) => {
    flash(T.loadingOlder);
    void client.loadOlder(key).then((result) => {
      if (result === "loaded") flash(T.loadedOlder);
      else if (result === "end") flash(T.historyStart);
      else if (result === "limit") flash(T.historyLimit);
      else if (result === "unavailable")
        flash(state.threads[key]?.kind === "user" ? T.olderDirectUnavailable : T.olderFailed);
    });
  };

  const lookUpPhone = (phone: string) => {
    flash(T.lookingUp);
    client
      .findByPhone(phone)
      .then((key) => {
        if (!key) return flash(T.noAccountForNumber);
        setFilter("");
        open(key, true);
      })
      .catch((e) => flash(T.lookupFailed(errorMessage(e))));
  };

  const react = (icon: string) => {
    const target = selectedMsg;
    setPicker(null);
    if (!target) return;
    client
      .react(target, icon)
      .then(() => flash(icon ? T.reacted(reactionIcon(icon)) : T.reactionRemoved))
      .catch((e) => flash(T.reactionFailed(errorMessage(e))));
  };

  const sendAttachmentTo = async (key: string, request: AttachmentRequest): Promise<boolean> => {
    try {
      await client.sendAttachment(key, request);
      setSendError(undefined);
      setScroll(0);
      return true;
    } catch (e) {
      setSendError(T.notSent(request.kind, errorMessage(e)));
      return false;
    }
  };

  const sendTextTo = async (key: string, text: string, picks: Member[] = []): Promise<boolean> => {
    try {
      const quote = replyTo && replyTo.threadKey === key ? replyTo : undefined;
      await client.send(key, text, quote, picks);
      if (quote) setReplyTo((r) => (r === quote ? null : r));
      setSendError(undefined);
      setScroll(0);
      return true;
    } catch (e) {
      setSendError(T.sendFailed(errorMessage(e)));
      return false;
    }
  };

  const finishPending = (action: "send" | "text" | "cancel") => {
    const p = pending;
    const resolve = resolvePending.current;
    setPending(null);
    resolvePending.current = null;
    if (!p || !resolve) return;
    if (action === "cancel") return resolve(false);
    void (action === "send" ? sendAttachmentTo(p.key, p.request) : sendTextTo(p.key, p.text, p.picks)).then(resolve);
  };

  const removeSelected = (mode: "recall" | "delete") => {
    const target = selectedMsg;
    setDeleting(false);
    if (!target) return;
    (mode === "recall" ? client.recall(target) : client.deleteForMe(target))
      .then(() => flash(mode === "recall" ? T.recalledForEveryone : T.deletedForYou))
      .catch((e) => flash(T.removeFailed(mode === "recall", errorMessage(e))));
  };

  const saveMessage = (m: ChatMessage) => {
    flash(T.saving);
    client
      .saveAttachment(m, state.stickers)
      .then((path) => flash(T.savedTo(tildePath(path, homedir())), 6000))
      .catch((e) => flash(T.saveFailed(errorMessage(e))));
  };

  const openLink = (url: string) => {
    setLinkChoices(null);
    if (!canOpenBrowser(process.env, process.platform)) return flash(T.noBrowserHere);
    flash(openUrl(url) ? T.openedInBrowser : T.couldNotOpen);
  };

  useInput((input, key) => {
    if (key.ctrl && input === "c") {
      const drafts = draftsRef.current;
      if (pending) return finishPending("cancel");
      if (focus === "input" && !overlayOpen && !composerSending && state.activeKey && drafts[state.activeKey]) return;
      const count = Object.keys(drafts).length;
      if (count === 0 || quitArmedUntil.current > Date.now()) return exit();
      quitArmedUntil.current = Date.now() + 2000;
      return flash(T.quitAgain(count));
    }
    if (confirmDelete) {
      if (key.escape) return setConfirmDelete(null);
      if (key.return) {
        const target = confirmDelete;
        setConfirmDelete(null);
        deleteChat(target);
      }
      return;
    }
    if (confirmLogout) {
      if (key.escape) return setConfirmLogout(false);
      if (key.return) {
        setConfirmLogout(false);
        void logOut();
      }
      return;
    }
    if (showHelp) {
      const maxOffset = Math.max(0, helpLineCount() - paneHeight);
      const step = key.pageDown || (key.ctrl && input === "d") ? paneHeight : key.pageUp || (key.ctrl && input === "u") ? -paneHeight : 0;
      if (input === "j" || key.downArrow || input === "k" || key.upArrow || step) {
        const delta = step || (input === "j" || key.downArrow ? 1 : -1);
        setHelpOffset((o) => Math.max(0, Math.min(maxOffset, o + delta)));
        return;
      }
      setShowHelp(false);
      return;
    }
    if (forwarding) {
      const targets = forwarding.keys.map((k) => state.threads[k]).filter((t): t is NonNullable<typeof t> => !!t);
      if (key.escape) return setForwarding(null);
      if (key.upArrow) return setForwarding({ ...forwarding, cursor: Math.max(0, forwarding.cursor - 1) });
      if (key.downArrow) return setForwarding({ ...forwarding, cursor: Math.min(Math.max(0, targets.length - 1), forwarding.cursor + 1) });
      if (key.backspace || key.delete) {
        return setForwarding((f) => {
          if (!f) return f;
          const filter = Array.from(f.filter).slice(0, -1).join("");
          return { ...f, filter, cursor: 0, keys: forwardKeys(filter) };
        });
      }
      if (key.tab) {
        const target = targets[Math.min(forwarding.cursor, targets.length - 1)];
        if (!target) return;
        return setForwarding((f) => {
          if (!f) return f;
          const picked = f.picked ?? [];
          return { ...f, picked: picked.includes(target.key) ? picked.filter((k) => k !== target.key) : [...picked, target.key] };
        });
      }
      if (key.return) {
        const cursorTarget = targets[Math.min(forwarding.cursor, targets.length - 1)];
        const keys = forwarding.picked?.length ? forwarding.picked : cursorTarget ? [cursorTarget.key] : [];
        if (keys.length === 0) return flash(T.forwardNoMatch);
        const msg = forwarding.msg;
        const stickers = state.stickers;
        const names = keys.map((k) => store.getState().threads[k]?.name ?? "");
        setForwarding(null);
        flash(keys.length === 1 ? T.forwarding(names[0]!) : T.forwardingMany(keys.length));
        void (async () => {
          const failed: string[] = [];
          let reason = "";
          for (const [i, k] of keys.entries()) {
            try {
              await client.forward(msg, k, stickers);
            } catch (e) {
              failed.push(names[i]!);
              reason = errorMessage(e);
            }
          }
          if (failed.length === 0) flash(keys.length === 1 ? T.forwarded(names[0]!) : T.forwardedMany(keys.length));
          else if (keys.length === 1) flash(T.forwardFailed(reason));
          else flash(T.forwardedSome(keys.length - failed.length, failed.join(", "), reason), 8000);
        })();
        return;
      }
      if (input && !key.ctrl && !key.meta && !key.tab) {
        setForwarding((f) => (f ? { ...f, filter: f.filter + input, cursor: 0, keys: forwardKeys(f.filter + input) } : f));
      }
      return;
    }
    if (requestCursor !== null) {
      const list = state.requests;
      const request = list[Math.min(requestCursor, list.length - 1)];
      if (key.escape || input === "q" || !request) return setRequestCursor(null);
      if (key.upArrow || input === "k") return setRequestCursor(Math.max(0, requestCursor - 1));
      if (key.downArrow || input === "j") return setRequestCursor(Math.min(list.length - 1, requestCursor + 1));
      if (input === "a" || input === "d") {
        const accept = input === "a";
        (accept ? client.acceptRequest(request.uid) : client.declineRequest(request.uid))
          .then(() => flash(accept ? T.accepted(request.name || T.someone) : T.declined(request.name || T.someone)))
          .catch((e) => flash(T.requestActionFailed(errorMessage(e))));
        if (list.length <= 1) setRequestCursor(null);
        return;
      }
      if (key.return) {
        setRequestCursor(null);
        return open(client.openDirect(request.uid, request.name || undefined), true);
      }
      return;
    }
    if (memberList) {
      const rows = memberRows;
      if (key.escape) return setMemberList(null);
      if (key.upArrow) return setMemberList({ ...memberList, cursor: Math.max(0, memberList.cursor - 1) });
      if (key.downArrow) return setMemberList({ ...memberList, cursor: Math.min(Math.max(0, rows.length - 1), memberList.cursor + 1) });
      if (key.backspace || key.delete) return setMemberList((m) => (m ? { ...m, filter: Array.from(m.filter).slice(0, -1).join(""), cursor: 0 } : m));
      if (key.return) {
        const row = rows[Math.min(memberList.cursor, rows.length - 1)];
        if (!row) return;
        if (row.self) return flash(T.membersSelf);
        setMemberList(null);
        return open(client.openDirect(row.uid, row.name || undefined), true);
      }
      if (input && !key.ctrl && !key.meta && !key.tab) setMemberList((m) => (m ? { ...m, filter: m.filter + input, cursor: 0 } : m));
      return;
    }
    if (pinList) {
      const { pins, cursor } = pinList;
      if (key.escape || input === "q") return setPinList(null);
      if (key.upArrow || input === "k") return setPinList({ ...pinList, cursor: Math.max(0, cursor - 1) });
      if (key.downArrow || input === "j") return setPinList({ ...pinList, cursor: Math.min(pins.length - 1, cursor + 1) });
      if (key.return) {
        const pin = pins[cursor]!;
        setPinList(null);
        if (pin.poll && pin.poll.options.length === 0) return flash(T.pollEmpty);
        if (pin.poll) return setPollView({ msgId: "", poll: pin.poll, cursor: Math.max(0, pin.poll.options.findIndex((o) => o.mine)) });
        const loaded = pin.msgId ? messages.find((m) => m.id === pin.msgId) : undefined;
        if (loaded) {
          setFocus("messages");
          setFollowing(true);
          return setSelectedMsgId(loaded.id);
        }
        if (pin.title) void copyToClipboard(pin.title).then(() => flash(pin.kind === "message" ? T.pinNotLoaded : T.copied(false)));
      }
      return;
    }
    if (pollView && pollView.voters !== undefined) {
      const count = pollView.poll.options[pollView.cursor]?.voters.length ?? 0;
      if (key.escape || input === "q" || input === "w") return setPollView({ ...pollView, voters: undefined });
      if (key.upArrow || input === "k") return setPollView({ ...pollView, voters: Math.max(0, pollView.voters - 1) });
      if (key.downArrow || input === "j") return setPollView({ ...pollView, voters: Math.min(Math.max(0, count - 1), pollView.voters + 1) });
      return;
    }
    if (pollView) {
      const { poll, cursor } = pollView;
      if (key.escape || input === "q") return setPollView(null);
      if (input === "w") {
        const option = poll.options[cursor];
        if (!option) return flash(T.pollEmpty);
        if (poll.anonymous) return flash(T.pollAnonymous);
        if (option.voters.length === 0) return flash(option.votes > 0 ? T.pollVotersHidden : T.pollNoVoters);
        void client.lookupPeople(option.voters);
        return setPollView({ ...pollView, voters: 0 });
      }
      if (key.upArrow || input === "k") return setPollView({ ...pollView, cursor: Math.max(0, cursor - 1) });
      if (key.downArrow || input === "j") return setPollView({ ...pollView, cursor: Math.min(poll.options.length - 1, cursor + 1) });
      if (key.return || input === "x") {
        if (poll.closed) return flash(T.pollClosed);
        const option = poll.options[cursor];
        if (input !== "x" && !option) return flash(T.pollEmpty);
        const choice = input === "x" ? [] : nextVote(poll, option!.id);
        client
          .vote(poll, choice)
          .then((updated) => {
            setPollView((v) => (v && v.poll.id === updated.id ? { ...v, poll: updated } : v));
            flash(choice.length ? T.voted : T.voteCleared);
          })
          .catch((e) => flash(T.voteFailed(errorMessage(e))));
      }
      return;
    }
    if (muteFor) {
      const options = muteOptions(muteFor.key);
      if (key.escape) return setMuteFor(null);
      if (key.upArrow || input === "k") return setMuteFor({ ...muteFor, cursor: Math.max(0, muteFor.cursor - 1) });
      if (key.downArrow || input === "j") return setMuteFor({ ...muteFor, cursor: Math.min(options.length - 1, muteFor.cursor + 1) });
      if (key.return) {
        const choice = options[muteFor.cursor]!;
        const target = muteFor.key;
        const name = state.threads[target]?.name ?? "";
        setMuteFor(null);
        client
          .setMuted(target, choice)
          .then(() => flash(choice === "off" ? T.unmutedDone(name) : T.mutedDone(name, T.muteChoices[choice]!)))
          .catch((e) => flash(T.muteFailed(errorMessage(e))));
      }
      return;
    }
    if (mediaPick) {
      if (key.escape) return setMediaPick(null);
      const step = input === "j" || key.downArrow || key.rightArrow ? 1 : input === "k" || key.upArrow || key.leftArrow ? -1 : 0;
      if (step) return setMediaPick((p) => (p ? { ...p, cursor: Math.max(0, Math.min(p.choices.length - 1, p.cursor + step)) } : p));
      if (key.return) {
        const pick = mediaPick;
        setMediaPick(null);
        if (pick.kind === "gif") flash(T.gifSending);
        (pick.kind === "gif" ? client.sendGif(pick.key, pick.choices[pick.cursor]!) : client.sendSticker(pick.key, pick.choices[pick.cursor]!))
          .then(() => {
            setScroll(0);
            flash(pick.kind === "gif" ? T.gifSent : T.stickerSent);
          })
          .catch((e) => flash(pick.kind === "gif" ? T.gifFailed(errorMessage(e)) : T.stickerFailed(errorMessage(e))));
      }
      return;
    }
    if (settingsCursor !== null) {
      if (key.escape || input === "q" || input === "s") return setSettingsCursor(null);
      if (input === "j" || key.downArrow) return setSettingsCursor((c) => Math.min(SETTING_KEYS.length - 1, (c ?? 0) + 1));
      if (input === "k" || key.upArrow) return setSettingsCursor((c) => Math.max(0, (c ?? 0) - 1));
      if (key.leftArrow || input === "h") return changeSetting(settingsCursor, -1);
      if (key.rightArrow || input === "l" || key.return || input === " ") return changeSetting(settingsCursor, 1);
      return;
    }
    if (viewed) {
      if (key.escape || input === "v" || input === "q" || input === "h") return setViewing(null);
      if (input === "o") return openLink(photoUrl(viewed, state.stickers)!);
      if (input === "s") return saveMessage(viewed);
      const step = input === "j" || key.downArrow ? 1 : input === "k" || key.upArrow ? -1 : 0;
      if (step) {
        const next = photos[viewIndex + step];
        if (!next) return flash(T.noMorePhotos);
        setSelectedMsgId(next.id);
        return setViewing(next.id);
      }
      return;
    }
    if (ownersCursor !== null) {
      if (key.escape || key.return || input === "w" || input === "q") return setOwnersCursor(null);
      if (key.upArrow || input === "k") return setOwnersCursor((c) => Math.max(0, (c ?? 0) - 1));
      if (key.downArrow || input === "j") return setOwnersCursor((c) => Math.min(owners.length - 1, (c ?? 0) + 1));
      return;
    }
    if (linkChoices) {
      if (key.escape) return setLinkChoices(null);
      if (key.upArrow || input === "k") return setLinkCursor((c) => Math.max(0, c - 1));
      if (key.downArrow || input === "j") return setLinkCursor((c) => Math.min(linkChoices.length - 1, c + 1));
      const url = key.return ? linkChoices[linkCursor] : /^[1-9]$/.test(input) ? linkChoices[Number(input) - 1] : undefined;
      if (url) openLink(url);
      return;
    }
    if (deleting) {
      const options = deleteOptions(selectedMsg?.isSelf ?? false);
      if (key.escape) return setDeleting(false);
      if (key.upArrow || input === "k") return setDeleteCursor((c) => Math.max(0, c - 1));
      if (key.downArrow || input === "j") return setDeleteCursor((c) => Math.min(options.length - 1, c + 1));
      if (key.return) return removeSelected(options[Math.min(deleteCursor, options.length - 1)]!.mode);
      if (input === "r" && selectedMsg?.isSelf) return removeSelected("recall");
      if (input === "d") return removeSelected("delete");
      return;
    }
    if (pending) {
      if (key.return) finishPending("send");
      else if (key.escape) finishPending("cancel");
      else if (input === "t" && pending.text.trim()) finishPending("text");
      return;
    }
    if (picker) {
      const results = searchReactions(picker.query);
      if (key.escape) return setPicker(null);
      if (key.return) {
        const choice = results[picker.cursor];
        if (choice) react(choice.code);
        return;
      }
      if (key.upArrow || key.downArrow) {
        const cursor = Math.min(Math.max(0, picker.cursor + (key.upArrow ? -1 : 1)), Math.max(0, results.length - 1));
        return setPicker({ ...picker, cursor });
      }
      if (key.backspace || key.delete) return setPicker((p) => (p ? { query: p.query.slice(0, -1), cursor: 0 } : p));
      if (input === "0") return react("");
      const quick = /^[1-6]$/.test(input) ? QUICK_REACTIONS[Number(input) - 1] : undefined;
      if (quick) return react(quick);
      if (input && /^[a-z ]+$/i.test(input) && !key.ctrl && !key.meta) setPicker((p) => (p ? { query: p.query + input.toLowerCase(), cursor: 0 } : p));
      return;
    }
    if (key.pageUp) return scrollBy(pageSize);
    if (key.pageDown) return scrollBy(-pageSize);
    if (focus === "input" && mentionOpen && (key.tab || key.escape)) return;
    if (focus === "input" && composerTab && key.tab) return;
    if (key.tab) {
      if (focus !== "list") return setFocus("list");
      if (!activeListed) return flash(filter.trim() ? T.noChatOpenFiltered : T.openChatFirst);
      return setFocus("messages");
    }
    if (focus === "input") {
      if (key.escape) {
        if (replyBar) return setReplyTo(null);
        setFocus(returnFocus);
      }
      return;
    }
    const half = Math.max(1, Math.floor(paneHeight / 2));
    if (focus === "messages" && search?.editing) {
      if (key.escape) return setSearch(null);
      if (key.return) {
        if (!search.query.trim()) return setSearch(null);
        setSearch({ ...search, editing: false });
        return jumpTo(stepMatch(matches, messages, null, -1));
      }
      if (key.backspace || key.delete) return setSearch((x) => (x ? { ...x, query: Array.from(x.query).slice(0, -1).join("") } : x));
      if (input && !key.ctrl && !key.meta && !key.tab) setSearch((x) => (x ? { ...x, query: x.query + input } : x));
      return;
    }
    if (focus === "messages" && search) {
      if (key.escape) return setSearch(null);
      if (input === "n" || input === "N") {
        if (matches.length === 0) return flash(T.noMatches);
        return jumpTo(stepMatch(matches, messages, selectedMsg?.id ?? null, input === "n" ? -1 : 1));
      }
    }
    if ((focus === "messages" || (focus === "list" && !filtering)) && !inputMethodHinted.current && inputMethodTyping(input, key)) {
      inputMethodHinted.current = true;
      return flash(T.inputMethodHint, 8000);
    }
    if (focus === "messages" && input === "r" && state.connection.state === "closed") {
      client.connect();
      return;
    }
    if (focus === "messages") {
      if (input === "/") return setSearch({ query: "", editing: true, key: state.activeKey });
      const i = msgIndex === -1 ? messages.length - 1 : msgIndex;
      if (i <= 0 && (input === "k" || input === "g" || key.upArrow) && state.activeKey) {
        if (messages[0]) setSelectedMsgId(messages[0].id);
        return loadOlder(state.activeKey);
      }
      const next = navStep(input, key, i, messages.length, half);
      if (next !== null) {
        setFollowing(true);
        return setSelectedMsgId(messages[next]?.id ?? null);
      }
      if (key.return || input === "i") return setFocus("input");
      if (key.escape || input === "h") return setFocus("list");
      if (input === "?") return setShowHelp(true);
      if (input === "e" && selectedMsg) {
        setSelectedMsgId(selectedMsg.id);
        return setPicker({ query: "", cursor: 0 });
      }
      if (input === "r" && selectedMsg) {
        if (selectedMsg.recalled) return flash(T.cantReplyRecalled);
        if (!selectedMsg.source?.cliMsgId) return flash(T.cantReplyYet);
        setReplyTo(selectedMsg);
        return setFocus("input");
      }
      if (input === "f" && selectedMsg) {
        if (!forwardPlan(selectedMsg, state.stickers)) return flash(T.cantForward);
        setSelectedMsgId(selectedMsg.id);
        return setForwarding({ msg: selectedMsg, filter: "", cursor: 0, keys: forwardKeys("") });
      }
      if ((input === "y" || input === "Y") && selectedMsg) {
        if (selectedMsg.recalled) return flash(T.nothingToCopy);
        const value = input === "y" ? selectedMsg.text : messageLinks(selectedMsg)[0];
        if (!value) return flash(T.noLink);
        void copyToClipboard(value).then((how) => flash(how === "clipboard" ? T.copied(input === "Y") : T.copiedToTerminal));
        return;
      }
      if (input === "w" && selectedMsg) {
        if (owners.length === 0) return flash(T.noReactions);
        setSelectedMsgId(selectedMsg.id);
        setOwnersCursor(0);
        void client.lookupPeople(owners.map((o) => o.uid));
        return;
      }
      if (input === "d" && selectedMsg && !selectedMsg.recalled) {
        setSelectedMsgId(selectedMsg.id);
        setDeleteCursor(0);
        return setDeleting(true);
      }
      if (input === "v" && selectedMsg && isPoll(selectedMsg)) {
        const target = selectedMsg;
        setSelectedMsgId(target.id);
        flash(T.pollLoading);
        client
          .poll(target)
          .then((poll) => (poll.options.length ? setPollView({ msgId: target.id, poll, cursor: Math.max(0, poll.options.findIndex((o) => o.mine)) }) : flash(T.pollEmpty)))
          .catch((e) => flash(T.pollFailed(errorMessage(e))));
        return;
      }
      if (input === "v" && selectedMsg) {
        if (IMAGE_MODE === "off") return flash(T.imagesOff);
        if (!photoUrl(selectedMsg, state.stickers)) return flash(T.noPhotoHere);
        setSelectedMsgId(selectedMsg.id);
        return setViewing(selectedMsg.id);
      }
      if (input === "s" && selectedMsg) return saveMessage(selectedMsg);
      if (input === "q" && selectedMsg) {
        if (!selectedMsg.quote || selectedMsg.recalled) return flash(T.notAReply);
        const original = quotedMessage(messages, selectedMsg);
        if (!original) return flash(state.threads[selectedMsg.threadKey]?.kind === "group" ? T.quoteNotLoadedGroup : T.quoteNotLoaded);
        return jumpTo(original.id);
      }
      if (input === "o" && selectedMsg) {
        const links = messageLinks(selectedMsg);
        if (links.length === 0) flash(T.nothingToOpen);
        else if (links.length === 1) openLink(links[0]!);
        else {
          setSelectedMsgId(selectedMsg.id);
          setLinkCursor(0);
          setLinkChoices(links.slice(0, 9));
        }
      }
      return;
    }
    if (filtering) {
      if (key.escape) {
        setFilter("");
        setFiltering(false);
      } else if (key.return) {
        setFiltering(false);
        const t = threads[selected];
        if (lookupMode) lookUpPhone(phoneQuery(filter)!);
        else if (t) openFromList(t.key);
      } else if (key.backspace || key.delete) {
        setFilter((f) => Array.from(f).slice(0, -1).join(""));
      } else if (input && !key.ctrl && !key.meta && !key.upArrow && !key.downArrow) {
        setFilter((f) => f + input);
      }
      if (!key.upArrow && !key.downArrow) return;
    }
    const next = navStep(input, key, selected, threads.length, half);
    if (next !== null) {
      if (lookupMode) {
        setFilterPicked(true);
        return setSelectedKey(threads[0]?.key ?? null);
      }
      if (filter.trim()) setFilterPicked(true);
      return setSelectedKey(threads[next]?.key ?? null);
    }
    if (input === "i" || input === "l") {
      if (!activeListed) flash(filter.trim() ? T.noChatOpenFiltered : T.openChatFirst);
      else setFocus(input === "i" ? "input" : "messages");
      return;
    }
    if (key.return) {
      const t = threads[selected];
      if (lookupMode) lookUpPhone(phoneQuery(filter)!);
      else if (t) openFromList(t.key);
      return;
    }
    if (input === "?") return setShowHelp(true);
    if (input === "/") return setFiltering(true);
    if (key.escape) return setFilter("");
    if (input === "x") {
      const t = threads[selected];
      if (t && !lookupMode) setConfirmDelete(t.key);
      return;
    }
    if (input === "n") return setNotify(nextNotifyMode(state.notify));
    if (input === "m") return setGroups(state.notifyGroups === "all" ? "mentions" : "all");
    if (input === "s") return setSettingsCursor(0);
    if (input === "M") {
      const t = threads[selected];
      if (t && !lookupMode) setMuteFor({ key: t.key, cursor: 0 });
      return;
    }
    if (input === "u" && !lookupMode) {
      const i = nextUnread(threads.map((t) => t.key), selected, (k) => (state.unread[k] ?? 0) > 0 || !!state.marked[k]);
      if (i === -1) return flash(T.noUnread);
      return setSelectedKey(threads[i]!.key);
    }
    if (input === "U" && !lookupMode) {
      const t = threads[selected];
      if (!t) return;
      if (isUnread(state, t.key)) {
        const marked = !!state.marked[t.key];
        store.update((s) => markRead(s, t.key));
        flash(T.markedRead(t.name));
        if (marked) client.setUnreadMark(t.key, false).catch((e) => flash(T.markFailed(errorMessage(e))));
        return;
      }
      client
        .setUnreadMark(t.key, true)
        .then(() => flash(T.markedUnread(t.name)))
        .catch((e) => flash(T.markFailed(errorMessage(e))));
      return;
    }
    if (input === "F") {
      if (state.requests.length === 0) return flash(T.noRequests);
      return setRequestCursor(0);
    }
    if (input === "P" && !lookupMode) {
      const t = threads[selected];
      if (!t) return;
      const on = !state.pinned.includes(t.key);
      client
        .setPinned(t.key, on)
        .then(() => flash(on ? T.pinnedChat(t.name) : T.unpinnedChat(t.name)))
        .catch((e) => flash(T.pinChatFailed(errorMessage(e))));
      return;
    }
    if (input === "A" && !lookupMode) {
      const count = Object.values(state.unread).filter((n) => n > 0).length;
      const marks = Object.keys(state.marked);
      if (count === 0 && marks.length === 0) return flash(T.noUnread);
      store.update((s) => markAllRead(s));
      for (const key of marks) void client.setUnreadMark(key, false).catch(() => {});
      return flash(T.allRead(count + marks.filter((k) => !(state.unread[k] ?? 0)).length));
    }
    if (input === "r" && state.connection.state === "closed") client.connect();
  });

  const setNotify = (notify: NotifyMode) => {
    store.update((s) => ({ ...s, notify }));
    saveSettings({ notify });
    flash(T.notifications(notify));
  };
  const setGroups = (notifyGroups: GroupNotify) => {
    store.update((s) => ({ ...s, notifyGroups }));
    saveSettings({ notifyGroups });
    flash(notifyGroups === "all" ? T.groupsAll : T.groupsMentions);
  };
  const setCache = (enabled: boolean) => {
    saveSettings({ cache: enabled });
    client.setCacheEnabled(enabled);
    setCacheOn(cacheEnabled());
    flash(enabled ? T.cacheOn : T.cacheOff);
  };
  const setLang = (lang: Lang) => {
    saveSettings({ lang });
    setLanguage(lang);
    store.update((s) => ({ ...s, lang }));
    flash(T.languageSet);
  };
  const settingValues: SettingValues = { notify: state.notify, groups: state.notifyGroups, cache: cacheOn, lang: state.lang, cacheLocked: !!process.env.ZALO_TUI_NO_CACHE };
  const changeSetting = (index: number, delta: number) => {
    const key = SETTING_KEYS[index]!;
    if (key === "cache" && settingValues.cacheLocked) return;
    const next = stepSetting(key, settingValues, delta);
    if (key === "notify") setNotify(next as NotifyMode);
    else if (key === "groups") setGroups(next as GroupNotify);
    else if (key === "cache") setCache(next === "on");
    else setLang(next as Lang);
  };

  const submit = async (text: string, picks: Member[] = []): Promise<boolean> => {
    const key = state.activeKey;
    if (!key) return false;
    const action = classifyInput(text, isFile);
    if (action.kind === "text") return sendTextTo(key, action.text, picks);
    if (action.kind === "help") {
      setSendError(undefined);
      setShowHelp(true);
      return true;
    }
    if (action.kind === "error") {
      setSendError(action.message);
      return false;
    }
    if (action.kind === "deleteChat") {
      setSendError(undefined);
      setConfirmDelete(key);
      return true;
    }
    if (action.kind === "logout") {
      setSendError(undefined);
      setConfirmLogout(true);
      return true;
    }
    if (action.kind === "lang") {
      setLang(action.lang);
      setSendError(undefined);
      return true;
    }
    if (action.kind === "cache") {
      setCache(action.enabled);
      setSendError(undefined);
      return true;
    }
    if (action.kind === "settings") {
      setSendError(undefined);
      setSettingsCursor(0);
      return true;
    }
    if (action.kind === "sync") {
      setSendError(undefined);
      if (syncing.current) {
        flash(T.syncBusy);
        return true;
      }
      syncing.current = true;
      flash(T.syncAsking(action.days), 150_000);
      client
        .syncHistory(action.days, (p) => {
          if (p.type === "device_status") {
            if (p.status === SyncDeviceStatus.WaitingConfirm) flash(T.syncConfirm, 150_000);
            else if (p.status === SyncDeviceStatus.Confirmed || p.status === SyncDeviceStatus.BypassConfirmed) flash(T.syncSending, 150_000);
            else if (p.status === SyncDeviceStatus.UserReject || p.status === SyncDeviceStatus.UserCancel) flash(T.syncDeclined, 8000);
            else if (p.status === SyncDeviceStatus.Busy || p.status === SyncDeviceStatus.LowStorage) flash(T.syncPhoneBusy, 8000);
          } else if (p.type === "messages") flash(T.syncProgress(p.conversations, p.totalConversations, p.messages), 150_000);
        })
        .then((r) => flash(T.syncDone(r.messages, r.chats, r.failed), 10_000))
        .catch((e) => flash(T.syncFailed(errorMessage(e)), 10_000))
        .finally(() => {
          syncing.current = false;
        });
      return true;
    }
    if (action.kind === "requests") {
      setSendError(undefined);
      if (state.requests.length === 0) {
        flash(T.noRequests);
        return true;
      }
      setRequestCursor(0);
      return true;
    }
    if (action.kind === "addFriend") {
      setSendError(undefined);
      const thread = state.threads[key];
      if (thread?.kind !== "user") {
        setSendError(T.addOnlyPeople);
        return false;
      }
      try {
        await client.sendFriendRequest(key, action.greeting || T.friendGreeting(state.selfName));
        flash(T.friendRequestSent(thread.name));
        return true;
      } catch (e) {
        setSendError(T.friendRequestFailed(errorMessage(e)));
        return false;
      }
    }
    if (action.kind === "members") {
      setSendError(undefined);
      if (state.threads[key]?.kind !== "group") {
        setSendError(T.membersGroupsOnly);
        return false;
      }
      flash(T.membersLoading);
      try {
        const roster = await client.groupRoster(key);
        if (store.getState().activeKey !== key) return true;
        setMemberList({ key, roster, filter: "", cursor: 0 });
        return true;
      } catch (e) {
        setSendError(T.membersListFailed(errorMessage(e)));
        return false;
      }
    }
    if (action.kind === "pins") {
      setSendError(undefined);
      if (state.threads[key]?.kind !== "group") {
        setSendError(T.pinsGroupsOnly);
        return false;
      }
      try {
        const pins = await client.pins(key);
        if (store.getState().activeKey !== key) return true;
        if (pins.length === 0) flash(T.pinsNone);
        else setPinList({ key, pins, cursor: 0 });
        return true;
      } catch (e) {
        setSendError(T.pinsFailed(errorMessage(e)));
        return false;
      }
    }
    if (action.kind === "sticker") {
      setSendError(undefined);
      flash(T.stickerSearching(action.query));
      try {
        const choices = await client.searchStickers(action.query);
        if (choices.length === 0) {
          setSendError(T.noStickers(action.query));
          return false;
        }
        if (store.getState().activeKey !== key) {
          flash(T.stickerChatChanged);
          return true;
        }
        setMediaPick({ kind: "sticker", key, choices, cursor: 0 });
        return true;
      } catch (e) {
        setSendError(T.stickerFailed(errorMessage(e)));
        return false;
      }
    }
    if (action.kind === "gif") {
      setSendError(undefined);
      flash(T.gifSearching(action.query));
      try {
        const choices = await client.searchGifs(action.query);
        if (choices.length === 0) {
          setSendError(T.noGifs(action.query));
          return false;
        }
        if (store.getState().activeKey !== key) {
          flash(T.gifChatChanged);
          return true;
        }
        setMediaPick({ kind: "gif", key, choices, cursor: 0 });
        return true;
      } catch (e) {
        setSendError(T.gifFailed(errorMessage(e)));
        return false;
      }
    }
    if (action.kind === "paste") {
      const image = await readClipboardImage();
      if ("error" in image) {
        setSendError(image.error);
        return false;
      }
      const request: AttachmentRequest = { paths: [image.path], caption: action.caption, kind: "photo", confirm: true };
      return confirmAttachment(key, action.caption, picks, request).finally(image.cleanup);
    }
    const parsed = action.request;
    if (!parsed.confirm) return sendAttachmentTo(key, parsed);
    return confirmAttachment(key, text, picks, parsed);
  };

  const confirmAttachment = (key: string, text: string, picks: Member[], request: AttachmentRequest): Promise<boolean> => {
    setSendError(undefined);
    return new Promise<boolean>((resolve) => {
      resolvePending.current = resolve;
      setPending({ key, text, picks, request, size: request.paths.reduce((sum, p) => sum + statSync(p).size, 0) });
    });
  };

  const forwardTargets = forwarding ? forwarding.keys.map((k) => state.threads[k]).filter((t): t is NonNullable<typeof t> => !!t) : [];
  const forwardFrame = forwarding ? popupFrameFor(58, choicePopupHeight(Math.max(1, Math.min(forwardTargets.length, 12)))) : null;
  const memberRows = memberList
    ? rosterRows(
        memberList.roster,
        state.selfId ?? "",
        (uid) => (uid === state.selfId ? state.selfName || null : personName(state, uid)),
        memberList.filter,
        (uid) => (uid === state.selfId ? null : realName(state, uid)),
      )
    : [];
  const membersFrame = memberList ? popupFrameFor(56, choicePopupHeight(Math.max(1, Math.min(memberRows.length, 14)))) : null;
  const requestsFrame = requestCursor !== null ? popupFrameFor(64, choicePopupHeight(Math.max(1, Math.min(state.requests.length, 12)))) : null;
  const pinsFrame = pinList ? popupFrameFor(64, choicePopupHeight(pinList.pins.length)) : null;
  const pollVoters = pollView?.voters !== undefined ? (pollView.poll.options[pollView.cursor]?.voters ?? []) : null;
  const pollFrame = pollView ? popupFrameFor(60, choicePopupHeight(pollVoters ? Math.max(1, Math.min(pollVoters.length, 14)) : pollView.poll.options.length)) : null;
  const muteFrame = muteFor ? popupFrameFor(34, choicePopupHeight(muteOptions(muteFor.key).length)) : null;
  const deleteFrame = deleting ? popupFrameFor(34, choicePopupHeight(deleteOptions(selectedMsg?.isSelf ?? false).length)) : null;
  const linkFrame = linkChoices ? popupFrameFor(56, choicePopupHeight(linkChoices.length)) : null;
  const ownersFrame = ownersOpen ? popupFrameFor(OWNERS_WIDTH, choicePopupHeight(owners.length)) : null;
  const imageArea = { left: sidebarWidth, top: 0, width: columns - sidebarWidth, height: paneHeight + 2 };
  const reactionFrame = picker
    ? popupFrameFor(40, 14)
    : null;

  return (
    <Box flexDirection="column" width={columns} height={rows}>
      <Box>
        <ChatList
          threads={threads}
          selected={selected}
          activeKey={state.activeKey}
          unread={state.unread}
          muted={state.muted}
          drafts={drafted}
          marked={state.marked}
          pinned={state.pinned}
          filter={filter}
          filtering={filtering}
          focused={focus === "list"}
          width={sidebarWidth}
          height={paneHeight}
          lookup={lookupMode}
          info={listInfo}
        />
        {mediaPick && IMAGE_MODE === "off" ? (
          <Box flexDirection="column" flexGrow={1} height={paneHeight + 2} borderStyle="round" borderColor={paint("cyan")} paddingX={1}>
            <Text bold wrap="truncate-end">
              {pickTitle(mediaPick)}
            </Text>
            <Text dimColor>{T.imagesOff}</Text>
          </Box>
        ) : settingsCursor !== null ? (
          <SettingsPane width={columns - sidebarWidth} height={paneHeight} values={settingValues} cursor={settingsCursor} />
        ) : showHelp ? (
          <HelpPane width={columns - sidebarWidth} height={paneHeight} offset={helpOffset} />
        ) : (
          <MessagePane
            thread={active}
            layout={pane}
            selectedId={selectedMsg?.id ?? null}
            focused={focus === "messages"}
            height={paneHeight}
            typing={typingText}
          />
        )}
        {mediaPick && IMAGE_MODE !== "off" ? (
          <ImagePane
            url={mediaPick.kind === "gif" ? mediaPick.choices[mediaPick.cursor]!.previewUrl : mediaPick.choices[mediaPick.cursor]!.url}
            index={mediaPick.cursor + 1}
            total={mediaPick.choices.length}
            area={imageArea}
            mode={IMAGE_MODE}
            truecolor={TRUECOLOR}
            fetchImage={(url) => client.fetchImage(url)}
            title={pickTitle(mediaPick)}
          />
        ) : viewed && IMAGE_MODE !== "off" && settingsCursor === null && !showHelp ? (
          <ImagePane
            url={photoUrl(viewed, state.stickers)!}
            index={viewIndex + 1}
            total={photos.length}
            area={imageArea}
            mode={IMAGE_MODE}
            truecolor={TRUECOLOR}
            fetchImage={(url) => client.fetchImage(url)}
          />
        ) : null}
        {forwarding && forwardFrame ? (
          <ChoicePopup
            frame={forwardFrame}
            title={T.forwardTitle(fitWidthEnd(forwarding.filter, 20), forwarding.picked?.length ?? 0)}
            cursor={Math.min(forwarding.cursor, Math.max(0, forwardTargets.length - 1))}
            choices={
              forwardTargets.length
                ? forwardTargets.map((t) => {
                    const on = !!forwarding.picked?.includes(t.key);
                    return { hint: on ? "✓" : " ", label: `${t.kind === "group" ? "#" : " "}${t.name}`, color: on ? "cyan" : undefined };
                  })
                : [{ label: T.forwardNoMatch }]
            }
            footer={T.forwardFooter}
          />
        ) : null}
        {memberList && membersFrame ? (
          <ChoicePopup
            frame={membersFrame}
            title={T.membersTitle(memberRows.length, memberList.filter ? memberList.roster.members.length : memberList.roster.total, fitWidthEnd(memberList.filter, 20))}
            cursor={Math.min(memberList.cursor, Math.max(0, memberRows.length - 1))}
            choices={
              memberRows.length
                ? memberRows.map((r) => ({ hint: [T.memberRole[r.role], r.self ? T.memberRole.you : ""].filter(Boolean).join(" · ").padEnd(11), label: `${r.name || T.membersUnknown}${r.aka ? ` (${r.aka})` : ""}`, color: r.self ? "cyan" : undefined }))
                : [{ label: T.membersNoMatch }]
            }
            footer={T.membersFooter}
          />
        ) : null}
        {requestCursor !== null && requestsFrame ? (
          <ChoicePopup
            frame={requestsFrame}
            title={T.requestsTitle(state.requests.length)}
            cursor={Math.min(requestCursor, Math.max(0, state.requests.length - 1))}
            choices={state.requests.map((r) => ({ hint: fitWidth(r.name || T.membersUnknown, 18).padEnd(18), label: r.message.replace(/\s+/g, " ") }))}
            footer={T.requestsFooter}
          />
        ) : null}
        {pinList && pinsFrame ? (
          <ChoicePopup
            frame={pinsFrame}
            title={T.pinsTitle(pinList.pins.length)}
            cursor={pinList.cursor}
            choices={pinList.pins.map((p) => ({ hint: T.pinKind[p.kind]!.padEnd(9), label: `${p.sender ? `${p.sender}: ` : ""}${p.title || "…"}` }))}
            footer={T.pinsFooter}
          />
        ) : null}
        {pollView && pollFrame && pollVoters ? (
          <ChoicePopup
            frame={pollFrame}
            title={T.pollVotersTitle(pollView.poll.options[pollView.cursor]?.text ?? "", pollVoters.length)}
            cursor={Math.min(pollView.voters ?? 0, Math.max(0, pollVoters.length - 1))}
            choices={pollVoters.map((uid) => ({
              label: uid === state.selfId ? `${state.selfName || T.memberRole.you} (${T.memberRole.you})` : personName(state, uid) ?? T.membersUnknown,
              color: uid === state.selfId ? "cyan" : undefined,
            }))}
            footer={T.pollVotersFooter}
          />
        ) : pollView && pollFrame ? (
          <ChoicePopup
            frame={pollFrame}
            title={T.pollTitle(pollView.poll.question, pollView.poll.multi, pollView.poll.closed)}
            cursor={pollView.cursor}
            choices={pollView.poll.options.map((o) => ({
              hint: `${o.mine ? "✓" : " "} ${T.pollVotes(o.votes).padStart(9)}`,
              label: o.text,
              color: o.mine ? "cyan" : undefined,
            }))}
            footer={pollView.poll.closed ? T.pollClosed : T.pollFooter(pollView.poll.multi)}
          />
        ) : null}
        {muteFor && muteFrame ? (
          <ChoicePopup
            frame={muteFrame}
            title={T.muteTitle(state.threads[muteFor.key]?.name ?? "")}
            cursor={muteFor.cursor}
            choices={muteOptions(muteFor.key).map((c) => ({ label: T.muteChoices[c]!, color: c === "off" ? "green" : undefined }))}
            footer={T.muteFooter}
          />
        ) : null}
        {deleting && selectedMsg && deleteFrame ? (
          <ChoicePopup
            frame={deleteFrame}
            title={T.removeTitle}
            cursor={Math.min(deleteCursor, deleteOptions(selectedMsg.isSelf).length - 1)}
            choices={deleteOptions(selectedMsg.isSelf).map((o) => ({ hint: o.key, label: o.label, color: "red" }))}
            footer={T.removeFooter}
          />
        ) : null}
        {linkChoices && linkFrame ? (
          <ChoicePopup
            frame={linkFrame}
            title={T.openLinkTitle}
            cursor={linkCursor}
            choices={linkChoices.map((url, i) => ({ hint: String(i + 1), label: url.replace(/^https?:\/\/(www\.)?/, "") }))}
            footer={T.openLinkFooter}
          />
        ) : null}
        {ownersOpen && ownersFrame ? (
          <ChoicePopup
            frame={ownersFrame}
            title={T.reactionsTitle(owners.length)}
            cursor={Math.min(ownersCursor ?? 0, owners.length - 1)}
            choices={owners.map((o) => ({
              label: `${o.name ?? `… ${o.uid.slice(-4)}`}  ${o.icons.map(reactionIcon).join(" ")}`,
              color: o.mine ? "cyan" : undefined,
            }))}
            footer={T.reactionsFooter}
          />
        ) : null}
        {picker && reactionFrame ? (
          <ReactionPopup frame={reactionFrame} query={picker.query} cursor={picker.cursor} results={searchReactions(picker.query)} />
        ) : null}
      </Box>
      {searchBar && search ? (
        <Text wrap="truncate-end">
          <Text color={paint("yellow")}>/ {search.query}</Text>
          {search.editing ? <Text inverse> </Text> : null}
          <Text dimColor>
            {"  "}
            {search.query.trim()
              ? matches.length === 0
                ? T.searchNoMatches
                : T.searchCount(selectedMsg && matches.includes(selectedMsg.id) ? matches.indexOf(selectedMsg.id) + 1 : null, matches.length)
              : T.searchThisChat}
            {search.editing ? T.searchEditingHint : T.searchHint}
          </Text>
        </Text>
      ) : null}
      {replyBar ? (
        <Text wrap="truncate-end">
          <Text color={paint("cyan")}>{T.replyingTo(replyTo!.isSelf ? T.yourself : replyTo!.senderName)}</Text>
          <Text dimColor>{replyTo!.text.replace(/\s+/g, " ")}</Text>
        </Text>
      ) : null}
      {confirmDelete ? (
        <Text wrap="truncate-end">
          <Text color={paint("red")}>{T.deleteChatConfirm(state.threads[confirmDelete]?.name ?? T.thisChat)} </Text>
          <Text dimColor>{T.deleteChatHint}</Text>
        </Text>
      ) : null}
      {confirmLogout ? (
        <Text wrap="truncate-end">
          <Text color={paint("red")}>{T.logoutConfirm} </Text>
          <Text dimColor>{T.logoutHint}</Text>
        </Text>
      ) : null}
      {pending ? (
        <Text wrap="truncate-end">
          {pending.request.paths.length === 1 ? (
            <>
              <Text color={paint("cyan")}>{T.pendingSend(pending.request.kind)}</Text>
              {basename(pending.request.paths[0]!)}
            </>
          ) : (
            <Text color={paint("cyan")}>{T.pendingSendMany(pending.request.kind, pending.request.paths.length)}</Text>
          )}{" "}
          ({formatSize(pending.size)}){T.pendingTo(state.threads[pending.key]?.name ?? T.thisChat)}{" "}
          <Text dimColor>{T.pendingHint(!!pending.text.trim())}</Text>
        </Text>
      ) : null}
      <Box display={pending || confirmLogout || confirmDelete ? "none" : "flex"}>
        <Composer
          draftKey={state.activeKey}
          active={focus === "input" && !overlayOpen}
          enabled={!!active}
          error={sendError}
          width={columns}
          maxRows={5}
          maxHeight={Math.max(1, rows - 6 - (replyBar ? 1 : 0) - (searchBar ? 1 : 0))}
          onHeight={setComposerRows}
          initialDrafts={initialDrafts}
          onDraftsChange={onDraftsChange}
          discard={discard}
          members={members}
          onMentionStart={loadMembers}
          onSuggesting={setMentionOpen}
          onClaimsTab={setComposerTab}
          onSending={setComposerSending}
          onSubmit={submit}
        />
      </Box>
      <StatusBar connection={state.connection} selfName={state.selfName} focus={focus} notify={state.notify} notifyGroups={state.notifyGroups} update={state.update} toast={toast} columns={columns} profile={state.profile} />
    </Box>
  );
}
