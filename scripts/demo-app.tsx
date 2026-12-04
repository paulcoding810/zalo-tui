import { Box, render } from "ink";
import { Keycast } from "./keycast.tsx";
import { PNG } from "pngjs";
import {
  addMessages,
  addStickers,
  setMarked,
  setPinned,
  applyReaction,
  applyReadState,
  clearChat,
  markSeen,
  openThread,
  rememberPeople,
  setTyping,
  Store,
  upsertThreads,
  type ChatMessage,
} from "../src/store.ts";
import { ChatScreen } from "../src/ui/App.tsx";
import { StoreContext } from "../src/ui/useStore.ts";
import { trackMouseWheel } from "../src/terminalMouse.ts";
import { detectLanguage, setLanguage } from "../src/i18n.ts";

setLanguage(detectLanguage(process.env));

const now = Date.now();
const min = 60_000;
const store = new Store();
const team = "group:1";
const family = "group:2";
const src = (id: string) => ({ content: "", msgType: "webchat", propertyExt: undefined, uidFrom: "7", msgId: id, cliMsgId: `c${id}`, ts: "0", ttl: 0 });
const msg = (id: string, threadKey: string, senderId: string, senderName: string, ago: number, text: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  threadKey,
  senderId,
  senderName,
  isSelf: senderId === "me",
  ts: now - ago * min,
  text,
  source: src(id),
  ...extra,
});

store.update((s) => {
  let n = upsertThreads({ ...s, lang: detectLanguage(process.env), selfId: "me", selfName: "Bạn", connection: { state: "connected" }, requests: [{ uid: "20", name: "Ngọc Trâm", message: "Chào bạn, mình là đồng nghiệp mới ở phòng thiết kế", ts: 0 }] }, [
    { id: "1", kind: "group", name: "Dự án Mùa Thu" },
    { id: "2", kind: "group", name: "Gia đình" },
    { id: "11", kind: "user", name: "Minh Anh" },
    { id: "12", kind: "user", name: "Tuấn Nguyễn" },
    { id: "13", kind: "user", name: "Lan Phương" },
    { id: "14", kind: "user", name: "Hoàng Long" },
    { id: "15", kind: "user", name: "Thu Hà" },
  ]);
  n = rememberPeople(n, { a: "Minh Anh", b: "Tuấn Nguyễn", c: "Lan Phương" });
  n = applyReadState(n, { since: now - 40 * min, chats: {} });
  n = addMessages(n, [
    msg("t1", team, "a", "Minh Anh", 95, "Chào cả nhóm, bản thiết kế mới đã lên Figma rồi nhé"),
    msg("t2", team, "b", "Tuấn Nguyễn", 90, "Để mình xem, chiều nay góp ý"),
    msg("t3", team, "me", "me", 60, "Mình đã cập nhật lịch demo: https://example.com/lich-demo"),
    msg("t4", team, "c", "Lan Phương", 30, "Thứ Sáu demo lúc mấy giờ vậy?"),
    { id: "e1", threadKey: team, senderName: "", isSelf: false, ts: now - 20 * min, text: "Lan Phương added Hoàng Long", system: true },
    msg("t5", team, "a", "Minh Anh", 12, "3 giờ chiều nhé, phòng họp tầng 5", { quote: { from: "Lan Phương", text: "Thứ Sáu demo lúc mấy giờ vậy?" } }),
    msg("t6", team, "b", "Tuấn Nguyễn", 5, "[photo] ban-ve-v2.png", {
      url: "https://example.com/ban-ve-v2.png",
      source: { ...src("t6"), msgType: "chat.photo", content: { href: "https://example.com/ban-ve-v2.png", title: "ban-ve-v2.png" } },
    }),
    msg("f0", family, "c", "Lan Phương", 220, "[poll] Chủ nhật ăn trưa mấy giờ?", { source: { ...src("f0"), msgType: "group.poll", content: { title: "Chủ nhật ăn trưa mấy giờ?", params: '{"pollId":1}' } } }),
    msg("f1", family, "c", "Lan Phương", 200, "Cuối tuần về ăn cơm nhé cả nhà"),
    msg("f2", family, "me", "me", 180, "Dạ con về tối thứ Bảy ạ"),
    msg("u1", "user:11", "a", "Minh Anh", 25, "Mai cà phê không?"),
    msg("u2", "user:12", "me", "me", 300, "Cảm ơn anh nhiều!"),
    msg("u3", "user:13", "c", "Lan Phương", 8, "[incoming call] 4:12"),
  ]);
  for (const [uid, icon, ago] of [["b", "/-heart", 58], ["c", "/-heart", 55], ["a", "/-strong", 50]] as const) {
    n = applyReaction(n, team, ["t3"], uid, icon, now - ago * min);
  }
  n = applyReaction(n, team, ["t5"], "c", "/-strong", now - 10 * min);
  n = markSeen(n, team, ["t3"], ["a", "b", "c"]);
  n = markSeen(n, "user:12", ["u2"], ["12"]);
  n = setTyping(n, team, "c", now + 600 * min);
  n = setTyping(n, "user:11", "11", now + 600 * min);
  return n;
});

