# Lancity

Ứng dụng dùng Vinext trên Cloudflare Workers, Cloudflare D1 với Drizzle ORM và Better Auth.

## Phát triển local

```sh
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev
```

Điền `BETTER_AUTH_SECRET` trong `.dev.vars` trước khi chạy ứng dụng. Có thể tạo secret bằng `openssl rand -hex 32`. Mở http://localhost:5173. Nếu thay đổi host hoặc port, cập nhật `BETTER_AUTH_URL` cho khớp.

Để có sẵn tài khoản thử, chạy `pnpm db:seed:local` sau khi migrate. Lệnh tạo 3 tài khoản đã xác minh email, cùng workspace `/lancity-demo` và project `DEMO`:

| Email | Quyền |
| --- | --- |
| `superadmin@lancity.local` | Quản trị instance (`instance_admins`, role 20), chủ và admin của workspace và project |
| `admin@lancity.local` | Admin của workspace và project (role 20) |
| `user@lancity.local` | Thành viên của workspace và project (role 15) |

Mật khẩu mặc định là `Lancity-dev-2026!`, đổi bằng biến `SEED_PASSWORD`. Lệnh chỉ ghi vào file D1 local (tự tìm trong `.cloudflare/state/v3/d1/`, hoặc truyền đường dẫn). Chạy lại không tạo trùng và không đổi mật khẩu của tài khoản đã có. Thêm công việc mẫu vào workspace này bằng `pnpm maintenance create-dummy-data <file D1> lancity-demo superadmin@lancity.local`.

Dùng `pnpm db:generate --name <ten-migration>` sau khi sửa schema và đưa cả SQL lẫn metadata Drizzle vào Git. Dùng `pnpm db:migrate:local` để áp dụng các migration mới.

## Schema database

Drizzle Kit đọc `src/db/schema.ts`. Các bảng được khai báo theo nhóm nghiệp vụ trong `src/db/schema/` và có Zod schema đọc/ghi ở `src/types/<domain>/schema.ts`. Ví dụ, `issueInsertSchema` kiểm tra dữ liệu trước khi ghi và `issueSchema` kiểm tra một hàng đã đọc qua Drizzle.

Toàn bộ schema nằm trong một migration gốc, `drizzle/0000_init.sql`, sinh bằng Drizzle Kit từ `src/db/schema.ts`. Cuối file có thêm phần SQL viết tay mà schema Drizzle không mô tả được: bảng chuyển chữ hoa sang chữ thường cho tìm kiếm (`search_case_mapping`, khớp `foldCase` trong `src/server/common/unicode.ts`) và các trigger giữ `search_values` đồng bộ với các cột được tìm kiếm. Database mới chỉ cần `pnpm db:migrate:local` rồi `pnpm db:seed:local`.

Các bảng nghiệp vụ lấy từ ERD của bản gốc. Better Auth tiếp tục quản lý tài khoản và phiên. Zod schema ở đây kiểm tra dữ liệu lưu trữ. Các API cần schema đầu vào riêng và kiểm tra quyền theo workspace/project. Bảng hạ tầng của backend (bộ đếm xác thực, bảo mật người dùng, cache, giới hạn tốc độ, snapshot tiến độ cycle, khóa gửi email, xuất analytics, job nhập dữ liệu, `job_claims` để job nền chạy lại không ghi trùng…) nằm cùng migration này.

Khi một migration sau này phải dựng lại bảng (SQLite không sửa được CHECK hay khóa ngoại), lưu ý D1 luôn bật khóa ngoại trong migration và bỏ qua `PRAGMA foreign_keys=OFF`. `DROP TABLE` bảng cha vì vậy sẽ xóa hoặc làm rỗng dữ liệu ở bảng con (`ON DELETE CASCADE` / `SET NULL`). Cần chép dữ liệu con ra trước và khôi phục sau, rồi thử trên bản sao database có dữ liệu.

## Giao diện HTTP

Client mục tiêu là web và mobile Lancity riêng, không tương thích client bản gốc. Path nằm dưới `/api/v1` và khác path của bản gốc (ví dụ `work-items` thành `issues`, ID số thay UUID). Lỗi trả về dạng `{ "error": { "code", "message", "details" } }`. Danh sách path nằm ở `apiV1Routes` trong `src/data/linkto.ts`.

