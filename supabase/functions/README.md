# Máy chủ trung gian (Supabase Edge Functions)

## `vst-ticks` — lịch sử khớp lệnh trong ngày

Trình duyệt không gọi thẳng được API khớp lệnh của Vietcap/TCBS (bị chặn CORS). Hàm này chạy trên Supabase, gọi hộ và trả
danh sách **từng lệnh khớp từ 9:00** (giờ tới giây, giá, KL, mua/bán chủ động) cho thẻ Dòng tiền và Sổ lệnh.

- Chỉ người dùng **đã đăng nhập và đang `active`** gọi được (hàm tự kiểm bằng token đăng nhập + bảng `profiles`).
- Chỉ trang web của bạn gọi được (CORS theo `ALLOWED_ORIGINS`, mặc định `https://vietpro1800.github.io` và localhost:8765).
- Không cần và **không được** đặt khóa `secret` / `service_role` nào.
- Chưa triển khai thì web tự lùi về ước tính từ nến 1 phút (không lỗi).

### Cách 1 — triển khai trên trang Supabase (không cần cài gì)

1. Mở <https://supabase.com/dashboard> → chọn dự án của web → menu trái **Edge Functions**.
2. Bấm **Deploy a new function** → **Via Editor**.
3. Đặt tên hàm đúng là `vst-ticks`.
4. Xóa code mẫu, dán toàn bộ nội dung file `supabase/functions/vst-ticks/index.ts` → **Deploy function**.
5. Mở hàm vừa tạo → **Details** (hoặc Settings) → **tắt** "Enforce JWT verification" / "Verify JWT" → Save.
   (Hàm tự kiểm đăng nhập bên trong; để bật thì cổng Supabase có thể từ chối token kiểu khóa mới.)
6. Nếu web chạy ở tên miền khác `https://vietpro1800.github.io`: Edge Functions → **Secrets** → thêm
   `ALLOWED_ORIGINS` = `https://ten-mien-cua-ban` (nhiều tên miền cách nhau dấu phẩy). Đây không phải thông tin bí mật.

### Cách 2 — dòng lệnh (cần Node.js)

```bash
npx supabase login
npx supabase functions deploy vst-ticks --project-ref vrotlzkbcedsodbvhbqn --no-verify-jwt
```

### Kiểm tra

Trong giờ giao dịch, mở Tổng quan → nhập một mã (vd. HPG). Dòng chữ nhỏ dưới thanh Mua/Bán chủ động phải là
**"từ đầu phiên · N lệnh khớp"**. Nếu vẫn là "ước tính từ nến 1 phút": Edge Functions → `vst-ticks` → **Logs** xem lỗi
(ví dụ `vietcap: 403` = nguồn chặn máy chủ) rồi báo lại.

Gói miễn phí của Supabase có hạn mức lượt gọi Edge Functions hằng tháng (xem trang giá của Supabase); web cá nhân dùng chỉ vài nghìn lượt/tháng.

## `vst-macro` — số liệu cho trang Vĩ mô

Trang Vĩ mô cần lịch kinh tế, lãi suất, CPI, GDP, tỷ giá và tin RSS từ các nguồn không cho trình duyệt đọc thẳng (CORS) hoặc
giới hạn số lần gọi. Hàm này gọi hộ **chỉ các nguồn công khai miễn phí đã khai báo cứng trong code** (lịch Forex Factory, FRED,
BIS, IMF, World Bank, ECB qua Frankfurter, tỷ giá Vietcombank, RSS của các báo trong danh sách) và giữ bộ nhớ đệm để không gọi nguồn quá nhiều.

- Đăng nhập + `active`, CORS, không khóa bí mật: giống `vst-ticks`. Mặc định cho phép `https://vietpro1800.github.io`,
  `https://vntradepro.github.io`, `https://tradingnew.github.io` và localhost:8765; thêm tên miền khác bằng `ALLOWED_ORIGINS`.
- Triển khai giống `vst-ticks` (tên hàm `vst-macro`, dán `supabase/functions/vst-macro/index.ts`, tắt Verify JWT), hoặc:

```bash
npx supabase functions deploy vst-macro --project-ref vrotlzkbcedsodbvhbqn --no-verify-jwt
```

- Kiểm tra: mở `https://vrotlzkbcedsodbvhbqn.supabase.co/functions/v1/vst-macro?health=1` (không cần đăng nhập) → mỗi nguồn có `ok: true`.
  Lịch Forex Factory đôi khi trả `429` khi bị gọi dồn; hàm và trang đều giữ bản cũ nên vẫn hiện được.
- Chưa triển khai hoặc lỗi: trang tự gọi thẳng nguồn cho phép CORS (IMF, World Bank, Frankfurter) hoặc qua proxy công khai.