function demoSticker(): Buffer {
  const png = new PNG({ width: 160, height: 160 });
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const i = (y * png.width + x) * 4;
      const d = Math.hypot(x - 80, y - 80);
      const eye = Math.hypot(Math.abs(x - 80) - 25, y - 65) < 9;
      const smile = d > 38 && d < 46 && y > 90;
      const [r, g, b, a] = d > 70 ? [0, 0, 0, 0] : eye || smile ? [60, 40, 20, 255] : [255, 205, 60, 255];
      png.data[i] = r!;
      png.data[i + 1] = g!;
      png.data[i + 2] = b!;
      png.data[i + 3] = a!;
    }
  }
  return PNG.sync.write(png);
}

function demoPhoto(): Buffer {
  const png = new PNG({ width: 480, height: 320 });
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const i = (y * png.width + x) * 4;
      const hill = y > 220 + 30 * Math.sin(x / 60);
      const sun = (x - 360) ** 2 + (y - 90) ** 2 < 45 ** 2;
      const grid = !hill && (x % 40 === 0 || y % 40 === 0);
      const [r, g, b] = sun ? [255, 200, 80] : hill ? [60, 140 + (y % 7), 80] : grid ? [150, 190, 235] : [70 + y / 4, 130 + y / 5, 220];
      png.data[i] = r!;
      png.data[i + 1] = g!;
      png.data[i + 2] = b!;
      png.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

let demoPoll = {
  id: 1,
  question: "Chủ nhật ăn trưa mấy giờ?",
  options: [
    { id: 1, text: "11 giờ", votes: 2, mine: false, voters: ["a", "b"] },
    { id: 2, text: "12 giờ", votes: 1, mine: false, voters: ["c"] },
    { id: 3, text: "1 giờ chiều", votes: 0, mine: false, voters: [] as string[] },
  ],
  multi: false,
  closed: false,
  anonymous: false,
  total: 3,
};

let seq = 0;
const client = {
  loadHistory: async () => {},
  loadOlder: async () => "end",
  lookupPeople: async () => {},
  groupMembers: async () => ["a", "b", "c"],
  groupRoster: async () => ({ total: 4, members: [{ uid: "me", role: "member" as const }, { uid: "a", role: "owner" as const }, { uid: "b", role: "admin" as const }, { uid: "c", role: "member" as const }] }),
  openDirect: (uid: string, name: string) => {
    if (!store.getState().threads[`user:${uid}`]) store.update((s) => upsertThreads(s, [{ id: uid, kind: "user", name }]));
    return `user:${uid}`;
  },
  connect: () => {},
  setCacheEnabled: () => {},
  send: async (key: string, text: string, replyTo?: ChatMessage) => {
    const quote = replyTo ? { from: replyTo.isSelf ? "me" : replyTo.senderName, text: replyTo.text } : undefined;
    store.update((s) => addMessages(s, [{ ...msg(`s${++seq}`, key, "me", "me", 0, text), quote }]));
  },
  react: async (m: ChatMessage, icon: string) => store.update((s) => applyReaction(s, m.threadKey, [m.id], "me", icon, Date.now())),
  recall: async () => {},
  deleteForMe: async () => {},
  sendAttachment: async () => {},
  findByPhone: async () => null,
  fetchImage: async (url: string) => (/\/(sticker|gif)\//.test(url) ? demoSticker() : demoPhoto()),
  poll: async () => ({ ...demoPoll }),
  forward: async (m: ChatMessage, key: string) => store.update((s) => addMessages(s, [{ ...msg(`s${++seq}`, key, "me", "me", 0, m.text), source: m.source }])),
  pins: async () => [
    { kind: "message", title: "3 giờ chiều nhé, phòng họp tầng 5", sender: "Minh Anh", msgId: "t5" },
    { kind: "poll", title: demoPoll.question, sender: "", poll: { ...demoPoll } },
    { kind: "note", title: "Lịch demo: thứ Sáu hằng tuần", sender: "" },
  ],
  vote: async (_: unknown, ids: number[]) => {
    demoPoll = { ...demoPoll, options: demoPoll.options.map((o) => ({ ...o, votes: o.votes - (o.mine ? 1 : 0) + (ids.includes(o.id) ? 1 : 0), mine: ids.includes(o.id), voters: [...o.voters.filter((v) => v !== "me"), ...(ids.includes(o.id) ? ["me"] : [])] })) };
    return { ...demoPoll };
  },
  setMuted: async (key: string, choice: string) =>
    store.update((s) => {
      const muted = { ...s.muted };
      if (choice === "off") delete muted[key];
      else muted[key] = choice === "always" ? Infinity : Date.now() + 3600_000;
      return { ...s, muted };
    }),
  searchStickers: async () => {
    const choices = [1, 2, 3].map((n) => ({ id: 900 + n, cateId: 77, type: 7, url: `https://example.com/sticker/${n}.png`, pack: "Mèo Mập" }));
    store.update((s) => addStickers(s, Object.fromEntries(choices.map((c) => [String(c.id), { text: c.pack, url: c.url }]))));
    return choices;
  },
  sendSticker: async (key: string, c: { id: number; cateId: number; type: number }) =>
    store.update((s) =>
      addMessages(s, [{ ...msg(`s${++seq}`, key, "me", "me", 0, "[sticker]"), source: { ...src(`s${seq}`), msgType: "chat.sticker", content: { id: c.id, catId: c.cateId, type: c.type } } }]),
    ),
  searchGifs: async () => [1, 2, 3].map((n) => ({ id: `g${n}`, url: `https://example.com/gif/${n}.gif`, previewUrl: `https://example.com/gif/${n}.gif` })),
  sendGif: async (key: string) => store.update((s) => addMessages(s, [{ ...msg(`s${++seq}`, key, "me", "me", 0, "[gif]"), source: { ...src(`s${seq}`), msgType: "chat.gif", content: { href: "https://example.com/gif/1.gif" } } }])),
  setUnreadMark: async (key: string, on: boolean) => store.update((s) => setMarked(s, [key], on)),
  saveAttachment: async () => `${process.env.HOME ?? ""}/Downloads/zalo-20261204-090507.jpg`,
  setPinned: async (key: string, on: boolean) => store.update((s) => setPinned(s, key, on)),
  acceptRequest: async (uid: string) =>
    store.update((s) => {
      const r = s.requests.find((x) => x.uid === uid);
      return upsertThreads({ ...s, requests: s.requests.filter((x) => x.uid !== uid) }, r ? [{ id: uid, kind: "user", name: r.name }] : []);
    }),
  declineRequest: async (uid: string) => store.update((s) => ({ ...s, requests: s.requests.filter((x) => x.uid !== uid) })),
  sendFriendRequest: async () => {},
  syncHistory: async () => ({ chats: 0, messages: 0, failed: 0 }),
  logout: async () => true,
  deleteChat: async (key: string) => store.update((s) => clearChat(s, key)),
};

store.update((s) => openThread(s, team, false));
trackMouseWheel();
const app = render(
  <StoreContext.Provider value={store}>
    <Box>
      <ChatScreen store={store} client={client as never} />
      {process.env.ZALO_TUI_KEYCAST ? <Keycast /> : null}
    </Box>
  </StoreContext.Provider>,
  { alternateScreen: true, exitOnCtrlC: false },
);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => app.unmount());
await app.waitUntilExit();
process.exit(0);
