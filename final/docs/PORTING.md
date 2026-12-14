# Ghi chú chuyển stack (legacy → final)

Mục tiêu: giữ nguyên giao diện và nghiệp vụ của bản cũ, chỉ đổi stack sang stack của môn học. File này ghi lại **mọi chỗ khác bản cũ** và **các chỗ phải đoán**, để nhóm review.

## 1. Giữ nguyên

- Toàn bộ trang và component React của bản cũ (chuyển `.jsx` → `.tsx`, TypeScript không strict ở client để không phải viết lại UI).
- Đường dẫn API, phương thức HTTP và khung phản hồi `{ success, message, data, timestamp }` giống Spring, nên client cũ chạy không cần sửa logic.
- Lỗi trả về `{ success: false, message, error, traceId }`: vừa giữ `message` như bản cũ, vừa có `error` theo quy ước của môn (`{ "error": "<message>" }`).
- Các topic realtime (`/topic/tables`, `/topic/kitchen`, `/topic/dining/{tableId}`, `/topic/staff`, ...) và endpoint `/ws-roms-native`.
- Quy tắc ca làm (Sáng 06:00–14:00, Tối 14:00–22:00, đăng nhập sớm 15 phút), khóa tài khoản sau 5 lần sai PIN, giới hạn OTP 3 lần / 10 phút.
- Giờ hiển thị theo Asia/Ho_Chi_Minh; DB lưu UTC.
- Thuế và giảm giá **không được áp dụng** khi thanh toán (luôn 0), đúng như service cũ (client vẫn gửi các trường này; server nhận nhưng bỏ qua).
- Thanh toán tiền mặt làm tròn tới 1.000đ như bản cũ.
- Xuất Excel vẫn là HTML lưu đuôi `.xls` (Excel mở được), có BOM UTF-8.

## 2. Khác bản cũ (có chủ ý)

| # | Thay đổi | Lý do |
|---|---|---|
| 1 | MySQL → SQLite (Prisma). Tiền là số nguyên VND thay cho `DECIMAL(12,2)` | Stack môn học; bản cũ cũng chỉ lưu tiền chẵn đồng. PostgreSQL để Session 9 |
| 2 | Không có token/khóa nào trong code. Mọi khóa (JWT, PayOS, SMTP) đọc từ `.env`; có `.env.example` | Bản cũ để lộ khóa thật trong `application.properties` (cả khóa Gemini) — **cần thu hồi các khóa đó** |
| 3 | PayOS / SMTP có **chế độ demo** khi để trống khóa | Chạy thử được mà không cần tài khoản thật |
| 4 | **Bỏ chatbox AI (Gemini) của khách**: nút ✨, `CustomerAiChatModal`, `POST /api/customer/ai/chat`, biến `GEMINI_*` | Nhóm quyết định không dùng (2026-12-14) |
| 5 | Request chưa đăng nhập trả **401** (Spring trả 403) | Đúng ngữ nghĩa HTTP; client vẫn xử lý như cũ |
| 6 | Bỏ việc `GET /api/waiter/menu` tự seed thực đơn khi trống | Đã có `npm run db:seed` |
| 7 | Sửa 2 lỗi client cũ: `setVoidManagerPin` → `setManagerPin`, `isSubmittingForgot` → `forgotLoading` | Biến không tồn tại, làm vỡ hộp thoại khi bấm |
| 8 | Seed: thêm mã SKU, giá vốn (≈40% giá bán) và station cho món; đồ uống đóng chai giao cho `WAITER` | Schema yêu cầu các trường này |
| 9 | Client giữ `react-router-dom` và `axios` như bản cũ, khác quy ước Lab ("plain fetch, no router") | Để giữ y nguyên UI; muốn theo quy ước lab thì phải viết lại toàn bộ client |
| 10 | React 19 → 18, react-router 7 → 6 | Stack môn học chốt React 18; UI và hành vi không đổi |
| 11 | Không có endpoint SockJS `/ws-roms`, chỉ có `/ws-roms-native` | Client cũ chỉ dùng `/ws-roms-native`; SockJS chỉ là dự phòng cho trình duyệt rất cũ |
| 12 | Không có bộ nhớ đệm `@Cacheable` cho thực đơn | Chỉ ảnh hưởng tốc độ, không đổi kết quả; SQLite đọc cục bộ đủ nhanh |
| 13 | `/actuator/metrics` chỉ cho Quản lý (bản cũ mở công khai cả `/actuator/**`) | Quy tắc bảo mật Lab 07: không lộ thông tin tiến trình ra ngoài |
| 14 | Swagger UI thay bằng trang danh sách API tự viết (`/swagger-ui.html`) + `/v3/api-docs` sinh từ router | Không thêm thư viện; tài liệu không bao giờ lệch khỏi code |
| 15 | Docker: 1 container (API + WebSocket + client) + SQLite trong volume, thay cho SQL Server + backend + nginx | Đúng stack mới; PostgreSQL để Session 9 |
| 16 | `ops/reset_database_for_demo.py` (SSH lên VPS, chạy SQL) → `npm run db:demo-reset` chạy cục bộ | Không giữ mật khẩu VPS trong code; dữ liệu demo sinh tự động, tên/email/SĐT khách là giả |
| 17 | Sửa 2 lỗi hiển thị có sẵn từ bản cũ ở trang Báo cáo: thẻ "theo ca" (hiện `NaNđ`, trống số bill) và "Sổ hóa đơn" (trống mã HĐ, số bàn) do client và API đặt tên trường khác nhau; sổ hóa đơn giờ xếp mới nhất trước | API giữ nguyên tên trường cũ, client thêm tên trường nó cần (`withPageFieldNames`) |
| 18 | Email đặt bàn: nội dung khách nhập (tên, ghi chú, lý do) được escape HTML; hotline lấy từ hồ sơ nhà hàng thay vì viết cứng | Tránh chèn HTML vào email; không viết cứng thông tin liên hệ thật |

