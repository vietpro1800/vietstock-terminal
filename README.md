# ThảoChi Stock

Web dashboard chứng khoán Việt Nam: biểu đồ nến kèm chỉ báo kỹ thuật và bảng giá 20 mã lớn.
Web tĩnh (HTML/CSS/JS thuần), chạy trực tiếp trên GitHub Pages, không cần build.

## Tính năng

- Ô nhập mã chứng khoán (gợi ý sẵn 20 mã lớn). Bấm vào một dòng trong bảng giá để xem mã đó.
- Biểu đồ nến (TradingView Lightweight Charts) với 4 khung: **15 phút, 1 giờ, Ngày, Tuần**.
- Chỉ báo bật/tắt được: **MA20, MA50, MA200, Bollinger (20, 2), RSI (14), MACD (12, 26, 9)**.
- Bảng giá 20 mã vốn hóa lớn: giá, thay đổi, %, khối lượng.
- Dashboard theo kiểu **FireAnt**: tab các mã vừa xem, thanh công cụ vẽ dọc (xu hướng, tia, đường thẳng, ngang, mốc giá, dọc,
  kênh song song, kênh giá, Fibonacci), biểu đồ nền trắng với MA20/50/200, Bollinger, **volume profile**, khối lượng, RSI, MACD,
  nhãn giá trị trên trục, nút **5 năm / 1 năm / 6 tháng / 3 tháng / 1 tháng / 5 ngày / 1 ngày**; cột phải có sổ lệnh + khớp lệnh
  realtime, KL mua/bán chủ động, thảo luận theo mã và bảng giá nhỏ.
- Trang **Bảng giá** (`priceboard.html`) kiểu bảng giá SSI: biểu đồ chỉ số trong ngày (VN-Index, VN30, HNX-Index, HNX30, UPCoM),
  bảng Trần/Sàn/TC, 3 bước giá mua/bán, khớp lệnh, tổng KL, cao/thấp cập nhật realtime, nháy ô khi giá đổi.
  Nhóm: Danh mục của tôi (ghim ☆), VN30, HNX30 và các ngành; chế độ Rút gọn/Đầy đủ.
- Tự làm mới mỗi **30 giây**, tạm dừng khi tab bị ẩn.
- Giao diện nền tối, tối ưu cho điện thoại. Mã, khung thời gian và chỉ báo đã chọn được nhớ trên trình duyệt.
- **Đăng nhập bằng Supabase Auth** (email + mật khẩu, quên mật khẩu). Người đăng ký mới phải được
  **admin duyệt tay** mới vào được dashboard. Trang **Quản trị** để duyệt, khóa, mở khóa, đổi quyền.

Giá hiển thị theo **nghìn đồng**. Thời gian theo giờ Việt Nam.

## Bật GitHub Pages

1. Đẩy code lên GitHub (nhánh `main`).
2. Vào kho trên GitHub → **Settings** → **Pages** (menu bên trái).
3. Ở mục **Build and deployment**:
   - **Source**: chọn **Deploy from a branch**.
   - **Branch**: chọn `main`, thư mục `/ (root)`, bấm **Save**.
4. Đợi 1–2 phút, tải lại trang Settings → Pages sẽ thấy dòng
   *"Your site is live at `https://<tên-tài-khoản>.github.io/vietstock-terminal/`"*.
5. Mở đường dẫn đó trên máy tính hoặc điện thoại. Trên điện thoại có thể chọn
   **Thêm vào Màn hình chính** để mở nhanh như ứng dụng.

Ghi chú:
- File `.nojekyll` ở thư mục gốc để GitHub Pages phục vụ file nguyên trạng, không xử lý bằng Jekyll.
- Kho **riêng tư (private)** chỉ bật được Pages với gói GitHub trả phí; kho công khai thì miễn phí.
- Mỗi lần đẩy code mới lên `main`, trang tự cập nhật sau khoảng 1 phút
  (có thể cần tải lại mạnh: Ctrl+F5, hoặc xóa bộ nhớ đệm trên điện thoại).

