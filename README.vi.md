# zalo-tui

[![npm version](https://img.shields.io/npm/v/zalo-tui)](https://www.npmjs.com/package/zalo-tui) [![npm downloads](https://img.shields.io/npm/dm/zalo-tui)](https://www.npmjs.com/package/zalo-tui)

Ứng dụng Zalo chạy trong terminal cho tài khoản cá nhân, xây dựng trên [zca-js](https://github.com/RFS-ADRENO/zca-js) và [Ink](https://github.com/vadimdemedes/ink).

[English](README.md) · **Tiếng Việt**

<img alt="demo" src="https://github.com/user-attachments/assets/d7c8146d-3239-4380-a386-71d50bcbde8e" />

> [!WARNING]
> Ứng dụng dùng API **không chính thức** của Zalo. Zalo không hỗ trợ cách dùng này, và tài khoản của bạn có thể bị khóa. Bạn tự chịu rủi ro khi sử dụng, và đừng dùng nó để gửi tin hàng loạt hay tự động.

## Tính năng

- Bạn bè và nhóm, trò chuyện gần đây ở trên cùng, cuộc trò chuyện ghim trên điện thoại luôn ở đầu, và tên gợi nhớ bạn đặt cho danh bạ.
- Đọc nhanh: nhảy đến cuộc trò chuyện chưa đọc tiếp theo, đánh dấu chưa đọc, hoặc đánh dấu tất cả là đã đọc.
- Tin nhắn nhiều dòng, trả lời trích dẫn, @nhắc tên, thả cảm xúc, thu hồi, xóa và chuyển tiếp (đến nhiều nơi cùng lúc); bản nháp được giữ lại và đánh dấu.
- Thấy ai đang soạn tin và ai đã xem tin cuối của bạn. Ứng dụng không báo cho người khác biết bạn đã đọc hay đang soạn tin.
- Xem ảnh và sticker ngay trong terminal và lưu lại; gửi tệp bằng cách kéo vào (nhiều tệp cùng lúc), dùng `Tab` để hoàn tất đường dẫn, hoặc dán ảnh bằng `Ctrl+V`; tìm sticker bằng `/sticker` hoặc GIF bằng `/gif`.
- Nhóm: thấy ai vào, rời hay đổi tên nhóm và tin nào được ghim, xem thành viên bằng `/members` và tin ghim bằng `/pins`, bình chọn và xem ai đã chọn.
- Tìm tin nhắn trong mọi cuộc trò chuyện, gõ dấu hay không đều được, tìm người mới bằng số điện thoại; xem và trả lời lời mời kết bạn.
- Tự kết nối lại sau khi mất mạng hoặc máy ngủ.
- Thông báo trên màn hình; tắt thông báo một cuộc trò chuyện bằng `M`, và bấm vào thông báo để mở cuộc trò chuyện.
- Tiếng Việt hoặc tiếng Anh, ưu tiên bàn phím (phím kiểu vim), vẫn dùng được chuột.

## Bắt đầu

Cần Node.js 22 trở lên, trên macOS hoặc Linux (chủ yếu phát triển cho macOS).

```sh
npm install -g zalo-tui     # hoặc: brew install paulcoding810/tap/zalo-tui
zalo-tui
```

Quét mã QR bằng Zalo trên điện thoại và xác nhận đăng nhập trên điện thoại. Phiên đăng nhập được ghi nhớ. Với tài khoản thứ hai, chạy `zalo-tui --profile work`: tài khoản đó có đăng nhập và dữ liệu riêng, và cả hai chạy được cùng lúc.

1. Di chuyển giữa các cuộc trò chuyện bằng `j`/`k`; cuộc trò chuyện đang chọn được xem trước bên phải.
2. `Enter` để mở và soạn tin. `Enter` gửi; `Esc` quay lại.
3. `l` để vào khung tin nhắn: chọn tin bằng `j`/`k`, rồi `r` trả lời, `e` thả cảm xúc, `f` chuyển tiếp, `y` sao chép, hoặc `v` xem ảnh, sticker hay bình chọn.
4. `?` xem mọi phím, `s` mở cài đặt, `Ctrl+C` xóa ô soạn tin, rồi thoát.

Ghostty, iTerm2, WezTerm và Kitty cho trải nghiệm tốt nhất. Ảnh hiện sắc nét trong Ghostty và Kitty, và hiện bằng ô màu ở các terminal khác (đặt `ZALO_TUI_IMAGES=kitty|blocks|off` để chọn; Linux cần ImageMagick). `NO_COLOR=1` để tắt màu.

## Phím tắt

Những phím dùng hằng ngày; nhấn `?` trong ứng dụng để xem đầy đủ.

| Ở đâu | Phím |
|---|---|
| Danh sách trò chuyện | `j`/`k` di chuyển · `Enter` mở · `l`/`Tab` vào tin nhắn · `/` lọc theo tên hoặc nội dung, hoặc số điện thoại để tìm · `u` chưa đọc tiếp theo · `U` đánh dấu đã đọc/chưa đọc · `A` đánh dấu tất cả đã đọc · `P` ghim · `M` tắt thông báo · `F` lời mời kết bạn · `x` xóa cuộc trò chuyện (phía bạn) · `s` cài đặt · `n` thông báo · `m` thông báo nhóm · `r` kết nối lại |
| Tin nhắn | `j`/`k` chọn · `g`/`G` cũ nhất/mới nhất (đi quá tin cũ nhất sẽ tải thêm tin cũ của nhóm) · `r` trả lời · `q` đến tin được trích dẫn · `e` thả cảm xúc · `f` chuyển tiếp (`Tab` để chọn nhiều nơi) · `v` xem ảnh, sticker hay bình chọn (`w` ai đã chọn) · `s` lưu ảnh hoặc tệp · `y`/`Y` sao chép nội dung/liên kết · `w` ai đã thả cảm xúc · `d` thu hồi hoặc xóa · `o` mở · `/` tìm, `n`/`N` · `Esc` quay lại |
| Ô soạn tin | `Enter` gửi · `Alt+Enter` xuống dòng · `Ctrl+V` dán ảnh · `@` nhắc tên · `Ctrl+W` xóa một từ · `Esc` quay lại |
| Mọi nơi | `PgUp`/`PgDn` hoặc con lăn để cuộn · bấm để chọn · giữ `Shift` và kéo để bôi đen chữ · `?` trợ giúp |

`#` đánh dấu nhóm, tên mờ là cuộc trò chuyện đã tắt thông báo, `⇡` là đã ghim, `✎` là bản nháp chưa gửi và `●` là đánh dấu chưa đọc. Xem trước không tính là đã đọc; mở cuộc trò chuyện mới tính. Lọc theo nội dung tin nhắn sẽ mở cuộc trò chuyện với ô tìm kiếm sẵn, `n`/`N` để đi qua các kết quả. Sao chép vẫn dùng được qua SSH, nhờ clipboard của terminal.

## Lệnh

Gõ `/` trong ô soạn tin để xem danh sách; `Tab` để chọn.

| Lệnh | |
|---|---|
| `/photo <đường dẫn> [chú thích]` · `/file <đường dẫn> [chú thích]` | gửi ảnh hoặc tệp; `Tab` để hoàn tất đường dẫn (hoặc kéo tệp vào; ứng dụng hỏi lại trước khi gửi) |
| `/paste [chú thích]` | gửi ảnh trong clipboard (macOS, hoặc Linux có `wl-paste`/`xclip`) |
| `/sticker <từ khóa>` · `/gif <từ khóa>` | tìm sticker hoặc GIF; `j`/`k` để xem lần lượt, `Enter` để gửi |
| `/pins` · `/members` | tin nhắn, bình chọn và ghi chú đã ghim trong nhóm · thành viên nhóm (`Enter` để nhắn tin) |
| `/requests` · `/add [lời chào]` | lời mời kết bạn bạn nhận được · gửi lời mời cho người trong cuộc trò chuyện này |
| `/sync [số ngày]` | lấy tin nhắn cũ hơn từ điện thoại; xác nhận trên điện thoại (mặc định 14 ngày) |
| `/settings` | thông báo, thông báo nhóm, bộ nhớ đệm và ngôn ngữ |
| `/cache on\|off` · `/lang vi\|en` | bộ nhớ đệm tin nhắn · ngôn ngữ giao diện |
| `/delete` | xóa cuộc trò chuyện đang mở, chỉ ở phía bạn |
| `/logout` | kết thúc phiên Zalo và xóa dữ liệu của ứng dụng, trừ phần cài đặt |
| `//nội dung` | gửi tin bắt đầu bằng `/` |

## Thông báo

Tin nhắn mới sẽ hiện thông báo, trừ khi cuộc trò chuyện đang mở trong terminal đang được focus, hoặc đã tắt thông báo. `M` tắt thông báo cuộc trò chuyện đang chọn (1 giờ, 4 giờ, đến 8 giờ sáng hoặc đến khi bật lại), giống như tắt trên điện thoại; khi được @nhắc tên bạn vẫn nhận thông báo. `n` chuyển giữa bật, chỉ người gửi và tắt; `m` để nhóm chỉ báo khi bạn được @nhắc. Trên macOS, cài [terminal-notifier](https://github.com/julienXX/terminal-notifier) (`brew install terminal-notifier`) để bấm vào thông báo là mở đúng cuộc trò chuyện; nếu không, ứng dụng dùng `osascript`, còn Linux dùng `notify-send`.

## Dữ liệu của bạn

Mọi thứ nằm trong `~/.config/zalo-tui/` (hoặc `$ZALO_TUI_HOME`), chỉ bạn đọc được; mỗi `--profile` có thư mục riêng trong `profiles/`.

| Tệp | Nội dung |
|---|---|
| `credentials.json` | phiên đăng nhập: ai có tệp này đều dùng được tài khoản của bạn. `/logout` kết thúc phiên; chỉ xóa tệp thì không. |
| `messages.json` | 200 tin gần nhất của 100 cuộc trò chuyện hoạt động nhiều nhất, không mã hóa. Tắt bằng `/cache off` hoặc `ZALO_TUI_NO_CACHE=1`. |
| `contacts.json` | bạn bè, tên gợi nhớ bạn đặt, tên nhóm và tên của bạn, cập nhật mỗi ngày một lần |
| `stickers.json` | ảnh và tên bộ sticker, tra một lần |
| `drafts.json`, `read.json`, `activity.json`, `settings.json` | bản nháp, vị trí đã đọc, thứ tự trò chuyện, tùy chọn |
| `api-version.json`, `update-check.json` | phiên bản API của Zalo và bản mới nhất trên npm, mỗi thứ kiểm tra một lần mỗi ngày |

Khi cài từ npm, ứng dụng hỏi `registry.npmjs.org` mỗi ngày một lần xem có bản mới không và báo trên thanh trạng thái; ứng dụng không bao giờ tự cập nhật. `ZALO_TUI_NO_UPDATE_CHECK=1` để tắt. `ZALO_TUI_DEBUG=1` ghi `debug.log` chỉ gồm số liệu, không có tên hay nội dung tin nhắn.

`/sync` giải mã dữ liệu điện thoại gửi bằng chính mô-đun WebAssembly của Zalo Web, do zca-js tải về từ `chat.zalo.me` và chạy bên trong ứng dụng. Khác với trên trình duyệt, đoạn mã đó có quyền truy cập tệp như tài khoản của bạn. Không có gì được tải hay chạy trừ khi bạn gõ `/sync`.

## Giới hạn

- Zalo chỉ cho một phiên web: mở Zalo Web hoặc PC ở nơi khác sẽ làm ứng dụng mất kết nối (`r` để kết nối lại), và bản zalo-tui thứ hai sẽ không chạy.
- Lịch sử chỉ có khoảng 5 ngày gần đây, trừ khi bạn dùng `/sync` để lấy tin cũ hơn từ điện thoại; tìm kiếm chỉ trong các tin đã tải.
- Tin nhắn thoại và video hiện dưới dạng nhãn, và sticker động chỉ hiện một khung hình.
- Thay đổi trong nhóm và tin ghim xảy ra khi ứng dụng đang tắt sẽ không hiện; Zalo chỉ gửi chúng trực tiếp.
- Tin chuyển tiếp đến nơi như tin nhắn mới, không có nhãn "chuyển tiếp" của Zalo.
- Khi bật bộ gõ Telex có sẵn của macOS, các phím chữ như `j`/`k` chỉ đến ứng dụng khi gõ xong một từ; hãy dùng phím mũi tên, hoặc chuyển sang ABC (`Ctrl+Space`) để di chuyển. Unikey, EVKey và OpenKey dùng bình thường.

## Phát triển

Xem [phần Development trong README tiếng Anh](README.md#development).

## Giấy phép

MIT