## 3. Chỗ phải đoán (cần nhóm xác nhận)

- Yêu cầu của các lab sau Lab 03 (Session 4 test, Session 7 bảo mật, Session 9 PostgreSQL...) chưa có hướng dẫn. Bản này **đoán**: test bằng vitest + supertest, cấu hình qua env, ESLint. Khi có hướng dẫn lab thì chỉnh theo.
- Mã bàn mẫu (`T1-01`…, `VIP-01`), tên khu vực, hồ sơ nhà hàng trong seed là dữ liệu giả.
- Email của tài khoản Quản lý demo là `manager@example.com` (giả) — đặt lại PIN qua OTP sẽ in mã ra log khi chưa cấu hình SMTP.

## 4. Gợi ý làm tiếp (chưa làm)

- Bỏ danh sách "món bán chạy" mẫu cứng trong báo cáo khi chưa có dữ liệu bán (bản cũ có, bản này giữ để giống).
- Áp dụng thuế/giảm giá thật nếu PRD yêu cầu.
- Bật TypeScript strict cho client sau khi ổn định.
- Thêm test cho đặt bàn, chuyển/gộp bàn, chốt ca.
- Rà tiếp các trang khác xem client và API có lệch tên trường như trang Báo cáo không (lỗi có sẵn từ bản cũ, chỉ lộ ra khi có dữ liệu).

## 5. Đối chiếu tính năng với bản cũ (kiểm tra 13/12/2026)

Cách kiểm tra: so bằng script, không chỉ đọc lướt.
- Endpoint: trích toàn bộ `@Get/Post/Put/Patch/DeleteMapping` của 17 controller cũ (119 mapping) và so với router Express.
- Phân quyền: so `@PreAuthorize`/`SecurityConfig` của từng endpoint với `requireRoles` (xem cột vai trò ở `/swagger-ui.html`).
- Nghiệp vụ: mọi thông báo lỗi `AppException`, kiểu sự kiện realtime `.type(...)` và thông báo kiểm tra DTO (`@NotNull`, `@Size`, ...) của bản cũ phải có trong server mới.
- Dữ liệu: mọi trường của 14 entity phải có trong `schema.prisma`.
- Giao diện: so từng file trang/component/api/context/utils (`.jsx` → `.tsx`) theo số dòng.

