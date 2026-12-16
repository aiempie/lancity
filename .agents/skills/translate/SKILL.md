---
name: translate
description: Thêm, sửa hoặc rà soát chuỗi giao diện trong src/data/i18n/vi.json, en.json và ja.json của Lancity. Dùng mỗi khi đụng tới các file này hoặc thêm khóa dịch mới. Quy định ngôn ngữ nguồn, thuật ngữ không dịch, giọng văn tiếng Việt, ICU plural, giữ placeholder và cách kiểm tra đồng bộ.
user_invocable: true
---

# Translate (Lancity i18n)

Quy tắc dịch chuỗi giao diện của Lancity. Đọc trước khi sửa `src/data/i18n/vi.json`, `en.json` hoặc `ja.json`.

## Cấu trúc hiện tại

| Thành phần | Vị trí | Ghi chú |
| --- | --- | --- |
| Chuỗi tiếng Việt | `src/data/i18n/vi.json` | **Nguồn chuẩn.** `Messages = typeof vi.json` trong `src/types/i18n/schema.ts`, nên khóa trong `vi.json` quyết định kiểu của `t()` |
| Chuỗi tiếng Anh | `src/data/i18n/en.json` | Phải có đúng bộ khóa của `vi.json` |
| Chuỗi tiếng Nhật | `src/data/i18n/ja.json` | Phải có đúng bộ khóa và thứ tự của `vi.json` |
| Chuỗi luồng xác thực mở rộng | `src/components/auth/auth-messages.ts` | Nguồn chuỗi thứ hai, có đủ `en`, `vi`, `ja`. Component chọn bằng `authMessages[locale]` |
| Locale, cookie, `resolveLocale`, `getErrorMessage` | `src/data/i18n/config.ts` | Dùng được ở cả client và server |
| Nạp messages theo cookie | `src/i18n/request.ts` | Chỉ chạy ở server, do `next-intl` yêu cầu đúng đường dẫn này |
| Kiểu `Locale`, `Messages`, `MessageError` | `src/types/i18n/schema.ts` | Theo quy ước `AGENTS.md`, kiểu để trong `src/types/<domain>/` |
| Khai báo kiểu cho `next-intl` | `src/types/i18n/next-intl.d.ts` | Không sửa khi chỉ thêm khóa |
| Chuỗi editor | nhóm `editor` | Component dùng `useEditorTranslations()`. Mã chạy ngoài React (plugin, extension, hằng số) dùng `translateEditor()` từ `src/components/editor/i18n.ts`. Lỗi kỹ thuật trong `console.*` và `throw new Error` giữ tiếng Anh. Tên icon Lucide là khóa lưu trữ, không dịch |

