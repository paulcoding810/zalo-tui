import { render } from "ink";
import {
  addMessages,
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
  let n = upsertThreads({ ...s, lang: detectLanguage(process.env), selfId: "me", selfName: "Bạn", connection: { state: "connected" } }, [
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
    msg("t5", team, "a", "Minh Anh", 12, "3 giờ chiều nhé, phòng họp tầng 5", { quote: { from: "Lan Phương", text: "Thứ Sáu demo lúc mấy giờ vậy?" } }),
    msg("t6", team, "b", "Tuấn Nguyễn", 5, "[photo] ban-ve-v2.png", { url: "https://example.com/ban-ve-v2.png" }),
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

let seq = 0;
const client = {
  loadHistory: async () => {},
  loadOlder: async () => "end",
  lookupPeople: async () => {},
  groupMembers: async () => ["a", "b", "c"],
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
  logout: async () => true,
  deleteChat: async (key: string) => store.update((s) => clearChat(s, key)),
};

store.update((s) => openThread(s, team, false));
trackMouseWheel();
const app = render(
  <StoreContext.Provider value={store}>
    <ChatScreen store={store} client={client as never} />
  </StoreContext.Provider>,
  { alternateScreen: true, exitOnCtrlC: false },
);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => app.unmount());
await app.waitUntilExit();
process.exit(0);
