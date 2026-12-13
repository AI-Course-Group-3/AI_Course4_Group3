# ROMS – bản final (preview)

ROMS (Restaurant Ordering Management System): khách gọi món tại bàn bằng mã QR; bếp, phục vụ, thu ngân và quản lý vận hành luồng đơn theo thời gian thực.

Đây là **bản final chạy trên stack mới của môn học**, giữ nguyên giao diện và nghiệp vụ của bản cũ (`legacy/`), chỉ đổi stack:

| | Bản cũ (`legacy/`) | Bản final (`final/`) |
|---|---|---|
| Frontend | React + JavaScript (Vite) | React 18 + **TypeScript** (Vite) |
| Backend | Spring Boot (Java 21) | **Node.js 22 + Express 4 + TypeScript (strict)** |
| Database | MySQL + JPA | **Prisma ORM + SQLite** |
| Validation | Bean Validation | **zod** |
| Realtime | Spring STOMP simple broker | Broker STOMP 1.2 tối giản trên `ws` (cùng endpoint `/ws-roms-native`) |
| Test | JUnit | **vitest + supertest** |

Thư mục này tách riêng, **không đụng tới** repo Lab 03 (`client/`, `server/` ở thư mục gốc) để các lab sau làm tiếp bình thường.

## Chạy thử (lần đầu)

Yêu cầu: Node.js ≥ 20.12 (khuyên dùng 22).

```bash
cd final
npm install              # tự chạy prisma generate
cp .env.example .env     # Windows cmd/PowerShell: copy .env.example .env
# Mở .env, điền JWT_SECRET (ít nhất 16 ký tự). Tạo nhanh:
#   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm run db:deploy        # tạo server/prisma/dev.db từ migration
npm run db:seed          # dữ liệu mẫu: 15 món, 12 bàn, 3 khu vực, 4 nhân viên
npm run dev              # server http://localhost:3000 + client http://localhost:5173
```

`npm run dev` tự `prisma generate` và áp migration trước khi chạy server. Nếu `.env` thiếu hoặc sai, server in rõ biến nào sai rồi dừng cả lệnh
(không còn cảnh client báo `ECONNREFUSED` liên tục). Nếu đổi `PORT` trong `.env`, proxy của Vite tự đi theo.

Mở http://localhost:5173.

### Tài khoản demo (PIN `123456`)

| Vai trò | Mã NV | Trang sau khi đăng nhập |
|---|---|---|
| Quản lý | `MGR-001` | `/admin/reports`, `/admin/tables`, `/admin/menu`, `/admin/staff` |
| Phục vụ | `EMP-001` | `/waiter/floor-plan` |
| Bếp | `KDS-001` | `/kitchen/kds` |
| Thu ngân | `CSH-001` | `/pos/checkout` |

Giống bản cũ: nhân viên (trừ Quản lý) **chỉ đăng nhập được trong ca** (Ca Sáng 06:00–14:00, Ca Tối 14:00–22:00, giờ Việt Nam, cho phép sớm 15 phút). Seed đã xếp cả 2 ca cho 7 ngày tới. Ngoài giờ đó, dùng `MGR-001`.

### Thử luồng khách gọi món

1. Đăng nhập `EMP-001` → mở một bàn (Mở bàn).
2. Đăng nhập `MGR-001` → Sơ Đồ Bàn → tải/xem mã QR của bàn đó, hoặc mở link QR trực tiếp: `http://localhost:5173/dining/welcome?table=<id>&token=<qrToken>`.
3. Khách gọi món → bếp (`KDS-001`) nhận đơn realtime → phục vụ bưng món → thu ngân (`CSH-001`) thanh toán.

## Chế độ demo (không cần khóa thật)