Có ba ngôn ngữ: `vi`, `en`, `ja`. Mỗi ngôn ngữ là **một file JSON phẳng theo nhóm** (`auth`, `errors`, ...), không chia theo namespace. Không có script `sync-check`. Việc kiểm tra đồng bộ do TypeScript đảm nhiệm, xem phần [Kiểm tra](#kiểm-tra).

Ngôn ngữ mặc định là `vi` (`defaultLocale` trong `config.ts`). Locale giá trị lạ hoặc thiếu cookie đều rơi về `vi`.

## Quy tắc bắt buộc

1. **Mọi khóa phải có ở cả `vi.json`, `en.json` và `ja.json`, trong cùng một thay đổi.** Không chép chuỗi ngôn ngữ này sang file ngôn ngữ khác để "dịch sau". Người dùng sẽ thấy sai ngôn ngữ mà không có lỗi nào báo.
2. **Không đổi tên khóa đang được tham chiếu bằng chuỗi động.** Các khóa trong `errors` được tra bằng mã lỗi do server hoặc Better Auth trả về, qua `getErrorMessage(t, key)`. Khóa không tồn tại sẽ rơi về `errors.invalidForm`. Đổi tên một khóa `errors.*` mà không đổi mã lỗi tương ứng sẽ làm mất thông báo cụ thể mà không báo lỗi biên dịch. Tìm bằng `grep` mã lỗi ở `src/lib/auth/`, `src/server/` và `src/types/` trước khi đổi.
3. **Giữ nguyên placeholder, thẻ và cú pháp ICU** (xem bên dưới).
4. **Không dịch tên thương hiệu và thuật ngữ kỹ thuật** (xem Thuật ngữ).

## Thuật ngữ

### Không dịch (giữ nguyên ở mọi ngôn ngữ)

- **Lancity** (tên sản phẩm).
- Tên dịch vụ bên thứ ba: **Google**, GitHub, Slack, Cloudflare, v.v.
- Từ viết tắt và mã: API, OAuth, SSO, URL, ID, JSON, CSV, PDF, HTTP(S).
- Tên phím: `Ctrl`, `Cmd`, `Shift`, `Alt`, `Enter`, `Esc`, `Tab`.
- Biến và thẻ trong chuỗi (xem phần Placeholder).

### Từ điển thuật ngữ của Lancity

Chỉ ghi các thuật ngữ đã dùng trong giao diện. Khi xuất hiện thuật ngữ mới, thêm một dòng vào bảng này **trong cùng thay đổi** để lần sau không dịch khác đi.

| Tiếng Anh | Tiếng Việt | Tiếng Nhật | Ghi chú |
| --- | --- | --- | --- |
| Workspace | Không gian làm việc | ワークスペース | Không viết "workspace" hay "không gian" trơ trọi |
| Account | Tài khoản | アカウント | |
| Sign in | Đăng nhập | ログイン | Nhật dùng ログイン, không dùng サインイン, để đi cùng ログアウト |
| Sign out | Đăng xuất | ログアウト | Lancity dùng ログアウト để cặp với ログイン |
| Create an account | Đăng ký | アカウントを作成 | Nhãn nút/liên kết tiếng Việt là "Đăng ký" |
| Display name | Tên hiển thị | 表示名 | |
| Username | Tên đăng nhập | ユーザー名 | Không dùng "tên người dùng" |
| Email | Email | メールアドレス | Nhật không dùng メール đơn lẻ cho nhãn ô nhập |
| Password | Mật khẩu | パスワード | |
| Link (an account) | Liên kết | 連携 | Unlink: 連携を解除. Dùng cho liên kết tài khoản Google, không dùng リンク (nghĩa là hyperlink) |
| Link (hyperlink) | Liên kết | リンク | Trong editor. Remove link: Xóa liên kết / リンクを削除 |
| Editor | Trình soạn thảo | エディター | |
| Page | Trang | ページ | Trang tài liệu của project|
| Work item | Công việc | 作業項目 | Lancity gọi bảng và API là `issue`. |
| Heading | Tiêu đề | 見出し | "Tiêu đề 1" như Google Docs. Nhật viết liền số: 見出し1 |
| Untitled (page title) | Chưa có tiêu đề | 無題 | Placeholder ô tiêu đề trang |
| Block | Khối | ブロック | Đoạn, danh sách, bảng… trong editor |
| Callout | Khung chú thích | コールアウト | |
| Mention | Nhắc đến | メンション | Đã chốt. "Gõ @ để nhắc đến thành viên" |
| Embed | Nhúng | 埋め込み | "Nhúng một công việc" |
| Duplicate | Nhân bản | 複製 | Chép tài nguyên (ảnh) khi nhân bản dùng "sao chép" / コピー |
| Upload | Tải lên | アップロード | Download: Tải xuống / ダウンロード |
| Emoji | Emoji | 絵文字 | |
| Project | Dự án | プロジェクト | Nhãn và tiêu đề trong khung workspace |
| Identifier (project) | Mã dự án | 識別子 | Phần đứng trước số công việc, ví dụ WEB-12 |
| State / State group | Trạng thái / Nhóm trạng thái | 状態 / 状態グループ | Nhóm: Tồn đọng, Chưa bắt đầu, Đang làm, Hoàn thành, Đã hủy |
| Priority | Mức ưu tiên | 優先度 | Khẩn cấp, Cao, Trung bình, Thấp, Không có |
| Assignee | Người phụ trách | 担当者 | |
| Label | Nhãn | ラベル | |
| Sub-work item / Parent | Công việc con / Công việc cha | サブ作業項目 / 親作業項目 | |
| Board (layout) | Kanban | ボード | Tên bố cục |
| Timeline (layout) | Dòng thời gian | タイムライン | Bố cục gantt |
| Estimate | Ước lượng | 見積もり | Kiểu: Điểm (Points) / Hạng mục (Categories) / Thời gian (Time, ja 時間). Mẫu "Custom": Tùy chỉnh / カスタム |
| Cycle | Chu kỳ | サイクル . Trạng thái: Hiện tại, Sắp tới, Đã xong, Nháp |
| Module | Mô-đun | モジュール  |
| Burndown (chart) | Burndown | バーンダウン | Không dịch trong tiếng Việt |
| View | Chế độ xem | ビュー  |
| Intake | Thu thập | インテーク  |
| Sticky | Ghi chú | 付箋 | Mục "Ghi chú" trên sidebar và trang `/stickies`. |
| Note vault | Kho mã hóa | 暗号化保管庫 | Kho khóa mã hóa ghi chú, một kho cho mỗi người dùng. Viết "mã hóa", không viết "mã hoá" |
| Note password | Mật khẩu ghi chú | 付箋パスワード | Khác mật khẩu đăng nhập |
| Recovery code | Mã khôi phục | リカバリーコード | Recover (kho): Khôi phục / 復旧. Restore (bản sao lưu): Khôi phục / 復元 |
| Encrypt / Decrypt (sticky) | Mã hóa / Bỏ mã hóa | 暗号化 / 暗号化を解除 | "Giải mã" / 復号 chỉ dùng cho trạng thái đang hiển thị ("Đang giải mã…") |
| Passkey | Passkey | パスキー | Không dịch trong tiếng Việt |
| Your work | Công việc của tôi | あなたの作業 | Trang `/my-work`. Tab: Tóm tắt, Được giao, Đã tạo, Đang theo dõi, Hoạt động |
| Instance admin (console) | Quản trị hệ thống | インスタンス管理 | Khu vực `/admin`. Người: quản trị viên hệ thống / インスタンス管理者. Instance settings: Cài đặt hệ thống / インスタンス設定 |
| AI provider | Nhà cung cấp (AI) | (AI)プロバイダー | Tài khoản tại OpenAI, Anthropic, Google AI hoặc endpoint tương thích OpenAI |
| Model (AI) | Mô hình | モデル | ID mô hình (`gpt-…`) giữ nguyên, không dịch |
| Agent (AI) | Agent | エージェント | Không dịch trong tiếng Việt |
| Budget (AI) | Hạn mức | 予算 | Hạn mức USD mỗi tháng của một agent trong một không gian làm việc. Không giới hạn / 上限なし |
| Usage (AI) | Mức sử dụng | 使用量 | Token: giữ "token" / トークン |
| Skill (AI) | Skill | スキル | Hướng dẫn Markdown agent tải khi cần. Không dịch trong tiếng Việt |
| MCP server / Tool | MCP server / Tool | MCPサーバー / ツール | Giữ "MCP server" và "tool" trong tiếng Việt |
| Function (AI) | Function | 関数 | Thao tác trong Lancity mà agent được gọi. Không dịch trong tiếng Việt |
| Field (MCP) | Trường | フィールド | Giá trị cấu hình như API key. Secret: Bí mật / シークレット |
| Added MCP servers | MCP tự thêm / MCP server của không gian làm việc, của dự án, của bạn | 追加されたMCPサーバー | Server do admin không gian làm việc, admin dự án hoặc thành viên thêm trong cài đặt. Công tắc agent: "Cho dùng MCP tự thêm" / 追加されたMCPサーバーを使う |
| Preset (MCP) | Mẫu | テンプレート | Cấu hình MCP server dựng sẵn (GitHub, Slack). "Dùng mẫu" / テンプレートを使う |
| Chat (AI) | Chat / Cuộc trò chuyện | チャット | Trang `/chat`. Một chat: "cuộc trò chuyện" / チャット. Approve tool: Cho phép / 許可, Decline: Từ chối / 拒否 |
| Summary (AI) | Tóm tắt | 要約 | "Tóm tắt bằng AI" / AIで要約 |
| Triage (intake, AI) | Phân loại | 仕分け | "Phân loại bằng AI" / AIで仕分け. Suggestions: Gợi ý của AI / AIの提案 |
| Review (cycle, AI) | Tổng kết | 振り返り | "Tổng kết bằng AI" / AIで振り返り |
| Context (AI) | Ngữ cảnh | コンテキスト | Context window: Cửa sổ ngữ cảnh / コンテキストウィンドウ |
| Compact (context) | Nén ngữ cảnh | (コンテキストを)圧縮 | Lệnh `/compact` giữ nguyên. Tự động nén / 自動圧縮 |
| Attach (file) | Đính kèm | 添付 | "Đính kèm tệp" / ファイルを添付. Tệp: tệp / ファイル |
| Pasted text (chat) | Văn bản đã dán | 貼り付けたテキスト | Đoạn dán dài được đính kèm thành tệp `pasted-text-N.txt`. "Chèn vào ô nhập" / メッセージ欄に挿入 |
| Regenerate (answer) | Tạo lại | 再生成 | "Tạo lại câu trả lời" / 回答を再生成. Retry: Thử lại / 再試行 |
| Web search (AI) | Tìm trên web | ウェブ検索 | Nút bật/tắt trong chat. Source (trang đã dùng): Nguồn / 出典 |
| Custom instructions (AI) | Hướng dẫn riêng | カスタム指示 | Phần người dùng tự viết cho AI trong tab AI của tài khoản |
| Pin / Archive (chat) | Ghim / Lưu trữ | ピン留め / アーカイブ | Bỏ ghim / ピン留めを解除, Bỏ lưu trữ / アーカイブを解除 |
| Temporary chat | Chat tạm thời | 一時チャット | Không lưu vào lịch sử, tự xóa sau 24 giờ |
| Voice mode / Dictate / Read aloud | Trò chuyện bằng giọng nói / Nói để nhập / Đọc to | 音声モード / 音声で入力 / 読み上げ | Dùng giọng nói của trình duyệt |
| Document (AI chat) | Tài liệu | ドキュメント | Bảng bên cạnh chat (Artifact). Version: Phiên bản / バージョン. Preview: Xem trước / プレビュー. Save as page: Lưu thành trang / ページとして保存 |
| Share link (document) | Link chia sẻ | 共有リンク | Ai xem được: Thành viên dự án / Thành viên không gian làm việc / Bất kỳ ai có link. Revoke: Thu hồi / 取り消す. Stop sharing: Ngừng chia sẻ / 共有を停止 |
| Notification channel | Kênh (thông báo) | チャネル | Email, Slack. Kết nối Slack của không gian làm việc: Kết nối / 連携, Ngắt kết nối / 連携を解除. Bot token giữ nguyên trong tiếng Việt, ja ボットトークン |

Khi cần dịch một thực thể nghiệp vụ lần đầu, chọn một cách dịch, ghi vào bảng trên, rồi dùng nhất quán. Tránh tự đặt từ hiếm. Nếu tiếng Việt đã quen dùng từ gốc (ví dụ "Issue"), có thể giữ nguyên và ghi rõ quyết định đó vào bảng.

Một khái niệm chỉ dùng một cách gọi. Không đổi qua lại giữa "đăng ký" và "tạo tài khoản", hay "đăng nhập" và "đăng nhập vào" trong cùng luồng.

## Giọng văn

### Tiếng Việt (`vi`)

- Xưng hô trung tính. Thông báo hệ thống không cần đại từ ("Mật khẩu cần có ít nhất 8 ký tự."). Khi cần gọi người dùng, dùng **bạn**. Không dùng "mày", "anh/chị", "quý khách".
- Lời đề nghị thử lại dùng **"Vui lòng thử lại."** như các chuỗi hiện có trong `errors`.
- **Dấu tiếng Việt là bắt buộc.** Không bỏ dấu, không dùng kiểu gõ Telex còn sót (`ddawng nhaapj`).
- Viết hoa theo kiểu câu: chỉ viết hoa chữ đầu câu và tên riêng. "Tên hiển thị", không phải "Tên Hiển Thị".
- Câu thông báo kết thúc bằng dấu chấm. Nhãn nút, tiêu đề và nhãn ô nhập không có dấu chấm.
- Khoảng giá trị dùng dấu gạch ngang en (`3–30`), như chuỗi `invalidUsername` hiện có.
- Dùng dấu nháy thẳng `"…"`. Dấu chấm câu theo quy tắc tiếng Việt (không có khoảng trắng trước `.,;:?!`).
- Không dùng emoji, tiếng lóng, thành ngữ, hay dấu chấm than (trừ khi chúc mừng một mốc thật sự).

### Tiếng Anh (`en`)

- Sentence case cho nút, tiêu đề, tooltip ("Create an account", không phải "Create An Account").
- Giọng chủ động, thì hiện tại. Ví dụ: "Check the information you entered and try again."
- Thông báo lỗi nói rõ cách khắc phục, không đổ lỗi cho người dùng.
- Dùng "Lancity" nguyên văn ("New to Lancity?").

### Tiếng Nhật (`ja`)

- **Thể lịch sự です・ます.** Không dùng thể thường (だ・である). Thông báo kết thúc bằng 「〜してください。」「〜できませんでした。」「もう一度お試しください。」. Không dùng 尊敬語 và 謙譲語 nặng nề.
- **Dấu câu toàn chiều rộng:** `。、！？（）`. Không có khoảng trắng quanh chúng. Câu thông báo kết thúc bằng `。`, nhãn nút, tiêu đề và nhãn ô nhập không có dấu chấm. Câu hỏi dùng `？` (ví dụ 「すでにアカウントをお持ちですか？」).
- **Khoảng giá trị** dùng `〜` (3〜30文字), không dùng gạch ngang en.
- **Dấu ngoặc kép** dùng 「」, lồng nhau dùng 『』.
- **Katakana kéo dài âm** theo kiểu Microsoft: ユーザー, サーバー, エディター.
- **Không chèn khoảng trắng** giữa tiếng Nhật và chữ Latin hay số (`Googleでログイン`, `8文字以上`, `Lancityは初めてですか？`). Khác với tiếng Trung, tiếng Nhật không cần khoảng trắng này.
- **Tên thương hiệu giữ Latin** (`Lancity`, `Google`). Không viết katakana `ランシティ`.
- **Cấu trúc câu có biến:** động từ đứng cuối, nên không ghép mảnh chuỗi. Dùng một chuỗi hoàn chỉnh với `{provider}` (`{provider}で続行`) thay vì nối "Continue with" và tên dịch vụ trong mã.
- **Đồng nhất cặp từ:** ログイン đi với ログアウト
- **Tên phím hoặc ký tự lệnh** trong câu đặt trong 「」: 「/」でコマンドを表示….
- **Phông chữ:** `Be Vietnam Pro` không có chữ Nhật. `--font-sans` trong `src/app/globals.css` có dự phòng `Hiragino Sans`, `Yu Gothic`, `Noto Sans JP`. Nếu thêm phông web cho tiếng Nhật, đặt nó vào chuỗi này, không đổi `font-sans` của các ngôn ngữ khác.

### Độ dài

Tiếng Việt thường dài hơn tiếng Anh khoảng 10–30% ở nhãn ngắn. Tiếng Nhật ngắn hơn về số ký tự nhưng câu thông báo lịch sự có thể dài hơn tiếng Anh. Giao diện phải chịu được mức này mà không cắt chữ. Nếu một chuỗi nằm trong nút hoặc ô có độ rộng cố định, kiểm tra cả ba ngôn ngữ trên viewport hẹp.

## Placeholder, ICU và thẻ

Với mỗi chuỗi, kiểm tra trước khi lưu:

- [ ] Cùng tập biến `{name}`, `{count}` ở mọi ngôn ngữ, giống từng ký tự (`{userName}` khác `{username}`).
- [ ] Cùng thẻ rich-text `<b>…</b>`, `<link>…</link>` với cùng tên thẻ và cùng thứ tự lồng nhau. Chỉ dịch chữ bên trong.
- [ ] Từ khóa ICU (`plural`, `select`, `one`, `other`, `=0`, `#`) giữ nguyên.
- [ ] Không thêm hoặc bớt ý so với bản gốc.

Biến có thể đổi vị trí cho đúng ngữ pháp:

```
vi: "Chào {name}, bạn có {count} thông báo mới."
en: "Hi {name}, you have {count} new notifications."
```

Không viết cứng định dạng ngày hoặc số vào chuỗi. Dùng ICU để `next-intl` tự định dạng theo locale:

```json
"updatedOn": "Cập nhật {date, date, medium}",
"progress": "Hoàn thành {ratio, number, percent}"
```

`timeZone` được đặt cố định là `UTC` trong `src/i18n/request.ts`. Khi hiển thị giờ cho người dùng, cần quyết định riêng về múi giờ, đừng sửa chuỗi để bù.

### Số nhiều (CLDR)

| Locale | Từ khóa bắt buộc |
| --- | --- |
| `en` | `one`, `other` |
| `vi` | `other` |
| `ja` | `other` |

Tiếng Việt và tiếng Nhật không chia số ít/số nhiều, chỉ cần `other`. Không thêm `one` trong `vi.json` và `ja.json`.

```json
// en.json
"memberCount": "{count, plural, one {# member} other {# members}}"
// vi.json
"memberCount": "{count, plural, other {# thành viên}}"
// ja.json
"memberCount": "{count, plural, other {#人のメンバー}}"
```

Chuỗi `en` luôn phải có `other` để làm dự phòng đầy đủ nghĩa.

## Quy trình

### Thêm khóa mới

1. Thêm vào `vi.json` trước, đặt trong nhóm phù hợp (`auth`, `errors`, hoặc nhóm mới theo tính năng). Tên khóa viết camelCase, mô tả ý nghĩa chứ không chép nguyên câu (`invalidEmail`, không phải `emailKhongHopLe`).
2. Thêm cùng khóa, cùng vị trí vào `en.json` và `ja.json`.
3. Dùng trong component: `useTranslations()` (hoặc `useTranslations('errors')`) ở client, `await getTranslations()` ở server.
4. Chạy [kiểm tra](#kiểm-tra).

Thêm nhóm mới: thêm vào cả ba file với cùng tên nhóm và cùng thứ tự khóa. Không cần đăng ký namespace nào khác.

### Đổi nội dung một chuỗi

Khi nghĩa thay đổi, sửa cả ba ngôn ngữ trong cùng thay đổi. Chỉ sửa lỗi chính tả của một ngôn ngữ thì không cần đụng ngôn ngữ kia.

### Xóa khóa

Xóa ở cả ba file. Trước khi xóa, `grep` tên khóa trong `src/`, đặc biệt với `errors.*` (có thể được tra bằng chuỗi động, xem Quy tắc 2).

### Thêm ngôn ngữ mới

Làm theo đúng cách đã thêm `ja`:

1. Thêm mã vào `Locale` trong `src/types/i18n/schema.ts`.
2. Tạo `src/data/i18n/<mã>.json` với đúng bộ khóa và thứ tự của `vi.json`.
3. Thêm vào `languages` và sửa `resolveLocale` trong `src/data/i18n/config.ts`. Hàm này chỉ nhận các mã được liệt kê, mã lạ rơi về `vi`.
4. Thêm vào `dictionaries` trong `src/i18n/request.ts`.
5. Thêm khối ngôn ngữ vào `authMessages` trong `src/components/auth/auth-messages.ts`. Kiểu `as const` cùng `authMessages[locale]` làm typecheck báo lỗi nếu thiếu.
6. `language-switch.tsx` dựng nút từ `languages`, không cần sửa.
7. Kiểm tra phông chữ có đủ glyph cho chữ viết mới (xem `--font-sans` trong `src/app/globals.css`).
8. Bổ sung vào skill này: từ khóa plural (tra bảng CLDR), dấu câu, đại từ xưng hô và mức độ trang trọng cho B2B SaaS, mức giãn nở độ dài, và cột mới trong từ điển thuật ngữ.

## Kiểm tra

Không có script đồng bộ riêng. `src/i18n/request.ts` khai báo `dictionaries: Record<Locale, Messages> = { en, ja, vi }`, nên `en.json` hoặc `ja.json` thiếu hoặc thừa khóa so với `vi.json` làm `pnpm typecheck` báo lỗi.

```sh
pnpm typecheck
pnpm lint
```

Typecheck **không** bắt được:

- Giá trị của một ngôn ngữ còn là chuỗi của ngôn ngữ khác.
- Biến `{...}` hoặc thẻ khác nhau giữa các ngôn ngữ.
- Plural thiếu từ khóa.
- Mã lỗi trong `errors` không còn khớp với server.
- Giá trị sai thuật ngữ hoặc sai giọng văn.

`pnpm test tests/i18n-editor.test.ts` bắt một phần: thứ tự khóa và tập biến `{...}` giống nhau ở mọi file; với nhóm `editor`, chuỗi đúng chữ viết của ngôn ngữ, dấu câu tiếng Nhật toàn chiều rộng và không có khoảng trắng cạnh chữ Nhật, và mọi khóa mà mã editor gọi qua `t('…')` hoặc `translateEditor('…')` đều tồn tại. Phần còn lại phải tự rà bằng danh sách ở phần Placeholder và bảng thuật ngữ. Để so khóa nhanh giữa hai file:

```sh
node -e '
const f=(o,p="")=>Object.entries(o).flatMap(([k,v])=>typeof v==="object"?f(v,p+k+"."):[p+k]);
const L=n=>f(require("./src/data/i18n/"+n+".json")),vi=L("vi");
for(const n of ["en","ja"]){const o=L(n);console.log(n,{thiếu:vi.filter(k=>!o.includes(k)),thừa:o.filter(k=>!vi.includes(k))})}'
```

Sau khi sửa, chạy `pnpm dev`, đổi ngôn ngữ bằng nút ở giao diện và xem lại màn hình bị ảnh hưởng ở cả ba ngôn ngữ.

## Dịch bằng AI

- Đưa bảng thuật ngữ và danh sách không dịch vào prompt. Mô hình chỉ tuân theo khi được nhắc.
- Nêu rõ ngôn ngữ đích và 2–3 câu về ngữ cảnh màn hình (ví dụ: "thông báo lỗi dưới form đăng nhập").
- So lại tập biến và thẻ trước và sau khi dịch. Khác nhau là loại bỏ.
- Với dòng đã có sẵn, chạy `git log -- src/data/i18n/<file>` trước khi ghi đè. Giữ bản do người viết trừ khi thật sự sai.

## Lỗi hay gặp

- Dịch `Lancity`, `Google` hoặc từ viết tắt (`API`, `OAuth`).
- Để chuỗi ngôn ngữ khác trong một file vì "chưa kịp dịch".
- Thêm khóa vào `ja.json` nhưng quên `authMessages` (hoặc ngược lại) khi chuỗi thuộc luồng xác thực mở rộng.
- Trộn ログイン với サインアウト, hoặc dùng リンク cho "liên kết tài khoản".
- Mất dấu tiếng Việt hoặc dùng sai dấu thanh.
- Viết hoa từng chữ ("Tên Hiển Thị") hoặc "Create An Account".
- Đổi tên khóa `errors.*` mà không đổi mã lỗi tương ứng.
- Thêm `one` vào chuỗi plural tiếng Việt, hoặc thiếu `other` trong tiếng Anh.
- Viết cứng định dạng ngày/số trong chuỗi.
- Hai cách gọi cho cùng một khái niệm trong cùng luồng.
