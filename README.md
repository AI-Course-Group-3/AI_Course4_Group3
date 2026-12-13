# ROMS – Restaurant Ordering Management System

Ứng dụng web cho nhà hàng: khách quét QR tại bàn để gọi món, bếp / phục vụ / thu ngân / quản lý cùng vận hành đơn hàng. Đặc tả đầy đủ: [`docs/PRD.md`](docs/PRD.md). Quy tắc cho agent: [`CLAUDE.md`](CLAUDE.md).

**Phạm vi hiện tại (M1 – Lab 02):** khung dự án + CRUD đầy đủ cho **MenuItem** (US-01). Các story còn lại sẽ làm ở các lab sau. Bản cài đặt cũ (Spring Boot + React JS) nằm trong [`legacy/`](legacy/), chỉ để tham khảo.

## Bản final (deploy)

Thư mục [`final/`](final/README.md) là toàn bộ ứng dụng ROMS cũ chuyển sang Node.js + Express + Prisma, giữ nguyên giao diện và nghiệp vụ.
Đây là bản dùng để triển khai: hướng dẫn ở [`final/docs/DEPLOY.md`](final/docs/DEPLOY.md), bảng đối chiếu tính năng ở [`final/docs/PORTING.md`](final/docs/PORTING.md).
Các thư mục `client/` và `server/` bên dưới là phần làm theo từng lab.

## Nhóm 3 và vai trò

Vai trò sau Lab 06 (luân phiên theo đề Lab 06). Dương Trong nhận vai trò Tech lead; các vai trò còn lại là **đề xuất luân phiên, cả nhóm cần xác nhận**. Vai trò ban đầu nằm trong `docs/problem-statement.md`.

| Thành viên | MSSV | Vai trò đến Lab 05 | Vai trò từ Lab 06 |
|---|---|---|---|
| Dương Trong | DE200231 | QA/Test lead | Tech lead |
| Nguyễn Nhật Tân | DE200221 | Tech lead | Product/Spec owner |
| Hồ Quốc Thắng | DE200049 | Product/Spec owner | Security & DevOps lead |
| Nguyễn Thị Ngọc Ánh | DE200473 | Security & DevOps lead | Reviewer |
| Trần Hữu Hà | DE201028 | Reviewer | QA/Test lead |

## Công nghệ
React + Vite + TypeScript (`client/`) · Node.js + Express + TypeScript (`server/`) · Prisma + SQLite · zod · npm workspaces.

## Yêu cầu cài đặt
- Node.js 20.12 trở lên (khuyến nghị 22, xem `.nvmrc`) và npm 10+
- Git

## Cài đặt và chạy
Chạy các lệnh sau tại thư mục gốc của repo:

```bash
# 1. Tạo file môi trường (Windows PowerShell: Copy-Item .env.example .env)
cp .env.example .env

# 2. Cài thư viện cho cả client và server
npm install

# 3. Tạo cơ sở dữ liệu SQLite (lần đầu đặt tên migration là init)
npm run db:migrate -- --name init

# 4. Thêm dữ liệu mẫu (danh mục và vài món)
npm run db:seed

# 5. Chạy client và server cùng lúc
npm run dev
```

Mở:
- Giao diện: http://localhost:5173
- API: http://localhost:3000/api/menu-items (kiểm tra nhanh: http://localhost:3000/api/health)

## API MenuItem
| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/api/menu-items` | Danh sách (mới nhất trước) |
| GET | `/api/menu-items/:id` | Chi tiết, 404 nếu không có |
| POST | `/api/menu-items` | Tạo mới, 201 |
| PUT | `/api/menu-items/:id` | Cập nhật |
| DELETE | `/api/menu-items/:id` | Xóa, 204; 404 nếu không có; 409 nếu món đã có trong đơn (dùng "hết món" thay vì xóa) |

Dữ liệu sai trả về HTTP 400 với `{ "error": "..." }`.

## API gọi món theo bàn (US-02)
| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/api/tables/:number` | Thông tin bàn, 404 nếu không có |
| GET | `/api/tables/:number/orders` | Các đợt gọi món (batch) đang mở của bàn, cũ nhất trước |
| POST | `/api/tables/:number/orders` | Gửi một đợt mới `{ "items": [{ "menuItemId": 1, "quantity": 2 }] }`, 201; 400 nếu rỗng, số lượng ngoài 1–50, món không tồn tại hoặc đã hết |

