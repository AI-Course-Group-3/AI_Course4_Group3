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
| 2 | Không có token/khóa nào trong code. Mọi khóa (JWT, PayOS, Gemini, SMTP) đọc từ `.env`; có `.env.example` | Bản cũ để lộ khóa thật trong `application.properties` — **cần thu hồi các khóa đó** |
| 3 | PayOS / Gemini / SMTP có **chế độ demo** khi để trống khóa | Chạy thử được mà không cần tài khoản thật |
| 4 | Khóa Gemini gửi qua header `x-goog-api-key`, không nằm trên URL | Tránh lộ khóa trong log |
| 5 | Request chưa đăng nhập trả **401** (Spring trả 403) | Đúng ngữ nghĩa HTTP; client vẫn xử lý như cũ |
| 6 | Bỏ việc `GET /api/waiter/menu` tự seed thực đơn khi trống | Đã có `npm run db:seed` |
| 7 | Sửa 2 lỗi client cũ: `setVoidManagerPin` → `setManagerPin`, `isSubmittingForgot` → `forgotLoading` | Biến không tồn tại, làm vỡ hộp thoại khi bấm |
| 8 | Seed: thêm mã SKU, giá vốn (≈40% giá bán) và station cho món; đồ uống đóng chai giao cho `WAITER` | Schema yêu cầu các trường này |
| 9 | Client giữ `react-router-dom` và `axios` như bản cũ, khác quy ước Lab ("plain fetch, no router") | Để giữ y nguyên UI; muốn theo quy ước lab thì phải viết lại toàn bộ client |

## 3. Chỗ phải đoán (cần nhóm xác nhận)

- Yêu cầu của các lab sau Lab 03 (Session 4 test, Session 7 bảo mật, Session 9 PostgreSQL...) chưa có hướng dẫn. Bản này **đoán**: test bằng vitest + supertest, cấu hình qua env, ESLint. Khi có hướng dẫn lab thì chỉnh theo.
- Mã bàn mẫu (`T1-01`…, `VIP-01`), tên khu vực, hồ sơ nhà hàng trong seed là dữ liệu giả.
- Email của tài khoản Quản lý demo là `manager@example.com` (giả) — đặt lại PIN qua OTP sẽ in mã ra log khi chưa cấu hình SMTP.

## 4. Gợi ý làm tiếp (chưa làm)

- Bỏ danh sách "món bán chạy" mẫu cứng trong báo cáo khi chưa có dữ liệu bán (bản cũ có, bản này giữ để giống).
- Áp dụng thuế/giảm giá thật nếu PRD yêu cầu.
- Bật TypeScript strict cho client sau khi ổn định.
- Thêm test cho đặt bàn, chuyển/gộp bàn, chốt ca.
