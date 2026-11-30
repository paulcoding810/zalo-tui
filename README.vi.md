# zalo-tui

Ứng dụng Zalo chạy trong terminal cho tài khoản cá nhân, xây dựng trên [zca-js](https://github.com/RFS-ADRENO/zca-js) và [Ink](https://github.com/vadimdemedes/ink).

[English](README.md) · **Tiếng Việt**

<img width="1280" height="620" alt="zalo-tui: xem danh sách trò chuyện, thả cảm xúc và trả lời trích dẫn" src="https://github.com/user-attachments/assets/e11a8648-87b1-4b6a-8277-1130b70128f9" />

> [!WARNING]
> Ứng dụng dùng API **không chính thức** của Zalo. Zalo không hỗ trợ cách dùng này, và tài khoản của bạn có thể bị khóa. Bạn tự chịu rủi ro khi sử dụng, và đừng dùng nó để gửi tin hàng loạt hay tự động.

## Tính năng

- Danh sách bạn bè và nhóm, trò chuyện gần đây ở trên cùng, số tin chưa đọc được giữ lại sau khi mở lại ứng dụng.
- Đọc và gửi tin nhắn, tin nhắn nhiều dòng, trả lời trích dẫn và @nhắc tên; thấy ai đang soạn tin và ai đã xem tin cuối của bạn. Ứng dụng không báo cho người khác biết bạn đã đọc hay đang soạn tin.
- Ảnh và tệp: xem ảnh ngay trong terminal bằng `v`; gửi bằng cách kéo tệp vào terminal, dán ảnh bằng `Ctrl+V`, hoặc dùng `/photo` và `/file`.
- Thả cảm xúc, thu hồi và xóa ở phía bạn; sao chép tin nhắn bằng `y`.
- Tìm kiếm tin nhắn, và tìm người mới bằng số điện thoại.
- Thông báo trên màn hình, tôn trọng các cuộc trò chuyện đã tắt thông báo; bấm vào thông báo để mở cuộc trò chuyện.
- Ưu tiên bàn phím (phím kiểu vim), vẫn dùng được chuột để bấm và cuộn.

## Bắt đầu

Cần Node.js 22 trở lên, trên macOS hoặc Linux. Ứng dụng chủ yếu được phát triển cho macOS; Linux chạy được nhưng ít được kiểm thử hơn, và chưa hỗ trợ Windows.

```sh
npm install -g zalo-tui
zalo-tui
```

Hoặc dùng Homebrew: `brew install paulcoding810/tap/zalo-tui`.

Một mã QR sẽ hiện ra. Mở Zalo trên điện thoại, quét mã bằng trình quét QR của Zalo, rồi xác nhận đăng nhập trên điện thoại. Phiên đăng nhập được ghi nhớ, nên lần sau ứng dụng mở thẳng vào danh sách trò chuyện.

Thao tác cơ bản:

1. Di chuyển giữa các cuộc trò chuyện bằng `j`/`k` (hoặc phím mũi tên); cuộc trò chuyện đang chọn được xem trước ở bên phải.
2. Nhấn `Enter` để mở và soạn tin. `Enter` để gửi; `Esc` để quay lại.
3. Nhấn `l` để vào khung tin nhắn, chọn tin bằng `j`/`k`, rồi `r` để trả lời, `e` để thả cảm xúc hoặc `y` để sao chép.
4. Nhấn `?` bất cứ lúc nào để xem tất cả các phím. `Ctrl+C` xóa ô soạn tin, và thoát khi ô trống; bản nháp chưa gửi được giữ cho lần sau.

<img width="1280" height="620" alt="zalo-tui đang mở một nhóm: cảm xúc, trả lời trích dẫn và dòng tin nhắn mới" src="https://github.com/user-attachments/assets/5bfa00b0-1f41-49b9-91f1-82765dd44314" />

Giao diện có tiếng Việt và tiếng Anh: ứng dụng theo ngôn ngữ của hệ thống (`LANG`), và `/lang vi` hoặc `/lang en` để đổi (được ghi nhớ).

Ứng dụng hoạt động tốt nhất trong terminal hỗ trợ chuột và báo trạng thái focus: Ghostty, iTerm2, WezTerm hoặc Kitty. Đặt `NO_COLOR=1` để dùng giao diện không màu; dòng đang chọn vẫn được tô đậm nền và khung đang focus có viền đậm.

Nhấn `v` để xem ảnh. Trong Ghostty và Kitty ảnh hiện đủ độ nét; các terminal khác và tmux hiện bản xem trước bằng ô màu, và `o` mở ảnh gốc. Đặt `ZALO_TUI_IMAGES` thành `kitty`, `blocks` hoặc `off` để chọn. Trên Linux, cần cài ImageMagick để xem ảnh.

### Cài từ mã nguồn

```sh
git clone https://github.com/paulcoding810/zalo-tui.git
cd zalo-tui
pnpm install
pnpm build
ln -s "$PWD/bin/zalo-tui.js" ~/.local/bin/zalo-tui
```

Chạy lại `pnpm build` sau mỗi lần cập nhật mã nguồn.

## Phím tắt

Những phím dùng hằng ngày; nhấn `?` trong ứng dụng để xem đầy đủ.

| Ở đâu | Phím |
|---|---|
| Danh sách trò chuyện | `j`/`k` di chuyển · `Enter` mở và soạn tin · `l` hoặc `Tab` vào tin nhắn · `/` lọc theo tên hoặc nội dung tin (với số điện thoại, `Enter` tìm số đó trên Zalo; `↓` để chọn cuộc trò chuyện khớp) · `x` xóa cuộc trò chuyện (phía bạn) · `s` cài đặt · `n` thông báo · `m` thông báo nhóm · `r` kết nối lại |
| Tin nhắn | `j`/`k` chọn · `g`/`G` cũ nhất/mới nhất (đi quá tin cũ nhất sẽ tải thêm tin cũ của nhóm) · `r` trả lời · `e` thả cảm xúc · `v` xem ảnh (`j`/`k` ảnh khác) · `y` sao chép (`Y` sao chép liên kết) · `w` xem ai đã thả cảm xúc · `d` thu hồi hoặc xóa · `o` mở ảnh, tệp hoặc liên kết · `/` tìm kiếm, rồi `n`/`N` · `h` hoặc `Esc` quay lại |
| Ô soạn tin | `Enter` gửi · `Alt+Enter` xuống dòng · `Ctrl+V` dán ảnh · `@` nhắc tên thành viên trong nhóm · `Ctrl+W` xóa một từ · `Esc` quay lại (bản nháp được giữ) |
| Mọi nơi | `PgUp`/`PgDn` hoặc con lăn chuột để cuộn · bấm chuột để mở, chọn hoặc soạn tin · giữ `Shift` và kéo chuột để bôi đen chữ · `?` trợ giúp · `Ctrl+C` xóa ô soạn, rồi thoát |

Trong danh sách, `#` đánh dấu nhóm và tên mờ là cuộc trò chuyện đã tắt thông báo. Di chuyển qua danh sách chỉ xem trước; cuộc trò chuyện được tính là đã đọc khi bạn mở nó.

## Lệnh

Gõ trong ô soạn tin; gõ `/` sẽ hiện danh sách lệnh, `Tab` để chọn:

| Lệnh | |
|---|---|
| `/photo <đường dẫn> [chú thích]` | gửi ảnh (jpg, png, webp) |
| `/file <đường dẫn> [chú thích]` | gửi tệp khác |
| `/paste [chú thích]` | gửi ảnh trong clipboard, giống `Ctrl+V` (macOS, hoặc Linux có `wl-paste` hay `xclip`; không dùng được qua SSH) |
| `/cache on` · `/cache off` | bật hoặc tắt bộ nhớ đệm tin nhắn (tắt sẽ xóa nó) |
| `/lang vi` · `/lang en` | ngôn ngữ giao diện |
| `/settings` | thông báo, thông báo nhóm, bộ nhớ đệm và ngôn ngữ ở cùng một chỗ (hoặc `s` trong danh sách trò chuyện) |
| `/delete` | xóa cuộc trò chuyện đang mở, chỉ ở phía bạn (người khác vẫn giữ tin nhắn) |
| `/logout` | đăng xuất Zalo (kết thúc cả phiên phía Zalo) và xóa dữ liệu của ứng dụng, trừ phần cài đặt |
| `//nội dung` | gửi tin bắt đầu bằng `/` |
| `/help` | xem trợ giúp |

Đường dẫn có thể bắt đầu bằng `~/`, đặt trong ngoặc kép, hoặc dùng `\ ` cho dấu cách. Kéo tệp vào terminal sẽ dán đường dẫn; ứng dụng hỏi lại trước khi gửi, và chữ gõ sau đường dẫn sẽ thành chú thích.

## Thông báo

Tin nhắn mới sẽ hiện thông báo trên màn hình, trừ khi cuộc trò chuyện đang mở và terminal đang được focus, hoặc cuộc trò chuyện đã tắt thông báo trong Zalo.

- `n` chuyển giữa: bật, chỉ hiện người gửi (không hiện nội dung), và tắt.
- `m` chuyển thông báo nhóm giữa: mọi tin nhắn, và chỉ khi bạn được @nhắc tên.
- Trên macOS, cài [terminal-notifier](https://github.com/julienXX/terminal-notifier) (`brew install terminal-notifier`) để khi bấm vào thông báo, terminal được đưa lên trước và mở đúng cuộc trò chuyện. Nếu không có, thông báo dùng `osascript`; trên Linux dùng `notify-send`.

## Dữ liệu của bạn

Mọi thứ được lưu trong `~/.config/zalo-tui/`, chỉ bạn đọc được. Đặt biến `ZALO_TUI_HOME` để dùng thư mục khác.

| Tệp | Nội dung |
|---|---|
| `credentials.json` | phiên đăng nhập của bạn. Ai có tệp này đều dùng được tài khoản của bạn. Dùng `/logout` để đăng xuất; chỉ xóa tệp thì phiên vẫn còn hiệu lực phía Zalo cho đến khi bạn đăng xuất thiết bị trên điện thoại. |
| `messages.json` | tin nhắn gần đây, cảm xúc và tên (200 tin gần nhất trong 100 cuộc trò chuyện hoạt động nhiều nhất), để mở cuộc trò chuyện là thấy ngay lịch sử. Tắt bằng `/cache off` (sẽ xóa tệp) hoặc `ZALO_TUI_NO_CACHE=1`. |
| `drafts.json` | bản nháp chưa gửi, để không mất khi thoát |
| `read.json` | bạn đã đọc đến đâu trong từng cuộc trò chuyện |
| `activity.json` | tên và thời điểm hoạt động gần nhất của từng cuộc trò chuyện, để sắp xếp danh sách |
| `settings.json` | tùy chọn thông báo, bộ nhớ đệm và ngôn ngữ |
| `api-version.json` | phiên bản API của Zalo Web, kiểm tra lại mỗi ngày một lần |
| `update-check.json` | phiên bản mới nhất trên npm, kiểm tra lại mỗi ngày một lần |
| `debug.log` | chỉ khi đặt `ZALO_TUI_DEBUG=1`: số liệu và quyết định thông báo, không có tên hay nội dung tin nhắn |

Bộ nhớ đệm lưu nội dung tin nhắn không mã hóa, cạnh phiên đăng nhập. Các bản sao lưu hay công cụ nào sao chép `~/.config` cũng sẽ chứa nó.

**Cập nhật.** Khi cài từ npm, ứng dụng hỏi `registry.npmjs.org` phiên bản mới nhất tối đa mỗi ngày một lần, và nếu có bản mới thì báo trên thanh trạng thái và trong `zalo-tui --version`. Ứng dụng không bao giờ tự cập nhật. Yêu cầu này chỉ gửi tên gói. Đặt `ZALO_TUI_NO_UPDATE_CHECK=1` hoặc `NO_UPDATE_NOTIFIER=1` để tắt; chạy từ mã nguồn git thì không bao giờ kiểm tra.

## Giới hạn

- Zalo chỉ cho phép một phiên web cùng lúc. Mở Zalo Web hoặc Zalo PC ở nơi khác sẽ làm ứng dụng mất kết nối; nhấn `r` để kết nối lại. Cũng vì vậy, bản zalo-tui thứ hai sẽ không chạy khi đã có một bản đang chạy.
- Lịch sử chỉ có khoảng 5 ngày gần đây, mức Zalo chia sẻ với một phiên web. Tin cũ hơn nằm trên điện thoại của bạn.
- Sticker hiện thành `[sticker]` và chưa gửi được. Tin nhắn thoại và video hiện dưới dạng nhãn.
- Tìm kiếm chỉ trong các tin đã tải; Zalo không có API tìm kiếm tin nhắn.

## Phát triển

Xem [phần Development trong README tiếng Anh](README.md#development).

## Giấy phép

MIT
