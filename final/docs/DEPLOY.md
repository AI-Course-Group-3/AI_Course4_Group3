# Triển khai ROMS final lên máy chủ thật

Cách làm giống dự án cũ (VPS Ubuntu + Docker Compose + tên miền trỏ về IP, xem `docs/legacy/HUONG_DAN_VAN_HANH_SERVER_VA_DATABASE.md`),
nhưng gọn hơn: **1 container** chạy API, WebSocket và giao diện; dữ liệu SQLite nằm trong volume `roms-data`.
Không có mật khẩu, IP hay token nào trong repo: mọi giá trị thật nằm trong `.env` trên máy chủ và trong GitHub Secrets.

| Thành phần | Bản cũ | Bản final |
|---|---|---|
| Container | `roms-database` (SQL Server) + `roms-backend` (Spring) + `roms-frontend` (nginx) | `roms-final` (Node 22) |
| Cổng công khai | 80 (nginx) | `HTTP_PORT` trong `.env` (đặt 80) |
| Dữ liệu | volume `roms-mssql-data` | volume `roms-data` (`/data/roms.db`, `/data/uploads`) |
| Kiểm tra sống | `/actuator/health` | `/actuator/health` (giống) |
| Cập nhật | SSH → `git pull` → `docker compose up -d --build` | giống, hoặc bấm workflow **Deploy ROMS final** |

## 1. Chuẩn bị máy chủ (làm 1 lần)

Máy chủ Ubuntu 22.04+ có Docker Engine và plugin Compose (`docker compose version`).

```bash
# Tạo user triển khai riêng, không dùng root
sudo adduser --disabled-password deploy && sudo usermod -aG docker deploy
sudo -iu deploy

# Lấy mã nguồn (repo private: dùng deploy key chỉ-đọc của GitHub, không dán token vào URL)
git clone git@github.com:AI-Course-Group-3/AI_Course4_Group3.git roms
cd roms/final
cp .env.example .env
nano .env
```

Các biến cần sửa trong `.env` trên máy chủ:

| Biến | Giá trị |
|---|---|
| `NODE_ENV` | `production` |
| `JWT_SECRET` | chuỗi ngẫu nhiên mới (`openssl rand -hex 32`), **không dùng lại khóa của bản cũ** |
| `APP_FRONTEND_URL` | địa chỉ công khai, ví dụ `http://<ten-mien-cua-nhom>` (dùng cho link QR ở bàn và trang trả về của PayOS) |
| `HTTP_PORT` | `80` |
| `SEED_DEMO_HISTORY` | `true` khi demo/bảo vệ, `false` khi chạy thật |
| `PAYOS_*`, `GEMINI_*`, `MAIL_*` | khóa **mới** (khóa cũ đã lộ trong `legacy/`, phải thu hồi). Để trống = chế độ demo |
| `MASTER_RECOVERY_KEY` | nên đặt nếu chưa cấu hình SMTP: production không in OTP ra log |

## 2. Khởi chạy

```bash
docker compose up -d --build
docker compose ps                     # roms-final phải "healthy" sau khoảng 30 giây
curl -s http://localhost/actuator/health
```

Lần đầu container tự `migrate deploy`, nạp seed (4 tài khoản demo, PIN `123456`) và dữ liệu demo nếu `SEED_DEMO_HISTORY=true`.
**Đổi PIN các tài khoản demo** trong trang Nhân sự trước khi cho người ngoài dùng.

Tên miền: trỏ bản ghi A (hoặc DuckDNS như bản cũ) về IP máy chủ. Muốn HTTPS thì đặt Caddy hoặc nginx + certbot phía trước,
chuyển tiếp tới cổng `HTTP_PORT`, và nhớ chuyển tiếp cả WebSocket `/ws-roms-native`.

## 3. Cập nhật phiên bản mới

Cách 1, bằng tay (như bản cũ):

```bash
cd ~/roms && git pull --ff-only origin main
cd final && docker compose up -d --build
```

Cách 2, bấm nút: GitHub → Actions → **Deploy ROMS final** → Run workflow. Workflow chỉ chạy khi bấm, cần các secret:
`DEPLOY_HOST`, `DEPLOY_USER` (`deploy`), `DEPLOY_SSH_KEY` (khóa riêng của user `deploy`), `DEPLOY_KNOWN_HOSTS`
(`ssh-keyscan <host>`), `DEPLOY_PATH` (`/home/deploy/roms`). Nên tạo environment `production` có người duyệt.

`docker compose down` **không** mất dữ liệu; `docker compose down -v` mới xóa volume.

## 4. Vận hành hằng ngày

```bash
docker compose logs -f roms --tail 100                      # log (mỗi lỗi có TraceID)
docker compose restart roms                                  # khởi động lại
docker compose exec roms date                                # kiểm tra múi giờ (Asia/Ho_Chi_Minh)
docker compose exec -w /app/server roms npx tsx prisma/demo-reset.ts 30   # làm sạch + nạp lại dữ liệu demo trước buổi bảo vệ
```

Sao lưu và khôi phục CSDL (SQLite là 1 file):

```bash
docker compose exec roms sh -c 'cp /data/roms.db /data/backup-$(date +%F).db'
docker cp roms-final:/data/roms.db ./roms-$(date +%F).db     # tải bản sao về máy chủ
```

Xem dữ liệu bằng giao diện (thay cho SSMS qua SSH tunnel của bản cũ):

```bash
docker compose exec -w /app/server -e DATABASE_URL=file:/data/roms.db roms npx prisma studio --port 5555 --browser none
# trên máy cá nhân: ssh -L 5555:localhost:5555 deploy@<may-chu>  rồi mở http://localhost:5555
```
(Muốn mở Prisma Studio thì thêm `ports: ["127.0.0.1:5555:5555"]` cho service, chỉ mở trong nội bộ máy chủ.)

## 5. Danh sách kiểm tra sau khi deploy

- [ ] `/actuator/health` trả `UP`, `totalTables` đúng số bàn
- [ ] Đăng nhập 4 vai trò, đổi PIN mặc định
- [ ] Quét QR một bàn bằng điện thoại → gọi món → bếp nhận realtime → phục vụ → thu ngân thanh toán
- [ ] `/swagger-ui.html` mở được; `/actuator/metrics` trả 401 khi chưa đăng nhập
- [ ] Đã thu hồi mọi khóa cũ trong `legacy/` (PayOS, Gemini, Gmail, mật khẩu VPS)