- **Xác thực**: cookie phiên Better Auth hoặc header `X-API-Key` (token tạo ở `/users/api-tokens`, lưu dạng hash SHA-256 và khóa theo workspace).
- **CORS**: đặt `CORS_ALLOWED_ORIGINS` (danh sách origin cách nhau bằng dấu phẩy) cho trình duyệt ở origin khác. Ghi bằng cookie từ origin lạ bị chặn. Khi không đặt biến này, CORS trả `*` và không kèm credentials.
- **Giới hạn tốc độ**: `AUTHENTICATION_RATE_LIMIT`, `API_KEY_RATE_LIMIT`, `PUBLIC_ANON_RATE_LIMIT`, `PUBLIC_WRITE_RATE_LIMIT` (mẫu trong `.dev.vars.example`).

### Kết nối Live (soạn thảo page cộng tác)

Hợp đồng đầy đủ nằm ở comment đầu `src/server/api/v1/routes/live.ts`.

- `GET /api/v1/live/collaboration` nâng cấp lên WebSocket. Query bắt buộc: `workspaceSlug`, `documentType=project_page`, `pageId` (số, `documentName` là alias cho Hocuspocus provider). Query lạ bị từ chối. Project luôn lấy từ page, không lấy từ client.
- Xác thực bằng cookie phiên của request nâng cấp. Request có `Origin` phải thuộc `LIVE_CORS_ALLOWED_ORIGINS` hoặc `BETTER_AUTH_URL`. Client native không gửi `Origin`.
- Tin nhắn đầu tiên là auth message của Hocuspocus cho document `<pageId>`, token chứa `id` người dùng. Từ chối được trả bằng message `PermissionDenied` rồi đóng kết nối, không trả lỗi HTTP ở bước nâng cấp.
- `POST /api/v1/live/convert-document` và `POST /api/v1/live/force-close` chỉ dùng giữa server, cần header `live-server-secret-key` khớp `LIVE_SERVER_SECRET_KEY`.