| Nhóm tính năng | Bản cũ | Bản final | Trạng thái |
|---|---|---|---|
| 119 endpoint REST (auth, menu, bàn, khu vực, nhân sự & ca, đặt bàn, thông báo, báo cáo, bếp, phục vụ, thu ngân, PayOS, khách, AI chat, hồ sơ nhà hàng) | `controller/*.java` | `server/src/routes/*.ts` | Đủ (thêm `demo-confirm` cho PayOS demo), trừ AI chat đã bỏ có chủ ý (#4) |
| Phân quyền theo vai trò từng endpoint | `@PreAuthorize`, `SecurityConfig` | `requireRoles` | Đủ, khớp từng endpoint |
| Quy tắc nghiệp vụ & thông báo lỗi | `serviceImpl/*.java` | `services/*.ts` | Đủ (chỉ thiếu vài câu kiểm tra `request == null`, zod đã chặn trước) |
| Ràng buộc DTO | `dto/request/*.java` | `schemas/*.ts` (zod) | Đủ |
| 14 entity, mọi trường | `entity/*.java` | `schema.prisma` | Đủ |
| Realtime STOMP: 8 topic, chặn client SEND | `WebSocketConfig`, `RealtimeServiceImpl` | `realtime/*` | Đủ (không có SockJS, xem #11) |
| Job tự chuyển nhân viên mất heartbeat > 90s sang offline | `@Scheduled cleanupInactiveStaffShifts` | `auth-service.ts` (setInterval) | Đủ |
| Giới hạn tần suất OTP / đăng nhập, Trace ID | `RateLimitingFilter`, `TraceIdFilter` | `middleware/rate-limit.ts`, `trace-id.ts` | Đủ |
| Email OTP + 3 email đặt bàn | `EmailServiceImpl` | `email-service.ts` | **Trước: thiếu một phần** (không có bảng món đặt trước, SĐT, khu vực, ghi chú). **Đã bổ sung** |
| Actuator health có chỉ số vận hành nhà hàng, info, metrics | `RestaurantOperationalHealthIndicator`, actuator | `routes/actuator.ts` | **Trước: thiếu** (chỉ có `/api/health` trả UP). **Đã bổ sung** |
| Tài liệu API Swagger/OpenAPI | springdoc | `lib/api-docs.ts` | **Trước: thiếu. Đã bổ sung** (xem #14) |
| Dữ liệu demo lịch sử cho báo cáo (≈130 hóa đơn, 17 đặt bàn) + script reset demo | `SEED_ROMS_DATABASE_14112026.sql`, `ops/reset_database_for_demo.py` | `prisma/demo-history.ts`, `npm run db:demo-reset` | **Trước: thiếu** (báo cáo trống). **Đã bổ sung** |
| Triển khai Docker + script bật/tắt | `ops/docker-compose.yml`, `run-docker.bat`, `stop-docker.bat`, Dockerfile, nginx | `Dockerfile`, `docker-compose.yml`, `ops/*` | **Trước: thiếu. Đã bổ sung** (xem #15) |
| Toàn bộ giao diện: 62 file trong src (trang, layout, component, api, context, utils, CSS, ảnh) | `frontend-js/src` | `client/src` | Đủ, giống từng dòng (chỉ thêm kiểu TypeScript) |
| Trang Báo cáo: thẻ theo ca và sổ hóa đơn hiển thị đúng | lỗi sẵn ở bản cũ | `ReportsAnalyticsPage.tsx` | **Đã sửa** (xem #17) |
| Cache thực đơn | `@Cacheable` | — | Bỏ có chủ ý (#12) |

Kiểm chứng: `server/tests/legacy-parity.test.ts` (8 test cho actuator, API docs, email, dữ liệu demo + báo cáo). Docker: đã chạy thử entrypoint trong image `node:22-bookworm` (migrate, seed, nạp lịch sử, phục vụ web, health, docs); bước `npm ci` trong `docker build` chưa chạy được trong môi trường kiểm tra vì proxy mạng, cần build thử trên máy thật.