## API bếp (US-03)
| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/api/order-items?status=PENDING,COOKING` | Món của các đợt đang mở, đợt cũ nhất trước, kèm số bàn; bỏ `status` = mọi trạng thái; trạng thái sai → 400 |
| PATCH | `/api/order-items/:id/status` | `{ "status": "COOKING" \| "READY" \| "SERVED" }`; chỉ cho PENDING → COOKING → READY → SERVED, sai thứ tự → 400, không có → 404 |

Màn hình bếp: http://localhost:5173/kitchen (tự làm mới mỗi 5 giây).

Màn hình phục vụ (US-04): http://localhost:5173/waiter, liệt kê món READY kèm số bàn, nút Served chuyển sang SERVED (tự làm mới mỗi 5 giây).

## API thu ngân (US-05)
| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/api/tables?status=OCCUPIED` | Danh sách bàn theo trạng thái (`FREE` / `OCCUPIED`); bỏ `status` = mọi bàn; sai → 400 |
| POST | `/api/bills` | `{ "tableNumber": 5 }` mở hóa đơn của bàn (hoặc trả hóa đơn OPEN đang có, tính lại tổng); 404 bàn không có, 400 bàn chưa gọi gì |
| GET | `/api/bills/:id` | Hóa đơn kèm các dòng món (`lines`), 404 nếu không có |
| POST | `/api/bills/:id/payment` | `{ "paymentMethod": "CASH" \| "CARD" }` → PAID, các đợt gọi món CLOSED, bàn FREE; đã PAID → 400; khách gọi thêm sau khi hóa đơn được mở → 400, mở lại hóa đơn để xem tổng mới |

Màn hình thu ngân (US-05): http://localhost:5173/cashier, chọn bàn đang có khách, xem hóa đơn và tổng, chọn Cash / Card, Confirm payment.

Trang của khách: http://localhost:5173/table/5 (menu + giỏ) và http://localhost:5173/table/5/orders (theo dõi món). Dữ liệu mẫu có bàn 1–10.

```bash
curl http://localhost:3000/api/menu-items
curl -X POST http://localhost:3000/api/menu-items -H "Content-Type: application/json" -d '{"name":"Phở bò","price":60000}'
curl -X POST http://localhost:3000/api/menu-items -H "Content-Type: application/json" -d '{"name":"","price":60000}'   # phải ra 400
curl -i http://localhost:3000/api/menu-items/999999                                                                     # phải ra 404
```

## Các lệnh khác
| Lệnh | Tác dụng |
|---|---|
| `npm run dev -w server` / `npm run dev -w client` | Chạy riêng server / client |
| `npm run lint` | Kiểm tra mã bằng ESLint |
| `npm run build` | Build server và client |
| `cd server && npx prisma studio` | Xem dữ liệu trong DB |

Lệnh test: xem `CLAUDE.md` (`npm test`, `npm run test:e2e`).

## Automation cho Claude Code (Lab 05)
`/test-and-fix`, subagent `code-reviewer`, Playwright MCP: xem [`docs/automations.md`](docs/automations.md).

## Xử lý sự cố
- **Cổng đã bị chiếm (EADDRINUSE):** tắt tiến trình đang dùng cổng 3000/5173, hoặc đổi `PORT` trong `.env`. Windows: `netstat -ano | findstr :3000` rồi `taskkill /PID <pid> /F`.
- **`Cannot find module @prisma/client`:** chạy `cd server && npx prisma generate`.
- **Lỗi Prisma sau khi sửa schema:** `npm run db:migrate -- --name <tên-thay-đổi>`.
- **Không bao giờ commit file `.env`** (đã nằm trong `.gitignore`); chỉ sửa `.env.example`.