API mobile dùng JSON ở `/api/v1`. Giao diện web (xem [Giao diện web](#giao-diện-web)) dùng Server Actions trong `src/server/web/actions/` gọi cùng service với API. R2 local dùng bucket mô phỏng `lancity-assets`. Nếu triển khai tính năng upload ảnh, đặt `CLOUDFLARE_R2_BUCKET` thành tên bucket R2 đã tạo.

## Kiểm thử chuyển backend

Test chạy bằng Vitest với cấu hình riêng `vitest.config.ts`, không nạp plugin `vinext` hay Cloudflare. Mỗi nhóm test là một project.

```sh
pnpm test                # project unit: tests/*.test.{ts,mjs}
pnpm test:integration    # project integration: tests/*.integration.mjs, chạy tuần tự từng file
pnpm exec vitest run --project editor    # editor trong happy-dom
pnpm exec vitest run --project browser   # editor trong Chromium thật (Playwright)
pnpm test:all            # mọi project
```

Project `browser` cần Chromium của Playwright. Cài một lần bằng `pnpm exec playwright install chromium`.

Unit test thay `cloudflare:workers` bằng stub `tests/stubs/cloudflare-workers.ts`.

Với kiểm thử Worker, chạy `pnpm db:migrate:local` và `pnpm dev --port 4198` trong một bản sao repo dành riêng cho kiểm thử. Đặt các biến sau trong `.dev.vars` của bản sao, rồi khởi động lại dev server:

| Biến | Giá trị |
| --- | --- |
| `BETTER_AUTH_SECRET` | Secret thử nghiệm, ít nhất 32 ký tự |
| `BETTER_AUTH_URL` | `http://localhost:4198` (hoặc port đang dùng) |
| `LIVE_SERVER_SECRET_KEY` | Giá trị bất kỳ. Truyền cùng giá trị này trong môi trường chạy `live.integration.mjs` |
| `INSTANCE_ENCRYPTION_KEY` | Khóa mã hóa cho `instance.integration.mjs` |
| `PUBLIC_WRITE_RATE_LIMIT` | `1000/minute`. Mặc định `30/minute` làm `public.integration.mjs` nhận 429 |

Dùng đường dẫn SQLite của D1 local từ `.cloudflare/state/v3/d1/`, bỏ qua `metadata.sqlite`. Các ca này thêm dữ liệu và trigger thử nghiệm vào database đã chọn. `instance.integration.mjs` cần database chưa có instance.

```sh
LANCITY_TEST_D1=/path/to/isolated-d1.sqlite LIVE_SERVER_SECRET_KEY=<giá trị trong .dev.vars> pnpm test:integration
```

Project `integration` chạy từng file một (`fileParallelism: false`) vì các file dùng chung dev server và database. Timeout mỗi test là 30 giây. Chạy một file bằng `pnpm test:integration tests/<tên>.integration.mjs`.

Các job nền (`page.transaction`, `page.version`) chạy qua Queue với `maxBatchTimeout` 5 giây, nên kết quả xuất hiện sau khoảng 5 giây. Test dùng vòng poll (tối đa 15 giây, mỗi 500 ms) thay cho assert tức thì.

## Giao diện web

Giao diện theo bố cục của bản gốc, dùng màu và font của Lancity. Mã giao diện viết lại theo kiểu Lancity, không chép mã `apps/web` của bản gốc.

| URL | Màn hình |
| --- | --- |
| `/` | Chuyển tới workspace dùng gần nhất, `/invitations` hoặc `/create-workspace` |
| `/invitations` | Lời mời vào workspace, và lời mời vào project từ link email |
| Menu tài khoản → Cài đặt | Dialog cài đặt tài khoản (thay trang `/account` cũ): hồ sơ, tuỳ chọn (chủ đề, phím gửi bình luận, múi giờ, ngôn ngữ), thông báo qua email, đổi mật khẩu và liên kết Google |
| `/:slug` | Trang chủ: lời chào, liên kết nhanh, xem gần đây, ghi chú |
| `/:slug/notifications` | Hộp thư: thông báo và nhắc đến, đọc, lưu trữ, hẹn lại, lọc |
| `/:slug/projects`, `/:slug/projects/archives` | Danh sách project |
| `/:slug/projects/:projectId/issues` | Công việc: list, kanban (có nhóm con), spreadsheet, calendar, gantt. `?peekId=` mở drawer xem nhanh |
| `/:slug/browse/PROJ-12` | Chi tiết công việc: quan hệ, liên kết, tệp đính kèm, reaction, theo dõi |
| `/:slug/projects/:projectId/cycles`, `…/cycles/:cycleId` | Chu kỳ |
| `/:slug/projects/:projectId/modules`, `…/modules/:moduleId` | Mô-đun |
| `/:slug/projects/:projectId/views`, `…/views/:viewId` | Chế độ xem của project (lưu bộ lọc và cách hiển thị) |
| `/:slug/projects/:projectId/intake?currentTab=open\|closed&inboxIssueId=` | Thu thập: gửi, chấp nhận, từ chối, hẹn lại, đánh dấu trùng |
| `/:slug/projects/:projectId/pages`, `…/pages/:pageId` | Danh sách page và editor cộng tác (Live, ảnh R2) |
| `/:slug/projects/:projectId/analytics` | Phân tích của project |
| `/:slug/workspace-views/:view` | Chế độ xem của workspace: `all-issues`, `assigned`, `created`, `subscribed` hoặc id đã lưu |
| `/:slug/analytics/{overview,work-items}` | Phân tích của workspace, bộ lọc trong query string |
| `/:slug/settings`, `/:slug/settings/{members,api-tokens,webhooks,exports}` | Cài đặt workspace. Webhook chỉ cho admin |
| `/:slug/settings/projects/:projectId/{members,states,labels,estimates}` | Cài đặt project, kèm bật tắt tính năng (chu kỳ, mô-đun, chế độ xem, page, thu thập) |

- Dữ liệu đọc trong Server Component qua `src/server/web/context.ts` (cache theo request). Lỗi quyền hoặc id sai ra trang 404. Server Action nằm ở `src/server/web/actions/` và gọi cùng service với API.
- Id từ URL và form đi qua `idParamSchema` (`src/types/common/schema.ts`) trước khi gọi service.
- Cài đặt hiển thị công việc lưu ở `project_user_properties` với key của bản gốc, hoặc ở user properties của chu kỳ, mô-đun, và ở chính chế độ xem (chỉ người tạo được lưu). Lọc, nhóm và sắp xếp chạy ở client (`src/lib/issue/view.ts`).
- Trang không bọc `Suspense`. Khi chuyển trang, màn hình cũ được giữ tới khi trang mới sẵn sàng và BProgress báo tiến độ. Vì vậy `next.config.ts` tắt `cacheComponents` (chế độ này bắt mọi chỗ đọc dữ liệu động nằm trong `Suspense` hoặc `loading.tsx`).
- Drawer xem nhanh (`src/components/issue/issue-peek.tsx`) theo peek overview của bản gốc: không chặn bảng phía sau, có ba bố cục (bên cạnh, cửa sổ, toàn màn hình) lưu trong `localStorage`, đóng bằng Esc hoặc bấm ra ngoài. Bấm vào công việc chỉ đổi URL bằng `history.pushState` (Back đóng drawer, chuyển sang công việc khác thì thay mục lịch sử đó) rồi tải dữ liệu qua `getIssueDetailAction`, nên trang không render lại. Link có sẵn `?peekId=` vẫn được server render.
- Phần hoạt động của công việc có các tab Tất cả, Hoạt động, Bình luận (mở mặc định), Chuyển trạng thái và Lịch sử. Tab Lịch sử đọc `issue_versions`, nên các lần sửa của cùng một người trong 10 phút gộp thành một phiên bản.
- Component client chỉ import type từ module không kéo drizzle, ví dụ `@/types/issue/view-schema`. Import `@/types/issue/schema` từ client sẽ đưa drizzle và schema database vào bundle trình duyệt.
- Biểu đồ phân tích vẽ bằng CSS, không dùng thư viện biểu đồ (`src/components/analytics/analytics-screen.tsx`).
- Biểu đồ tạo và hoàn thành lọc theo khoảng ngày đã chọn, rồi nhóm theo tháng trên hai mốc `created_at` và `completed_at`.
- Hộp thư, chế độ xem workspace và các danh sách trong Công việc của tôi tải theo trang. Hộp thư đưa mục hết hẹn về danh sách đang hoạt động.
- Kích thước JS tải về (gzip, `vite preview`, đo trước khi có drawer kiểu bản gốc): màn hình không có editor 470–510 kB (màn hình dùng layout công việc khoảng 510 kB), màn hình có editor khoảng 1,1 MB.

Khác với service, giao diện bù một số chỗ:

- Lượt xem công việc và project được ghi bằng `createRecentVisit` khi mở trang (service chỉ tự ghi page, module, view).
- Danh sách thành viên của workspace (cài đặt, chế độ xem, ứng viên khi thêm thành viên project) bỏ người đã gỡ (`isActive: false`).
- Khi mở một mô tả tạo từ API hoặc nhập dữ liệu, editor chỉ thêm id cho các khối. Thay đổi đó không được lưu: bản gốc lưu kèm `skip_activity`, còn API công việc không có cờ này, nên lưu sẽ ghi thêm hoạt động "cập nhật mô tả".

## Editor

`src/components/editor` là bản chụp một lần của editor bản gốc (gồm các phần nó dùng từ các package blocks, utils, hooks, types và Propel). Mã không theo dõi bản gốc nữa. Sửa thẳng ở đây và giữ logic gần bản gốc để dễ đối chiếu. Chỗ Lancity chủ động khác bản gốc có comment `Lancity:`.

| Thư mục | Nội dung |
| --- | --- |
| `components/`, `extensions/`, `plugins/`, `hooks/`, `helpers/`, `constants/`, `contexts/`, `types/` | Mã của package editor gốc |
| `blocks/` | Emoji/icon picker, skeleton và `placement` lấy từ package blocks gốc |
| `lib/` | Markdown parser, `sanitize-html` (DOMParser), `asset-id` lấy từ package utils gốc |
| `propel/` | Propel khôi phục từ source map. `Button` và `IconButton` chạy trên `@/components/ui/button` |
| `icons.tsx` | Tên icon Propel trỏ sang `@phosphor-icons/react`. Callout vẫn lưu tên Lucide trong `data-icon-name` |
| `styles/` | CSS editor và `tokens.css` (token gốc ánh xạ sang biến shadcn), nạp trong `src/app/globals.css` |
| `i18n.ts` | `useEditorTranslations()` cho component, `translateEditor()` cho mã ngoài React. Chuỗi nằm ở nhóm `editor` của `src/data/i18n/*.json` |

Type dùng chung với ứng dụng nằm ở `src/types/editor/schema.ts`. Hook `useOutsideClickDetector` nằm ở `src/hooks/`.

**Quy tắc import.** Ngoài `src/components/editor` chỉ import từ `@/components/editor` (`RichTextEditorWithRef`, `LiteTextEditorWithRef`, `CollaborativeDocumentEditorWithRef` và type). ESLint (`no-restricted-imports`) chặn import sâu hơn. Editor chỉ chạy ở client. Trang dùng editor nên nạp nó trong một client component bằng `next/dynamic` với `ssr: false`, để chunk editor (khoảng 620 kB gzip) chỉ tải trên trang đó.

**Ảnh lưu trên R2.** `useEditorFileHandler` (`src/hooks/use-editor-file-handler.ts`) trả về `fileHandler` cho editor. Hook này dựa trên `createEditorFileHandler` (`src/lib/editor/file-handler.ts`) và gọi các route asset của project như web của bản gốc:

1. `POST /api/v1/workspaces/:slug/projects/:projectId/entity-assets` đăng ký asset với `entity_type` và `entity_identifier`.
2. `PUT` byte ảnh tới `upload_data.url` bằng `XMLHttpRequest` để có tiến độ tải lên. Worker ghi vào R2 (`ASSET_BUCKET`).
3. `PATCH …/entity-assets/:assetId` xác nhận. Asset chưa xác nhận bị job dọn dẹp xóa.

Node ảnh lưu id số của asset trong `src`. Editor hiển thị ảnh qua `…/entity-assets/:assetId?disposition=inline`. Xóa, khôi phục, kiểm tra tồn tại và nhân bản dùng các route asset của workspace. Giá trị `src` không phải id số thì không được gửi tới API.

```tsx
const fileHandler = useEditorFileHandler({
  workspaceSlug,
  projectId,
  entityType: EFileAssetType.PAGE_DESCRIPTION,
  entityId: pageId
})
```

Kích thước tối đa mặc định là 5 MB. Giá trị này phải khớp `FILE_SIZE_LIMIT` của Worker. Editor giữ handler mà nó mount lần đầu, nên khi đổi page hoặc project cần mount editor mới, ví dụ bằng `key`.

**Khác với bản gốc (CE)**

- `aiEnabled` (mặc định `false`) bật nút AI ở side menu. Menu AI chỉ hiện khi có cả `aiHandler.menu`. Cờ `'ai'` trong `disabledExtensions` không còn điều khiển nút này.
- Document editor luôn có node `issue-embed-component`. Bản gốc (CE) thiếu node này, nên y-tiptap xóa embed khỏi tài liệu chung khi mở trang. `extendedEditorProps.embedHandler` vẽ embed, `searchCallback` bật lệnh `/` "Công việc".
- Con trỏ người cộng tác dùng `@tiptap/extension-collaboration-caret`, tắt bằng `disabledExtensions: ['collaboration-cursor']`.
- `realtimeConfig.WebSocketPolyfill` cho phép thay WebSocket, dùng cho máy chủ Hocuspocus giả trong test trình duyệt.
- Bản lưu offline dùng y-indexeddb như bản gốc, tên database là id tài liệu.

**Kích thước bundle** (`pnpm build`)

- Chunk editor client là khoảng 2.329 kB raw / 602 kB gzip. Chỉ trang chi tiết công việc, trang page và chi tiết mục thu thập tải nó qua `next/dynamic`. Môi trường SSR cũng đóng gói chunk đó dù có `ssr: false`. Giới hạn kích thước Worker là 64 MiB.
- CSS editor nằm trong `globals.css`, nên mọi trang tải thêm khoảng 15 kB gzip. CSS client hiện là 233 kB raw / 34 kB gzip, gồm cả các màn hình web.
- Lancity: code block chỉ tải bộ ngôn ngữ `common` của lowlight (khoảng 143 kB raw, chunk riêng) khi tài liệu có code block đầu tiên (`extensions/code/lazy-lowlight.ts`).

**Giới hạn đã biết**

- `is-emoji-supported` ghi cảnh báo Canvas2D trong console, giống bản gốc.

### Test của editor

`tests/editor/harness/` chứa máy chủ Hocuspocus chạy trong trình duyệt (`local-live.ts`, dùng lại `CollaborationDocument` của Worker), kho ảnh bằng object URL, mention, công việc và AI giả. Các test trình duyệt trong `tests/editor/*.browser.test.tsx` dùng những phần này cho cộng tác, ảnh, mention, embed và AI. `tests/editor-assets.integration.mjs` chạy file handler R2 với Worker và R2 local.

## Triển khai lên Cloudflare Workers

1. Tạo D1 `lancity-db` trong Cloudflare Dashboard hoặc chạy `pnpm exec cf d1 create --name lancity-db`. Lấy ID của database.
2. Xuất `CLOUDFLARE_D1_DATABASE_ID` trong môi trường chạy lệnh triển khai. Chạy `pnpm db:migrate:remote "$CLOUDFLARE_D1_DATABASE_ID"` để áp dụng migration lên database đó.
3. Đặt `BETTER_AUTH_URL` bằng URL HTTPS của Worker và `BETTER_AUTH_SECRET` bằng giá trị ngẫu nhiên dài ít nhất 32 ký tự. Lưu cả hai dưới dạng **Secret** trong **Variables and Secrets**. Nếu Worker chưa tồn tại, có thể thêm chúng sau lần triển khai đầu tiên, trước khi sử dụng trang xác thực.
4. Chạy `pnpm deploy`. Kiểm tra đăng ký, đăng nhập và đăng xuất trên URL production.

## MCP server của Lancity

Agent bên ngoài có thể kết nối qua Streamable HTTP ở `https://<host-lancity>/api/mcp`. Dùng hostname đã cấu hình trong `BETTER_AUTH_URL`. Tạo API token cho workspace ở **Cài đặt workspace → API Tokens** rồi lưu token trong trình quản lý bí mật của client.

Ví dụ cấu hình cho client dùng `mcpServers` và hỗ trợ header tùy chỉnh:

```json
{
  "mcpServers": {
    "lancity": {
      "type": "http",
      "url": "https://<host-lancity>/api/mcp",
      "headers": { "X-API-Key": "<api-token>" }
    }
  }
}
```

Client cũng có thể gửi `Authorization: Bearer <api-token>`. Endpoint dùng API token nhập trực tiếp. Mỗi token chỉ thao tác trong workspace được cấp, theo quyền hiện tại của chủ token ở từng project.

Agent có thể tìm project và ticket, đọc trạng thái và nhãn, tạo ticket, sửa mô tả Markdown, đổi trạng thái, thêm hoặc gỡ nhãn và đăng bình luận. Với `create_issue` và `add_issue_comment`, dùng một `requestId` mới cho mỗi thao tác và giữ nguyên ID cùng nội dung khi gửi lại sau lỗi mạng. Với `update_issue`, gửi `expectedUpdatedAt` nhận từ `get_issue` để phát hiện ticket đã thay đổi sau lần đọc gần nhất.

Để tạo công việc con, truyền `parentIssueKey` cho `create_issue`. Dùng `update_issue` với `parentIssueKey` để đổi công việc cha, hoặc `null` để bỏ công việc cha. `list_sub_issues` liệt kê các công việc con. Dùng `list_issue_relations`, `add_issue_relation` và `remove_issue_relation` để quản lý quan hệ giữa các ticket; `relationType` được hiểu theo chiều từ `issueKey` đến `relatedIssueKey`.

Áp dụng các migration D1 mới trước khi triển khai Worker để bật cơ chế chống tạo ticket và bình luận trùng khi gửi lại.

## MCP tự thêm

MCP tự thêm dùng URL HTTPS trỏ đến địa chỉ công khai. Các yêu cầu trong một kết nối dùng cùng origin với URL đã lưu. Mỗi lần gọi tool MCP tự thêm đều cần người dùng cho phép.

Đặt `INSTANCE_ENCRYPTION_KEY` để lưu giá trị bí mật. Lancity che header nhập trực tiếp trong giao diện và mã hóa khi lưu. Header trực tiếp của cấu hình cũ được mã hóa khi dùng hoặc lưu lại cấu hình. Khi đổi URL hoặc loại kết nối, điền lại giá trị cần thiết cho đích mới.

## Google OAuth tùy chọn

Đặt cả `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` trong `.dev.vars` để thử local. Trên production, cấu hình cả hai dưới dạng **Secret** trong **Variables and Secrets**. Đăng ký redirect URI chính xác trong Google Cloud Console, chẳng hạn `http://localhost:5173/api/auth/callback/google` cho local và `https://<worker-domain>/api/auth/callback/google` cho production.

Khi thiếu một trong hai giá trị, đăng nhập và liên kết Google sẽ tắt. Người dùng đã có tài khoản mật khẩu cần đăng nhập trước, rồi liên kết tài khoản Google đã xác minh cùng email trong trang **Tài khoản**.

```sh
pnpm lint
pnpm typecheck
pnpm build
```