## Cài đặt đăng nhập (Supabase) — làm một lần

Web dùng Supabase project `https://vrotlzkbcedsodbvhbqn.supabase.co`. Code chỉ chứa
**publishable key** (khóa công khai, dùng thay anon key) — khóa này được phép công khai,
dữ liệu được bảo vệ bằng Row Level Security (RLS). **Không bao giờ** dán khóa `secret`
hoặc `service_role` vào code hay bất kỳ file nào trong kho.

Tên menu trong Supabase Dashboard có thể thay đổi nhẹ theo thời gian; các bước dưới đây theo giao diện hiện tại.

### Bước 1 — Chạy file SQL tạo bảng và phân quyền

1. Mở [Supabase Dashboard](https://supabase.com/dashboard) → chọn project.
2. Menu trái → **SQL Editor** → **New query**.
3. Mở file [`supabase/schema.sql`](supabase/schema.sql) trong kho này, sao chép **toàn bộ** nội dung, dán vào ô soạn thảo.
4. Bấm **Run** (hoặc Ctrl+Enter). Kết quả phải là *Success. No rows returned*.
   File chạy lại nhiều lần cũng không sao (không mất dữ liệu).
5. Kiểm tra: menu trái → **Table Editor** → thấy bảng `profiles`, có biểu tượng khóa / dòng
   *RLS enabled*.

File SQL tạo:
- Bảng `profiles` (`id`, `email`, `role` = admin/user, `status` = pending/active/locked, `created_at`).
- Trigger tự tạo hồ sơ trạng thái **pending** mỗi khi có người đăng ký.
- RLS: người dùng chỉ đọc được hồ sơ của mình; chỉ admin (đang active) xem được mọi người và
  sửa được `role`/`status`. Không ai tự thêm/xóa hồ sơ qua API. Admin không tự khóa/tự hạ quyền mình.

### Bước 2 — Cài Site URL và Redirect URL

Cần bước này để link trong email **xác nhận đăng ký** và **quên mật khẩu** mở đúng trang web.

1. Menu trái → **Authentication** → **URL Configuration**.
2. **Site URL**: nhập
   ```
   https://vietpro1800.github.io/vietstock-terminal/
   ```
   rồi bấm **Save**.
3. **Redirect URLs** → **Add URL**, thêm lần lượt:
   ```
   https://vietpro1800.github.io/vietstock-terminal/**
   http://localhost:8000/**
   ```
   (dòng thứ hai chỉ để thử trên máy; có thể bỏ nếu không cần). Bấm **Save**.

Web sẽ tự gửi kèm đường dẫn `.../login.html` (sau khi xác nhận email) và
`.../reset-password.html` (khi quên mật khẩu); cả hai đều khớp mẫu `/**` ở trên.

### Bước 3 — Cài đặt email

1. **Authentication** → **Sign In / Providers** → **Email**: đảm bảo **Enable Email provider** đang bật.
   Nên bật **Confirm email** (bắt người đăng ký xác nhận email).
2. **Quan trọng — dịch vụ gửi email mặc định của Supabase bị giới hạn**: chỉ gửi được rất ít email
   mỗi giờ và (với project mới) chỉ gửi tới địa chỉ email của thành viên trong team Supabase của bạn.
   Người ngoài đăng ký sẽ **không nhận được** email xác nhận / quên mật khẩu.
   Khi mở cho người khác dùng, hãy cài SMTP riêng: **Authentication** → **Emails** → **SMTP Settings**
   (ví dụ dùng Resend, Brevo, Gmail SMTP…). Thông tin SMTP nhập trong Dashboard, **không** đưa vào code.
   - Cách tạm thời: tắt **Confirm email** — người đăng ký vào thẳng trạng thái chờ duyệt (vẫn phải
     được admin duyệt). Nhưng chức năng quên mật khẩu vẫn cần gửi email được.
3. (Tuỳ chọn) **Authentication** → **Emails** → **Templates**: sửa nội dung email sang tiếng Việt.

### Bước 4 — Đặt tài khoản của bạn làm admin đầu tiên

1. Mở web → **Đăng ký** bằng email của bạn → mở email và bấm link xác nhận.
   Lúc này trang sẽ báo *"Tài khoản đang chờ duyệt"* — đúng như mong đợi.
2. Vào **SQL Editor** → **New query**, dán câu lệnh sau (**thay bằng email của bạn**) rồi **Run**:
   ```sql
   update public.profiles
   set role = 'admin', status = 'active'
   where email = 'email-cua-ban@example.com';
   ```
   Kết quả phải là *1 row affected*. Nếu là 0: kiểm tra lại email, hoặc bạn chưa đăng ký.
3. Quay lại web, bấm **Kiểm tra lại** → vào dashboard. Trên thanh trên cùng sẽ có nút **Quản trị**.

Từ đây, người mới đăng ký sẽ hiện trong **Quản trị → Chờ duyệt**; bấm **Duyệt** để cho phép vào.

### Lưu ý bảo mật

- Đăng nhập chặn người lạ **vào giao diện** dashboard. Tuy nhiên đây là web tĩnh: file HTML/JS
  và API giá cổ phiếu công khai (VNDirect) vẫn truy cập trực tiếp được nếu ai đó cố tình.
  Chỉ dữ liệu **lưu trong Supabase** (như bảng `profiles`) mới thực sự được RLS bảo vệ.
  Sau này nếu có dữ liệu riêng (danh mục, cảnh báo…), hãy lưu trong Supabase kèm RLS.
- Khóa một tài khoản có hiệu lực ngay với mọi thao tác dữ liệu; trang đang mở của người đó sẽ tự
  chuyển về màn hình "đã khóa" trong vòng tối đa 5 phút (hoặc khi họ quay lại tab).
- Muốn xóa hẳn một người dùng: **Authentication** → **Users** → xóa; hồ sơ trong `profiles` tự xóa theo.

## Chạy thử trên máy

Cần mở qua web server (mở trực tiếp file `index.html` bằng `file://` có thể bị trình duyệt chặn gọi API):

```bash
python3 -m http.server 8000
# mở http://localhost:8000
```

## Cấu trúc thư mục

```
index.html          Khung ứng dụng: thanh trên cùng cố định, các trang chức năng mở trong khung (cần đăng nhập)
dashboard.html      Đồ thị kỹ thuật kiểu FireAnt + sổ lệnh, thảo luận, tin tức theo mã (cần đăng nhập)
priceboard.html     Bảng giá kiểu SSI iBoard (cần đăng nhập)
heatmap.html        Bản đồ nhiệt thị trường theo ngành (cần đăng nhập)
login.html          Đăng nhập / đăng ký / quên mật khẩu / chờ duyệt
reset-password.html Đặt mật khẩu mới từ link trong email
admin.html          Quản trị tài khoản (chỉ admin)
scan.html           Lọc cổ phiếu theo nhiều tiêu chí kỹ thuật (cần đăng nhập)
powerrank.html      Xếp hạng cơ bản từ file FiinPro (kiểu MBS Power Rank, cần đăng nhập)
rrg.html            RRG: sức mạnh tương đối các ngành và các mã trong ngành (cần đăng nhập)
backtest.html       Chuyển sang tab Xếp hạng chiến lược của Quant (trang cũ)
quant.html          Quant: ghép chiến lược (cả 52 chiến lược có sẵn làm điều kiện), 15 chiến lược nổi tiếng, backtest cả rổ VN30/HOSE/HNX/UPCoM/toàn bộ 3 sàn, xếp hạng chiến lược, cảnh báo Mua/Bán, xoay vòng nhân tố, kiểm chứng (cần đăng nhập)
signals.html        Chuyển sang tab Cảnh báo của Quant (trang cũ)
paper.html          Danh mục giả lập: mua/bán theo chiến lược, theo dõi lãi/lỗ (cần đăng nhập)
reader.html         Đọc báo: tin tổng hợp VnEconomy, CafeF, Vietstock, Investing, Reuters, Bloomberg theo chuyên mục (cần đăng nhập)
temple.html         Khấn mã: điện thờ vui — bảng giá VN30 + mã đang khấn, gõ mõ, thắp nhang, lời khấn chung (cần đăng nhập)
css/style.css       Giao diện (biến màu ở :root)
js/config.js        Cấu hình: danh sách mã, chu kỳ làm mới, khung thời gian, Supabase URL + publishable key
js/auth.js          Supabase client, kiểm tra đăng nhập/quyền, thông báo lỗi tiếng Việt
js/login.js         Logic trang đăng nhập
js/reset.js         Logic trang đặt lại mật khẩu
js/admin.js         Logic trang quản trị
js/seen.js          Ghi và hiện lần online gần nhất của từng tài khoản (trang quản trị)
js/mcp-key.js       Khối "Kết nối Claude" ở trang quản trị: tạo, đổi, tắt mã của máy chủ MCP riêng (supabase/functions/vst-mcp)
js/data.js          Lớp lấy dữ liệu (VndirectSource) — đổi nguồn dữ liệu tại đây
js/indicators.js    Tính MA, Bollinger, RSI, MACD
js/chart.js         Vẽ biểu đồ (dashboard + backtest)
js/backtest.js      Công cụ backtest: phí/thuế, lô 100, T+2, chiến lược, chỉ số (hàm thuần)
js/backtest-page.js Logic trang backtest
js/signals.js       Cảnh báo: tìm tín hiệu Mua/Bán, tính % lãi/lỗ và T+ từ ngày báo (hàm thuần)
js/signals-page.js  Logic trang cảnh báo
js/paper.js         Danh mục giả lập: chia vốn, chạy chiến lược từng mã, tổng hợp lãi/lỗ (hàm thuần)
js/paper-page.js    Logic trang danh mục giả lập
js/quant.js         Quant: quy tắc tự ghép, backtest danh mục nhiều mã, xoay vòng nhân tố, kiểm chứng (hàm thuần)
js/quant-page.js    Logic trang Quant
js/reader.js        Đọc báo: đọc RSS/Atom, gộp tin trùng, lọc theo chuyên mục/báo/từ khóa (hàm thuần)
js/reader-page.js   Logic trang đọc báo
js/temple.js        Khấn mã: pháp danh, quẻ, phiên giao dịch, trần/sàn, nén nhang (hàm thuần)
js/temple-page.js   Logic trang khấn mã
js/scan.js          Bộ lọc cổ phiếu: tính chỉ số mỗi mã, các tiêu chí, bộ lọc mẫu (hàm thuần)
js/scan-page.js     Logic trang lọc cổ phiếu
js/powerrank.js     Xếp hạng cơ bản: đọc bảng FiinPro, chấm 23 tiêu chí so với ngành (hàm thuần)
js/powerrank-page.js Logic trang xếp hạng cơ bản
js/powerrank-review.js Đoạn đánh giá cơ bản tự viết theo mẫu (hàm thuần)
js/tech-report.js   Báo cáo phân tích kỹ thuật chi tiết + biểu đồ SVG, xuất PDF qua lệnh In (hàm thuần)
js/valuation.js     Định giá cơ bản nhiều phương pháp (P/E, P/B, EV/EBITDA ngành, Graham, thu nhập thặng dư, DCF, cổ tức, beta) (hàm thuần)
js/rrg.js           Tính RRG: chỉ số ngành, RS-Ratio, RS-Momentum (hàm thuần)
js/rrg-chart.js     Vẽ biểu đồ RRG (SVG)
js/rrg-page.js      Logic trang RRG
js/universe.js      ~1500 cổ phiếu HOSE/HNX/UPCoM theo ngành ICB (sinh bằng tools/build_universe.py)
js/shell.js         Khung ứng dụng (index.html): điều hướng, giữ trang đã mở
js/heatmap.js       Bản đồ nhiệt: bố cục treemap, % thay đổi, mức màu (hàm thuần)
js/heatmap-page.js  Logic trang bản đồ nhiệt
tests/              Kiểm thử: `node tests/<tên>.test.js` (backtest, rrg, scan, powerrank, powerrank-review, tech-report, report-edit, valuation, foreign, priceboard, heatmap, news, paper, quant, signals, reader, temple) hoặc mở tests/index.html
js/board.js         Bảng giá
js/orderbook.js     Sổ lệnh 3 bước giá + khớp lệnh realtime
js/chat.js          Thảo luận theo mã (Supabase realtime)
js/news.js          Tin tức liên quan đến mã đang xem (lọc tin tổng hợp từ các báo tài chính)
js/app.js           Khởi tạo, sự kiện, tự làm mới
supabase/schema.sql Bảng profiles, stock_comments, paper_portfolios, temple_prayers, quant_strategies, trigger, RLS — chạy trong Supabase SQL Editor
CLAUDE.md           Quy ước phát triển
```

## Khung ứng dụng & điều hướng

`index.html` là khung: thanh trên cùng (Đồ thị kỹ thuật, Bảng giá, Bản đồ nhiệt, Lọc mã, RRG, Backtest, Quản trị) luôn giữ nguyên,
mỗi trang chức năng chạy trong một iframe riêng. Trang đã mở được giữ nguyên trạng thái khi chuyển sang trang khác,
nên quay lại không phải tải lại dữ liệu. Địa chỉ dạng `index.html#rrg`; mở thẳng `scan.html` hay link cũ
`index.html?symbol=HPG` đều tự chuyển về khung đúng trang.

## Cảnh báo Mua/Bán

Đã gộp vào trang Quant, tab "Cảnh báo" (`quant.html?tab=signals`).

Trang `signals.html`: chọn chiến lược (MA cắt nhau, Bắt đáy, Breakout, RSI, Supertrend, MACD, DMI/ADX — chỉnh được tham số), phạm vi mã (mã nổi bật,
VN30, HNX30, danh mục của tôi trên Bảng giá, cả sàn) và cửa sổ 5/10/20/60 phiên. Bảng liệt kê từng tín hiệu: mã, Mua/Bán,
chiến lược, ngày báo, giá đóng cửa ngày báo, giá hiện tại (realtime), **% lãi/lỗ** nếu làm theo (Bán: giá giảm là có lợi)
và **T+ số phiên** kể từ ngày báo; sắp xếp theo cột bất kỳ. Trong giờ giao dịch trang tự quét lại 5 phút/lần, tín hiệu
mới được đánh dấu "Mới" và có thể hiện thông báo trình duyệt (chỉ khi web đang mở). Thiết lập lưu trên trình duyệt.

## Đọc báo

Trang `reader.html`: tin mới nhất từ VnEconomy, CafeF, Vietstock, Investing, Reuters (qua Google Tin tức), Bloomberg
và các báo trong kho [news-crawler](https://github.com/ttqteo/news-crawler) (Markettimes, Người Quan Sát, ĐTCK, VnExpress),
chia chuyên mục Chứng khoán / Doanh nghiệp / Vĩ mô – Đầu tư / Tài chính – Ngân hàng / Bất động sản / Thế giới.
Bật/tắt từng báo, tìm theo từ khóa (không cần gõ dấu), tin trùng giữa các mục/báo được gộp; bấm tin để đọc bài gốc.
Danh sách feed RSS ở `VST.config.reader`. Báo không cho đọc RSS trực tiếp từ trình duyệt (CORS) nên đi qua proxy công khai
(rss2json, allorigins, codetabs — thử lần lượt); nếu proxy lỗi, tin từ news-crawler vẫn hiện.

## Khấn mã

Trang `temple.html` (tab "Khấn mã"): điện thờ vui cho một mã. Bảng giá LED gồm VN-Index/HNX/UPCoM, rổ VN30 và mã đang khấn
ở giữa (giá khớp realtime qua bảng giá SSI; bấm ô khác để sang điện mã đó, nút ⇄ để nhập mã bất kỳ). Bàn thờ hiện giá trần
và còn bao nhiêu % tới trần; khi mã tím trần thì "linh nghiệm" (hoa sen rơi, chuông). Gõ mõ tích công đức (lưu trên trình duyệt),
thắp nhang (một nén cháy 30 phút) và khấn bằng lời mẫu hoặc tự viết — mọi tài khoản đang hoạt động cùng thấy, realtime, kèm số
đạo hữu đang trong điện. Xin quẻ mỗi ngày một quẻ cho mỗi mã. Âm thanh mõ/chuông/nhạc thiền tự tổng hợp bằng Web Audio.
Lời khấn lưu ở bảng `temple_prayers` — **chạy lại `supabase/schema.sql`** để bật; khi chưa có bảng, trang chạy chế độ
"demo offline" (lời khấn chỉ lưu trên máy). Chỉ để vui, không phải khuyến nghị đầu tư.

## Danh mục giả lập

Trang `paper.html`: tạo danh mục gồm chiến lược (như trang Backtest) + tham số, tối đa 10 mã, vốn và ngày bắt đầu
(hôm nay để theo dõi từ bây giờ, hoặc ngày trong quá khứ). Vốn chia đều cho các mã; mỗi mã tự mua/bán theo tín hiệu
ở giá mở cửa phiên sau, tính phí, thuế, lô 100, T+2, cắt lỗ/chốt lời. Trang hiện giá trị danh mục, lãi/lỗ đã chốt và
tạm tính, so với VN-Index, lệnh chờ phiên tới, cổ phiếu đang nắm giữ (giá realtime) và lịch sử giao dịch.
Cấu hình lưu ở bảng `paper_portfolios` trong Supabase — **cần chạy lại `supabase/schema.sql`** một lần để tạo bảng.

## Bản đồ nhiệt

Trang `heatmap.html`: mỗi ô là một mã, gom theo ngành ICB; diện tích ô = GTGD bình quân 5 phiên, màu = % thay đổi
(1 phiên so với tham chiếu, hoặc 1 tuần / 1 tháng / 3 tháng); tím = trần, xanh lam = sàn. Phạm vi: ~200 mã nổi bật,
từng sàn hoặc toàn thị trường. Giá khớp realtime từ bảng giá SSI cho ~400 mã GTGD lớn nhất. Nhấn vào ô để mở biểu đồ.

## Lọc cổ phiếu

Trang `scan.html` lọc toàn bộ ~1500 mã HOSE/HNX/UPCoM (`js/universe.js`) theo nến ngày, phạm vi theo sàn hoặc ngành.
Dữ liệu tải một lần (giữ 10 phút trong phiên trình duyệt), đổi tiêu chí là lọc lại ngay.

10 tiêu chí, bật/tắt và chỉnh tham số tùy ý: thanh khoản (GTGD bình quân 20 phiên), vùng giá, giá trên MA20/50/200,
xu hướng MA (MA20 > MA50 > MA200…), RSI(14) trong khoảng, MACD (cắt lên / trên đường tín hiệu), khối lượng đột biến,
hiệu suất giá N phiên, gần đỉnh 52 tuần, vượt đỉnh 20/50 phiên. Có 4 bộ lọc mẫu và chế độ "thiếu tối đa 1–2 tiêu chí".
Thêm tiêu chí mới: thêm một mục vào `CRITERIA` trong `js/scan.js` (giao diện tự sinh ô nhập).

## RRG ngành

Trang `rrg.html` vẽ Relative Rotation Graph của 16 nhóm ngành so với VN-Index; nhấn vào một ngành để xem
các mã trong ngành (so với VN-Index hoặc với chỉ số ngành). Khung ngày/tuần, đuôi 4–20 kỳ.

- Chỉ số ngành = trung bình đồng tỷ trọng lợi nhuận ngày của các mã (bỏ qua phiên biến động quá ±15%).
- RS-Ratio = 100 × EMA(RS) / SMA(EMA(RS)); RS-Momentum = 100 × RS-Ratio / RS-Ratio n kỳ trước
  (bản xấp xỉ, công thức gốc của RRG là độc quyền). Tham số trong `VST.config.rrg.timeframes`.
- Sửa danh sách ngành/mã trong `VST.config.rrg.sectors` (`js/config.js`).

## Backtest

Chứng khoán VN / Mỹ: backtest một mã ở tab Chiến lược của Quant, xếp hạng mọi chiến lược ở tab "Xếp hạng chiến lược" (`quant.html?tab=rank`). Trang Backtest riêng chỉ còn cho Forex & Vàng, Coin.

Trang `backtest.html` mô phỏng chiến lược ngay trên trình duyệt theo quy tắc thị trường VN:
lô 100 cổ phiếu, phí mua/bán 0,15%, thuế bán 0,1% (chỉnh được), T+2 mới được bán,
lệnh khớp ở giá mở cửa phiên sau tín hiệu, cắt lỗ/chốt lời xét theo giá đóng cửa.

- Chưa xác nhận API VNDirect trả giá **đã điều chỉnh** cổ tức/chia tách hay chưa. Trang tự cảnh báo
  khi thấy phiên giá giảm quá 7,5% (vượt biên độ HOSE) — dấu hiệu thường gặp của dữ liệu chưa điều chỉnh.
- Kiểm thử phần tính phí, lô và T+2: `node tests/backtest.test.js`.

## Nguồn dữ liệu

API công khai của VNDirect:
`https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=HPG&from=<unix>&to=<unix>`

- Dữ liệu được gọi theo nhóm nhỏ (4 mã cùng lúc), có giới hạn thời gian chờ và tự thử lại 1 lần.
- Khi lỗi, trang hiện thông báo tiếng Việt ở đầu trang; mã nào lỗi trong bảng giá sẽ ghi "Lỗi tải dữ liệu".
- Nếu trang báo *"Không kết nối được máy chủ dữ liệu"* dù mạng vẫn ổn, có thể máy chủ VNDirect
  đang chặn truy cập từ trình duyệt (CORS) hoặc tạm ngừng. Khi đó cần đổi nguồn dữ liệu
  hoặc dùng một proxy riêng — chỉ cần viết lớp mới trong `js/data.js`.
- Đây là API không chính thức, có thể thay đổi bất cứ lúc nào. Dữ liệu chỉ mang tính tham khảo.

## Sổ lệnh & thảo luận (Dashboard)

- Cạnh biểu đồ là **sổ lệnh** (3 bước giá mua/bán), **khớp lệnh** và KL mua/bán chủ động, lấy realtime qua
  WebSocket bảng giá SSI (nguồn không chính thức, có thể gián đoạn). KL mua/bán chủ động chỉ cộng từ các
  lệnh khớp nhận được kể từ khi mở trang.
- Tab **Thảo luận**: mọi tài khoản đang hoạt động đọc và bình luận theo mã; tin mới hiện ngay (Supabase Realtime).
  Chỉ xóa được bình luận của mình (admin xóa được tất cả), tối đa 5 tin / 30 giây.
- **Cần chạy lại `supabase/schema.sql`** trong SQL Editor để tạo bảng `stock_comments` (file chạy lại nhiều lần an toàn).
- Tên hiển thị mặc định là phần trước `@` của email; admin đổi bằng
  `update public.profiles set display_name = 'Tên' where email = '...';`.

## Bảo mật

Web tĩnh nghĩa là mọi file đều công khai. **Không đưa khóa bí mật, token hay mật khẩu vào code.**
Ngoại lệ duy nhất là Supabase **publishable key** — khóa được thiết kế để công khai.
Khóa `secret` / `service_role` của Supabase tuyệt đối không dùng trong web này; mọi quyền
được kiểm soát bằng RLS trong `supabase/schema.sql`.