| Tính năng | Khi để trống trong `.env` |
|---|---|
| PayOS (`PAYOS_*`) | Server tự tạo mã VietQR chuẩn EMV; thu ngân/quản lý bấm xác nhận qua `POST /api/payment/payos/demo-confirm/:orderCode` |
| Gemini (`GEMINI_API_KEY`) | Chatbot trả lời bằng bộ luật dựng sẵn (giống fallback của bản cũ) |
| SMTP (`MAIL_*`) | Mã OTP đặt lại PIN Quản lý được in ra log server |

## Lệnh

```bash
npm run dev          # server + client
npm run build        # build server (tsc) + client (vite)
npm start            # chạy bản build: server phục vụ luôn client tại http://localhost:3000
npm test             # vitest + supertest (dùng DB riêng server/prisma/test.db)
npm run typecheck    # tsc cho server và client
npm run lint         # ESLint
npm run db:migrate -- --name <ten>   # thêm migration khi đổi schema
npm run db:demo-reset                # làm sạch đơn/hóa đơn/đặt bàn, nạp 30 ngày dữ liệu demo cho báo cáo
npm run db:demo-reset -- 7           # ... hoặc số ngày tùy chọn
```

## Công cụ vận hành (giống bản Spring cũ)

| Địa chỉ | Nội dung |
|---|---|
| `GET /actuator/health` | Tình trạng hệ thống + số bàn, bàn có khách, phiên đang ăn, món đang nấu (công khai) |
| `GET /actuator/info` | Tên, phiên bản ứng dụng (công khai) |
| `GET /actuator/metrics` | Uptime, bộ nhớ (chỉ Quản lý) |
| `/swagger-ui.html` | Danh sách toàn bộ API kèm vai trò được gọi (sinh tự động từ router) |
| `GET /v3/api-docs` | Tài liệu OpenAPI 3 dạng JSON |

Khi chạy `npm run dev`, mở các địa chỉ trên ở cổng 3000 (server), ví dụ http://localhost:3000/swagger-ui.html.

## Chạy bằng Docker

```bash
cp .env.example .env        # điền JWT_SECRET
docker compose up -d --build   # hoặc bấm đúp ops/run-docker.bat trên Windows
# Web + API: http://localhost:3000  ·  dừng: docker compose down (hoặc ops/stop-docker.bat)
```

Một container chạy cả API, WebSocket và giao diện đã build. Lần đầu khởi động sẽ tự `migrate deploy`, nạp seed và 30 ngày dữ liệu demo
(tắt bằng `SEED_DEMO_HISTORY=false`). Dữ liệu SQLite và ảnh upload nằm trong volume `roms-data`.
Lưu ý: container chạy `NODE_ENV=production`, nên quên PIN bằng OTP cần cấu hình SMTP thật (hoặc dùng `MASTER_RECOVERY_KEY`).

## Cấu trúc

```
final/
├─ client/                 React + TS (giao diện bản cũ, chuyển sang TypeScript)
│  └─ src/{pages,components,api,context,routes,utils}
├─ server/
│  ├─ prisma/              schema.prisma, migrations/, seed.ts, demo-history.ts, demo-reset.ts
│  ├─ src/
│  │  ├─ routes/           một router cho mỗi nhóm API (Express chỉ ở đây)
│  │  ├─ services/         nghiệp vụ + Prisma (không dùng đối tượng Express)
│  │  ├─ schemas/          zod
│  │  ├─ middleware/       auth (JWT), error handler, rate limit, trace id
│  │  ├─ realtime/         broker STOMP + các sự kiện realtime
│  │  └─ lib/              env, prisma, thời gian VN, JSON, lỗi
│  └─ tests/               vitest + supertest
├─ ops/                    run-docker.bat, stop-docker.bat, docker-entrypoint.sh
├─ Dockerfile, docker-compose.yml
└─ docs/PORTING.md         những gì khác bản cũ, các chỗ phải đoán, bảng đối chiếu tính năng
```

Xem [docs/PORTING.md](docs/PORTING.md) cho danh sách khác biệt và việc nên làm tiếp.
