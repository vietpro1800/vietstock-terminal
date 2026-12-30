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

### Kho dùng chung `macro_store` (tự lấy số theo lịch)

- Chạy mục 11b của `supabase/schema.sql` một lần: tạo bảng `macro_store`, bật `pg_cron` + `pg_net`, sinh mã của lịch trong Vault và đặt lịch 5 phút/lần.
  Triển khai cả 3 file `index.ts`, `store.ts`, `vn.ts`. Mục 11b ghi sẵn địa chỉ dự án trong hàm `macro_tick`: chuyển dự án Supabase thì sửa địa chỉ đó.
- Mỗi lượt hàm chỉ lấy lại dòng tới hạn (tin 5 phút … IMF, World Bank 1 ngày). Nguồn lỗi, trả rỗng hoặc thiếu số thì giữ bản cũ, thử lại sau 4 phút, rồi giãn dần.
- Kiểm tra: SQL Editor → `select key, points, fetched_at, fails, error from macro_store order by fetched_at;`
- Tạm dừng / chạy lại lịch: `select cron.unschedule('macro-refresh');` / `select cron.schedule('macro-refresh', '*/5 * * * *', 'select public.macro_tick()');`
  (dừng thì trang tự quay về gọi từng nguồn như trước).

### Số liệu tháng của Việt Nam (khối Việt Nam của trang Vĩ mô)

- Nguồn: biểu số liệu Excel kèm báo cáo tình hình kinh tế - xã hội hằng tháng của Tổng cục Thống kê (nso.gov.vn), miễn phí, công khai.
  Hàm tự tìm file qua WordPress REST (`/wp-json/wp/v2/media?search=Bieu` và `So-lieu`), đọc bằng `npm:xlsx@0.18.5` (tải lúc chạy),
  cách đọc bảng ở `vst-macro/vn.ts` (IIP, vốn đầu tư ngân sách, bán lẻ, xuất/nhập khẩu, CPI và lạm phát cơ bản, khách quốc tế; FDI và
  thị trường lớn nhất đọc từ lời văn báo cáo).
- Cần chạy mục 11 của `supabase/schema.sql` (bảng `vn_macro`, `vn_macro_files`, hàm `vn_macro_put` chỉ cho admin). Không cần khóa bí mật:
  hàm ghi bảng bằng chính access token của tài khoản admin đang mở trang.
- Nạp số liệu: lịch của kho dùng chung (mục trên) tự xem file mới 6 giờ một lần. Lịch hỏng quá 2 ngày thì tài khoản admin mở Vĩ mô → Việt Nam, trang tự đọc các file còn thiếu (mỗi file vài giây; lần đầu khoảng 40 tháng).
  Tài khoản thường chỉ đọc bảng.
- Kiểm tra: `…/vst-macro?vncheck=list` (danh sách file), `…/vst-macro?vncheck=1&u=<địa chỉ file>&post=<id bài>` (số dòng đọc được).
  File đổi bố cục: thêm `&dump=titles` hoặc `&dump=<tên sheet>` rồi xem log của hàm.

### Giá hàng hóa và cước tàu biển (khối Hàng hóa)

- `src=pink`: file Excel giá tháng của World Bank (Pink Sheet, CC BY 4.0; cách đọc ở `vst-macro/pink.ts`). `src=usda`: cước tàu chở ngũ cốc rời Mỹ tới Nhật (USDA).
- Cần chạy lại mục 11b của `supabase/schema.sql` (thêm hai nguồn vào `macro_store` và các dòng ghi sẵn), triển khai lại `vst-macro` (4 file), rồi đặt `VST.config.macro.commodities = true`.
- Kiểm tra: `…/vst-macro?pinkcheck=1` → `miss` phải rỗng; có tên nào trong đó là World Bank đổi tên cột hoặc đơn vị, sửa `PINK_COLS`.

## `vst-us` — dữ liệu chứng khoán Mỹ

Trình duyệt không gọi thẳng được Yahoo Finance / Nasdaq (bị chặn CORS). Hàm này gọi hộ và trả nến (ngày, giờ, phút), giá gần nhất
nhiều mã một lượt, và bảng screener Nasdaq (giá, % ngày, khối lượng, vốn hóa, ngành của mọi cổ phiếu niêm yết Mỹ) cho các trang Chứng khoán Mỹ.

- Chỉ người dùng đã đăng nhập, đang `active` và được cấp mục `us` hoặc `dashboard` gọi được (hàm tự kiểm như `vst-ticks`); CORS theo `ALLOWED_ORIGINS`.
- Không dùng khóa bí mật nào; tắt "Verify JWT" như `vst-ticks`. Chỉ nhận mã hợp lệ, giới hạn số mã mỗi lượt.
- Có bộ nhớ đệm trong hàm: nến phút 60 giây, nến ngày 5 phút, giá 30 giây, screener 3 phút.
- Nguồn miễn phí, không chính thức: có thể đổi định dạng hoặc chặn bất cứ lúc nào; giá chậm khoảng 15 phút.
- Triển khai như `vst-ticks` (tên hàm `vst-us`, dán cả `index.ts` và `us.ts`), hoặc:

```bash
npx supabase functions deploy vst-us --project-ref vrotlzkbcedsodbvhbqn --no-verify-jwt
```


## `vst-val` — lịch sử P/E, P/B cho thẻ Dải định giá

Trình duyệt không gọi thẳng được Vietcap IQ (cần Origin của Vietcap, chặn CORS); TCBS đã đóng API công khai. Hàm này gọi hộ và trả JSON gọn:

- `?symbol=HPG` → `quarterly`: `[[năm, quý, vốn hóa (đồng), số CP, P/E, P/B, P/S, P/CF]]` (bội số 4 quý gần nhất cuối mỗi quý, từ khoảng 2018).
- `?symbol=VNINDEX` → `daily: { pe, pb }`: `[['YYYY-MM-DD', bội số]]` (P/E từ 2009, P/B từ khoảng 2016).
- Chỉ người dùng đã đăng nhập, đang `active` và được cấp mục `overview` hoặc `dashboard` gọi được (tự kiểm như `vst-ticks`); CORS theo `ALLOWED_ORIGINS`.
- Không dùng khóa bí mật; tắt "Verify JWT". Bộ nhớ đệm trong hàm 6 giờ mỗi mã (lỗi giữ 5 phút, còn bản cũ thì trả bản cũ).
- Nguồn miễn phí, không chính thức: có thể đổi định dạng hoặc chặn bất cứ lúc nào (web khi đó thử nguồn dự phòng VNDirect / TCBS).
- Triển khai như `vst-ticks` (tên hàm `vst-val`, dán cả `index.ts` và `val.ts`), hoặc:

```bash
npx supabase functions deploy vst-val --project-ref vrotlzkbcedsodbvhbqn --no-verify-jwt
```

- Kiểm tra: `https://vrotlzkbcedsodbvhbqn.supabase.co/functions/v1/vst-val?health=1` (không cần đăng nhập) → `stock.ok` và `index.ok` là `true`.

## vst-games (trò chơi online)

Triển khai như các hàm trên (`--no-verify-jwt`, hàm tự kiểm đăng nhập). Trước đó chạy mục 14 của `supabase/schema.sql`. Luật chơi lấy từ `js/games/*.js`
của đúng commit ghi trong `index.ts`: sửa luật thì đẩy lên main, thay mã commit ở các dòng `import`, chạy `node tests/games-fn.test.js`, rồi triển khai lại.
Kiểm tra sau khi triển khai: mở `<supabase.url>/functions/v1/vst-games?health=1` phải thấy `"ok":true`. Có luật mới (`cp`, …) thì `games` phải liệt kê mã game đó; sau đó mới bật `VST.config.games.estate`.

## vst-mcp (Claude hỏi số liệu của web)

Máy chủ MCP riêng: số liệu thị trường công khai (VNDirect, Vietcap), kho vĩ mô (`macro_store`, `vn_macro`), và hai phần của tài khoản quản trị là Xếp hạng cơ bản
(bucket `powerrank`, chỉ bản `shared/`) và danh mục giả lập (`paper_portfolios`). Ngoài đọc, máy chủ ghi đúng một chỗ: hình trên Đồ thị kỹ thuật của tài khoản quản trị (`draw.js`, hàm SQL `jarvis_*`).
Ai có mã đều đọc được cả hai phần này và vẽ, xóa được hình trên đồ thị đó (hình bị xóa luôn khôi phục được), nên giữ mã như mật khẩu. Trước đó chạy mục 17, 19 của `supabase/schema.sql`. Triển khai `index.ts` và `shim.ts` với `--no-verify-jwt` (hàm tự kiểm mã bí mật).
Số liệu nằm ở `data.js`, `more.js`, `mine.js`, `scan.js`, `draw.js` và các file `js/` của web, lấy đúng commit ghi trong `index.ts`: sửa thì đẩy lên main, thay mã commit ở các dòng `import`, chạy `node tests/mcp-fn.test.js`, `node tests/mcp-more.test.js`, `node tests/mcp-draw.test.js`, rồi triển khai lại.
Lấy địa chỉ và mã ở trang Quản trị, khối "Kết nối Claude". Mã chỉ hiện một lần; đừng đưa vào kho, nhật ký hay ghi chú.

## vst-daily (tính sẵn cả thị trường mỗi phiên)

Sau giờ đóng cửa, hàm này tải giá công khai của VNDirect, chạy bộ lọc mã, điểm mua Quant và quét mẫu hình bằng chính các file `js/` của web rồi ghi vào bảng `daily_scan`; máy chủ MCP `vst-mcp` đọc lại.
Lịch `daily-scan` trong Supabase gọi hàm mỗi phút từ 16:10 các ngày thường, mỗi lượt làm một phần, khoảng 12 phút là xong; ngày nghỉ lễ không có giá mới thì không ghi gì. Mỗi phiên dưới 1 MB, giữ 30 ngày.

- Chỉ gọi được bằng mã của lịch (Supabase tự sinh trong Vault). Triển khai với `--no-verify-jwt`, không cần khóa bí mật nào.
- Xem đã tính tới đâu: `select day, part, at, length(body) from daily_scan order by at desc;`
- Tạm dừng: `select cron.unschedule('daily-scan');`. Bật lại: chạy lại mục 18 của `supabase/schema.sql`.

## `vst-own` — % nước ngoài nắm của cả sàn

- Cộng số cổ phiếu nước ngoài nắm của từng mã HOSE, HNX từ nguồn công khai VNDirect. Chỉ tính rồi trả lời, không ghi gì; lịch `foreign-own` (mục 24 `schema.sql`) gọi mỗi tối và ghi bảng `foreign_own`.
- Chỉ gọi được bằng mã của lịch trong Supabase Vault (chung với `vst-daily`), không dùng khóa bí mật nào trong code; tắt "Verify JWT".
- Sửa `own.js` hay `js/foreign-own.js`: đẩy lên GitHub, đổi `REV` trong `index.ts`, triển khai lại cả `index.ts` và `shim.ts`.
