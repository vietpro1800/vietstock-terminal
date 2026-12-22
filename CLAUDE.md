# CLAUDE.md — Quy ước dự án ThảoChi Stock

Web dashboard chứng khoán Việt Nam, chạy tĩnh trên GitHub Pages. Hiện dùng cá nhân,
sau này mở rộng nhiều người dùng có đăng nhập.

## Quy ước bắt buộc

- **Giao diện tiếng Việt**: mọi nhãn, nút, thông báo lỗi hiển thị cho người dùng đều bằng tiếng Việt.
  Tên biến/hàm trong code dùng tiếng Anh.
- **Nền tối**: dùng biến màu trong `:root` của `css/style.css`, không viết mã màu rải rác.
  Màu giá theo thói quen thị trường VN: tăng = xanh lá, giảm = đỏ, đứng giá = vàng.
  **Giao diện 2026** (dark mode nhiều lớp + kính mờ, chuẩn bị bento grid): nền `--bg` đen tuyền `#000` (kiểu bảng giá CTCK) có 2 vầng sáng rất mờ (`--glow-a/b`) trên `body`,
  thẻ `.panel` = `--sheen` + `--bg-panel` + viền mờ `--border` + bóng `--shadow`; ô con trong thẻ (ô số liệu, thẻ chiến lược…) dùng `--bg-elev`
  và `--radius-sm`; bảng trong thẻ có hàng chẵn tối hơn (đen – xanh than đan xen); thanh trên (`.topbar`, `.shell-bar`) kính mờ `--glass` + `backdrop-filter`; nút chính dải màu `--accent` → `--accent-2`;
  tiêu điểm `--ring`; tab khung dạng viên thuốc; phủ nhẹ/hàng bảng/lớp phủ/bóng nổi dùng `--tint`, `--row-alt`, `--row-hover`, `--overlay`, `--pop-shadow`
  (không viết `rgba(255,255,255,…)`/`rgba(0,0,0,…)` trong quy tắc chung); **hệ thiết kế chung** trong `:root`: khoảng cách `--sp-1..6` (4, 8, 12, 16, 24, 32px), cỡ chữ `--fs-xs/sm/md/base/lg/xl/2xl` (11–26px), `--radius-pill`, vùng bấm `--tap` (40px) — thành phần mới dùng các biến này; mọi `table`, `time`, `.num` dùng số canh cột (tabular-nums); `.loading` có vòng xoay, `.skeleton` cho khung giữ chỗ nhấp nháy, `.state-msg` + `is-loading` / `is-empty` / `is-error` cho dòng báo đang tải / chưa có dữ liệu / lỗi trong một ô (dùng cho trạng thái mới thay `<p class="dim">`); phông `--font`
  (Be Vietnam Pro qua Google Fonts, nạp ở mọi trang). Bảng giá (`--ssi-*`), Đồ thị kỹ thuật (`--fa-*`), Bản đồ nhiệt (`--hm-bg`) cũng dùng nền đen tuyền + xanh than `#0a131c` đan xen; RRG có vùng vẽ nền `--bg`.
  Trang có bảng màu riêng (`body.pbpage`, `.fa`, `.hmpage`, `.tppage`) đặt
  `--shadow: none; --sheen: none` để giữ kiểu cũ. `--bg-panel`, `--grid`, `--accent` phải là hex 6 ký tự (JS biểu đồ đọc).
  **Giao diện sáng**: `js/theme.js` nạp trong `<head>` mọi trang (ngay sau `<meta name="theme-color">`, tiếp theo là `js/clock.js`), đặt `<html data-theme="dark|light">`
  theo `localStorage` `vst.theme` = `dark` (mặc định) | `light` | `system`; CSS đổi biến ở khối `html[data-theme="light"]` (màu giá đậm hơn): màu chữ `--text-dim`, `--up/--down/--ref`, `--ssi-*`, `--fa-up/down/ref/dim` của bản sáng giữ tương phản ≥ 4,5:1 trên nền trắng — đổi màu thì kiểm lại; trang Forex & Vàng, Coin dùng `--fs-*`/`--sp-*`.
  Nút `#shell-theme-btn` trên thanh khung xoay vòng Tối → Sáng → Theo hệ thống; trang con đổi theo qua sự kiện `storage`.
  **Màu nhấn**: nút chấm màu `.ub-accent-btn` cạnh Đăng xuất (menu tài khoản, `setupAccent` trong `shell.js`) mở hàng ô màu `VST.theme.ACCENTS` (Lam mặc định, Chàm, Ngọc lam, Tím, Hồng — tránh xanh lá / đỏ / vàng của màu giá);
  lưu `localStorage` `vst.accent`; `theme.js` chèn `<style id="vst-accent">` đè `--accent`, `--accent-2`, `--accent-soft`, `--ring` (bản tối `:root:root`, bản sáng `html[data-theme="light"]:root:root`, hex 6 ký tự), báo `onChange` để biểu đồ đọc lại; trang `data-theme-fixed` giữ màu gốc.
  **Mật độ hiển thị**: cùng menu màu nhấn có nút Thoáng | Gọn (`VST.theme.DENSITIES`, `density()`, `setDensity()`), lưu `localStorage` `vst.density`; `theme.js` đặt `<html data-density="compact">`
  (trang con đổi theo qua `storage`, phát `resize` để biểu đồ đo lại). CSS khối `html[data-density="compact"]` **chỉ từ 900px**: `--gutter` 8px, bo góc nhỏ hơn, `.panel`, `.btn`, `.input`, `.seg`, dòng bảng trong thẻ
  (trừ `.vt-pad` của cuộn ảo), tab khung nhỏ lại. Thành phần mới dùng `--gutter`, `--radius*`, `--tap` là tự theo.
  Cuối menu có nút Toàn màn hình (Fullscreen API của trình duyệt). Màn từ 1680px / 2200px: Lọc mã, RRG, Xếp hạng cơ bản, Quant, Tổng quan nới giới hạn chiều rộng (1880–2400px).
  Chỉ `login`, `reset-password` đặt `<html data-theme-fixed>` (luôn tối); khi đang mở các trang này thanh khung cũng tối (`VST.theme.lock`).
  Đồ thị kỹ thuật, Bảng giá, Bản đồ nhiệt, Khấn mã đổi theo nút chung: bảng màu riêng có bản sáng (`--fa-*` ở `html.fa-theme[data-theme="light"]` kiểu TradingView trắng;
  `--ssi-*`, `--hm-*`, `--tp-*` ở khối `html[data-theme="light"]` cạnh cuối phần bảng giá). Biểu đồ canvas đọc biến màu lúc tạo → đăng ký
  `VST.theme.onChange(fn)` để đọc lại (đã làm ở `backtest-chart.js`, `spider.js`, `chart.js` — mọi `ChartView` đang mở vẽ lại màu). Trang mới dùng bảng màu chung thì tự có giao diện sáng.
  Kiểm thử: `node tests/theme.test.js`.
- **Khung cố định (chuẩn trang Xếp hạng cơ bản)**: trang nhiều khung đặt `<body class="fitpage">` (từ 1000px, cao ≥ 560px), `fitpage-xl` (từ 1200px) hoặc `fitpage-2xl` (từ 1400px):
  trang gói trong 1 màn hình (không cuộn trang), mỗi ô có kích thước cố định trong lưới của trang và tự cuộn bên trong để nội dung dài / đổi độ dài
  không xô các ô khác. Lớp dùng chung (`css/style.css`, mục "Khung cố định"): `.fit-pane` (cả ô cuộn dọc), `.fit-col` + con `.fit-grow`
  (đầu ô đứng yên, phần `.fit-grow` co giãn và cuộn), `.fit-sticky` (hàng tiêu đề bảng dính). Lưới của từng trang đặt trong khối
  `@media (min-width: 1000px) and (min-height: 560px) { body.fitpage .<trang> … }` (hàng `minmax(0, 1fr)`, `align-items: stretch`).
  Đang dùng: Lọc mã (`scan`, `fx-scan`, `us-scan`), Lọc coin (`cr-scan`), Đọc báo, Danh mục giả lập (`paper`, `us-paper`), RRG (`rrg`, `us-rrg`, `fitpage-xl`),
  Quant (`quant`, `us-quant`, `fx-quant`, `cr-quant`, `fitpage-2xl` từ 1400px: form | kết quả | cột phụ, có kết quả mới thì `outTop()` đưa cột kết quả về đầu);
  Xếp hạng cơ bản giữ lớp riêng `body.prpage`. Màn hẹp: bảng kết quả Lọc mã / RRG, danh sách tài khoản và bảng quyền ở Quản trị có chiều cao tối đa, cuộn bên trong.
  **Bảng cuộn ngang trên màn hẹp (< 900px)**: bảng trong `.table-scroll` (`table.board`), `.pp-table-wrap`, `.fxp-table-wrap` giữ cột đầu đứng yên (`position: sticky; left: 0`, nền `--stick-bg`); `.pr-table`, `.rrg-table`, `.bt-rank-table` giữ 2 cột đầu (cột 1 rộng `--stick-w`).
  **Sửa riêng cho màn hẹp** gom ở cuối `css/style.css`, mục "Màn hẹp (< 900px): sửa bố cục theo từng trang" (chỉ media query max-width): Bảng giá điện thoại gói 1 màn hình (từ cao 480px), tab Hôm nay thành thẻ, tab Quant cuộn ngang, đầu thẻ Vĩ mô / Xếp hạng cơ bản xuống hàng, vùng bấm ≥ 36–40px.
  Thẻ tin ở Đọc báo cao cố định (tiêu đề tối đa 3 dòng, tóm tắt 1 dòng, rê chuột xem đủ tiêu đề). Khung có thể cuộn riêng thì code đổi bộ lọc / chọn mục
  phải đưa khung đó về đầu (`scrollTop = 0`), vd. `listTop()` ở `reader-page.js`. Trang mới nhiều khung nên dùng các lớp này.
- **Ưu tiên điện thoại (mobile-first)**: CSS viết cho màn hình hẹp trước, mở rộng bằng
  `@media (min-width: ...)`. Không để trang bị cuộn ngang; vùng bấm tối thiểu ~40px.
  Đồ thị kỹ thuật (tên trên thanh điều hướng; file `dashboard.html`, `<html class="fa-theme">`, `<body class="dash fa">`) bố cục kiểu TradingView: thanh công cụ 1 hàng
  (ô tìm mã | ô **Mã đang mở** `#recent-btn` → bảng thả xuống `#recent-tabs` các mã vừa xem, bấm để chuyển, × để đóng, `prefs.recent` tối đa 6 |
  khung thời gian 4 nút cố định `TF_PINNED` 1p / 1G / Ngày / Tuần + ô chọn `#tf-more` các khung còn lại (5p, 15p, 30p, Tháng) | chỉ báo …; không còn hàng nút nhanh Vàng / Bitcoin… vì ô tìm mã đã tìm được mọi tài sản), công cụ vẽ dọc, biểu đồ nến xanh `#089981` / đỏ `#f23645`, đường giá cuối chấm chấm, dòng M/C/T/Đ tô màu theo thay đổi;
  dưới cùng nút khoảng thời gian tăng dần 1 ngày … Từ đầu năm … 5 năm + đồng hồ. Cột phải: dải biểu tượng `#side-tabs` (`.fa-rail`, sát mép phải từ 768px,
  hàng tab trên điện thoại, dưới 480px biểu tượng trên chữ) chọn khung `watch` (Danh mục theo dõi `board.js`: Mã/Giá/+/-/% + chi tiết mã/sổ lệnh `orderbook.js`: giá lớn,
  KL phiên so với KL TB 20 phiên), `analysis` (Phân tích: hội chẩn 6 vai trò `js/analysis-pane.js`, mở thẳng bằng
  `dashboard.html?symbol=HPG&tab=analysis`), `fund` (Cơ bản: bông tuyết điểm cơ bản `js/snowflake-view.js`, `dashboard.html?symbol=HPG&tab=fund`; dashboard nạp `js/universe.js` cho trung vị ngành), `chat`, `news`; các khung cách nhau khe `--fa-gap`, nền khung `--fa-panel`.
  Màu `--fa-*` theo hệ đen tuyền – xanh than chung; giao diện sáng theo nút chung (không còn nút "Nền trắng", Toàn màn hình, Phân tích trên thanh công cụ;
  `theme.js` xóa khóa cũ `vst.chart.bg`). **Chạm lại tab đang mở** ở `#side-tabs` → thu gọn cột phải (`state.sideCollapsed`, `.fa-layout.side-collapsed`: từ 768px chỉ còn
  dải biểu tượng 46px, điện thoại ẩn `#side-body`), chạm lần nữa / chạm tab khác → mở. **Chia ô** `#layout-sel` 1/2/3/4 ô (`#chart-grid.fa-grid[data-layout]`, ô `.fa-cell`
  do `app.js` tạo; điện thoại xếp chồng, từ 768px 2 ô cạnh nhau, 3 ô = 1 lớn trái + 2 nhỏ, 4 ô = 2×2): mỗi ô một mã / khung / khoảng / chỉ báo / kiểu / thang riêng
  (`prefs.cells`, `layout`, `active`; các trường gốc của prefs = ô đang chọn để tương thích bản cũ), chạm ô → ô đang chọn (viền `--fa-tab` khi > 1 ô); thanh công cụ,
  công cụ vẽ (mỗi ô một `.fa-tset` trong `#draw-tools`), nút AI Art, phím tắt (`opts.isActive`) và cột phải (`syncSide`) theo ô đang chọn; ô mới lấy mã đầu tiên chưa dùng
  trong VNINDEX, VN30, VN30F1M, HPG…; chỉ ô trong bố cục được tải dữ liệu, ô bị bỏ gỡ biểu đồ (`ChartView.destroy`) nhưng giữ cấu hình.
  **Màn hẹp (< 900px)**: thanh công cụ gọn 2 hàng (ô tìm mã | Mã đang mở | nút **Thêm** `#tb-more` → hàng 2: khung thời gian | Chỉ báo); các nút phụ có lớp `.tb-extra` chỉ hiện khi bấm Thêm (`.fa-toolbar.tb-open`, `bindToolbarMore` trong `app.js`), hộp thả xuống trải rộng hết thanh; nút mới phụ thì gắn `.tb-extra`. Điện thoại: biểu đồ cao `clamp(300px, 100svh − 250px, 620px)`.
  Từ 768px chia 2 cột — biểu đồ 3/4 trái, cột phải 1/4; nếu cao ≥ 560px thì gói trong 1 màn hình (không cuộn trang), các khung danh sách tự co giãn và cuộn bên trong.
  `chart.html` chỉ còn chuyển hướng về `index.html` (link cũ).
- **Khung ứng dụng (`index.html` + `js/shell.js`)**: thanh trên cùng cố định, mỗi trang chức năng chạy trong iframe riêng
  (giữ nguyên khi chuyển trang, không tải lại). Trang chức năng đặt `data-page="<id>"` trên `<html>`; mở thẳng sẽ tự chuyển
  về `index.html#<id>`. Trong khung, `<html>` có class `embedded` và `.topbar` của trang bị ẩn (khung hiện tiêu đề và
  `#status-dot`/`#status-text` của trang). Thêm trang mới: thêm vào `PAGES` trong `js/auth.js`. Chuyển trang trong code
  dùng `VST.nav.open('dashboard.html?symbol=HPG')` (link `<a href>` nội bộ được chặn và đi qua khung tự động; link `blob:`/`data:` để tải file thì không).
  Thanh tab `#shell-nav` (trong vỏ `#shell-navwrap`, nền khi rê chuột chỉ áp với `@media (hover: hover)` để màn cảm ứng không giữ tab vừa chạm trông như đang mở) cuộn ngang: mép mờ khi còn tab khuất (`.can-l`/`.can-r`), con lăn chuột dọc cuộn ngang; từ 900px khi tab tràn (`.over`) có nút `<` `>` (`#shell-nav-prev`/`#shell-nav-next`, mờ khi hết chỗ cuộn); 900–1599px nút Đăng xuất chỉ còn biểu tượng.
  **Bốn thị trường**: thanh trên cùng có 1 ô `#shell-mkt` (lớp CSS `shell-mkt-`: nút `.shell-mkt-cur` hiện thị trường đang chọn, rê chuột (`pointerType` mouse) hoặc chạm → bảng `.shell-mkt-menu` 4 mục `.shell-mkt-item` Chứng khoán VN | Forex & Vàng | Coin | Chứng khoán Mỹ; `VST.auth.MARKETS`: `home` trang mở lần đầu, `dock` 4 ô thanh dưới điện thoại, `chart` mã mở ở Đồ thị kỹ thuật khi mã đang xem thuộc thị trường khác);
  từ 900px tên web | ô thị trường | hàng tab `#shell-navwrap` (co giãn) | trạng thái, nút nằm cùng **1 dòng** (900–1499px trạng thái chỉ còn chấm màu); hàng tab `#shell-nav` chỉ hiện các trang của thị trường đang chọn (`PAGES[].markets`, mặc định `['vn']`, hàm `VST.auth.marketsOf`; nhãn ngắn trên tab = `PAGES[].tab`). Bấm một thị trường → mở lại trang đã xem gần nhất của thị trường đó
  (lưu `localStorage` `vst.shell.market.v1` = `{ market, last }`); tài khoản chỉ được mở trang của 1 thị trường thì ẩn hàng nút. Đồ thị kỹ thuật, Đọc báo dùng chung mọi thị trường (`VST.dashboard.marketOf()` cho biết mã đang xem thuộc thị trường nào).
  Trang của Forex & Vàng / Coin có `PAGES[].perm` = `forex` / `crypto`: dùng chung quyền của trang tổng quan thị trường đó (`canOpen` kiểm `perm || id`; trang Quản trị không hiện cột riêng cho các trang này), không cần đổi Supabase.
  Forex & Vàng: Tổng quan (`forex`), Đồ thị kỹ thuật, Quant (`fx-quant`), Đọc báo, Vĩ mô. Coin: Tổng quan (`crypto`), Đồ thị kỹ thuật, Quant (`cr-quant`), Đọc báo.
  Thứ tự tab mọi thị trường theo Chứng khoán VN (`MARKETS[].order`, kiểm ở `tests/permissions.test.js`). Từ 18/12/2026 Quant Forex & Vàng / Coin có tab Xếp hạng chiến lược, Cảnh báo
  (`js/signals-page.js`), Lọc cặp (`js/scan-page.js`) / Lọc coin (`js/crypto-scan-page.js`, lớp `.qt-crs`), Backtest (`js/backtest-page.js`, lớp `.qt-bt`: một mã, đòn bẩy, bán khống, tối ưu tham số);
  `fx-scan`, `fx-backtest`, `fx-signals`, `cr-scan`, `cr-backtest`, `cr-signals` chỉ còn file chuyển hướng + `PAGE_ALIAS`. Các bộ máy nhúng nhận `IN_QUANT = /quant$/.test(data-page)`.
  **Chứng khoán Mỹ** (thị trường thứ tư, `MARKETS` id `us`, trang có `data-market="us"`): Tổng quan (`us`, `us.html` + `js/us-page.js`, lớp CSS `usp-`: chỉ số Mỹ, độ rộng S&P 500,
  11 ngành theo ETF SPDR, top tăng giảm, tổng quan từng mã `us.html?symbol=AAPL`), Bản đồ nhiệt (`us-heatmap`, `js/us-heatmap-page.js`), RRG (`us-rrg`, dùng chung `js/rrg-page.js`, `VST.config.rrg.us`),
  Quant (`us-quant`, có tab Xếp hạng chiến lược, Cảnh báo, Lọc mã; `us-scan.html` chỉ còn chuyển hướng), Danh mục giả lập (`us-paper`, dùng chung `js/paper-page.js`), Đồ thị kỹ thuật, Đọc báo.
  Trang con dùng quyền `perm: 'us'`; riêng `us-paper` có `perm: 'paper'` + `also: 'us'` (cần cả hai mục, vì lưu chung bảng `paper_portfolios` với RLS `has_page('paper')`; dòng Mỹ có `config.market = 'us'`, trang VN bỏ qua các dòng này).
  Mã Mỹ: `js/us-universe.js` (`VST.usUniverse`, sinh bằng `tools/build_us_universe.py`: S&P 500 + Nasdaq 100 cuối 2025, ETF, chỉ số, 11 ngành); mã nội bộ trùng mã VN thêm đuôi `US` (CAT → `CATUS`, BRK.B → `BRKB`),
  hiển thị bằng `VST.assets.display(mã)`; `VST.assets.us(mã)` / `usFromTicker` / `usList`; ô tìm mã (`A.search`) tìm chung VN, Forex & Vàng, Coin, Mỹ. `js/us-market.js` (`VST.usMarket`) thuần:
  phiên NYSE theo giờ New York (ngày nghỉ ghi sẵn tới hết 2027), thay đổi theo kỳ, độ rộng, top tăng giảm. Phí Mỹ: `VST.assetQuant.costs('usstock')` (0,05% mỗi chiều, không thuế, T+0, bán khống được, lô 1 cổ phiếu).
  Bảng giá Nasdaq (`screener()`) lỗi → thử lại 1 lần rồi `partial: true` = giá Yahoo của ~520 mã (`quotes`, 4 nhóm song song) ghép vốn hóa / KL lưu lần trước (IndexedDB `us.screener.v1`, hàm thuần `rowsFromQuotes`).
  Dữ liệu `VST.UsSource` (`data.js`) qua edge function `vst-us` (Yahoo Finance nến + giá, Nasdaq screener; giá chậm ~15 phút, điều chỉnh tách cổ phiếu nhưng không điều chỉnh cổ tức). Kiểm thử: `node tests/us-market.test.js`.
  **Điện thoại (< 768px)**: thanh điều hướng dưới `#shell-dock` (lớp `body.has-dock`, ẩn hàng tab trên `#shell-navwrap`): 4 trang chính của thị trường đang chọn (`MARKETS[].dock`; Chứng khoán: Tổng quan / Bảng giá / Đồ thị / Đọc báo; trang đang mở ngoài 4 trang này thay ô cuối) + nút "Tất cả" mở bảng `#shell-more` mọi trang được cấp, nhóm theo thị trường (có nút mở ô tìm nhanh).
  **Trang chạy ngầm tự dừng**: `auth.js` đè `document.hidden` / `visibilityState` trong iframe không có class `active` (coi như tab bị ẩn), `shell.js` `activate()` phát `visibilitychange` cho iframe đổi trạng thái →
  hẹn giờ làm mới, giá realtime SSI, Radar… của trang ngầm dừng, quay lại thì chạy tiếp. Không dừng (`VST.auth.pausable`): Quant của 4 thị trường (vì tab Cảnh báo), và `crypto` / `forex` khi còn cảnh báo giá chưa báo.
  Trang Xếp hạng cơ bản lấy giá cuối bằng `MarketSnapshotSource` (3 lệnh) khi phiên cuối đã có số liệu cả sàn, mã thiếu / trong phiên mới tải nến từng mã.
  Trang trong khung đang tải (iframe mới / đổi địa chỉ, `frames[id].loading`) → vạch tiến trình mảnh `#shell-progress` trên cùng vùng trang (tự tắt sau 20 giây nếu trang không báo nạp xong).
  **Chia đôi màn hình** (từ 1200px, `setupSplit` / `applySplit` / `setSplit` trong `shell.js`): nút `#shell-split-btn` (tạo bằng JS cạnh nút giao diện, cũng có lệnh trong ô tìm nhanh) ghim trang đang mở sang nửa phải (iframe lớp `.split-r`, `.shell-frames.is-split`);
  chọn trang khác thì trang đó nửa trái; bấm tab trang ghim = xem cả màn hình; vạch `.shell-split-bar` kéo đổi tỷ lệ 25–75% (`--split`, `localStorage` `vst.shell.split.v1`), nhấn đúp chia đều. `auth.js` coi `.split-r` là đang hiện (không tự dừng).
  Kéo một tab của thanh thả vào ô `.shell-split-drop` (nửa phải) hoặc lệnh "Ghim bên phải: <trang>" trong ô tìm nhanh → `pinPage(id)` (trang chưa mở thì tạo khung rồi trả trang trái); trang ghim nhớ ở `vst.shell.split.v1` `{ pos, id }`, mở lại sau 2,5 giây (`restoreSplit`).
  Phím `Alt+\\` (`auth.js` `isSplitKey`, `VST.shell.split`) bật / tắt chia đôi; lệnh "Đổi bên hai trang" (`swapSplit`).
  **Liên kết mã**: khi chia đôi, `VST.nav.open('<trang ghim>.html?symbol=…')` từ trang bên trái chỉ đổi mã ở trang ghim (viền `.split-flash`), không chuyển trang bên trái (bấm tab vẫn mở cả màn hình).
  **Chuyển tab bằng phím**: `Alt+1…9` (theo `e.code` Digit1–9, cả trong trang con — `auth.js` `tabKey` gọi `VST.shell.tab(n)`) mở tab thứ n của hàng tab thị trường đang chọn; chú thích tab ghi "(Alt+n)".
  **Bảng phím tắt**: phím "?" (ngoài ô nhập, cả trong trang con — `auth.js` `isHelpKey` gọi `VST.shell.help`) → hộp `#shell-help` (tạo bằng JS, danh sách `HELP` trong `shell.js`; thêm phím tắt mới thì ghi vào đây).
  **Kiểm tài khoản khi mở trang con**: `guard()` dùng hồ sơ khung vừa kiểm (`VST.auth.verified()`, ≤ 5 phút) nên trang hiện ngay; trang quản trị luôn hỏi máy chủ; đổi tab không hỏi lại quá 1 lần/phút. Khối còn "Đang tải…" mà nguồn lỗi: `VST.ui.boxesFailed([id], câu lỗi)` (`auth.js`).
  Khung mở lại `overview.html?symbol=` / `us.html?symbol=` khi trang đang chạy → `VST.pageNav` đổi mã, không tải lại trang.
  Trang mặc định của khung = `overview` (Tổng quan); `index.html?symbol=` (link cũ) mở `dashboard`.
  **Lệnh trong ô tìm nhanh**: gõ ">" (hoặc ≥ 2 chữ tên lệnh) → lệnh của khung (`paletteCommands` / `runCommand` trong `shell.js`, kết quả `kind: 'cmd'` của `VST.palette.search` với `src.commands`): giao diện tối/sáng/hệ thống, mật độ, màu nhấn, toàn màn hình, hiệu ứng nhện, tải lại trang đang mở, bảng phím tắt. Ô trống hiện tối đa 4 mục mở gần đây (`src.recent`, `VST.palette.remember`, `localStorage` `vst.palette.recent.v1`) rồi các trang. Kiểm thử: `node tests/palette-cmd.test.js`.
  Bảng có dòng `tr[tabindex]`: mũi tên lên / xuống, Home / End chuyển dòng (`sym-menu.js`).
  **Ô tìm nhanh** (không có nút trên thanh khung): `Ctrl/⌘+K` hoặc "/" (cả khi đang ở trong trang con — `auth.js` bắt phím,
  `VST.nav.palette()` mở từ trang con) → lớp phủ `#shell-palette`; kết quả từ hàm thuần `VST.palette.search` (`js/palette.js`:
  mã trong `VST.universe` + phái sinh → "Đồ thị kỹ thuật"/"Phân tích mã" (= `dashboard.html?symbol=…&tab=analysis`), mã phổ biến (danh mục theo dõi, rổ chỉ số) lên trước;
  trang theo nhãn/`desc` trong `PAGES`, không dấu). Mỗi trang trong `PAGES` nên có `desc` (hiện ở ô tìm và lối tắt Tổng quan).
  **Trang Tổng quan** (`overview.html`, lưới bento `.ov` 1 → 4 → 6 cột): `js/overview.js` hàm thuần (`quote`, `withLive`, `movers`,
  `breadth`, `spark` đường SVG nhỏ, `session` trạng thái phiên HOSE (ngày lễ theo `VST.marketClock` nếu trang nạp `market-clock.js` — overview.html có nạp — thì "Nghỉ lễ …", Radar không chạy), `greeting`, `boardRows`/`breadthBy` độ rộng theo sàn, `dateKey`), `js/overview-page.js` logic trang (cấu hình
  `VST.config.overview`): chỉ số + đường giá, **Độ rộng** HOSE/HNX/UPCoM + VN30 (tăng/đứng/giảm, số mã trần/sàn, GTGD; giá cả sàn = `VST.MarketSnapshotSource`
  của phiên nến VN-Index cuối, chưa có dữ liệu ngày đó (trong phiên) → giá đóng cửa phiên trước làm tham chiếu + giá realtime SSI cho mọi mã HOSE và HNX/UPCoM theo GTGD, `board.realtimeMax`),
  **Tác động chỉ số** (`js/impact.js`, nút VN-Index | VN30 lưu `vst.overview.v1` `impact`): VN-Index = VNINDEX_tc × ΔP × Q / Σ(P_tc × Q) toàn HOSE (Q = `shares` của ratios.json,
  `FundamentalSource.getAllRatios`); VN30 tính theo vốn hóa điều chỉnh (free-float, giới hạn tỷ trọng) mà không có nguồn → `fitWeights` ước lượng trọng số từ `impact.fitDays` phiên
  (bình phương tối thiểu + ridge kéo về vốn hóa giới hạn `cap`, w ≥ 0, báo R²); chân thẻ so tổng điểm với mức thay đổi thật của chỉ số. **Radar** (`js/radar.js`, `VST.radar.Radar`
  hàm thuần nhận từng tin giá SSI; ngưỡng ở `VST.config.overview.radar`): quét VN30 + danh mục + mã GTGD lớn nhất (`radar.max`), sự kiện GTGD đột biến, tăng/giảm tốc, mua/bán chủ động
  áp đảo, vùng cầu/cản (đáy/đỉnh 20 phiên ± ATR), lệnh khớp lớn, Đỡ giá/Chặn giá = lệnh kê mua/bán lớn trong 3 bước giá (xuất hiện / bị hủy / bị đánh hết – ăn hết); chỉ khi trang mở trong giờ khớp lệnh liên tục (ATO/ATC chỉ ghi trạng thái),
  không có khối ngoại/thỏa thuận; giờ hiện theo giờ VN; lưới mã sáng màu theo loại (`.k-<loại>`, `--rd-*` suy từ màu giá: phía mua họ xanh lá, phía bán họ đỏ, GTGD vàng, vùng cầu/cản = màu sàn/trần; tối đa `radar.maxLit` ô sáng, `freshMs` đầu tô kín rồi chỉ nền nhạt + viền) + vạch quét xanh ngọc, bấm mã → tổng quan mã. Lớp CSS của Radar dùng tiền tố `rdr-`
  (`.rd-*` là trang Đọc báo, `.mc-*` là trang Vĩ mô, `.scan` là trang Lọc mã — đặt tên lớp mới phải kiểm tra trùng trong `style.css`). Kiểm thử: `node tests/market.test.js`.
  thẻ **Khối ngoại** toàn thị trường (`.ov-foreign-tile`, thay thẻ Danh mục theo dõi cũ; danh mục `vst.priceboard.v1` vẫn được Radar quét): 20 phiên mua − bán ròng 3 sàn = `ForeignSource.getMarket` (API finfo VNDirect `/v4/foreigns?q=tradingDate:<ngày>` theo ngày giao dịch của nến VN-Index, đọc hết các trang, cộng mọi mã; tổng ngày đã xong lưu `localStorage` `vst.foreign.market.v1`; `getHistory` của một mã cũng lấy VNDirect trước. VNDirect lỗi thì `_vnd` nghỉ 1,5 giây rồi thử lại; vẫn lỗi mới dùng kho, kết quả có `backup: true` (thẻ một mã ghi rõ là số dự phòng và tự tải lại 3 lần, mỗi 45 giây). Kho vnstock-js chỉ còn dự phòng (`storeSession` dời về phiên trước): ngày ghi thường **lệch 1 phiên** (số phiên D nằm ở ngày phiên sau), bỏ sót phiên, có lúc chép trùng (`dupDays` bỏ cả hai); phiên VNDirect toàn 0 (vd. 23/11/2026) lấy số kho đã dời đúng phiên bằng `fillFromStore` (ghép theo KL mua/bán của mã `calibSymbol`), dòng đó có `src: 'store'`; cộng **chỉ cổ phiếu**: một lệnh lấy 3 dòng tổng `STOCK_HOSE/HNX/UPCOM` cho mọi ngày, thiếu ngày nào mới đọc từng mã `type:STOCK` — không cộng dòng chỉ số, chứng quyền, phái sinh; khóa lưu `vst.foreign.market.v2`), phiên kho chưa có = cộng `q.foreign` realtime SSI các mã đang nhận giá (tạm tính), phiên thiếu số liệu theo nến VN-Index (`ov.foreignDays`); rê chuột / chạm / phím mũi tên chọn cột → hộp `.ov-ftip` ngày, mua, bán, ròng,
  thẻ **Tin thị trường** (`.ov-news-tile`, thay ô Tín hiệu mới + Danh mục giả lập cũ): tin `NewsSource` `overview.news.days` ngày, lọc tiêu đề theo
  `VST.config.overview.news.keywords` (VN-Index, VN30, chứng khoán…) bằng `VST.news.matcher`, tự đọc lại file hôm nay sau `news.refreshMs`; lối tắt các trang; giá realtime
  qua `VST.SsiBoardFeed`. **Tổng quan một mã**: ô nhập mã `#ov-search` trong thẻ lời chào (không chuyển sang Đồ thị kỹ thuật) + hàng chip
  `#ov-chips` Thị trường / tối đa 5 mã xem gần đây (`localStorage` `vst.overview.v1`; từ 768px cùng 1 hàng: lời chào | chip ở khoảng giữa | ô "Tìm kiếm" 220px), `overview.html?symbol=HPG` mở thẳng; `main.ov.sym-mode` ẩn thẻ `.ov-mkt`,
  hiện `#ov-sym.ov-symview` (`display: contents` để thẻ nằm trong lưới; không dùng lớp `.ov-sym` — đó là tên mã trong hàng danh sách). `js/overview-symbol.js` (`VST.SymbolOverview`): thẻ Giá (TC/trần/sàn, KL so với TB20),
  **Dòng tiền trong phiên** (`.ov-s-flow`; từ 1200px Giá | Dòng tiền | Biểu đồ giá cùng 1 hàng, mỗi thẻ 2 cột; chỉ trong ngày): mua/bán chủ động, Lệnh lớn, Siêu lớn **từ đầu phiên**:
  nền = lịch sử khớp lệnh `VST.TradeHistorySource` (`data.js`: máy chủ trung gian `vst-ticks` trước, rồi thử gọi thẳng TCBS; lịch sử chưa phủ tới đầu phiên thì `ov.fillTicks` thêm ước tính từ nến 1 phút cho các phút trước lệnh đầu tiên, `from` = mốc lệnh thật đầu tiên) → lỗi thì ước tính từ nến 1 phút `ov.barTrades`
  (tick rule, `est: true` không tính lệnh lớn/siêu lớn, chú thích "ước tính từ nến 1 phút đến HH:MM"); ghép với lệnh khớp realtime SSI (KL = phần tăng tổng KL giữa 2 tin, như Radar) bằng `ov.mergeFlow` (nền đến mốc `until`);
  lệnh realtime lưu `localStorage` `vst.overview.flow.v1` theo ngày (tối đa `flow.storeSymbols` mã) để tải lại trang không mất; dòng **Khối ngoại** cả phiên = trường 48–51 của tin SSI;
  không có tự doanh (vnstock-js/Vietcap cần máy chủ trung gian), ngưỡng giá trị 1 lần khớp `overview.flow.big/huge`; câu tóm tắt dòng tiền chủ động/tiền lớn/khối ngoại,
  Biểu đồ giá dạng đường SVG chọn kỳ 1T…5N (nhãn đỉnh/đáy, KL, rê chuột xem phiên), Hiệu suất so với VN-Index, Biên độ (biểu đồ đường **trong phiên** từ nến phút
  `getHistoryRange(..., overview.intraday.resolution)`: trục 9:00–14:45 bỏ nghỉ trưa, đường TC đứt nét, chấm lệnh siêu lớn mua/bán bắt được, giá realtime nối cuối; lỗi thì về thanh cao/thấp; 1 tháng, 52 tuần),
  Chỉ số cơ bản, Hội chẩn (`VST.consult`), Khối ngoại (`ForeignSource` 20 phiên qua `ov.foreignDays`: phiên kho không ghi = ô viền đứt "thiếu dữ liệu", phiên hôm nay từ realtime SSI `q.foreign` cập nhật trong phiên; rê chuột / chạm / phím mũi tên chọn cột → hộp `.ov-ftip` ngày, mua, bán, ròng như thẻ Khối ngoại thị trường),
  Sổ lệnh (3 bước giá realtime + **khớp lệnh từ đầu phiên** `ov.tape` = cùng nền với Dòng tiền, hiện **toàn bộ** lệnh từ đầu phiên bằng cuộn ảo (`ov.rowWindow`: chỉ vẽ dòng đang nhìn thấy ± 20, dòng đệm `.vt-pad`), cuộn trong `.ov-tape`, dòng ước tính theo phút chữ nghiêng), Tín hiệu chiến lược 60 phiên,
  Tin tức (`VST.StockNews`), **Cùng ngành** (`.ov-s-peers`, `#ov-s-peersbody`: mã cùng ngành ICB cấp 2 xếp theo vốn hóa = số CP ratios.json × giá đóng cửa phiên cuối đã xong qua `TurnoverSource.snap`, ROE, biên LN gộp, nợ/VCSH, cổ tức, dòng trung vị ngành, thứ hạng vốn hóa; hàm thuần `ov.peers`; bấm mã → mở tổng quan mã đó), **Bông tuyết cơ bản** (`.ov-s-snow`, `#ov-s-snowbody`, `VST.SnowflakeView` truyền vào `SymbolOverview` qua `opts.snow`); nến ngày 5 năm. Hàm thuần thêm ở `js/overview.js`: `PERIODS`, `periodStart`, `perf`, `periodBars`, `range52`, `volume`,
  `foreign`, `foreignDays`, `fundamentals`, `flow`, `barTrades`, `fillTicks`, `mergeFlow`, `tape`, `sessionPos`, `sessionBars`, `peers`, `risk` (biến động tuần / năm hóa, beta, sụt giảm tối đa 250 phiên so với VN-Index — mục "Biến động và rủi ro" dưới bảng Hiệu suất). Trang Tổng quan **không ghi nguồn dữ liệu** (không chú thích nguồn trong thẻ, không chân trang). Chỉ số cơ bản: `VST.FundamentalSource` (`data.js`) — `getRatios` = `data/ratios.json` của kho vnstock-js (ROE, ROA, biên LN,
  nợ/VCSH, cổ tức, số CP theo quý, CORS mở) và `getValuation` = P/E, P/B từ API finfo VNDirect (`ratios/latest`, itemCode 51006/51012), dự phòng TCBS;
  EPS/BVPS suy từ giá và P/E, P/B nếu nguồn không có (đánh dấu *). Kiểm thử: `node tests/overview.test.js`.
  Thẻ **Vòng quay vốn hóa** (GTGD khớp lệnh / vốn hóa) ở cả 2 chế độ: thị trường `.ov-turn-tile` (`#ov-turn`, 3 sàn + 5 ngành ICB cấp 2 có tỷ lệ cao nhất phiên cuối) và
  một mã `.ov-s-turn` (`#ov-s-turnbody`, thêm TB ngành và mã gấp bao nhiêu lần). Vẽ chung bằng `js/turnover-card.js` (`VST.TurnoverCard`: nút khung
  20 phiên | 1 năm (cột tuần) | 3 năm, 5 năm (cột tháng) lưu `localStorage` `vst.turnover.v1` theo thẻ; số chính = tỷ lệ phiên cuối, TB 20 phiên trước, gấp bao nhiêu lần;
  nét đứt = TB khung, cột ≥ `VST.turnover.SPIKE` (1,5) lần TB tô đậm; rê chuột / chạm / phím mũi tên → hộp `.ov-ftip`), hàm thuần `js/turnover.js` (`VST.turnover`),
  dữ liệu `VST.TurnoverSource` (`data.js`): mã = `stock_prices` theo mã 5 năm, vốn hóa = `adClose` × số CP hiện tại (ratios.json), lỗi thì ước tính KL × giá từ nến ngày;
  thị trường = `vnmarket_prices` VNINDEX / HNX / UPCOM (GTGD đổi đơn vị theo tổng GTGD các mã phiên cuối, vốn hóa ngày D = (vốn hóa / điểm chỉ số) ở các phiên mốc —
  phiên cuối + mỗi năm lùi lại, giá điều chỉnh, lưu `vst.turnover.anchor.v1` — nội suy × điểm chỉ số ngày D). Phiên hôm nay chỉ tính sau 15:30. Kiểm thử: `node tests/turnover.test.js`.
  Bố cục thị trường từ 1200px (6 cột, `grid-auto-flow: row dense`): Độ rộng | Tác động chỉ số | Mã trên đường MA (cao 2 hàng, biểu đồ diễn biến giãn lấp chỗ) → Khối ngoại | Vòng quay vốn hóa → Radar (4 cột) | Tin thị trường (2 cột); 768–1199px: Độ rộng | Tác động, rồi Mã trên MA (2 hàng) cạnh Khối ngoại / Vòng quay; điện thoại xếp dọc theo thứ tự HTML.
  Thẻ **Mã trên đường MA** (`.ov-ma-tile`, lớp CSS tiền tố `ov-ma-`): % mã HOSE / HNX / UPCoM / 3 sàn có giá đóng cửa ngày > SMA10/20/50/100/200; nút `#ov-ma-sel` chọn nhiều đường
  = nằm trên **tất cả** đường đã chọn (luôn giữ ≥ 1), bảng tỷ lệ từng đường, biểu đồ diễn biến 20/60/120 phiên (rê chuột / chạm / phím mũi tên, hộp `.ov-ftip`); lựa chọn lưu `vst.overview.ma.v1`.
  Hàm thuần `js/ma-breadth.js` (`VST.maBreadth`: `compute` → mỗi phiên mỗi sàn một bảng đếm 256 ô `(mức << 5) | mặt nạ`, `share(bảng, sel)`, `live` tính tạm phiên đang diễn ra bằng
  tổng k − 1 giá trước + giá realtime); mã chưa đủ phiên cho đường dài nhất đã chọn không vào mẫu, mã không khớp 20 phiên liền bị bỏ (đều ghi ở chân thẻ), phiên không khớp giữ giá trước.
  Giao diện `js/ma-breadth-card.js` (`VST.MaBreadthCard`). Dữ liệu `VST.MaBreadthSource` (`data.js`): kho giá đóng cửa ~330 phiên mọi mã `VST.universe` trong IndexedDB
  (`VST.kvStore`, db `vst-cache`, khóa `mabreadth.v1`); lần đầu / kho cũ hơn 7 ngày tải nến dchart từng mã (10 song song), sau đó mỗi phiên mới chỉ 3 lệnh `MarketSnapshotSource`
  (mã HOSE/HNX có tham chiếu lệch giá đóng cửa trước > 1,5% và mã mới niêm yết thì tải lại nến riêng; UPCoM chờ lần tải lại tuần). Trang chỉ bắt đầu tải sau lượt tải đầu của Tổng quan.
  Kiểm thử: `node tests/ma-breadth.test.js`.
  Thẻ **Bản tin thị trường** (`.ov-bul-tile`, lớp `bul-`, ngay dưới dải chỉ số): bản tin tự sinh theo quy tắc cố định (không gọi AI), hàm thuần `js/bulletin.js` (`VST.bulletin.build(d)` → 7 mục: chỉ số, độ rộng + thanh khoản, mã dẫn dắt, ngành, khối ngoại, kỹ thuật, tâm lý; mục thiếu số liệu thì bỏ; `toText(b, 'full'|'para'|'list')` chữ thuần không ký hiệu định dạng), số liệu gom ở `bulletinData()` trong `overview-page.js` từ các thẻ khác (chỉ tải thêm khối ngoại từng mã 1 lần khi phiên đã xong), thẻ `js/bulletin-card.js` (Sao chép, Tải ảnh), ảnh PNG 1080px vẽ canvas `js/bulletin-image.js`; lưu `vst.overview.bul.v1`. Kiểm thử: `node tests/bulletin.test.js`. **Bản tin tuần** (nút Phiên | Tuần này | Tuần trước cùng thẻ): `js/bulletin-week.js` (`VST.bulletinWeek.collect(s)` gom tuần thứ Hai–Sáu từ nến chỉ số, kho giá đóng cửa của thẻ Mã trên đường MA, GTGD từng phiên, khối ngoại 20 phiên; `build(d)` 6 mục, mục Chiến lược có tỷ trọng tham khảo theo 5 điều kiện), dùng chung `toText` và ảnh; số liệu gom ở `weekData()` trong `overview-page.js`, không gọi mạng thêm. Kiểm thử: `node tests/bulletin-week.test.js`.
  Thẻ **Độ rộng nâng cao** (`.ov-bav-tile`, lớp CSS `bav-` trong `css/market-plus.css` — file CSS riêng của các thẻ bổ sung, chỉ `overview.html` nạp): 6 biểu đồ cùng trục thời gian (đường A/D + chỉ số, dao động McClellan bản tỷ lệ EMA19 − EMA39, chỉ số tổng, đỉnh/đáy mới 20 phiên / 52 tuần, % mã trên MA20/50/200, EMA10 tỷ lệ mã tăng + Zweig Breadth Thrust), rê một biểu đồ thì cả 6 cùng hiện số; câu nhận xét theo quy tắc `reading` (phân kỳ chỉ số – A/D 60 phiên). Hàm thuần `js/breadth-adv.js` (`VST.breadthAdv`), giao diện `js/breadth-adv-card.js`, dùng lại bảng giá của thẻ Mã trên đường MA (`onData`), chỉ tải thêm nến chỉ số; lưu `vst.overview.badv.v1`. Kiểm thử: `node tests/breadth-adv.test.js`.
  Thẻ **Tiền vào / ra theo ngành** (`.ov-sfl-tile`, lớp `sfl-`): tiền vào = GTGD mã tăng, tiền ra = GTGD mã giảm, cộng theo ngành 1/5/10/20 phiên + lưới luân chuyển ngành × phiên, bấm ngành → cột từng phiên và mã hút / mất tiền. Hàm thuần `js/sector-flow.js` (`VST.sectorFlow`), giao diện `js/sector-flow-card.js`, dữ liệu `VST.SectorFlowSource` (`data.js`, giá cả sàn từng phiên, IndexedDB `sflow.v1`, chỉ tải khi thẻ sắp vào khung nhìn). Kiểm thử: `node tests/sector-flow.test.js`.
  **Báo cáo mã 1 trang** (nút `#ov-s-report` ở Tổng quan mã, chỉ cổ phiếu): hàm thuần `js/symbol-report.js` (`VST.symbolReport.build(d)` chấm 4 nhóm Kỹ thuật 40% / Cơ bản 25% / Định giá 20% / Dòng tiền 15% theo quy tắc cố định, nhóm thiếu số liệu thì bỏ và chia lại trọng số; Tích cực ≥ 65 và kỹ thuật ≥ 50, Trung lập ≥ 45, Thận trọng; `render(r, { logo })` → một tờ A4), kiểu riêng nền sáng `css/symbol-report.css` (chỉ tài liệu báo cáo nạp), lớp phủ + In / lưu PDF `js/symbol-report-view.js` (nạp `tech-report.js`, `symbol-report.js` khi bấm lần đầu; tab Blob tự in), số liệu gom ở `SymbolOverview.reportData()` từ các thẻ đã tải. Kiểm thử: `node tests/symbol-report.test.js` (số liệu giả lập `tests/sample-report.js`).
  **Báo cáo thị trường 1 trang** (nút `#ov-mkt-report` ở thẻ Bản tin): `js/market-report.js` (`VST.marketReport.build/render`), gộp bản tin phiên, nhiệt kế, nhịp thị trường, RS từ các thẻ đã tải, cùng lớp phủ và CSS với báo cáo mã (lớp `mr-`). Kiểm thử: `node tests/market-report.test.js`.
  **Báo cáo danh mục theo dõi** (nút `#ov-watch-report` ở thẻ Bản tin thị trường): `js/watch-report.js` (`VST.watchReport.build/render`, mỗi mã một dòng: giá, %, xu hướng, RSI, KL, hỗ trợ / kháng cự, điểm kỹ thuật = `VST.symbolReport.scoreTech`; nhận xét chung, mã cần chú ý; tối đa 30 mã của `vst.board.v1`, chưa có thì danh mục Bảng giá), cùng lớp phủ và CSS với báo cáo mã (`open(tên, collect, { script, api, file, empty })`). Kiểm thử: `node tests/watch-report.test.js`.
  Thẻ **Sức mạnh giá RS** (`.ov-rsr-tile`, lớp `rsr-`): xếp hạng RS 1–99 kiểu IBD tự tính (40% lợi suất 63 phiên + 20% mỗi kỳ 126 / 189 / 250, thứ hạng phần trăm trong mọi mã), xem Dẫn đầu / Tăng hạng nhanh / RS dẫn trước giá / Yếu nhất / Theo ngành (trung vị RS, % mã trên MA50 12 mốc cách 5 phiên), lọc sàn và GTGD, Xuất CSV. Hàm thuần `js/rs-rating.js` (`VST.rsRating`), giao diện `js/rs-rating-card.js`, dùng lại kho giá của thẻ Mã trên đường MA; hạng mới nhất lưu `vst.rs.v1`, đọc bằng `VST.RsRatingCard.saved(mã)` (nhãn RS ở Tổng quan mã, báo cáo mã). Kiểm thử: `node tests/rs-rating.test.js`.
  Thẻ **Nhiệt kế thị trường** (`.ov-mhl-tile`, lớp `mhl-`, ngay trên Bản tin): điểm 0–100 + tỷ trọng cổ phiếu tham khảo, gộp 5 phần (xu hướng 25%, nhịp 25%, độ rộng 20%, đà độ rộng 15%, đỉnh/đáy mới 15%), hàm thuần `js/market-health.js` (`VST.marketHealth.build/zone/describe`), giao diện `js/market-health-card.js`; lấy số liệu từ `bavCard.cnt` và `mtmCard.res` (`onData`), không gọi mạng riêng; điểm vào mục Tâm lý của bản tin phiên. Kiểm thử: `node tests/market-health.test.js`.
  Thẻ **Nhịp thị trường** (`.ov-mtm-tile`, lớp `mtm-`): trạng thái VN-Index kiểu O'Neil (Xu hướng tăng xác nhận / chịu áp lực / điều chỉnh) từ ngày phân phối và ngày bùng nổ theo đà, biểu đồ tô nền theo trạng thái 6T / 1N / 3N, lần đổi trạng thái, kiểm chứng quá khứ (lợi suất 20 phiên sau, theo nhịp so với mua và giữ). Hàm thuần `js/market-timing.js` (`VST.marketTiming`, tham số `PARAMS`), giao diện `js/market-timing-card.js`, 1 lệnh nến VN-Index 10 năm khi thẻ sắp vào khung nhìn, chỉ xét phiên đã đóng cửa. Kiểm thử: `node tests/market-timing.test.js`.
  **Trang xem thử bố cục** `tests/preview.html` + `tests/preview.js`: vẽ các thẻ này bằng số liệu giả lập, không cần đăng nhập (`?theme=light`, `?only=bul,bav` chỉ vẽ vài thẻ, `?report=1` mở báo cáo mã, `?report=watch` báo cáo danh mục, `?report=market` báo cáo thị trường).
  Thẻ **Nổi bật phiên** (`.ov-hot-tile`, lớp CSS `ov-hot-`, `ov-liq-`; dưới Radar | Tin thị trường, rộng hết hàng từ 768px): thanh khoản phiên 3 sàn / HOSE / HNX / UPCoM so với TB 20 phiên đã chốt trước đó (hàm thuần `ov.liquidity(breadthBy(rows), state.turn.daily, phiên)`, GTGD các phiên cũ lấy từ số liệu thẻ Vòng quay vốn hóa, không gọi mạng thêm; ≥ 1,2 lần xanh, ≤ 0,8 lần đỏ) + danh sách 10 mã Top GTGD / Top KL / Trần / Sàn (`ov.hotList(rows, kind, n)`, nút `#ov-hot-seg` lưu `hot` trong `vst.overview.v1`; trần/sàn xếp theo GTGD) từ `boardRows` (có thêm `vol`) = giá cả sàn + realtime SSI; phiên chưa có giá cả sàn thì chỉ tính mã đang nhận giá realtime (số có ≈). Bấm mã → tổng quan mã. Chưa có lịch sự kiện doanh nghiệp (cổ tức, ĐHCĐ): chưa có nguồn miễn phí kiểm chứng được.
  Thẻ **Sợ hãi & Tham lam** (`.ov-fg-tile`, lớp CSS tiền tố `ov-fg-`, màu 5 mức `ov-fgt-*` chữ / `ov-fgf-*` hình suy từ màu giá như trang Coin; ngay dưới dải chỉ số, rộng hết hàng từ 768px): chỉ số **tự tính** theo cách CNN Fear & Greed,
  6 thành phần tỷ trọng bằng nhau, mỗi thành phần chấm 0–100 = phân vị trong 250 phiên gần nhất (cần ≥ 20 giá trị), chỉ số = trung bình các thành phần có điểm (cần ≥ 3): Đà tăng (VN-Index / SMA125), **Biến động kiểu VIX**
  (VN không có quyền chọn chỉ số nên dùng biến động thực tế 20 phiên năm hóa so với TB 50 phiên của nó, điểm đảo ngược), Khối lượng tăng/giảm (KL VN-Index phiên tăng − phiên giảm / tổng, 20 phiên), Đỉnh/đáy 52 tuần (giá đóng cửa, cộng 10 phiên),
  Mã tăng/giảm (3 sàn, cộng 10 phiên), % mã trên MA50; mức Sợ hãi tột độ ≤ 24, Sợ hãi ≤ 44, Trung lập ≤ 55, Tham lam ≤ 75, Tham lam tột độ. Hàm thuần `js/fear-greed.js` (`VST.fearGreed`: `compute`, `indexRaw`, `marketCounts` hàng đợi đơn điệu, `marketRaw`, `scoreSeries`, `at`, `describe`),
  giao diện `js/fear-greed-card.js` (`VST.FearGreedCard`: đồng hồ, phiên trước / 1 tuần / 1 tháng, thanh điểm từng thành phần, biểu đồ cột 60 / 120 / 250 phiên lưu `vst.overview.fg.v1`, hộp `.ov-ftip`, mục "Cách tính").
  Dữ liệu: nến ngày VN-Index ~3 năm (1 lệnh, chỉ phiên đã đóng cửa sau 15:30) + **bảng giá đóng cửa của thẻ Mã trên đường MA** (`MaBreadthCard` báo qua `opts.onData(store, lỗi)`, không tải thêm); chưa có bảng giá thì tạm tính từ 3 thành phần VN-Index.
  Lịch sử chỉ ~330 phiên của kho nên thành phần 52 tuần chỉ có điểm ở các phiên gần đây; chưa có giá trị trong phiên, chưa dùng khối ngoại. Kiểm thử: `node tests/fear-greed.test.js`.
  Biểu đồ diễn biến có nút 3T / 6T / 1N / 3N / 5N / Toàn bộ (`span` = 60 / 120 / 250 / 750 / 1250 / 0 phiên): khung > 1 năm thì `FearGreedCard` tải nến VN-Index từ năm 2000 (1 lệnh, chỉ khi bấm);
  lịch `compute` = hợp lịch VN-Index và bảng giá (đến phiên cuối của bảng giá), phiên trước bảng giá chỉ có 3 thành phần VN-Index (cột nhạt `rect.part`), vạch đứt `.ov-fg-div` ở `marketFrom` = phiên đầu có thành phần toàn thị trường;
  quá 300 phiên thì gộp cột bằng `buckets` (trung bình nhóm phiên liền nhau, nhóm cuối kết thúc ở phiên mới nhất).
  **Bản một mã** (thẻ `.ov-fg-tile.ov-s-fg` `#ov-s-fgbody` trong Tổng quan mã, sau Biểu đồ giá, rộng hết hàng): `computeSymbol({ bars, index, symbol, isIndex })` với `SYMBOL_COMPONENTS` = đà so MA125, biến động kiểu VIX
  của chính mã, KL phiên tăng/giảm, vị trí trong biên độ 52 tuần (giá đóng cửa 250 phiên), RSI 14 (Wilder, `rsi`), mạnh/yếu so với VN-Index 20 phiên (bỏ khi mã là VN-Index); chấm theo lịch sử của chính mã.
  `FearGreedCard({ mode: 'symbol' })`: `SymbolOverview` gọi `reset(mã)` khi mở mã, `setSeries(mã, nến 5 năm, nến VN-Index, isIndex)` khi có nến (không tải thêm); khung 5N / Toàn bộ tải nến từ 2000 của mã + VN-Index (2 lệnh, chỉ khi bấm); khung lưu `vst.overview.fgsym.v1`.
  Thẻ **Dải định giá** kiểu Bloomberg Price Bands (lớp CSS tiền tố `ov-vb-`, màu `--vb-*`; thị trường `.ov-vb-tile` `#ov-vb` "Dải định giá VN-Index" ngay dưới Sợ hãi & Tham lam, một mã `.ov-s-vb` `#ov-s-vbbody` sau Sợ hãi & Tham lam của mã; rộng hết hàng từ 768px):
  hàm thuần `js/pe-bands.js` (`VST.peBands`: `METRICS` P/E, P/B, P/CF, P/S; `SPANS` 3T / 6T / 1N / 3N / 5N / 10N / Toàn bộ; `fromQuarterly` (số liệu mỗi cổ phiếu 4 quý gần nhất, có hiệu lực sau ngày kết thúc quý + `powerrank.report.histLagDays`), `fromRatios` (bội số theo ngày → số liệu = giá điều chỉnh / bội số, đi bậc),
  `fromFiin`, `compute` (bội số mỗi phiên, TB và σ trong khung, 5 dải = số liệu × (TB ± 2σ, ± σ), bỏ phiên lỗ / bội số quá cao), `table`, `zone`, `bandAt`, `downsample`); giao diện `js/pe-bands-card.js` (`VST.PeBandsCard`: bảng Hiện tại / TB / σ / TB ± σ / mỗi cổ phiếu / giá tại TB ± σ (chỉ tiêu không có số liệu thì không hiện dòng: VN-Index chỉ P/E, P/B), bấm dòng đổi dải,
  chú thích "Giá = … @ P/E …x", biểu đồ SVG giá + 5 dải, hộp `.ov-ftip`; khung + chỉ tiêu lưu `vst.overview.pb.v1` / `vst.overview.pbsym.v1`). Không có "12M Fwd" (cần dự phóng). Dữ liệu: nến từ 2000 + `VST.ValuationHistorySource` (`data.js`): trước hết máy chủ trung gian `vst-val` (gọi hộ Vietcap IQ, `VST.config.valHistory`, gửi access token + publishable key;
  cổ phiếu: bội số 4 quý gần nhất cuối mỗi quý từ ~2018 → hàm thuần `parseVietcap` = EPS, BVPS, SPS, CFPS đồng mỗi cổ phiếu = vốn hóa / bội số / số CP quý mới nhất → đủ P/E, P/B, P/S, P/CF cho mọi tài khoản;
  VN-Index: P/E theo ngày từ 2009, P/B từ ~2016); lỗi thì dự phòng (**chưa kiểm chứng gọi được từ trình duyệt**, TCBS đã đóng API công khai):
  VNDirect `/v4/ratios` lịch sử itemCode 51006/51012 → TCBS `financialratio` theo quý → TCBS `evaluation/historical-chart` (VN-Index dùng `indexPe`/`indexPb`); lỗi hết thì thẻ báo lỗi); admin thêm P/CF, P/S (và P/E, P/B dài hơn) từ bảng `vh` mỗi mã trong snowflake.json
  (`VST.snowflake.perShareHistory`: [[kỳ, EPS, BVPS, CFPS, SPS]] nghìn đồng, 4 quý gần nhất / số cổ phiếu hiện tại; gói thiếu `vh` thì `snowflakeBuild.isFresh` coi là cũ và dựng lại). Kiểm thử: `node tests/pe-bands.test.js`.
  **Thanh trạng thái thị trường** dưới cùng khung (`#shell-ticker`, lớp CSS tiền tố `mt-`, `js/market-bar.js`, nạp sau `shell.js`; chỉ chạy khi `<html>` bỏ `auth-checking`): trạng thái phiên HOSE + đếm ngược tới giai đoạn kế tiếp
  (hàm thuần `js/market-clock.js` `VST.marketClock`: `phase` pre/ato/open/lunch/atc/pt (thỏa thuận 14:45–15:00)/closed, ngày lễ `holidays(năm)` ước tính theo luật (Tết Dương lịch, Tết Nguyên đán cuối năm âm → mùng 4, Giỗ Tổ, 30/4, 1/5, 2/9 + 1 ngày, 24/11 từ 2026, rơi cuối tuần thì bù; lịch âm thuật toán Hồ Ngọc Đức), sửa theo lịch công bố bằng `VST.config.marketHolidays = { add: ['YYYY-MM-DD Tên'], remove }` (`js/config.js`, đang có Tết 2027); `countdown`, `vnTime`; kiểm thử `node tests/market-clock.test.js`),
  dải chỉ số chạy chữ VN-Index / VN30 / HNX / UPCoM / VN30F1M (nến ngày `VndirectSource`, 60 giây trong phiên, 10 phút ngoài phiên, dừng khi tab ẩn; rê chuột dừng chạy, `prefers-reduced-motion` thì đứng yên), bấm → Đồ thị kỹ thuật; giờ VN.
  **Cài lên điện thoại (PWA)**: `manifest.webmanifest` (tên, màu nền đen, biểu tượng `img/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` vẽ lại từ favicon, lối tắt Bảng giá / Đồ thị / Tổng quan) + `sw.js` ở gốc,
  đăng ký bằng `js/pwa.js` (chỉ `index.html`, `login.html`, trang trên cùng, https/localhost). Service worker chỉ chạm tệp tĩnh cùng nguồn: CSS/JS/ảnh có `?v=` lấy bộ nhớ trước (mỗi tệp giữ bản mới nhất), HTML và tệp không `?v=` lấy mạng trước, mất mạng dùng bản đã lưu;
  **không bao giờ** lưu dữ liệu giá / Supabase / yêu cầu khác nguồn, bỏ qua `_check`/`_clock`, video, JSON. Đổi cách lưu thì tăng `CACHE` trong `sw.js`. Kiểm thử: `node tests/pwa.test.js`.
  **App Android (APK cài ngoài)**: thư mục `android-app/` = vỏ Capacitor (ghim `@capacitor/core|android|cli@9.2.0`, `@capacitor/browser@9.0.2`, cần Node 24; **chỉ dùng để build APK, web vẫn không npm**): `capacitor.config.json` mở thẳng
  `server.url` = trang GitHub Pages (sửa web là app có ngay), user agent thêm `ThaoChiApp` (`pwa.js` không đăng ký service worker trong app để HTML luôn đi qua cầu nối app), `www/offline.html` = trang báo mất mạng;
  `android/` là dự án Android đã sinh (chỉ quyền INTERNET, `allowBackup=false`, biểu tượng vẽ từ `img/icon-maskable-512.png`); tệp sinh lại bởi `npx cap sync android` nằm trong `.gitignore`.
  Trong app, `data.js` `fetchOnce` gặp lỗi mạng (thường do CORS) thì gọi lại bằng plugin gốc `CapacitorHttp` (`nativeHttp()` lấy `Capacitor` của trang trên cùng; không bật vá `fetch` toàn cục), Đọc báo đọc thẳng RSS, Vĩ mô gọi thẳng nguồn không bật CORS (trang mở từ `server.url` không có `@capacitor/core` nên `Capacitor.Plugins` trống: gọi plugin bằng cầu nối `Capacitor.nativePromise(tên plugin, hàm, tham số)`); link ra trang ngoài (khác nguồn web, http/https, không `download`) và `window.open` tới trang ngoài mở trong khung nổi Custom Tabs bằng plugin `@capacitor/browser` (`auth.js` `VST.app.openExternal`, plugin lỗi thì mở như cũ);
  ngoài app web giữ nguyên hành vi (`VST.http.inApp()`). Kiểm thử: `node tests/app-native.test.js`.
  Build: `.github/workflows/android-apk.yml` (push main có đổi `android-app/`, tag `app-v*`, hoặc chạy tay) → APK ký bằng khóa trong mục bí mật `ANDROID_KEYSTORE_BASE64` + `ANDROID_KEYSTORE_PASSWORD` (bí danh `thaochi`),
  đăng Releases (link cố định `releases/latest/download/ThaoChiStock.apk`); pull request chỉ build thử. **Không commit keystore/mật khẩu**; mất khóa thì bản mới không cài đè được bản cũ.
  Biểu tượng trang `img/favicon.svg` (`<link rel="icon">` ở mọi trang, ngay sau preconnect fonts.gstatic).
  Con nhện hiệu ứng (`VST.spider`, `js/spider.js`): canvas `#shell-fx` phủ vùng trang (pointer-events: none), nhảy liên tục
  giữa các khung của tab đang mở (danh sách `SELECTOR` trong `spider.js`), chỉ vẽ lúc nhảy, ngừng khi tab ẩn; nút bật/tắt
  `#shell-fx-btn` lưu `localStorage` `vst.fx.spider` (dùng chung mọi trang), tự tắt khi `prefers-reduced-motion`.
  **Thông báo phiên bản mới**: phiên bản = số `?v=` của `shell.js`; khung gắn `_v=<phiên bản>` vào địa chỉ iframe (lấy HTML trang con mới),
  cứ `VST.config.versionCheckMs` (và khi quay lại tab, tối đa 1 lần/phút) đọc lại `index.html` qua `VST.VersionSource` (`data.js`,
  `parse` = số `?v=` lớn nhất) — lớn hơn bản đang chạy thì hiện thanh `#shell-update` ("Tải lại" mở `index.html?_v=<mới>#<trang>`,
  "×" ẩn đến khi có bản mới hơn nữa). Vì vậy việc đổi `?v=` ở mọi file HTML mỗi lần sửa là bắt buộc. Kiểm thử: `node tests/version.test.js`.
- **HTML/CSS/JS thuần, không build**: không npm, không bundler, không framework.
  Thư viện ngoài chỉ nạp qua CDN, **ghim phiên bản cụ thể** (ví dụ `lightweight-charts@4.2.3`).
  Mở `index.html` qua một web server tĩnh bất kỳ là chạy được.
- **Chống bộ nhớ đệm cũ**: mọi `css/…` và `js/…` trong các file HTML đều có `?v=YYYYMMDD`.
  Mỗi lần sửa CSS/JS phải **đổi số này ở tất cả file HTML** (cùng một giá trị), nếu không trình duyệt
  có thể chạy HTML mới với JS/CSS cũ (GitHub Pages cho cache 10 phút).
- **Tách file rõ ràng**:
  - `css/style.css` — toàn bộ style (riêng trang Quét mẫu hình có thêm `css/patterns.css`).
  - `js/clock.js` — **đồng hồ chuẩn**: nạp trong `<head>` mọi trang ngay sau `theme.js`, trước mọi script khác; thay `window.Date` bằng lớp con
    cộng độ lệch giờ máy so với máy chủ (máy người dùng chạy sai giờ, vd. nhanh 15 phút) cho `Date.now()` / `new Date()` không tham số → mọi code
    (giờ phiên, Radar, Dòng tiền, thư viện biểu đồ, Supabase) tự dùng giờ đúng, không cần sửa từng chỗ. Độ lệch lưu `localStorage` `vst.clock.v1`
    (áp ngay khi nạp trang, trang con nhận qua `storage`); khung đo lại bằng `VST.ClockSource` (`data.js`, HEAD `index.html` đọc tiêu đề `Date`)
    khi vào web và mỗi lần kiểm phiên bản; lệch < 2 giây bỏ qua. Giờ máy thật: `VST.clock.realNow()`. Kiểm thử: `node tests/clock.test.js`.
  - `js/tips.js` — **chú thích nổi** (`VST.tips`): nạp sau `clock.js` (ngay sau `pane-max.js`) ở mọi trang; trên máy có chuột thay chú thích xám mặc định của thuộc tính `title`
    bằng hộp `.vst-tip` (màu `--tip-*`, hiện sau 380 ms, Tab tới phần tử cũng hiện; đuôi "(Alt+S)" / "(Ctrl+K)" / "(?)" vẽ thành `<kbd>`).
    Lúc rê chuột `title` được cất tạm vào `data-vst-tip` và trả lại ở `pointerdown`, nên code đọc `el.title` khi bấm vẫn đúng — nhưng muốn chắc thì lưu giá trị
    vào `data-*` riêng (vd. `data-sector` ở Bản đồ nhiệt). `data-native-tip` trên phần tử / tổ tiên = giữ chú thích gốc.
    Chữ bị cắt "…" (`text-overflow: ellipsis`) không có `title` cũng tự hiện đủ chữ khi rê chuột (`data-vst-auto`). Đổi sáng / tối có chuyển màu mượt (`html.theme-anim`). Kiểm thử: `node tests/tips.test.js`.
  - `js/pane-max.js` — **phóng to khung** (`VST.paneMax`): nạp ngay trước `tips.js`; máy tính có chuột từ 900px, nhấn đúp vào h2 đầu tiên của một `.panel` → khung `.pane-maxed` phủ vùng trang
    (chỗ cũ giữ bằng `.pane-ph` chép vị trí lưới / kích thước), nút `.pane-max-x` "Thu nhỏ" / Esc / nhấn đúp lần nữa để trả lại; phát `resize` cho biểu đồ đo lại.
    Không áp ở Đồ thị kỹ thuật (`body.fa`) và khung có `data-no-max`.
  - `js/sym-menu.js` — **menu chuột phải trên mã** (`VST.symMenu`): nạp ngay sau `tips.js`; máy tính có chuột, chuột phải / phím menu vào phần tử có `data-sym` hoặc `data-symbol`
    → Đồ thị kỹ thuật, Tổng quan mã (VN `overview.html`, Mỹ `us.html`), Phân tích hội chẩn, Thêm vào danh mục theo dõi (`vst.board.v1`), Sao chép mã; Shift + chuột phải = menu gốc.
    Trang Coin (`data-market="cr"`) bỏ qua; Forex chỉ Đồ thị + Sao chép. Mã mới hiện trên trang nên gắn `data-sym` để có menu. Kiểm thử: `node tests/sym-menu.test.js`.
    Cùng file: **thẻ xem nhanh** `.sym-pv` khi giữ chuột ~0,65 giây trên mã (trang CK VN có `data.js`): giá cuối, thay đổi, 1T / 3T, KL/TB20, đường giá 3 tháng (`VndirectSource` nến ngày, nhớ 5 phút; hàm thuần `summary`, `spark`);
    Chuột phải vào hàng tiêu đề (`thead`) của bảng → Sao chép bảng (TSV, dán vào Excel) / Tải CSV (hàm thuần `toTsv`, `toCsv`; chỉ các dòng đang hiện, bảng có `data-no-copy` bỏ qua).
    bỏ qua Đồ thị kỹ thuật, Bảng giá, bản đồ nhiệt / dòng tiền, phần tử có `title`, vùng `data-no-preview`; tắt bằng lệnh trong ô tìm nhanh (`localStorage` `vst.symPreview` = `off`).
    Tiêu đề cột sắp xếp được: đặt `data-sort` (+ `aria-sort` khi đang xếp) trên `th` trong `.panel` là tự có con trỏ tay, màu nhấn cột đang xếp, ↕ khi rê chuột.
    Trạng thái đang tải / trống / lỗi trong ô dùng `.state-msg is-loading|is-empty|is-error` (thay `<p class="dim">Đang tải…`).
  - `js/config.js` — hằng số cấu hình (danh sách mã, chu kỳ làm mới, khung thời gian).
  - `js/data.js` — lớp lấy dữ liệu. **Mọi lệnh gọi mạng chỉ nằm ở đây.** Đổi nguồn dữ liệu
    = viết lớp mới cùng giao diện (`getHistory`, `getHistoryBatch`) rồi đổi một dòng trong `app.js`. `MarketRouter.getHistoryRange` chuyển tới nguồn VN.
    **Gộp request trùng**: `fetchBody` (GET không header riêng) giữ lượt tải đang chờ theo địa chỉ trong `sharedMap('__vstInflight')` → nhiều ô / nhiều trang trong khung gọi cùng địa chỉ cùng lúc chỉ tải 1 lần (bên sau nhận bản sao JSON); xong là bỏ, không phải bộ nhớ đệm.
    **Bộ nhớ nến ngày dùng chung** `VST.DailyBarCache`: `VndirectSource.getHistoryBatch` với lô nến ngày ≥ 100 mã (Lọc mã, RRG, Bản đồ nhiệt, Cảnh báo, Quant…) dùng lại nến đã tải ở trang khác (`sharedMap('__vstDailyBars')`)
    hoặc lần mở web trước (IndexedDB `vst-cache`/`kv`, khóa `dbars.v1.<MÃ>`, Float64Array; `kvStore` có `getMany`/`setMany`); trả đúng nến từ ngày được hỏi. Còn tươi (`fresh`): 8:30–15:30 thứ Hai–Sáu giờ VN chỉ 4 phút,
    ngoài giờ thì bản tải sau 15:30 dùng tới 8:30 ngày làm việc kế tiếp; lô nhỏ (thanh chỉ số, danh mục) luôn tải mới. Kiểm thử: `node tests/daily-cache.test.js`.
    **Việc dùng chung giữa các trang** `shareOne(map, key, start)`: lượt đang chạy giữ trong `sharedMap`, trang chủ việc bị đóng (`pagehide`) thì báo lỗi mạng cho trang đang chờ, quá 90 giây thì bỏ. `fetchOnce` có hạn 10 giây tới tiêu đề và 45 giây cho phần thân.
    `MarketSnapshotSource`: 3 sàn tải cùng lúc, bộ nhớ ngày dùng chung mọi trang (`__vstSnapDays`), phiên đã chốt (`settled`: ngày trước, hoặc hôm nay sau 16:00) giữ 3 phiên trong IndexedDB `snap.v1`; `ratios.json` cũng dùng chung (6 giờ). `DataError.kind` có giá trị = lỗi mạng / máy chủ (khác "không có dữ liệu"). Kiểm thử: `node tests/net.test.js`.
    GitHub Actions / máy chủ không tính sẵn được từ VNDirect (VNDirect trả lỗi 406 cho yêu cầu từ máy chủ).
    `TradeHistorySource` lỗi mạng/HTTP (trình duyệt chặn) thì thôi thử `blockMs` (30 phút). `ForeignSource`: ngày có file mà không có mã = khối ngoại không giao dịch (dòng 0, `none`). `ForeignSource.getMarket(n)` = khối ngoại toàn thị trường (tổng mọi mã mỗi ngày).
  - `js/indicators.js` — hàm tính chỉ báo thuần (không đụng DOM): SMA, EMA, Bollinger, RSI, MACD, ATR, Supertrend,
    DMI/ADX (Wilder), và bộ bổ sung cho 50 chiến lược (highest/lowest, WMA, Hull, KAMA, Stochastic, Stochastic RSI, Williams %R,
    CCI, ROC, TRIX, Aroon, Vortex, Parabolic SAR, Ichimoku, Keltner, OBV, MFI, CMF, A/D, VWAP trượt, Ultimate, độ dốc hồi quy,
    Heikin-Ashi, độ biến động). Chiến lược giao dịch nằm ở `VST.backtest.STRATEGIES` (`js/backtest.js`) và dùng chung cho
    trang Backtest, Cảnh báo, Danh mục giả lập — thêm chiến lược mới ở đó là cả 3 trang tự có.
    **52 chiến lược** đánh số `no` 1–52, chia nhóm `group` theo `VST.backtest.GROUPS`: A Theo xu hướng, B Động lượng/dao động,
    C Biến động/kênh giá, D Giá và khối lượng, E Mẫu hình giá và nến, F So với thị trường/lịch, G Phái sinh (thứ tự key của `STRATEGIES` = thứ tự số;
    ô chọn dùng `bt.selectOptions(esc)` có `<optgroup>`). `signals(bars, params, ctx)`: `ctx.index` = nến VN-Index, chiến lược có
    `needsIndex` (46, 47) cần nó — `run(..., { index })`, `VST.signals.find(..., ctx)`; các trang tải VN-Index cùng độ dài lịch sử.
    Nhóm G chỉ cho hợp đồng tương lai (`derivativeOnly`; `run` báo lỗi nếu phí không phải phái sinh, xếp hạng mã cổ phiếu ghi lỗi ở dòng đó):
    51 `basis` (`needsVn30`: `ctx.vn30` / `run(..., { vn30 })` = nến ngày chỉ số `VST.config.derivatives.underlying`, chỉ truyền cho mã phái sinh;
    z-score của HĐTL − VN30) và 52 `orb` (`intraday`, `resolution(params)` = khung phút '5'/'15'/'30', `VST.backtest.resolutionOf(id, params)`
    trả 'D' cho chiến lược khác; trả thêm `sig.flat` → engine đóng vị thế lý do `eod` "Đóng cuối phiên" ở nến sau, không mở mới).
    Nến phút tải bằng `getHistoryRange(mã, from, to, resolution)`, tối đa `derivatives.intradayDays` ngày gần nhất; `rank(..., { data: { orb: { bars, startIndex } | { error } } })`
    cho dữ liệu riêng của chiến lược trong ngày. Sharpe trong `metrics` tính theo giá trị cuối mỗi ngày (nến phút cũng đúng).
    Trang Cảnh báo không quét chiến lược trong ngày (ô bị khóa), basis chỉ quét mã phái sinh.
    Tín hiệu phiên i chỉ được dùng dữ liệu đến phiên i (kiểm thử "không dùng dữ liệu tương lai" chạy cho mọi chiến lược).
    Xếp hạng: `VST.backtest.rank(bars, opts)` chạy mọi chiến lược cùng thiết lập → bảng xếp theo `RANK_KEYS`
    (tổng LN, CAGR, Sharpe, sụt giảm tối đa, tỷ lệ thắng, profit factor; chiến lược không có giao dịch xếp cuối), `sortRank` đổi tiêu chí;
    trang Backtest Forex / Coin có nút "Xếp hạng cả N chiến lược" (`#bt-rank`). Chứng khoán VN / Mỹ: tab **Xếp hạng chiến lược** của Quant
    (`?tab=rank`, `runRank` trong `quant-page.js`): chạy mọi chiến lược trừ phái sinh / trong ngày (`Q.ruleStrategyOk`) qua `Q.portfolio`
    trên phạm vi đang chọn với tham số mặc định, lọc trước theo GTGD TB 20 phiên, bấm tên → mở tab Chiến lược ở chế độ mẫu và chạy.
  - `js/chart.js` — biểu đồ kỹ thuật dashboard (KLineChart `klinecharts@10.0.3`, Apache-2.0), làm theo tính năng TradingView
    nhưng giữ giao diện riêng; hàm định dạng dùng chung `VST.fmt*`. `new VST.ChartView(els, { valueMarks: true, onStudiesChange, isActive })`, `destroy()` gỡ biểu đồ.
    **Khối lượng** (chỉ báo `vol`) nằm chung khung giá: trục riêng không hiện thang `vst_vol_axis` (`volRange`: cột cao nhất = 20% dưới cùng), trục giá chừa khoảng dưới
    (`PRICE_GAP_VOL`) để nến không đè cột KL. **Thu/phóng trục giá** kéo chuột/chạm: `patchYZoom` thay hệ số của thư viện bằng e^(dy/240) (khung chỉ báo dưới nhạy như khung giá;
    dùng phần nội bộ KLineChart 10.0.3, đổi phiên bản phải kiểm lại). **Độ cao khung chỉ báo**: tay kéo `.cs-resize` trên đường phân cách (chạm được, `paneHeightFor` 40–480px),
    lưu theo loại chỉ báo ở `localStorage` `vst.chart.paneh.v1`. **Thu gọn tên chỉ báo**: nút `.cs-legend-btn` ở mép trái mỗi ô, ngay dưới dòng tên chỉ báo cuối của khung giá (như TradingView; `patchLegendBottom` bọc `drawIndicatorTooltip` của tooltip khung giá để lấy đáy danh sách, `_placeLegendBtn`; thu gọn thì nút ở đầu danh sách)
    ẩn / hiện tên mọi chỉ báo (`indicator.tooltip.showRule` none/always), thu gọn thì hiện mũi tên + số chỉ báo; `opts.legendHidden` / `onLegendChange`, `setLegendHidden`; app.js nhớ theo ô (`cells[i].legendHidden`). Kiểm thử hàm thuần: `node tests/chart.test.js`.
    **Chỉ báo**: mỗi chỉ báo trong `VST.chartStudies` đăng ký thành indicator `VSTS_<id>` (tính bằng `S.compute`, vẽ thêm dải/mức/tô vùng/volume profile
    bằng `draw`; **Siêu chỉ báo** vẽ trên canvas trong `drawExtras`: `drawTpo` (chữ A, B, C… mỗi khung con, khối màu khi ô hẹp), `drawSessionProfile`, `drawRibbon`
    (tô giữa các MA, Fibonacci từ 2 điểm xoay cuối `piv`), `drawBubbles` (elip trên khung RSI, sau đó vẫn vẽ đường); kết quả theo vùng nhìn nhớ ở `indicator.__vstMemo`;
    hộp chọn có huy hiệu "Siêu" `.cs-badge`); chú thích có nút mắt / bánh răng / × (`vst_vis`, `vst_set`, `vst_del`). `setStudies(list)` / `getStudies()` / `addStudy` (tối đa 25) /
    `removeStudy` / `updateStudy`; chỉ báo khung riêng nằm ở pane `pane_<uid>`. `openStudyPicker()` = hộp `.cs-picker` (tìm không dấu, nhóm, "Đang dùng", **"Mẫu đã lưu"** = mẫu chỉ báo như TradingView: lưu bộ chỉ báo đang dùng thành mẫu có tên, áp dụng cho ô / mã khác (thay toàn bộ chỉ báo ô đang chọn), xóa; hàm thuần `VST.chartStudies.templates` (`clean`, `save`, `remove`, `apply`; tối đa 30, tên ≤ 40 ký tự, trùng tên thì ghi đè), lưu `localStorage` `vst.chart.templates.v1`, lớp CSS `cs-tpl-`),
    `openStudySettings(uid)` = hộp `.cs-settings` (tham số, màu, ẩn; áp ngay). `setIndicators(cũ)` vẫn nhận cấu hình bật/tắt cũ (qua `fromLegacy`).
    **Công cụ vẽ** (77 công cụ, `GROUPS` 7 nhóm: Đường, Kênh và chĩa ba, Fibonacci và Gann, Mẫu hình (XABCD, Cypher, ABCD, vai đầu vai, tam giác, ba nhịp đẩy,
    sóng Elliott, chu kỳ), Hình vẽ, Chữ và ghi chú, Đo và dự báo (khoảng giá / thời gian, hồ sơ KL vùng chọn `vstFrvp`, VWAP neo); overlay riêng ở `js/chart-drawings.js`;
    tùy chọn công cụ `sec` = tiêu đề mục con `.tool-menu-sec` trong menu, `def`/`ask` = chữ mặc định / câu hỏi khi nhập lần đầu (biểu tượng cảm xúc), `optional` = để trống chữ vẫn giữ hình): nút nhóm + menu `.tool-menu`,
    nam châm, vẽ liên tục, khóa / ẩn tất cả, **Danh sách hình vẽ** (nút `data-act="tree"`, như Object tree của TradingView: `openDrawingList()` = hộp `.cs-tree` liệt kê mọi hình vẽ của mã đang xem (tên công cụ, chữ, ngày điểm đầu; hàm thuần `drawingRows`), ẩn từng hình (chỉ lúc xem, không lưu) / khóa / xóa từng hình, khóa / ẩn / xóa tất cả; khóa và xóa lưu và hoàn tác được), hoàn tác / làm lại (60 bước), xóa; chọn hình → thanh `.dw-bar` (màu, độ dày, nét đứt, sửa chữ, khóa,
    nhân bản, xóa). Phím: Esc, Delete, Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, Alt+T/H/J/V/C/F; Alt+R về khung nhìn mặc định, Alt+I chỉ báo, Alt+A báo giá, Alt+S chụp ảnh, Alt+P phát lại nến (`ALT_KEYS` trong `app.js`, theo `e.code`; ghi vào `HELP` của `shell.js`). Hình vẽ lưu `localStorage` `vst.drawings.v1` theo mã
    (đọc lại qua `cleanDrawing`: tên đã biết, ≤500 điểm, màu hex, chữ ≤300 ký tự), trạng thái thanh công cụ ở `vst.drawtools.v1`.
    **Cảm ứng** (`_buildTouch`, như TradingView trên điện thoại): KLineChart 10.0.3 có sẵn chạm giữ = con trỏ dọc/ngang kèm nhãn giá, hai ngón thu/phóng, kéo trục thời gian / trục giá bằng ngón, chạm đúp trục giá = thang giá tự động;
    thêm chạm đúp trục thời gian = `resetView()` (chạm đúp vùng nến vẫn mở hộp Cài đặt) và kính lúp `.cs-loupe` (canvas tròn 112px, phóng 2 lần các canvas của ô quanh ngón, đặt trên ngón) khi đang vẽ dở hoặc kéo hình vẽ đã chọn bằng ngón.
    **Phát lại nến** (Bar Replay như TradingView): nút `#replay-btn` "Phát lại" trên thanh công cụ → `startReplay()` ẩn nến sau mốc `replayStart` (2/3 vùng đang nhìn),
    thanh nổi `.rpl-bar` (lớp CSS tiền tố `rpl-`; `rp-` là báo cáo) lùi / chạy–dừng / tiến 1 nến, tốc độ 1x/3x/10x, thanh trượt chọn mốc, ✕ = `stopReplay()`; trong lúc phát lại
    `setData` cùng mã + khung chỉ cập nhật bản đầy đủ (không lộ nến tương lai), đổi mã / khung thì thoát; `isReplaying()`, `opts.onReplayChange`. Không lưu trạng thái.
    **So sánh mã** (Compare như TradingView): nút `#cmp-btn` "So sánh" → hộp `#cmp-panel` (`.cmp-*`) thêm tối đa 3 mã (ô nhập dùng `#symbol-list`, nút nhanh VN-Index / VN30 / HNX-Index), lưu theo ô
    `cells[i].compare`; app.js `loadCompare` tải nến cùng khung (giữ 60 giây) → `ChartView.setCompare([{ symbol, bars, decimals }])` = chỉ báo `VST_CMP` (id `vst_cmp`) trên khung giá:
    hàm thuần `compareSeries(main, bars, base)` khớp theo thời gian (thiếu phiên lấy giá trước) và đặt cùng giá mã chính ở nến đầu vùng đang nhìn (`onVisibleRangeChange` → tính lại),
    chú thích "So sánh" ghi giá thật từng mã. Đường tắt bằng tham số cùng tên = 0 (MA của KL / RSI) không hiện "MA: n/a" (`regenerateFigures`).
    **Biểu đồ**: `setChartType` (nến, nến rỗng, Heikin Ashi, thanh OHLC, vùng), `setScale` (`percentage` / `log`), `resetView`, `screenshot()`.
    `setVisibleDays(n)` thu/phóng theo số ngày. Xuất thêm `VST.chartTools` (`GROUPS`, `TOOLS`, `cleanDrawing`, `heikinAshi`, `periodOf`).
    Trang có thể đặt màu vùng biểu đồ riêng qua biến `--chart-*` trên `<html>` (chart.js đọc khi nạp).
    **Hộp "Cài đặt"** kiểu TradingView (`js/chart-settings.js`, `VST.chartLook`, nạp trước `chart.js`; trang không nạp file này thì biểu đồ giữ kiểu cũ): nhấn đúp vùng nến của khung giá
    (chuột `dblclick`; cảm ứng tự nhận 2 lần chạm nhanh bằng pointer events vì thư viện chặn sự kiện chuột mô phỏng; bỏ qua khi đang vẽ / đang chọn hình vẽ; trục giá và khung chỉ báo dưới giữ hành vi cũ)
    hoặc nút `#settings-btn` "Cài đặt" cạnh Chụp ảnh → `ChartView.openSettings()`. 4 mục: Mã (màu nến so với đóng cửa phiên trước, Thân / Đường viền / Bóng nến bật tắt + màu tăng / giảm,
    độ chính xác 'auto' = theo tài sản hoặc 0–5 chữ số, múi giờ — `formatDate` / `fmtTime` nhận độ lệch `LK.offset(zone, ms)`), Dòng trạng thái (tên mã + khung `.lk-nosym`, M/C/T/Đ, thay đổi, KL, tên / tham số chỉ báo),
    Thang đo (nhãn / đường giá cuối, cao / thấp, giá trị chỉ báo, khoảng trống bên phải), Giao diện (nền đơn sắc / gradient trên `.fa-chart-main`, lưới dọc / ngang màu + nét liền / gạch / chấm,
    đường con trỏ, chữ mờ `.cst-wm` Mã / Mã và khung, chữ trục màu + cỡ, màu đường trục). Đổi là xem trước ngay (`previewLook`), Hủy bỏ / × / Esc hoàn lại, Ok → `commitLook` → `opts.onLookChange`
    (app.js lưu `cells[i].look`, mỗi ô riêng). Nút "⋯": Đặt lại mặc định (gốc), Dùng mặc định đã lưu, Lưu làm mặc định (`localStorage` `vst.chart.look.v1`, dùng cho ô chưa chỉnh riêng).
    Màu để trống (null) = theo giao diện sáng / tối chung, nên nút đổi nền vẫn áp được; `LK.styles(look, C, valueMarks)` trộn đè lên `chartStyles` (`_styles()`). Lớp CSS tiền tố `cst-`.
    Kiểm thử: `node tests/chart-settings.test.js`.
    `app.js` lưu `prefs` gồm `studies`, `chartType`, `scale`; khung thời gian `VST.config.timeframes` = 1, 5, 15, 30 phút, 1 giờ, ngày, tuần, tháng
    (tháng gộp từ nến ngày bằng `toMonthly`, xuất ở `VST.aggregateBars`).
  - `js/chart-studies.js` — `VST.chartStudies`, hàm thuần: 73 chỉ báo theo nhóm `CATS` (**Siêu chỉ báo** 30 cái đứng đầu, 25 cái ở `js/chart-super.js`: TPO / Market Profile `tpo`, hồ sơ khối lượng theo phiên `svp`,
    dải băng MA + Fibonacci tự động `ribbon`, dao động bong bóng RSI `bubble`, Squeeze Momentum `sqz`; phiên `period` auto = ngày với khung phút, tháng với khung ngày, năm với tuần / tháng;
    hàm `volumeProfile`, `tpoSessions`, `profileSessions`, `bubbles`, `autoFib`, `ribbonLengths`, `columns`; không có Footprint vì thiếu dữ liệu từng lệnh khớp theo giá;
    trung bình, dải, dao động, xu hướng, khối lượng…),
    mỗi chỉ báo có `params`, `plots` (line / bar / circle; `states` = màu theo giá trị `_s_<key>`), tùy chọn `levels`, `band`, `fills`, `custom: 'vp'`, `author`
    (tác giả, hiện trong hộp chọn), `shapes: true` (calc trả thêm `__shapes` = `{ boxes, lines, segs, labels }`, side 1 mua / −1 bán; `S.shapes(id, list, params)` lấy từ kết quả tính gần nhất,
    chart.js `drawShapes` vẽ vùng, mức, đoạn BOS / CHoCH, nhãn Mua / Bán). API: `get`, `defaults`, `cleanParams`,
    `create`, `normalizeList` (dọn dữ liệu đọc lại), `label`, `compute(id, bars, params)`, `search`, `fromLegacy`, `shapes`, `kit` (hàm dựng tham số / đường cho file bổ sung).
  - `js/chart-super.js` — `VST.chartSuper(kit)`, nạp **trước** `chart-studies.js` (dashboard + kiểm thử): 25 Siêu chỉ báo bổ sung (tổng 30) của TradingView / trader nổi tiếng, chỉ từ OHLCV,
    công thức tự viết theo mô tả công khai, tác giả ở `author`: trên khung giá UT Bot, kênh SSL, Chandelier Exit, Half Trend, Range Filter, Nadaraya-Watson (bản không vẽ lại),
    Hull Suite, Trend Magic, Coral Trend, Smart Money Concepts (BOS / CHoCH, order block, FVG), vùng thanh khoản, vùng cung cầu, phân loại Lorentzian (k-NN rút gọn), MAMA / FAMA, hộp Darvas;
    khung riêng WaveTrend, QQE Mod, Waddah Attar Explosion, Squeeze Pro, Fisher, RSI Laguerre, RVOL theo thời điểm, CVD xấp xỉ, sóng Weis, mẫu xu hướng Minervini (7 điều kiện, không có RS).
    Đường đổi màu theo hướng = 2 đường `up` / `dn` (`split`, không dùng dữ liệu tương lai). Không làm: Footprint / order flow thật, Market Cipher (trả phí, chỉ có WaveTrend nền).
  - `js/chart-drawings.js` — `VST.chartDraw`: overlay vẽ riêng (`vstRect`, `vstCircle`, `vstTriangle`, `vstArrow`, `vstText`, `vstCrossLine`,
    `vstInfoLine`, `vstMeasure`, `vstFib`, `vstFibExt`, `vstFibTime`, `vstPitchfork`, `vstRegression`, `vstLong`, `vstShort`) + hàm tính thuần `calc`
    (Fibonacci, thước đo, vị thế, hồi quy, elip, cung, bezier, xoắn ốc vàng, tỷ lệ nhịp `legRatio`, `GANN`, `priceRange`, `dateRange`, `anchoredVwap`, `rangeProfile`);
    bộ mở rộng `MORE` (kênh phẳng / rời, Schiff, kênh / quạt / vòng / cung / nêm / xoắn ốc / thời gian theo xu hướng Fibonacci, hộp / hình vuông / quạt Gann, mẫu hình, Elliott,
    chu kỳ, elip, chữ nhật xoay, cung, đường cong, bút đánh dấu `drawingMode: 'continuous'`, dấu mũi tên, cờ, ghi chú, biển mốc, nhãn giá, biểu tượng cảm xúc…).
    Kiểm thử chỉ báo (kể cả Siêu chỉ báo không dùng dữ liệu tương lai) + công cụ vẽ + nến tháng: `node tests/chart-studies.test.js`; mọi hình vẽ được ở mọi bước chạm: `node tests/chart-drawings.test.js`;
    phần vẽ Siêu chỉ báo trên canvas giả: `node tests/chart-super.test.js`.
  - `js/chart-auto.js` — `VST.chartAuto`, nút **"AI Art"** (trước là "Tự vẽ"; `#auto-btn`, chỉ dashboard nạp file này; chart.js bỏ qua nếu không có), nạp sau `js/chart-auto-tools.js`, trước `js/chart-auto-check.js`:
    thuật toán quy tắc cố định bằng code, không gọi mô hình AI (hộp ghi rõ). `ITEMS` 27 mục theo nhóm `g` (Xu hướng, Mức giá, Mô hình, Fibonacci, Dòng tiền, Giao dịch), `PRESETS` bộ chọn nhanh. Hàm thuần `analyze(bars, { only, rsi, macd, limit, tune })`:
    `limit` = biên độ sàn (0.07 / 0.1 / 0.15; `lastJump` nhận phiên giá nhảy do chia tách chưa điều chỉnh → chỉ phân tích phần sau, `r.jump`). **Độ tin cậy** mỗi hình `conf` 0–100 + `why` (lý do) = `confOf([[tỷ trọng, điểm 0–1, 'lý do']])`,
    mức cao ≥ 65, vừa ≥ 45 (`CONF_LEVELS`, `confName`, `topConf(r, key)`); là điểm khớp quy tắc, **không phải xác suất thắng** (đã đo: điểm cao không đồng nghĩa đúng nhiều hơn).
    Đỉnh / đáy: `pivots` (fractal), `swings` (thêm độ nổi bật `prominence` theo ATR), `zigzag`. Kết quả: `trend` (tối đa 2 đường mỗi phía, `broken` = đường ≥ 3 chạm vừa bị phá, `channel` cần ≥ 2 chạm biên kia), `sr` (cụm đỉnh đáy có trọng số trong ± 0,5 ATR, `htf` trùng khung lớn hơn, `cross` số lần bị xuyên),
    `fib` (150 nến; sóng đã hồi > 78,6% thì chuyển sang sóng ngược chiều), `fibExt`, `reg`, `pivot` (kỳ trước theo giờ VN: khung phút → ngày, khung ngày → tháng, tuần / tháng → năm),
    `patterns` (đảo chiều cần nhịp dẫn vào; tam giác, nêm, chữ nhật, mở rộng = `boundedPatterns` khớp 2–4 đỉnh đáy mỗi biên; cờ, cốc tay cầm xuôi / ngược; mỗi mô hình có `status` forming / confirmed / done, `target`, `stop` = mức hỏng), `harmonic` (6 mẫu XABCD + AB=CD, `status: 'projected'` = chiếu trước vùng D),
    `sd`, `smc`, `gaps`, `div` (thường và ẩn `type: 'hidden'`, `a.vi`/`b.vi` = vị trí cực trị của chỉ báo), `elliott` (`next` = vùng mục tiêu sóng 5), `vp`, `candles` (18 mẫu), `plan` (không vẽ lệnh mua khi lời/lỗ < 1,5). `summary(r, key, fp)` là dòng tóm tắt trong hộp chọn.
    `js/chart-auto-tools.js` (`VST.chartAutoTools(kit)`, thuần): `struct` (HH/HL/LH/LL, BOS, CHoCH, chỉ dùng điểm xoay từ nến xác nhận `ci`), `liq` (đỉnh / đáy bằng nhau, quét), `keylv` (mốc hôm qua / tuần / tháng / 52 tuần), `avwap`, `pitch` (chuẩn / Schiff / Schiff sửa), `fibFan`, `fibTime`, `darvas`, `wyckoff`, `volx`, `conf` (vùng hội tụ ≥ 3 họ phương pháp).
    **Nhãn mép phải không đè nhau**: chart.js gọi `setLabels(chart, specs, raw, edge, wide)` mỗi lần vẽ, overlay hỏi `slot()`; hàm thuần `layoutLabels(items, cao, khoảng, tối đa)`; nhãn ngắn `extendData.short` khi khung < 620px; cột nhãn nằm giữa nến cuối và kịch bản (`_auto.col`). Rê chuột / chạm hình → ô `.ca-info` (tên, độ tin cậy, lý do).
    `js/chart-auto-check.js` (`VST.chartAutoCheck`, thuần): nút **"Kiểm chứng"** đi từng phiên trên nến quá khứ, so tỷ lệ đúng với mốc ngẫu nhiên (`runner` chạy từng đoạn, `verdict` chỉ kết luận khi lệch ≥ 2,5 lần sai số và ≥ 20 lần). **Trang xem thử không cần đăng nhập** `tests/aiart.html`
    (`?symbol=HPG&on=trend,sr`, `?demo=3`, `?panel=1`, `?theme=light`; `?eval=1&set=a|b` đo bản cũ – bản mới trên nến thật). Sửa thuật toán thì chỉnh theo nhóm a, kiểm lại ở nhóm b.
    Overlay `vstAutoLine`, `vstAutoZone`, `vstAutoMark`, `vstAutoPath`, `vstAutoPlan`, `vstAutoVp`; Fibonacci, kênh hồi quy, chĩa ba, VWAP neo, quạt / thời gian Fibonacci dùng công cụ vẽ tay.
    Màu / độ dày / nét đứt lấy `overlay.styles.line` trước `extendData`. **Sửa được như hình vẽ tay**: nét chính (đường, cạnh vùng,
    tam giác nhãn nến) nhận chuột, nền và chữ không (để vẫn kéo được biểu đồ); `extendData.fixed` = chỉ xem (vp, elliott, plan, đường trên khung chỉ báo dưới).
    ChartView: `getAutoDraw()`, `setAutoDraw(keys, { animate })`, `redrawAuto()` (nút "AI vẽ lại"), `openAutoPanel(anchor)` (hộp `.ca-panel`); hình nằm ở nhóm
    overlay `auto`, vẽ lại sau mỗi `setData` / `setStudies` (đổi mã, khung, nến mới); phân kỳ vẽ thêm trên khung RSI / MACD nếu đang bật.
    Mỗi hình có dấu `autoSig` (mục + loại + điểm đầu) ở `extendData.src`. Kéo / đổi màu / độ dày / nét / sửa chữ / khóa → `_own` chuyển thành hình vẽ của người dùng
    (nhóm `drawings`, lưu `vst.drawings.v1` theo mã, hoàn tác được; `cleanDrawing` nhận tên `AUTO_TOOLS` + `cleanAutoExt` lọc extendData) và bản gốc cùng dấu không vẽ nữa;
    xóa hình AI Art (hoặc hình đã sửa) → dấu vào `vst.autodraw.v1` = `{ on, min (độ tin cậy tối thiểu 0 / 45 / 65), hide: { mã: [dấu] } }` (tối đa 300/mã), "AI vẽ lại" xóa danh sách này của mã.
    **Hiệu ứng bàn tay vẽ** (`_animateAuto`): chỉ khi bấm trong hộp (mục vừa bật, Chọn tất cả, AI vẽ lại), canvas `.ca-draw` + bàn tay `.ca-hand` (✍️) phủ khung giá,
    vẽ từng nét theo `AUTO_STROKE` rồi hiện hình thật, tổng 2–4 giây; hình ngoài khung nhìn / khung chỉ báo dưới hiện ngay; dữ liệu làm mới trong lúc vẽ chờ vẽ xong;
    bỏ qua khi `prefers-reduced-motion`. Kiểm thử: `node tests/chart-auto.test.js`.
    `js/backtest-chart.js` — biểu đồ trang backtest (Lightweight Charts), nạp sau `chart.js`; `opts.decimals` = số chữ số lẻ của giá (cặp tiền, coin), mặc định 2.
  - `js/board.js` — danh mục theo dõi ở cột phải dashboard (Mã, Giá, +/-, %), sửa được như TradingView: ô `#wl-form` thêm mã lên đầu (chỉ mã có trong `VST.universe`,
    tài sản thế giới, phái sinh, chỉ số), nút × từng dòng bỏ mã; lưu `localStorage` `vst.board.v1` (chưa lưu = `VST.config.boardSymbols`, tối đa 50; hàm thuần `VST.watchlist`); chạm tiêu đề cột Mã / Giá / +/- / % (`#board-head`) để sắp xếp như TradingView: giảm dần → tăng dần → thứ tự danh mục (Mã: tăng → giảm → bỏ), hàm thuần `watchlist.nextSort` / `sortRows`, lưu `vst.board.sort.v1`, giá realtime xếp lại tối đa 1 lần / 2 giây; danh mục đổi ở trang khác (vd. Lọc mã thêm mã) thì vẽ lại qua sự kiện `storage`;
    giá cổ phiếu cập nhật realtime qua `VST.SsiBoardFeed` (`PriceBoard.pushQuote`; ô giá nháy xanh / đỏ khi giá đổi bằng lớp chung `.px-flash-up` / `.px-flash-down`, sổ lệnh `.ob-last` cũng vậy). Kiểm thử: `node tests/board.test.js`.
  - `js/priceboard.js` — bảng giá kiểu SSI iBoard (`VST.PriceTable`: Trần/Sàn/TC, 3 bước giá mua/bán, khớp lệnh,
    tổng KL, cao/thấp, ĐTNN mua/bán (KL, `q.foreign`); trần/sàn tính bằng hàm thuần `VST.priceboard.priceLimits`; bấm tiêu đề cột để sắp xếp
    (`sortOrder` hàm thuần, sắp lại tối đa 1 lần/2 giây khi giá đổi, lưu `sort` trong `vst.priceboard.v1`)). Tab cả sàn HOSE / HNX / UPCoM
    (mã từ `VST.universe`, giá phiên qua `MarketSnapshotSource` 1 lệnh/sàn, tối đa 1 lần/5 phút; lỗi thì tải nến từng mã). Bấm một dòng → **hộp chi tiết mã** `#pb-detail` (`<dialog>`, lớp CSS `pbd-`, như SSI iBoard: giá, thay đổi, trần/TC/sàn, cao/thấp, tổng KL, ĐTNN, 3 bước giá mua/bán cập nhật realtime theo `PriceTable.detail(mã)`; nút ‹ › (hoặc phím ↑ ↓ ngoài ô nhập) chuyển sang mã phía trên / dưới theo đúng thứ tự đang hiện trên bảng (`stepDetail`, vòng lại ở đầu / cuối); nút Đồ thị kỹ thuật, Tổng quan mã, thêm / bỏ khỏi danh mục; ô **Cảnh báo giá** `.pbd-alert` đặt / xóa cảnh báo của mã, chung khóa `vst.pricealerts.v1` với tab Cảnh báo, `priceboard.html` nạp `price-alerts.js`; phần giá `.pbd-live` cập nhật realtime, khung tĩnh chỉ dựng lại khi đổi mã để không mất chữ đang gõ). Tab **Thỏa thuận** (nhóm `pt`, khung `#pb-pt`, lớp CSS tiền tố `pbt-`): tổng giao dịch thỏa thuận cả phiên theo mã của phiên gần nhất có dữ liệu = trường `ptVolume`/`ptValue` của cùng lệnh gọi `MarketSnapshotSource` (`ptVol`, `ptValue` đồng; nguồn không có trường thì `null` → báo chưa có số liệu), hàm thuần `VST.priceboard.putThrough(rows, sàn)` (thẻ tổng 3 sàn, tỷ trọng so với GTGD khớp lệnh, bảng mã: KL, GT, giá TB, so TC, KL/khớp; nút lọc sàn lưu `ptEx`); không có danh sách từng lệnh thỏa thuận vì không có nguồn miễn phí gọi được từ trình duyệt. `js/priceboard-page.js` — logic trang
    `priceboard.html` (thẻ chỉ số trong ngày, nhóm Danh mục của tôi/VN30/HNX30/ngành). Rổ chỉ số và nhóm ngành rút gọn ở `VST.config.priceboard`
    (không dùng `VST.universe` vì bảng giá làm mới realtime, nhóm ngành phải gọn).
    Realtime nhiều mã qua `VST.SsiBoardFeed` trong `data.js`. Kiểm thử: `node tests/priceboard.test.js` (phải đạt hết nếu sửa `priceboard.js`).
  - `js/orderbook.js` — khung chi tiết mã + sổ lệnh/khớp lệnh (chỉ hiển thị; dữ liệu từ `VST.SsiRealtimeFeed` trong `data.js`; KL TB 20 phiên từ nến ngày `setFallback`).
    Khớp lệnh **từ đầu phiên**: `app.js` `loadTape` → `book.setHistory` (lịch sử `TradeHistorySource`, lỗi thì nến 1 phút gộp theo phút `VST.overview.barTrades`;
    `dashboard.html` nạp `js/overview.js` cho hàm thuần) ghép realtime bằng `VST.overview.mergeFlow`, hiện toàn bộ bằng cuộn ảo (`VST.overview.rowWindow`, như Tổng quan một mã); lệnh realtime giữ hết trong phiên (không giới hạn số lệnh, sang ngày mới thì xóa); KL mua/bán chủ động cộng trên cả danh sách.
  - `js/chat.js` — thảo luận theo mã (bảng `stock_comments` trong Supabase, realtime).
  - `js/news.js` — tab Tin tức: `VST.news.matcher` (hàm thuần lọc tin theo mã, ranh giới từ Unicode, mã dễ nhầm như
    HCM/CEO cần ngữ cảnh) + khung `VST.StockNews`. Dữ liệu: `VST.NewsSource` trong `data.js`. Từ khóa tin cho tài sản
    thế giới ở `VST.config.globalAssets[].news`. Kiểm thử: `node tests/news.test.js`.
  - `js/app.js` — dashboard: khởi tạo, gắn sự kiện, tự làm mới, các ô biểu đồ (`state.cells`, `rt[i]`), thu gọn cột phải; `VST.dashboard.selectSymbol()` cho khung đổi mã (ô đang chọn).
    **Gõ để tìm mã** (`typeToSearch`): gõ chữ / số khi không ở trong ô nhập, không kèm Ctrl/Alt/⌘, không có hộp thoại / menu công cụ vẽ / hộp AI Art đang mở → điền vào `#symbol-input`
    và mở gợi ý, Enter đổi mã ô đang chọn, Esc xóa (trên điện thoại vẫn phải chạm ô tìm vì không có bàn phím).
    Thanh công cụ tự xuống hàng khi hẹp.
  - `js/shell.js` — khung ứng dụng (`index.html`): thanh điều hướng, tạo/giữ iframe từng trang, đồng bộ `#hash`.
  - **Bản đồ dòng tiền** (`heatmap.html`, id trang `heatmap`, nhãn "Bản đồ dòng tiền", tab "Dòng tiền"; từ 19/12/2026): 2 chế độ chọn bằng nút `[data-hm-mode]`
    "Dòng tiền ngành" (mặc định, `<main id="mf" class="mf">`, lớp CSS tiền tố `mf-`) | "Từng mã" (`<main id="hm" class="hm">` = bản đồ nhiệt cũ bên dưới);
    lưu `localStorage` `vst.flow.v1` = `{ view, scope }`, mở thẳng `heatmap.html?view=stock|flow`. `js/flow-page.js` tạo `VST.hmTab` (`current`, `show`, `when(id)`, `onChange`):
    `heatmap-page.js` chỉ chạy khi chế độ "Từng mã" mở lần đầu (`VST.hmTab.when('stock')`), trạng thái trên thanh khung chỉ ghi bởi chế độ đang mở.
    Hàm thuần `js/flow.js` (`VST.flow`): trục phiên 242 mốc phút 9:15 → 11:30, 13:00 → 14:45 (`indexOfTime`, `label`; ATO gộp mốc đầu, nghỉ trưa gộp 11:30),
    `series(nến 1 phút, dayKey)` → `{ val (GTGD cộng dồn, đồng, ước = KL × giá đóng cửa từng phút), vol, px }`, `at`, `scale`, `push` (nối tin realtime: KL tăng thêm × giá),
    `sectorAgg` (GTGD, % bình quân theo GTGD, tăng/giảm, khối ngoại mua/bán/ròng), `flowWindow` (tiền vào giữa 2 mốc), `record`/`recAt` (khối ngoại theo ngành từng phút), `bucket`.
    Trang (`VST.config.flow`): phiên = nến ngày cuối VN-Index; trong phiên (8:45–15:00 cùng ngày) giá realtime SSI cho `flow.symbols` (250) mã GTGD lớn nhất phiên trước trong phạm vi
    (3 sàn / HOSE / HNX / UPCoM), tham chiếu = giá SSI − thay đổi; phiên đã xong lấy giá cả sàn chốt (`MarketSnapshotSource`, chuỗi phút nhân hệ số cho khớp GTGD chốt) + khối ngoại từng mã
    `ForeignSource.getDaySymbols(ngày)`. Nến 1 phút (`getHistoryRange(mã, …, '1')`, `flow.batchSize` song song) tải sau khi bản đồ đã vẽ, tiến độ ở dòng tóm tắt.
    Khung: Ô ngành (squarify theo GTGD, màu `--hm-*` theo `flow.steps`; bấm ngành → các mã của ngành, nút "‹ Mọi ngành"), Khối ngoại theo ngành (thanh 2 phía),
    Tiền đang vào (GTGD tăng thêm `flow.windowMin` phút trước mốc), thanh thời gian (cột GTGD từng phút SVG, `input[type=range]`, nút phát lại `flow.playMs`/phút, "Trực tiếp"/"Cuối phiên").
    Khối ngoại khi phát lại chỉ có ở các phút trang đã mở trong phiên (`localStorage` `flow.recKey` = `vst.flow.rec.v1`, theo ngày). **Không có tự doanh** (chưa có nguồn công khai đáng tin theo mã trong phiên).
    Từ 1000px và cao ≥ 560px gói 1 màn hình (`body.hmpage .mf-grid`: bản đồ trái 2 hàng | khối ngoại, tiền đang vào phải, mỗi khung tự cuộn | thanh thời gian dưới), điện thoại xếp dọc.
    Thẻ xem nhanh ở Tổng quan: `.ov-flow-tile` (`#ov-flow`, rộng hết hàng từ 768px, ngay trước Radar), `js/flow-card.js` (`VST.FlowCard.render(boardRows, state.live, state.board)`:
    dùng chung giá cả sàn + realtime của thẻ Độ rộng; phiên đã xong tải khối ngoại từng mã 1 lần), nút "Mở bản đồ dòng tiền" chỉ hiện khi tài khoản được mở `heatmap`. Kiểm thử: `node tests/flow.test.js`.
  - `js/heatmap.js` — bản đồ nhiệt thuần (`layout` treemap squarified 2 cấp, `change`, `bucket`, `avgValue`).
    Nút `#hm-sizeby` GTGD | Vốn hóa (lưu `sizeBy` trong `vst.heatmap.v1`): vốn hóa = số CP ratios.json (`FundamentalSource.getAllRatios`) × giá đóng cửa cuối; lỗi thì quay về GTGD.
    `js/heatmap-page.js` — logic `heatmap.html` (cấu hình `VST.config.heatmap`, màu `--hm-*`, giá realtime qua `VST.SsiBoardFeed`).
    Ô **Tìm mã** `#hm-find` (Enter): tô viền ô `.hm-found` (nhấp nháy 3 lần) và mở hộp thông tin ô (`findTile`); đang phóng to ngành khác thì trở về mọi ngành; mã ngoài phạm vi / không có dữ liệu thì báo.
    Dưới bản đồ: **Hiệu suất ngành** (`#hm-sectors`, lớp `.hm-sec*`): hàm thuần `VST.heatmap.sectorStats([{ sector, pct, size }])` = % thay đổi trung bình theo diện tích ô
    (GTGD hoặc vốn hóa), số mã tăng / giảm, xếp từ tăng mạnh nhất; bấm một ngành (hoặc tên ngành trên bản đồ) → phóng to ngành đó (`state.sector`, không lưu), bấm lại / "Xem mọi ngành" → trở về.
    Nút `#hm-sec-toggle` "Ẩn ▾" / "Hiện ▴" ở dòng tiêu đề thu gọn bảng Hiệu suất ngành (chỉ còn dòng tiêu đề, `.hm-secs.is-collapsed`) để bản đồ chiếm hết chỗ; lưu `secHidden` trong `vst.heatmap.v1`, bản đồ tự vẽ lại theo kích thước mới (ResizeObserver).
    Kiểm thử: `node tests/heatmap.test.js` (phải đạt hết nếu sửa `heatmap.js`).
  - `js/signals.js` — cảnh báo Mua/Bán thuần (`find` tín hiệu của các chiến lược `VST.backtest.STRATEGIES` trong N phiên,
    mỗi đợt liên tiếp chỉ tính phiên đầu; `evaluate` % lãi/lỗ từ giá đóng cửa ngày báo và số phiên T+).
    `js/signals-page.js` — logic `signals.html` (cấu hình `VST.config.signals`, thiết lập lưu `localStorage`, giá realtime
    qua `VST.SsiBoardFeed`, thông báo trình duyệt khi có tín hiệu mới — chỉ khi web đang mở; nút `#sg-export` "Xuất CSV" tải danh sách tín hiệu đang hiện theo lọc Mua/Bán và thứ tự sắp xếp, `VST.backtest.toCsv`).
    Kiểm thử: `node tests/signals.test.js` (phải đạt hết nếu sửa `signals.js` hoặc `backtest.js`).
    **Cảnh báo giá** (như TradingView, thẻ `.sg-price`, lớp CSS tiền tố `sga-`): hàm thuần `js/price-alerts.js` (`VST.priceAlerts`: `OPS` giá ≥ / ≤ / cắt lên / cắt xuống /
    % tăng / giảm từ tham chiếu, `clean`, `normalize`, `check(a, giá trước, tin)`, `describe`; tối đa 50), lưu `localStorage` `vst.pricealerts.v1`; chỉ cổ phiếu có giá realtime SSI,
    mã có cảnh báo chờ được theo dõi trước, báo 1 lần + thông báo trình duyệt, chỉ khi trang Cảnh báo đang mở. Đồ thị kỹ thuật có nút `#alert-btn` "Báo giá" (hộp `#alert-panel`, lớp `alw-`, `dashboard.html` nạp `price-alerts.js`) tạo / xóa cảnh báo của mã ô đang chọn, điền sẵn giá đóng cửa cuối, dùng chung khóa `vst.pricealerts.v1`; trang Cảnh báo đọc lại khi khóa đổi (sự kiện `storage`). Cảnh báo theo mức giá (≥ / ≤ / cắt lên / cắt xuống) chưa báo hiện thành **đường nét đứt màu đứng giá** có nhãn "Báo giá: …" trên biểu đồ mọi ô cùng mã (`ChartView.setAlertLines([{ price, label }])`, nhóm overlay `alerts` dùng `vstAutoLine` chỉ xem, không vào danh sách hình vẽ; app.js `syncAlertLines`). Kiểm thử: `node tests/price-alerts.test.js`.
  - `js/paper.js` — danh mục giả lập thuần (`normalize` cấu hình, `simulate` chia vốn đều và chạy `VST.backtest.run`
    cho từng mã, `summarize` lãi/lỗ đã chốt/tạm tính, có giá realtime). `js/paper-page.js` — logic `paper.html`;
    chỉ lưu cấu hình ở bảng `paper_portfolios` (Supabase, RLS theo chủ sở hữu), giao dịch tính lại từ dữ liệu giá; bảng "Lợi nhuận theo tháng" `#pp-monthly` (`VST.backtest.monthlyReturns` trên giá trị danh mục) và nút `#pp-export` "Xuất CSV" (giao dịch đã đóng + vị thế đang nắm, `VST.backtest.toCsv`).
    Kiểm thử: `node tests/paper.test.js` (phải đạt hết nếu sửa `paper.js` hoặc `backtest.js`).
  - **Giải đấu đầu tư giả lập** (tab "Giải đấu" của Danh mục giả lập `paper.html` / `us-paper.html`, `?tab=contest`, `VST.pageNav`; `main.pp[data-tab="mine|contest"]` ẩn/hiện bằng CSS; lớp CSS tiền tố `ct-`):
    `js/contest.js` (`VST.contest`, thuần): mùa = 1 tháng (giờ VN / giờ New York, `seasonOf`, `seasonRange`, `seasonFinished`; mùa đầu 12/2026), luật `RULES.vn` (1 tỷ đ, lô 100, phí 0,15%, thuế 0,1%, T+2) / `RULES.us` (100.000 USD, lô 1, phí 0,05%, T+0);
    người chơi tự đặt lệnh mua/bán; **khớp giá đóng cửa**: đặt trước giờ chốt (VN 14:30, Mỹ 15:50 giờ New York) của ngày giao dịch thì khớp phiên đó, sau thì phiên kế tiếp (`candidateDate`), hủy có hiệu lực nếu trước giờ chốt của phiên khớp (`cancelEffective`, `cancelable`);
    `replay` tính lại cả mùa của một người từ giờ đặt lệnh (máy chủ ghi) + nến ngày (bán trước mua sau trong phiên, thiếu tiền khớp một phần, T+2, lệnh chờ ước tính theo giá realtime, hết mùa thì từ chối), `leaderboard`, `available`, `badges` (12 huy hiệu `BADGES`).
    `js/contest-page.js` (`VST.contestPage(ctx)`, gọi từ `paper-page.js`): 3 ô Tài khoản & đặt lệnh | Bảng xếp hạng | Hồ sơ nhà đầu tư (chỉ số, huy hiệu, biểu đồ giá trị, đang giữ, lịch sử lệnh công khai, các mùa đã chơi). Cấu hình `VST.config.contest`.
    Supabase (mục 8b `schema.sql`): `paper_contest_entries` (market, season, nickname; chỉ vào được mùa đang diễn ra, không tự rút) và `paper_contest_orders` (mã, chiều, số lượng; giờ đặt và giờ hủy do trigger ghi, chỉ cập nhật được `canceled_at`; 50 lệnh/24 giờ, 1.000 lệnh/mùa);
    mọi tài khoản có `has_page('paper')` xem được mọi người chơi và lệnh; tham gia Mỹ cần thêm `has_page('us')`. Kiểm thử: `node tests/contest.test.js`.
  - `js/quant.js` — Quant thuần (`VST.quant`): bộ ghép quy tắc (`OPERANDS`, `OPS`, `cleanRules`, `ruleSignals`; đỉnh/đáy và
    KL trung bình N phiên tính trên các phiên TRƯỚC phiên i), 4 mẫu `TEMPLATES` cho cùng tín hiệu với chiến lược có sẵn,
    `portfolio` backtest cả rổ với vốn dùng chung (tối đa N mã, tỷ trọng mỗi lệnh, ưu tiên động lượng/thanh khoản, lô 100,
    phí, thuế, T+2, cắt lỗ/chốt lời), `walkForward` (chạy thử / kiểm chứng + các đoạn liên tiếp), `rotation` xoay vòng nhân tố
    hằng tháng (chỉ nhân tố có lịch sử giá: động lượng, xu hướng mượt kiểu Clenow, biến động thấp, thanh khoản; giá trị/chất
    lượng/ROIC chỉ có số liệu hiện tại nên chỉ dùng ở `currentScores`), `LIBRARY` 17 chiến lược (có mẫu kết hợp `trendcombo`) có nguồn (tác giả,
    sách/bài nghiên cứu, lưu ý điều chỉnh cho Việt Nam; không ghi số hiệu quả họ quảng cáo), `todaySignals`, `normalizeConfig`,
    `toPaperConfig`. Điều kiện chiến lược trong quy tắc: `{ s: id, when: 'buy'|'sell'|'hold' }` (`WHEN`, `ruleStrategyOk`,
    `ruleSignals(rules, bars, { index })`, `rulesNeedIndex`), `scaleWarnings(rules)` báo so sánh 2 vế khác thang đo
    (giá với khối lượng, RSI với giá…; "SMA 50 × 1" = hệ số nhân của vế phải). `UNIVERSES` thêm `upcom`, `all` (toàn bộ 3 sàn).
    Trang Quant VN / Mỹ gộp trang Backtest và Cảnh báo cũ: tab `rank` và `signals` (`?tab=` hoặc `VST.pageNav('?tab=…')`),
    tab Cảnh báo chạy `signals-page.js` trong `.qt-sg` (`IN_QUANT`, chỉ tải khi mở tab, sự kiện `vst:quant-tab`).
    `backtest.html`, `signals.html`, `us-backtest.html`, `us-signals.html` chỉ còn là trang chuyển hướng; `auth.js` `PAGE_ALIAS`
    đổi id cũ sang `quant`/`us-quant` + tab, `LEGACY_PERMS` cho tài khoản có quyền cũ `backtest`/`signals` mở được `quant`.
    `js/quant-page.js` — logic
    `quant.html`; lưu chiến lược ở bảng `quant_strategies` (Supabase, RLS theo chủ sở hữu, tối đa 30/tài khoản), thiếu bảng
    thì lưu `localStorage`. Chỉ chiến lược có sẵn mới đẩy được sang `paper_portfolios`.
    **Khớp lệnh sát thực tế** (từ 23/12/2026, `portfolio` và `rotation`): `slippage` trượt giá mỗi chiều (ô `#qt-slip`, mặc định VN 0,1%), `maxParticipation`
    (mỗi lệnh mua tối đa tỷ lệ × GTGD TB 20 phiên trước đó, ô `#qt-part`, VN 10%), `bands` biên độ theo sàn (HOSE 7%, HNX 10%, UPCoM 15%; mở cửa ở trần → bỏ lệnh mua,
    sàn trắng bên mua `floorLocked` → chờ bán), `settleAfternoon` (cổ phiếu về chiều T+2: bán ở phiên sớm nhất lấy giá đóng cửa), `trailStop` cắt lỗ động theo đỉnh giá đóng cửa
    từ khi mua (`#qt-trail`, lý do `trail`), `marketMa` + `marketExit` bộ lọc xu hướng thị trường (`#qt-mkt`, `#qt-mkt-exit`, `#qf-mkt`, `#qf-mkt-exit`: chỉ mua khi chỉ số `data.market`
    trên SMA 50/100/200, tùy chọn bán hết / giữ tiền, lý do `market`); kết quả có `stats` (số lệnh bị chặn, phí + thuế + trượt giá, thời gian có vốn) và `marketUp`.
    `summary(res, ppy)` thêm Sortino, Calmar, lãi/lỗ TB, kỳ vọng mỗi lệnh, `exposure`, `costsPaid`; `sliceMetrics(res, from)` chỉ số giai đoạn kiểm chứng (30% thời gian cuối);
    `sizing: 'vol'` chia vốn theo biến động (rủi ro `riskPct` 1% vốn trên 2 × ATR 20 phiên, tối đa tỷ trọng mỗi lệnh; ô `#qt-sizemode`), `atrStop` cắt lỗ dưới giá vốn − k × ATR 20 (`#qt-atrstop`);
    `monteCarlo(trades, { fraction })` xáo trộn lệnh 1.000 lần (dòng cuối ô `#qt-edge`), `tstat` của lãi mỗi lệnh (< 1,5 → `weak`);
    **Tối ưu tham số có kiểm chứng** (nút `#qt-wfo-run` trong khung Kiểm chứng, `runWfo`): `optCandidates` lưới tối đa 2 tham số số quanh mặc định (× 0,5–2), `wfoSplits` 5 đoạn neo,
    mỗi đoạn chọn bộ Sharpe tốt nhất trên dữ liệu trước (`optScore`, ≥ 5 lệnh) rồi chạy đoạn sau, `chainEquity` ghép các đoạn, so với tham số mặc định.
    Kết quả chiến lược còn chạy lại không phí / thuế / trượt giá (`state.last.gross`) để ghi chi phí ăn mất bao nhiêu điểm %/năm; Xếp hạng có cột "Năm có lãi" (`consistency`).
    Xoay vòng nhân tố: `rebalance` ('week' | 'month' | 'quarter', ô `#qf-rebal`), `absMomentum` chỉ giữ mã động lượng 12-1 tháng dương (ô `#qf-absmom`).
    `edge(m, oos, bench)` → `edge` / `weak` / `none` / `few` (ô `#qt-edge` dưới mô tả kết quả, cột "Đánh giá" của Xếp hạng chiến lược, mặc định xếp theo Sharpe giai đoạn kiểm chứng `oosSharpe`).
    Kiểm thử: `node tests/quant.test.js` (phải đạt hết nếu sửa `quant.js` hoặc `backtest.js`).
  - **Chứng quyền & Phái sinh** (`warrants.html`, id trang `warrants`, `perm: 'quant'`, tab "CW & Phái sinh", CSS riêng `css/warrants.css`: `cwp-` khung trang, `cwd-` hộp chi tiết, `cwt-` hộp cập nhật số liệu,
    `fup-` tab phái sinh, `mch-` biểu đồ nhỏ; `body.fitpage-xl`): 2 tab `?tab=cw|futures`, mở thẳng một mã `?cw=CHPG2640`.
    **Điều khoản chứng quyền** (giá thực hiện, tỷ lệ, đáo hạn) chỉ bảng giá SSI có đủ mà SSI không bật CORS và trả 403 cho GitHub Actions → lưu sẵn `js/warrants-data.js` (510 mã, 22/12/2026) +
    nút "Cập nhật số liệu" cho người dùng dán bảng SSI / Excel (`localStorage` `vst.warrants.terms.v1`, khối lượng mở phái sinh `vst.futures.snap.v1`); app Android đọc thẳng SSI (`VST.WarrantSource`, `VST.http.inApp()`).
    Mã mới trong danh sách VNDirect mà chưa có điều khoản thì báo ở dòng đầu trang. Giá = nến ngày VNDirect (cả mã CW, VN30F1M / F2M / F1Q / F2Q) + realtime SSI trong phiên.
    Hàm thuần `js/warrants.js` (`VST.warrants`: Black-Scholes quyền mua kiểu Âu, `impliedVol`, `histVol`, `analyze` hòa vốn / trạng thái / đòn bẩy / Greeks / xác suất, `payoff`, `scenario`, `ivHistory`, `filter`, `PRESETS`, `byGroup`, `expiries`, `alternatives`, `notes`, `parsePaste`, `toCsv`;
    giá CW theo đồng), `js/futures.js` (`VST.futures`: `contracts` 4 hợp đồng + mã KRX, `lastTradingDay` thứ Năm tuần thứ 3 (nghỉ lễ lùi), `basisSeries`, `basisStats`, `byExpiry`, `fairValue`, `trade`, `sizing`, `hedge`, `parseSsi`),
    `js/mini-chart.js` (`VST.miniChart(el, opts)`: đường / cột / mốc, 2 trục, vạch dò, không phụ thuộc trang), logic `js/warrants-page.js`, `js/futures-page.js`; cấu hình `VST.config.warrants`.
    Tab **Chọn theo nhận định** (`?tab=pick`, `js/warrants-pick.js`, lớp `cwk-`): nhập cơ sở, % thay đổi, số ngày, vốn → `VST.warrants.pick` xếp hạng CW theo lãi nếu đúng / đứng yên / đi ngược 5% (đã trừ phí, thuế), biểu đồ chấm, lưu `vst.warrants.pick.v1`; hộp So sánh `#cwp-compare` (lớp `cwc-`, 2–4 mã, khay `#cwk-tray`). ☆ theo dõi (`watch` trong `vst.warrants.v1`, chip "★ Theo dõi"), cảnh báo giá CW / cơ sở trong hộp chi tiết (`VST.priceAlerts`, `vst.warrants.alerts.v1`, giá theo đồng, chỉ khi trang mở).
    Nút **Soạn bản tin** (`js/cw-bulletin.js`, `VST.cwBulletin.build(d, { variant })`, hộp `#cwp-news`, lớp `cwd-news`): viết sẵn bản tin CW + PS theo văn báo cáo, gọi phiên là "hôm qua", tiêu đề 4–8 chữ đổi theo ngày, không ký hiệu định dạng, thiếu số thì bỏ câu; kiểm thử `node tests/cw-bulletin.test.js`.
    Xem bố cục không cần đăng nhập: `tests/warrants-preview.html`. Kiểm thử: `node tests/warrants.test.js`.
  - **Hôm nay – mã báo mua** (từ 18/12/2026 là tab "Hôm nay" của Quant VN, `quant.html?tab=daily`; `daily.html` chỉ còn chuyển hướng, quyền cũ `daily` / `scan` vẫn mở Quant qua `LEGACY_PERMS`;
    lớp CSS `dly-`): một bảng duy nhất, top 5–10 mã đang báo điểm mua cho kiểu mua nhanh giữ ngắn. Không có vùng mua/cắt lỗ/mục
    tiêu, không xếp hạng chiến lược (Việt bỏ ý đó). `js/daily.js` hàm thuần `VST.daily`: `sessionFraction`/`projectToday` quy KL phiên
    đang chạy ra ước tính cả phiên (sàn 20%); `metricsAt` theo `BUY`: điểm mua = giá tăng, trên MA20, cách MA20 ≤ 15%, không sát trần
    (≥ 95% biên độ HOSE 7% / HNX 10% / UPCoM 15%), GTGD TB 20 ≥ 3 tỷ, (vượt đỉnh 20 phiên hoặc tăng ≥ 3% và giá ở ≥ 70% biên độ phiên),
    KL ≥ 1,5 lần TB 20, GTGD phiên ≥ 10 tỷ; "Theo dõi" = gần đạt (KL ≥ 1,3, GTGD ≥ 5 tỷ) dùng bù khi chưa đủ 5 mã; `score` 0–100
    (KL 30, vượt đỉnh 20 + 5 nếu đỉnh 55 phiên, mức tăng 15, vị trí giá trong phiên 10, nhóm hút tiền 15 / có tiền vào 7, MA20 > MA50 5);
    `sectorFlow` (ngành theo `VST.universe.info[mã].sector`, GTGD phiên / TB 20 trước, % giá theo thanh khoản; hot = 3 nhóm đầu);
    `buyPoints` trả picks kèm lý do; `simulate`/`check` = kiểm chứng nội bộ để chỉnh luật (lãi 6% / lỗ 3% / giữ 4 phiên, T+2), không
    hiện trên trang. `js/daily-page.js`: rổ mã = GTGD phiên gần nhất ≥ 2 tỷ (ảnh chụp thị trường, lưu `vst.daily.syms.v1` đến phiên
    chốt kế tiếp), tải 150 ngày nến, lọc lại mỗi lần mở/F5, nút "Lọc lại", tự lọc 5 phút/lần trong giờ giao dịch khi trang đang hiện.
    Từ 23/12/2026 tab có dòng **trạng thái VN-Index** `#dly-market` (`D.marketState`: trên/dưới MA20, MA50) và **kiểm chứng luật** `#dly-check` (`D.replay` chạy lại luật trên
    `checkSessions` (120) phiên gần nhất của rổ vừa tải: mua giá mở cửa phiên sau + 0,1% trượt giá, bỏ khi mở cửa ở trần, sớm nhất bán giá đóng cửa T+2, sau phí thuế,
    so với VN-Index cùng thời gian giữ, tách nhóm điểm ≥ 70 / dưới 70); `days` tăng lên 260 ngày lịch.
    Cấu hình `VST.config.daily`. Kiểm thử: `node tests/daily.test.js`.
  - `js/reader.js` — đọc báo thuần (`parseFeed` RSS/Atom bằng regex, `fromRss2Json`, `tag`, `merge` gộp tin trùng theo
    link/tiêu đề, `filter` theo chuyên mục/báo/từ khóa không dấu; `toggleSaved`/`cleanSaved`/`markRead` = tin lưu đọc sau (nút ☆ `.rd-save`, mục "★ Đã lưu", tối đa 200)
    và tin đã đọc (tiêu đề mờ `.rd-read`, tối đa 500), lưu `localStorage` `vst.reader.saved.v1`). `js/reader-page.js` — logic `reader.html`; danh sách báo,
    feed RSS, chuyên mục, proxy CORS ở `VST.config.reader`. Dữ liệu: `VST.FeedSource` (qua proxy, thử lần lượt) và
    `VST.NewsSource` (news-crawler) trong `data.js`. Kiểm thử: `node tests/reader.test.js` (phải đạt hết nếu sửa `reader.js`).
  - `js/macro.js` — trang **Vĩ mô** thuần (`VST.macro`): quốc gia (`COUNTRIES` mã tiền tệ / IMF / World Bank / BIS), lịch kinh tế
    (`parseCalendar` bản xuất JSON Forex Factory → giờ UTC, sao 0–3, `filterCalendar` theo nhóm nước/sao/hôm nay–ngày mai–cả tuần giờ VN,
    `groupByDay`, `nextEvent`, `countdown`, `viTitle` tên tiếng Việt), số thực tế lịch Mỹ từ FRED (`US_ACTUALS`, `usActual`: kỳ = tháng trước /
    quý đã xong / tuần kết thúc trước đó / quan sát đầu sau ngày họp Fed; bản xuất lịch không có cột thực tế), `surprise` (xanh/đỏ so dự báo, đảo
    chiều cho thất nghiệp), đọc CSV FRED, CSV BIS có ngoặc kép, IMF DataMapper, World Bank, XML tỷ giá Vietcombank, `dxy` (công thức ICE từ tỷ giá ECB),
    `transform` mom/yoy/diff, `historyFor` (chuỗi lịch sử cho một sự kiện), `INDICATORS` (cột bảng số liệu + nguồn + ghi chú; PMI để trống vì không có nguồn
    miễn phí), `annualCell`, `TOPICS`/`mergeNews` (gắn chủ đề tin, bỏ trùng), `nextMeetings`. `js/macro-page.js` — logic `macro.html` (ô chỉ số DXY,
    USD/VND, lợi suất Mỹ 10 năm, Brent, vàng; lịch họp Fed/ECB; lịch tuần có đếm ngược; tin theo chủ đề; bảng 8 nước; khối Việt Nam; hộp biểu đồ SVG
    lịch sử: dòng tóm tắt kỳ mới nhất / kỳ trước / cao – thấp (`seriesSummary`, bỏ phần dự báo), ô `#mc-dlg-cmp` "So sánh với…" thêm tối đa 2 biểu đồ đã mở trong phiên (mỗi đường một thang, thang đường so sánh đầu ở trục phải, `valueAt` cho hộp giá trị), nút `#mc-dlg-csv` "Tải CSV" mọi chuỗi đang vẽ (`seriesCsv`)); khối **Thị trường tài chính Việt Nam** (`.mc-vnf`, lớp CSS `mc-vnf-`, trong chế độ Việt Nam): bảng tỷ giá Vietcombank 12 ngoại tệ (hàm thuần `VST.macro.vcbRows`: mua tiền mặt / chuyển khoản / bán, chênh mua bán %) + lãi suất cho vay / huy động / chênh lệch / thực theo năm của World Bank (`FR.INR.*`, bấm → hộp biểu đồ), ghi nguồn; tỷ giá trung tâm NHNN, lãi suất liên ngân hàng, lợi suất TPCP 10 năm chưa có nguồn miễn phí đọc được từ trình duyệt nên để trống; lọc lưu `localStorage` `vst.macro.v1`; cấu hình (feed tin, lịch họp NHTW theo UTC — cập nhật mỗi năm) ở `VST.config.macro`; lớp CSS tiền tố `mc-`.
    Dữ liệu: `VST.MacroSource` (`data.js`) qua edge function `vst-macro` (gửi access token + publishable key), lỗi thì gọi thẳng nguồn có CORS (IMF,
    World Bank, Frankfurter) hoặc qua proxy công khai; bộ nhớ đệm chung khung + `localStorage` `vst.macro.cache.v1` theo thời hạn từng nguồn, nguồn lỗi
    mà còn bản cũ thì dùng bản cũ. Kiểm thử: `node tests/macro.test.js`.
    Nút **Thế giới / Việt Nam** (`#mc-view`, lưu `localStorage` `vst.macro.view`, `macro.html#vn` mở thẳng) đổi `data-view` của `main.mc`; khối Việt Nam là
    các `section.vn-sec` (lớp CSS tiền tố `vn-`), chỉ khởi chạy khi mở lần đầu.
  - `js/forex.js` — trang **Forex & Vàng** thuần (`VST.forex`): bảng tỷ giá "theo USD" (1 USD = r[CCY], `rate('EURUSD', r)` = r.USD/r.EUR, XAU = ounce/USD), `GROUPS`/`PAIRS` (Chính, Chéo, Châu Á & mới nổi, Bắc Âu), `decimals`, `pip` (yên 0,01, vàng 0,1),
    `seriesFromEcb` (Frankfurter → `{ dates, rates }` gốc USD), `withGold` (ghép nến ngày PAXG), `changes` (1 ngày / tuần / tháng / năm: giá live so với phiên ECB trước ngày của giá live), `snapshot`, `strength` (8 đồng chính, TB % so với 7 đồng còn lại),
    `matrix` 8×8, `correlation` (Pearson lợi suất log 60 phiên), `sessions` (Sydney/Tokyo/London/New York 9 tiếng giờ địa phương, giờ mùa hè EU/Mỹ/Úc theo luật, giờ VN, giao thoa; nghỉ từ thứ Sáu 17:00 New York đến khi Sydney mở),
    `positionSize` (1 lô = 100.000, vàng 100 oz, tài khoản USD), `goldVnd` (1 lượng = 37,5 g, 1 oz = 31,1034768 g), `parseVnGold`/`vnGoldRows` (JSON giá vàng bất kỳ dạng, đơn vị tự chọn theo vàng thế giới quy đổi), `carry`, `lastMove`.
    `js/forex-page.js` — logic `forex.html` (`data-page="forex"`, lớp CSS tiền tố `fxp-` vì `--fx-*` là màu con nhện): dải DXY (`VST.macro.dxy` từ tỷ giá live) / EUR/USD / USD/JPY / GBP/USD / XAU/USD / USD/VND (Vietcombank), bảng tỷ giá theo nhóm,
    sức mạnh tiền tệ, bản đồ nhiệt chéo, tương quan, phiên giao dịch, vàng (thế giới quy đổi + PNJ trong nước, chênh lệch), lãi suất BIS + họp Fed/ECB (`VST.config.macro.meetings`), lịch Forex Factory (8 đồng chính, ≥ 2 sao, đếm ngược sự kiện 3 sao),
    khối lượng lệnh, quy đổi, tin; bấm cặp → `dashboard.html?symbol=EURUSD` (XAUUSD cho vàng). Bấm dòng bảng tỷ giá → **hộp chi tiết cặp** `#fxp-detail` (lớp `fxp-dt-`): giá + % 1 ngày / tuần / tháng / năm, đường ~1 năm, hàm thuần `F.pairStats` (cao / thấp 52 tuần, vị trí trong khoảng, từ đầu năm, biến động năm hóa, biên độ TB ngày theo pip), `F.related` (4 cặp tương quan mạnh nhất 60 phiên, bấm để xem), tin nhắc tới 2 đồng tiền; nút Mở Đồ thị kỹ thuật, ☆ Theo dõi, Đặt cảnh báo giá (điền sẵn khối Cảnh báo giá). Bảng tỷ giá có nhóm "★ Theo dõi" (`group: 'watch'`): nút ☆ `.fxp-star` mỗi dòng thêm / bỏ cặp, lưu `watch` trong `vst.forex.v1` (chỉ cặp trong `F.PAIRS`, tối đa 40). Khối Công cụ có **Cảnh báo giá** (`#fxp-al`, lớp `fxp-al-`): hàm thuần `VST.priceAlerts` (forex.html nạp `price-alerts.js`), lưu riêng `vst.forex.alerts.v1`, cặp trong `F.PAIRS` + XAUUSD, kiểm sau mỗi lần tải tỷ giá live (60 giây) khi trang mở, % = cột 1 ngày (so với ECB phiên trước). Dữ liệu `VST.FxSource` (`data.js`): Coinbase `exchange-rates` (live 60 giây, lỗi thì ECB latest), Frankfurter chuỗi 400 ngày (3 giờ),
    Binance `PAXGUSDT` ticker 24 giờ + nến ngày, PNJ `get-gold-price` (gọi thẳng, lỗi thì qua proxy `VST.config.reader.proxies`); bộ nhớ `sharedMap('__vstFxCache')` + `localStorage` `vst.forex.cache.v1`, lựa chọn trang `vst.forex.v1`.
    Kiểm thử: `node tests/forex.test.js`.
  - `js/crypto.js` — trang **Coin** (tiền mã hóa) thuần (`VST.crypto`): đọc CoinGecko `normalizeMarkets` (/coins/markets) / `parseGlobal` / `parseTrending`, alternative.me `parseFearGreed` + `fearGreedLabel` (Sợ hãi tột độ … Tham lam tột độ, mức `xf f n g xg`),
    Binance USDⓈ-M `parseFunding` (premiumIndex) / `parseOpenInterest`; `binancePair` / `chartSymbol` (BTC → BTCUSD, ETH → ETHUSD, coin khác → cặp `…USDT`; stablecoin `STABLE`, token gói `WRAPPED` → null),
    `applyTicker` (áp miniTicker Binance, bỏ giá lệch > 25% vì trùng ký hiệu, vốn hóa đổi theo giá), `movers`, `heatmapGroups` (nhóm `CATEGORIES` cho `VST.heatmap.layout`, diện tích = vốn hóa), `bucket` (ngưỡng `STEPS` theo 1 giờ / 24 giờ / 7 ngày),
    `filterRows` (không dấu, danh mục theo dõi), `sortRows`, `convert` (coin ↔ USD ↔ VND), `parseNum` (số kiểu VN), `sparkPath`, thẻ Thị trường: `capHistory` (vốn hóa cộng dồn top 100 theo giờ 7 ngày từ sparkline: vốn hóa × giá lúc t / giá hiện tại), `composition` (BTC / ETH / stablecoin / altcoin trong top / còn lại), `breadth` (số coin tăng / giảm, bỏ stablecoin, token gói), `categoryPerf` (% trung bình theo vốn hóa từng nhóm `CATEGORIES`), định dạng `fmtPrice/fmtBig/fmtPct/fmtQty/fmtVnd` tự viết (không phụ thuộc ICU). Kiểm thử: `node tests/crypto.test.js`.
    `js/crypto-page.js` — logic `crypto.html` (lưới bento `.cr` 1 → 2 → 4 cột, lớp CSS tiền tố `cr-`, màu `--cr-*` suy từ `--up/--down/--ref` bằng `color-mix`): toàn thị trường (5 ô số + biểu đồ vốn hóa top 100 7 ngày | cơ cấu vốn hóa, độ rộng top 100, theo nhóm) + Sợ hãi & Tham lam (đồng hồ SVG, biểu đồ cột 30 ngày / 90 ngày / 1 năm `#cr-fng-days` lưu `fngDays`, nền 5 vùng, lưới 25/50/75; hai biểu đồ dùng chung `chartHtml`/`mountChart` trong `crypto-page.js`: SVG co giãn + nhãn HTML, rê chuột / chạm / kéo ngang / phím mũi tên → vạch dò và dòng đọc số, lớp CSS `cr-ch-`), bảng top 100 (sắp xếp, tìm, ★ theo dõi lưu `localStorage` `vst.crypto.v1`, giá realtime nháy màu, bấm dòng → Đồ thị kỹ thuật),
    tăng/giảm mạnh 24 giờ (top 100, KL ≥ 5 triệu USD), đang được quan tâm, bản đồ nhiệt top 60, phái sinh (funding, chênh lệch, OI 10 hợp đồng), quy đổi (tỷ giá bán USD Vietcombank qua `MacroSource.vcb()`, nhập tay được), tin coin (`NewsSource` lọc từ khóa); trang ghi nguồn dữ liệu ở chân.
    Bấm dòng bảng → hộp chi tiết `#cr-detail` (lớp `cr-dt-`, `cr-al-`): giá realtime + 1 giờ / 24 giờ / 7 ngày, đường 7 ngày, thống kê hàm thuần `cr.stats` (biên 24 giờ, vốn hóa, KL/vốn hóa, định giá pha loãng, cung lưu hành / tối đa, % tới đỉnh lịch sử), tin nhắc tới coin, nút Mở Đồ thị kỹ thuật, ☆ Theo dõi;
    **cảnh báo giá coin** dùng hàm thuần `VST.priceAlerts` (crypto.html nạp `price-alerts.js`) nhưng lưu riêng `localStorage` `vst.crypto.alerts.v1`, kiểm theo giá realtime Binance khi trang Coin mở (% so với giá 24 giờ trước), báo bằng thanh `#notice` + thông báo trình duyệt; ô giá điền sẵn dấu phẩy thập phân (`parseNum` hiểu "1.234" là 1234).
    Dữ liệu: `VST.CryptoSource` (`data.js`): CoinGecko (gói miễn phí, giữ 2 phút; 429 → nghỉ 1 phút dùng bản cũ; không có bản lưu hoặc quá 30 phút → CoinLore `api.coinlore.net`, `normalizeCoinlore` / `parseCoinloreGlobal`, `src: 'coinlore'`, không có đường 7 ngày), alternative.me, Binance spot `data-api.binance.vision` + WebSocket `!miniTicker@arr` (`stream`, tự nối lại, ngắt khi tab ẩn), Binance Futures `fapi.binance.com` (bị chặn thì thử qua proxy `VST.config.reader.proxies` — `_viaProxy`; vẫn lỗi thì khối phái sinh báo lỗi, trang vẫn chạy);
    bộ nhớ đệm chung khung `sharedMap('__vstCryptoCache')` + `localStorage` `vst.crypto.cache.v1` (lỗi mà còn bản cũ thì trả bản cũ). `crypto.html` nạp thêm `news.js`, `macro.js` (đọc XML Vietcombank), `heatmap.js`.
  - `js/asset-quant.js` — Quant cho Forex & Vàng / Coin thuần (`VST.assetQuant`): chạy `VST.backtest.run` trên nến ngày với phí riêng từng loại `KINDS`
    (forex 0,01% / gold 0,02% mỗi chiều, 260 phiên/năm; coin 0,1%, 365 phiên/năm), `costs(kind, { fee, leverage, price, capital })` = T+0, bán khống được, không thuế bán,
    lô lẻ `lotFor` (vốn giả định 10.000 USD), ký quỹ = 1 / đòn bẩy `LEVERAGES` — **không áp T+2, lô 100, biên độ của chứng khoán VN**; `strategies(hasVolume)` = các chiến lược của
    `VST.backtest.STRATEGIES` trừ phái sinh / trong ngày / cần VN-Index, VN30 (không có khối lượng thì bỏ cả nhóm D và Minervini); `PERIODS` 1/2/3/5 năm, `runOne`, `runMany` (lỗi ghi ở dòng),
    `stateOf` (tín hiệu phiên tới: Mua phiên tới / Bán phiên tới / Đảo sang … / Đang nắm mua / Đang bán khống / Đứng ngoài), `rankAll` (mọi chiến lược trên 1 tài sản), `sortRows`, `summary`,
    `normalize`/`toRunOpts` (cấu hình lưu). `js/backtest.js`: `leveraged(costs)` = ký quỹ < 1 **hoặc** `shortable` (để lãi lỗ bán khống không đòn bẩy đúng), `metrics(..., { periodsPerYear })`
    cho Sharpe (mặc định 252). Kiểm thử: `node tests/asset-quant.test.js`.
    **Nút Đồ thị** (`button.go-chart` trong cột `.go-chart-col`, biểu tượng `VST.CHART_ICON` ở `js/markets.js`): mỗi dòng bảng tỷ giá Forex, bảng top 100 coin → `VST.nav.open('dashboard.html?symbol=…')`
    (dùng chung Đồ thị kỹ thuật). Khối Quant / Lọc nhỏ cũ trong trang Forex & Vàng, Coin (`asset-quant-view.js`, lớp `aqv-`) đã bỏ: thay bằng các trang riêng ở mục `js/markets.js`.
    `js/crypto-scan.js` — **Lọc coin** thuần (`VST.cryptoScan`): `metrics(bars)` (RSI 14, MA20/50/200 và % cách, % 30/90 ngày, biến động 30 ngày năm hóa √365, KL phiên trước / TB 20,
    vượt đỉnh 20 phiên, % cách đỉnh 1 năm), `CRITERIA` (vốn hóa, KL 24 giờ, % 24 giờ / 7 ngày / 30 ngày, RSI, trên / dưới MA, trên MA200, vượt đỉnh, KL đột biến, gần đỉnh 1 năm,
    biến động, funding), `PRESETS` (Xu hướng tăng, Quá bán, Bứt phá, Gần đỉnh 1 năm, Biến động thấp, Funding âm…), `clean`, `run`, `match`, `needs` (cần nến / funding), `sortRows`, `describe`.
    Trang **Lọc coin** riêng `cr-scan.html` (`data-page="cr-scan"`, `js/crypto-scan-page.js`, lớp CSS `crs-`; top 100 trừ stablecoin / token gói, nến ngày 420 phiên `WorldSource` tải 6 song song, funding toàn bộ
    `CryptoSource.funding(null)`, lưu `vst.crypto.scan.v1`, tối đa 100 dòng, nút "Tải lại dữ liệu", bấm dòng → Đồ thị kỹ thuật).
  - `js/markets.js` — thị trường Forex & Vàng / Coin thuần (`VST.markets`, nạp sau `assets.js`, `asset-quant.js`): trang đặt `<html data-market="fx|cr">`, `current()` đọc thuộc tính này;
    `DEFS` (nhóm mã `universes`: fx = 7 cặp chính + vàng / cặp chéo / mọi cặp + vàng; cr = top 10 / 20 / 40 coin theo `TOP_COINS`, bỏ PAXG), tiền USD, vốn mặc định 10.000, `ppy` (260 / 365), mốc so sánh (Coin = Bitcoin, Forex không có),
    `normSymbol` (chữ người dùng gõ → mã, mã thị trường khác → null), `hasVolume` (Binance có, ECB không), `label`, `kindOf` (forex / gold / coin), `decimals`, `costs` / `defaultFeePct` (qua `VST.assetQuant`: T+0, bán khống, không thuế, lô lẻ),
    `universe`, `suggestions`, `fmtMoney`, `page`; xuất `VST.CHART_ICON`. Kiểm thử: `node tests/markets.test.js`.
    **Trang riêng của hai thị trường dùng chung file JS của trang chứng khoán** (đọc `VST.markets.current()`, đổi nguồn sang `VST.WorldSource`, khóa `localStorage` riêng theo thị trường):
    `fx-backtest.html` / `cr-backtest.html` (`js/backtest-page.js`: chiến lược `assetQuant.strategies(hasVolume)`, phí theo loại, đòn bẩy, bán khống, mốc so sánh Bitcoin cho Coin),
    `fx-quant.html` / `cr-quant.html` (`js/quant-page.js`: backtest cả rổ có đồ thị hiệu suất, kiểm chứng walk-forward, xoay vòng nhân tố chỉ với nhân tố có lịch sử giá (động lượng, xu hướng, biến động thấp, thanh khoản khi có khối lượng),
    chiến lược nổi tiếng trừ loại cần số liệu cơ bản (Greenblatt, Dogs khóa); chỉ mua; chiến lược đã lưu ở `localStorage`, không đẩy sang Danh mục giả lập),
    `fx-scan.html` (`js/scan-page.js`: bỏ tiêu chí Vùng giá, thanh khoản, KL đột biến vì ECB không có khối lượng; cột Tên), `cr-scan.html` (xem trên),
    `fx-signals.html` / `cr-signals.html` (`js/signals-page.js`: chiến lược theo khối lượng chỉ quét mã có khối lượng, phạm vi = nhóm mã + ★ Theo dõi của trang Forex & Vàng (`vst.forex.v1`) / Coin (`vst.crypto.v1`, id CoinGecko đổi ra mã qua `CryptoSource.markets`),
    giá hiện tại = giá đóng cửa nến ngày mới nhất, quét lại 5 phút/lần (Forex thứ Hai–thứ Sáu, Coin cả tuần); Cảnh báo giá dùng chung danh sách `vst.forex.alerts.v1` / `vst.crypto.alerts.v1` với trang tổng quan, kiểm 1 phút/lần theo nến ngày, % so với nến ngày trước).
    Chưa tính swap qua đêm, funding, cháy tài khoản; Coin dùng danh sách top hiện tại (thiên lệch sống sót).
  - **Phòng phân tích** (`lab.html` id `lab`, quyền `perm: 'quant'`; `fx-lab.html`, `cr-lab.html`, `us-lab.html` quyền `forex` / `crypto` / `us`; `body.fitpage-xl`, lớp CSS tiền tố `lab-` ở file riêng `css/lab.css` chỉ các trang này nạp):
    `js/lab-core.js` (`VST.lab`, nạp trước các công cụ) = định dạng số `fmt`, `parseNum`, chuẩn hóa mã, bộ nhớ nến `makeData`: `load(mã, năm | 0 = từ 2000)`, `many`, lưu lựa chọn `localStorage` `vst.lab.<thị trường>.v1`; `js/lab-page.js` (nạp sau cùng) = khung trang, tab, ô tìm mã; mở thẳng `lab.html?tab=<id>&symbol=HPG`.
    Mỗi công cụ một file `js/lab-<tên>.js` tự đăng ký vào `VST.labTools` (`{ id, label, markets?, mount(pane, env) }`); thứ tự nạp kiểm bằng `node tests/lab-load.test.js`; phép tính để ở file thuần riêng. Biểu đồ dùng chung `js/lab-chart.js` (`VST.labChart`: `bars`, `lines`, `scatter`, `hist`, `heat`, `hbars`; hộp `.lab-tip`; màu phân loại `--lab-c1..8` đã kiểm mù màu, dùng theo thứ tự).
    Xem thử bố cục bằng dữ liệu giả, không cần đăng nhập: `tests/lab-preview.html?page=lab&tab=season&theme=light&w=390`.
    **Mùa vụ** (`js/season.js` `VST.season` + `js/lab-season.js`): lợi suất theo tháng (bản đồ nhiệt năm × tháng, tháng đang chạy không tính), đường đi trong năm, ngày trong tuần, cuối / đầu tháng, quanh sự kiện `EVENTS` (Tết theo lịch âm `VST.marketClock._`, đáo hạn phái sinh thứ Năm tuần 3, 30/4, NFP…),
    kiểm định t (p < 5% đánh dấu ●), tùy chọn trừ VN-Index. Kiểm thử: `node tests/season.test.js`.
    **Tương quan** (`js/correl.js` `VST.correl` + `js/lab-correl.js`): tối đa 20 mã / rổ ngành trọng số đều (`S:<id>` = `VST.config.priceboard.sectors`), lợi suất ngày / tuần / tháng khớp theo từng cặp, ma trận xếp cụm, "phân tán thực tế" N / (1 + (N − 1)·r̄), tương quan trượt, phân tán, lệch pha, beta (khi tăng / khi giảm) so với chỉ số. Kiểm thử: `node tests/correl.test.js`.
    **Tối ưu danh mục** (`js/portfolio-opt.js` `VST.folio` + `js/lab-folio.js`): tối đa 15 mã, chỉ mua, trần / sàn tỷ trọng; hiệp phương sai co Ledoit–Wolf, lợi suất kỳ vọng co James–Stein / như quá khứ / CAPM; `METHODS` 6 cách chia (Sharpe cao nhất, biến động thấp nhất, rủi ro cân bằng, HRP, phân tán tối đa, chia đều), đường biên, số cổ phiếu theo lô, `walkForward` cơ cấu mỗi quý chỉ dùng số liệu trước đó, `simulate` Monte Carlo lấy mẫu khối 20 phiên. Kiểm thử: `node tests/portfolio-opt.test.js`.
    **Định giá** (`js/calc.js` `VST.calc` + `js/lab-value.js`, chỉ VN và Mỹ): 6 cách `METHODS` (chiết khấu dòng tiền với phần giữ lại = tăng trưởng / ROE, P/E mục tiêu, P/B theo ROE, chỉ số Graham, Graham có tăng trưởng, chiết khấu cổ tức), thanh khoảng giá trị so với giá, giá đang đòi hỏi tăng trưởng bao nhiêu (`impliedGrowth`), bảng độ nhạy, lịch sử P/E; cổ phiếu VN tự điền từ `ValuationHistorySource` + `FundamentalSource`, Mỹ nhập tay; số nhập tay nhớ theo mã. `js/calc.js` còn có hàm vị thế / rủi ro và lãi kép. Kiểm thử: `node tests/calc.test.js`.
    **Vị thế & rủi ro** (`js/calc.js` + `js/lab-risk.js`): khối lượng theo % vốn chịu lỗ (`position`: phí, thuế, lô, giới hạn vốn, đòn bẩy, giá cháy), mức cắt lỗ gợi ý (`stopLevels`: ATR, đáy, đường trung bình), rủi ro 2 phiên sàn trước khi cổ phiếu về, giả lập chuỗi lệnh + Kelly, giá vốn khi mua thêm, vay ký quỹ. Giá VN trong công cụ này là đồng (gõ 25,4 hiểu là 25.400).
    **Tích sản & lãi kép** (`js/dca.js` `VST.dca` + `js/lab-dca.js`): mua đều mỗi tháng trên giá quá khứ so với chờ giảm / tiết kiệm / mua một lần, mọi tháng bắt đầu (`rolling`), ngày mua trong tháng; kế hoạch tương lai (`compound`, `monthlyFor`, `rateFor`, `drawdown` ở `js/calc.js`). Kiểm thử: `node tests/dca.test.js`.
    **Rồi sao nữa?** (`js/precedent.js` `VST.precedent` + `js/lab-event.js`): 15 điều kiện `CONDITIONS` (tối đa 2 cùng lúc), sau đó giá đi thế nào so với ngày bất kỳ (`study`: trung bình, tỷ lệ tăng, t, đường trước / sau). **Lịch sử lặp lại** (`js/lab-analog.js`): `analog` tìm giai đoạn có đường log giá gần nhất (cả hình lẫn biên độ), `validate` kiểm chứng có đoán đúng chiều hơn cách đơn giản không. Điều kiện chỉ dùng dữ liệu đến phiên xét. Kiểm thử: `node tests/precedent.test.js`.
    **Hồ sơ rủi ro** (`js/risk-profile.js` `VST.riskProfile` + `js/lab-profile.js`): ngày / tuần / tháng xấu (VaR lịch sử), các đợt sụt giảm, biến động so với chính mã, vùng giá sắp tới + khả năng chạm một mức giá (`cone`: giả lập phiên cũ đã chuẩn hóa theo biến động, không đoán chiều, `coverage` kiểm chứng), bỏ lỡ vài phiên lớn nhất. Kiểm thử: `node tests/risk-profile.test.js`.
    **Cặp mã** (`js/pairs.js` `VST.pairs` + `js/lab-pairs.js`): độ lệch z của tỷ lệ giá hoặc theo hồi quy, kiểm định đồng tích hợp (`adf`, mốc `CRIT`), nửa chu kỳ quay về, quét mọi cặp trong nhóm ngành, chạy thử luân phiên (VN: chỉ mua) hoặc mua – bán khống, giao dịch trễ 1 phiên. Kiểm thử: `node tests/pairs.test.js`.
  - `js/assets.js` — danh mục tài sản ngoài cổ phiếu VN thuần (`VST.assets`): `TYPES` (Tất cả / Cổ phiếu / Chỉ số / Phái sinh / Forex / Hàng hóa / Coin), `INDICES`, `FX_PAIRS` (39 cặp, tên tiếng Việt `CCY`),
    `COMMODITIES` (XAUUSD = Binance PAXGUSDT; USOIL / UKOIL / NATGAS = FRED DCOILWTICO / DCOILBRENTEU / DHHNGSP, chỉ nến ngày), `TOP_COINS`; `world(mã)` → `{ symbol, name, type, src: binance|ecb|fred, pair, news }`
    (gộp nhãn / từ khóa tin của `VST.config.globalAssets`; null = cổ phiếu / chỉ số / phái sinh VN), `canonical(nhập, isVnSymbol)` (bỏ tiền tố `BINANCE:`, dấu `/`; BTCUSDT → BTCUSD, coin khác → `<coin>USDT`,
    "vàng"/"gold" → XAUUSD, "dầu" → USOIL; mã VN giữ nguyên), `catalog({ universe, derivatives })`, `setCryptoList(cặp Binance)`, `search(q, list, { type, max, popular })` (không dấu, đúng mã → đầu mã → tên),
    `decimalsFor`, `closesToBars`, `ecbSeries`. Cặp ECB (trừ EURUSD = Binance EURUSDT có nến phút) và dầu khí chỉ có khung ngày / tuần / tháng. Kiểm thử: `node tests/assets.test.js`.
    Dữ liệu: `VST.WorldSource` (`data.js`, thay vị trí `BinanceSource` trong `MarketRouter` của `app.js`): Binance klines / Frankfurter `api.frankfurter.dev` / `MacroSource.fred`; `cryptoList()` = mọi cặp …USDT của Binance (lưu `vst.assets.crypto.v1` 1 ngày);
    `getHistoryRange(mã, from, to)` và `getHistoryBatch(mã[], tf, onProgress, batchSize)` cho các trang Backtest / Quant / Lọc / Cảnh báo của Forex & Vàng, Coin.
  - `js/symbol-search.js` — ô tìm mã kiểu TradingView của Đồ thị kỹ thuật (`VST.SymbolSearch.attach(#symbol-input, { catalog, popular, onPick, loadCrypto })`): danh sách thả xuống `#ss-pop` gắn vào body
    (lớp CSS tiền tố `ss-`, màu `--fa-*`), hàng nút nhóm, dòng mã / tên / nhóm / sàn, ↑ ↓ Enter Esc, Tab đổi nhóm; mở ô lần đầu thì nạp danh sách coin Binance. Hộp So sánh vẫn dùng `datalist#symbol-list`. Dashboard nạp `js/macro.js` để đọc CSV FRED (dầu, khí).
  - `js/macro-vn.js` — số liệu tháng Việt Nam thuần (`VST.macroVn`): kho `toStore` từ bảng `vn_macro` (chuỗi `<chỉ tiêu>.<m|ytd|yoy|ytd_yoy|mom|avg|ytd_plan>`,
    kỳ `YYYY-MM`), `monthly`, `balance`, `ytdCurve`, `summary`, `ranked`, `pendingFiles` (file mới nhất mỗi kỳ chưa đọc; file lỗi thử lại sau 7 ngày) và
    các **ước tính bằng công thức** (ghi rõ "ước tính" trên trang): `holt`/`forecastSeries` (Holt giảm dần xu hướng, khoảng 80%), `cpiNext` (CPI tháng tới
    theo hiệu ứng nền), `scenario` (giá dầu/tỷ giá → CPI, tham số giả định `SCENARIO_DEFAULTS`), `cycle` (Nhiệt kế kinh tế, trước gọi là đèn chu kỳ, mốc CPI giả định 4,5%).
    Kiểm thử: `node tests/macro-vn.test.js`. `js/macro-vn-page.js` — giao diện khối Việt Nam (`VST.macroVnPage.start(ctx, { openChart })`): đọc
    `vn_macro` theo trang 1000 dòng; tài khoản **admin** mở khối này thì trình duyệt gọi `vst-macro?src=vnlist` rồi `src=vnfile` từng file còn thiếu
    (mới nhất trước) để nạp số liệu Tổng cục Thống kê vào bảng. Số không có nguồn (PMI, đóng góp từng nhóm vào CPI, thị trường EU/ASEAN/Hàn/Nhật,
    tín dụng tháng) để trống kèm ghi chú, không tự đặt số.
  - `js/consult.js` — phân tích mã kiểu hội chẩn thuần (`VST.consult.analyze(bars, cfg)` → 6 thẻ điểm 0–1: QUÉT, KỸ THUẬT,
    HỖ TRỢ/KHÁNG CỰ, BIẾN ĐỘNG, RỦI RO, TỔNG HỢP MUA/THEO DÕI/BÁN theo luật, không bù trừ điểm; công thức ghi trong comment để dùng lại cho backtest).
    Ngưỡng bán (sell), ngưỡng lọc mua (gate), trọng số, giờ khớp lệnh để ước tính KL cả phiên, mốc chấm điểm ở `VST.config.consult`. `js/analysis-pane.js` — khung Phân tích
    ở cột phải Đồ thị kỹ thuật (`VST.StockAnalysis`: tự chạy theo mã đang xem, luôn tính trên nến ngày `consult.days` dù biểu đồ đang ở khung nào,
    chỉ tải khi khung mở, giữ kết quả từng mã trong bộ nhớ và tính lại sau `refreshMs`; không có hiệu ứng nhện). Trang `analysis.html` cũ chỉ còn
    chuyển hướng về `index.html#dashboard?tab=analysis` (khung cũng đổi `#analysis` → dashboard). `js/spider.js` — con nhện hiệu ứng (`VST.Spider`,
    xem mục khung ứng dụng; không đáp vào `#pane-analysis`).
  - `js/temple.js` — trang Khấn mã thuần (`dharmaName` pháp danh theo id, `fortune` quẻ theo người/mã/ngày, `session` giờ giao dịch,
    `quoteState` trần/sàn + % tới trần qua `VST.priceboard`, `burning` số nén nhang còn cháy). `js/temple-page.js` — logic
    `temple.html` (giao diện làm lại 19/12/2026, `body.tppage.fitpage-xl`, 3 khung `.panel`: **Điện** `.tp-shrine` | **Gieo quẻ tử vi** `.tp-tuvi` |
    tab `.tp-side` Lời khấn / Bảng giá / Đông khách / Sổ linh; từ 1200px gói trong 1 màn hình, mỗi khung tự cuộn). Cấu hình `VST.config.temple`, màu `--tp-*`
    (vàng hương, nền theo hệ chung, có bản sáng). Điện: giá mã đang khấn realtime qua `VST.SsiBoardFeed`, thanh sàn–tham chiếu–trần, bàn thờ vẽ canvas
    (`createAltar`: bát hương, tối đa 9 nén nhang cao theo phần còn cháy, khói, vòng sóng khi gõ mõ, cánh sen khi tím trần, hào quang theo màu giá; chỉ chạy khi trang hiển thị,
    giảm chuyển động thì vẽ tĩnh, đọc lại màu khi đổi giao diện), thắp nhang / gõ mõ / xin xăm (lắc ống rồi rút quẻ). Bảng giá rổ VN30 + chỉ số nằm trong tab.
    Lời khấn/nhang ở bảng `temple_prayers` (Supabase realtime + presence đếm đạo hữu), thiếu bảng thì lưu `localStorage` (huy hiệu "chỉ lưu trên máy này");
    công đức gõ mõ chỉ lưu `localStorage`; âm thanh Web Audio tự tổng hợp. **Sổ linh nghiệm** (tab Sổ linh): mỗi lần khấn / thắp nhang thành công ghi giá lúc đó
    (`localStorage` `vst.temple.wishes.v1`, tối đa 100, cùng mã cùng loại trong 10 phút ghi 1 lần; hàm thuần `tp.cleanWishes`, `tp.addWish`, `tp.ledger`), mở tab thì đối chiếu giá hiện tại
    (bảng giá trong điện, mã khác tải nến ngày) → % từ lúc khấn, "linh" khi giá cao hơn, tỷ lệ linh nghiệm. **Đông khách 24 giờ** (tab, lớp `tp-hot-`): mở tab thì đọc `temple_prayers` mọi mã trong `prayerHours` giờ (1000 lượt gần nhất; offline dùng lời khấn trên máy),
    hàm thuần `tp.hotSymbols` xếp 10 mã nhiều lượt khấn + nhang nhất (bằng nhau thì đông người hơn), bấm mã → vào điện mã đó. Kiểm thử: `node tests/temple.test.js`.
  - `js/tuvi.js` — Tử vi Đẩu số thuần cho phần gieo quẻ (`VST.tuvi`): đổi âm lịch (thuật toán Hồ Ngọc Đức, múi giờ +7), can chi năm/ngày, nạp âm,
    `chart(birth)` lập lá số 12 cung (Mệnh/Thân, cục, 14 chính tinh, Văn Xương/Khúc, Tả Phù/Hữu Bật, Lộc Tồn/Kình Dương/Đà La, tứ hóa theo can năm),
    `reading(chart, { sym, industry, nowMs })` cho điểm 3–97 + quẻ (Đại cát…Hung) từ ngũ hành mệnh × hành của ngành mã × can ngày, sao cung Tài Bạch/Mệnh,
    giờ hoàng đạo trong ngày (giờ rơi vào phiên được tô). Trang lưu ngày giờ sinh ở `localStorage` `vst.temple.tuvi.v1` (chỉ máy này), đổi mã thì gieo lại ngay.
    Lá số hiển thị vòng 4×4 (`.tv-chart`, Tỵ góc trên trái). Chỉ để vui. Kiểm thử: `node tests/tuvi.test.js`.
  - `js/tuvi-pro.js` — **Tử vi chuyên sâu** thuần (`VST.tuviPro`, nạp sau `tuvi.js`): lịch vạn niên `day(d, m, y)` / `month(y, m)` (can chi năm/tháng/ngày/giờ, tháng theo âm lịch,
    24 tiết khí theo kinh độ mặt trời cuối ngày giờ VN, thập nhị trực theo tháng tiết khí (ngày giao tiết lặp trực), nhị thập bát tú theo chu kỳ 28 ngày khớp thứ (mốc 1/1/2025 = Sâm),
    12 thần hoàng đạo/hắc đạo theo tháng âm, giờ hoàng đạo, Hỷ thần/Tài thần, Tam nương, Nguyệt kỵ, tuổi xung, lễ Tết `fest` (âm + dương lịch, Giao thừa; ô lịch tô thêm ngày sàn nghỉ theo `VST.marketClock.holidays`); đã đối chiếu lịch vạn niên ngày 1/1/2025), `chartPro(birth, { nowMs, year })`
    (thêm Khôi Việt, Không Kiếp, Hỏa Linh, Thiên Mã, Hồng Loan/Hỷ, Đào Hoa, Hình, Diêu, Cô Quả, Khốc Hư, Long Phượng, Thai Tọa; vòng Tràng Sinh, Bác Sĩ, Thái Tuế; Tuần, Triệt;
    đại vận, tiểu hạn, lưu Thái Tuế/Lộc Tồn/tứ hóa của năm xem), `interpret` (luận giải từng cung bằng văn mẫu tự viết), `age` (cung phi Bát trạch + 8 hướng, màu/số hợp kỵ,
    tam hợp/lục hợp/xung/hại, tuổi hợp làm ăn, sao hạn Cửu Diệu, Thái Tuế, Tam tai, Kim Lâu), `industryFit`/`symbolFit`/`tradeDays` (ngày hợp mua/bán trong 30 ngày, bỏ ngày nghỉ
    qua `VST.marketClock.isTradingDay`), `tamPhuong`, `patterns` (cách cục quanh Mệnh: Tử Phủ, Sát Phá Tham, Cơ Nguyệt Đồng Lương, Lộc Mã giao trì, Song Lộc, Tam Hóa liên châu, Không Kiếp…), `months` (vận 12 tháng theo Đẩu quân), `couple` (xem tuổi hai người, thang 10: nạp âm, chi, can, cung phi, nhóm mệnh), `castMaiHoa(ms, số)` + `hexagram` + `HEX` 64 quẻ Văn Vương (bảng quái trên/dưới dựng từ tên quẻ, đã đối chiếu bảng chuẩn trong kiểm thử; gieo Mai Hoa Dịch số theo giờ âm lịch, cộng `symbolNumber(mã)` để mỗi mã một quẻ; quẻ chủ, hỗ, biến, Thể/Dụng), `pickDays` + `PURPOSES` (chọn ngày theo việc: mua cổ phiếu, khai trương, ký hợp đồng, mua nhà, động thổ, cưới hỏi, xuất hành). Không có độ sáng (miếu/hãm) của sao và ngày niêm yết của mã (chưa có nguồn). Kiểm thử: `node tests/tuvi-pro.test.js`.
    `js/tuvi-view.js` — giao diện (`VST.TuviView`): khung Tử vi của Khấn mã có tab Quẻ mã (vẫn do `temple-page.js` vẽ, có thẻ Vận năm và quẻ Dịch `yearCard`) | Lá số (bấm cung xem luận giải, ‹ › đổi năm xem) | Lịch
    (lưới tháng, chi tiết ngày, nút chọn ngày theo việc) | Tuổi (có ô xem tuổi hợp với một người, lưu `vst.temple.tuvi.partner.v1`) | Ngày giao dịch (rổ mã theo độ hợp mệnh, bấm → vào điện) | Kinh Dịch (gieo theo mã hoặc theo giờ, không cần ngày sinh); đã có ngày sinh thì form thu thành dòng `#tv-who` + nút Sửa;
    nút `#tv-wide` mở khung thành lớp phủ lớn (`.tp-tuvi.is-wide`, Esc thu lại). Lớp CSS tiền tố `tv-`. Kiểm thử khói với DOM giả: `node tests/tuvi-view.test.js`.
  - `js/powerrank.js` — xếp hạng cơ bản thuần, phỏng theo MBS Power Rank, 2 mô hình trong `VST.powerrank.MODELS`:
    `corp` (doanh nghiệp, 23 tiêu chí so với TB ngành ICB cấp 2) và `bank` (ngân hàng, 41 tiêu chí kiểu CAMELS so với
    TB các ngân hàng niêm yết). `parseTable` đọc bảng xuất FiinPro theo tiêu đề cột "chỉ tiêu + Quý/Năm" và tự nhận loại
    file, `mergeCompanies` ghép nhiều file theo mã, chỉ tiêu cân đối thiếu cột năm thì `prepare` lấy số cuối quý 4, `detectPeriods` năm/quý hiện tại, `score` chấm + điểm vĩ mô, thang 0–100.
    Công thức, số liệu được bù (tổng tài sản, LNST ngân hàng) và các điểm khác file gốc ghi trong comment đầu file. `js/powerrank-page.js` — logic `powerrank.html`: người dùng nạp file
    (SheetJS nạp khi cần từ `VST.config.powerrank.xlsxUrl`), dữ liệu chỉ nằm trong bộ nhớ trang (trừ admin, xem dưới), giá hiện tại
    qua `VndirectSource`. **Tài khoản admin**: nạp file xong tự lưu bộ file lên Supabase Storage bucket riêng tư `powerrank`
    (`VST.PowerrankStore` trong `data.js`: `files/<thời điểm>-<số>.<đuôi>` + `manifest.json` tên gốc/thời điểm; nạp file chính loại nào thì thay file loại đó,
    file bổ sung ghép thêm, file cũ không dùng bị xóa; policy chỉ `is_admin()`, mục 12 `supabase/schema.sql`), mở trang tự tải bản lưu mới nhất về chấm lại;
    các trang tính đã đọc được giữ ở IndexedDB (`keepSheets`, khóa `pr.sheets.v1`, theo đường dẫn file) nên lần mở sau chỉ đọc manifest, không tải và đọc Excel lại; đăng xuất thì xóa (`PowerrankStore.forget`); tài khoản khác không gọi Storage (đọc trên trình duyệt, tải lại là mất). Hàm thuần `PowerrankStore.plan`/`parseManifest`. Trọng số, điểm vĩ mô, hệ số giá trị nội tại, ngành loại trừ ở `VST.config.powerrank`
    (ngân hàng: `VST.config.powerrank.bank`). Trang có 2 tab Doanh nghiệp / Ngân hàng; từ 1200px (cao ≥ 560px) chia 3 cột Dữ liệu | Chi tiết mã | Bảng xếp hạng gói trong 1 màn hình, mỗi cột tự cuộn bên trong. Bảo hiểm, công ty chứng khoán chưa chấm. Kiểm thử: `node tests/powerrank.test.js`
    (phải đạt hết nếu sửa `powerrank.js`).
    `js/powerrank-review.js` — đoạn đánh giá tự viết theo mẫu, hàm thuần `VST.powerrank.review(company, row, result, cfg)`:
    kết quả kinh doanh quý gần nhất (so cùng kỳ, quý trước, lũy kế), tài chính cuối kỳ, xếp hạng, điểm mạnh/yếu, định giá,
    kết luận; ngưỡng từ ngữ và kết luận ở `VST.config.powerrank.review`. Nút "Đánh giá" trong khung chi tiết mã mở khung
    đánh giá rộng phía dưới (có nút Sao chép); khung đánh giá và khung "Định giá cơ bản" mở song song được (định giá nằm dưới đánh giá).
    Cuối khung đánh giá có "Kết luận phân tích kỹ thuật" (`_.conclusion`) và "Luận điểm đầu tư" (`_.investmentThesis`) tự sinh, sửa được
    (nút Sửa/Lưu/Dùng bản tự động, đoạn cách nhau 1 dòng trống, giữ trong bộ nhớ trang `state.noteEdits`); bản sửa truyền vào
    `VST.techReport.analyze(..., { texts: { concl, thesis } })` → báo cáo "Đánh giá chi tiết" dùng `r.texts` thay đoạn tự sinh. Kiểm thử: `node tests/powerrank-review.test.js`.
    `js/tech-report.js` — báo cáo phân tích kỹ thuật chi tiết thuần (`VST.techReport.analyze(bars, opts)` tính MA/RSI/ATR,
    hiệu suất, cấu trúc đỉnh/đáy, kháng cự–hỗ trợ, kế hoạch giao dịch, 3 kịch bản + xác suất theo luật, P/B phân vị 1 năm,
    khối ngoại nếu có; `render(r)` → HTML kiểu bản tin chiến lược: dải tiêu đề, câu tiêu đề chính, 2 cột chữ/bảng, ô mã + khuyến nghị,
    bảng chỉ báo MUA/BÁN, bảng "Chỉ tiêu tài chính" (P/E, P/B, EPS, BVPS, ROE, vốn hóa, xếp hạng), ý "Định giá" ở Tóm tắt cơ bản = giá trị hợp lý (trung bình N phương pháp), tiềm năng, kết luận; đồ thị trang 1 giãn cao bằng hàng 2 cột để đáy ngang đáy bảng cuối cột phải,
    biểu đồ nến kiểu TradingView + Fibonacci (vùng vẽ SVG co giãn `preserveAspectRatio="none"`, chữ là HTML; trang 1 `.rp-cols.rp-fill` cho đồ thị cao bằng cột phải) và khối ngoại SVG, 3 thẻ kịch bản; 3 `.rp-page` = 3 trang Letter khi in
    (có `opts.valuation`: trang 4 = định giá và khuyến nghị (tổng hợp, chi phí vốn, biên độ, mục "Luận điểm đầu tư" = 3 đoạn `investmentThesis(r, o)`: khuyến nghị theo `valuationRecs` + giá trị hợp lý, tiềm năng + lợi suất cổ tức = tổng lợi nhuận kỳ vọng, nhóm bội số vs dòng tiền, vùng tích lũy `buyMargin` → P/E, P/B so với trung vị nhóm và lịch sử, bội số ngầm định tại giá trị hợp lý, ROE vs chi phí vốn, độ nhạy WACC → rủi ro/hỗ trợ lấy từ `valuation.fin` (LNST 12 tháng, CFO, tồn kho, nợ vay, độ phân tán, cổ tức) + hành động; trang 1 báo cáo định giá thêm tổng lợi nhuận kỳ vọng vào ý "Kết luận định giá"), có DCF thì 2 trang chiết khấu dòng tiền kiểu bản tin CTCK
    (chi phí vốn + giả định, bảng dự phóng 2 khối FCFF/FCFE với cột "Dài hạn"; kết quả FCFE | FCFF cạnh nhau + 2 bảng độ nhạy), ngân hàng có trang FCFE riêng, tiếp theo trang định giá so sánh (bội số, bảng cùng nhóm, thu nhập thặng dư, Graham, cổ tức), trang P/E–P/B lịch sử 5 năm
    (`valuationHistory`: EPS 4 quý, số liệu kỳ chỉ dùng sau ngày kết thúc kỳ + `histLagDays`, trung bình ±1σ; cần `opts.company`), trang tóm tắt tài chính
    (`valuation.fin`: các năm + TTM); "Kết luận và lịch theo dõi" nằm ở trang 3 sau 3 kịch bản, không có đoạn khuyến cáo; kết luận = 3 đoạn kiểu bản tin CTCK (`conclusion(r)`: bối cảnh nhịp giá/MA/thanh khoản/vùng cản → động lượng MACD-histogram-RSI + vùng hỗ trợ/cản + mục tiêu → hành động: vùng canh mua theo `plan`, điều kiện gia tăng tỷ trọng, mục tiêu gần/xa, cắt lỗ; giá nêu dạng vùng ± ~0,3 ATR làm tròn theo bậc giá); trang cuối = "Miễn trừ trách nhiệm" + "Thông tin liên hệ" lấy từ `brand.disclaimer` (`paragraphs`, `contactsTitle`, `contacts`; bỏ khối = không có trang); không giới hạn số trang),
    đầu/chân trang theo mẫu Excel bản tin: chân trang = kẻ xanh lá mảnh + "Tên | ĐƠN VỊ" + "Trang N" (số trang điền cuối `render`), đầu trang từ trang 2 =
    "MÃ | BÁO CÁO PHÂN TÍCH" + ngày xuất báo cáo (`r.created`, `opts.created`) + kẻ xanh lá; chữ chuyển màu xanh lá → navy vẽ bằng SVG `<text>` (`gradText`), không dùng CSS background-clip vì để lại viền khi in). Định dạng theo file Word mẫu bản tin chiến lược: phông `--rp-font` (SVN-Gilroy nếu máy đã cài, không thì
    Be Vietnam Pro qua Google Fonts), màu `--rp-*` (navy #1D4289, xanh lá #00B74F, bảng kẻ ngang #D9D9D9). Logo, tên, đơn vị, câu ghi chú
    "tạo tự động" ở `VST.config.powerrank.report.brand` (logo `img/report-logo.png`). **3 loại báo cáo** (`render(r, { kind })`, ô chọn `#pr-report-kind` trên lớp phủ, cấu hình `VST.config.powerrank.report.kinds/titles`): `tech` = kỹ thuật (trang 1–3), `val` = định giá (trang 1 định giá cùng bố cục trang 1 kỹ thuật — `valuationCover`: chiến lược theo định giá, khuyến nghị theo tiềm năng `valuationRecs`, vùng tích lũy `buyMargin`, giá theo phương pháp, đồ thị giá — rồi các trang định giá), `full` = kết hợp (trang 1 `mixedCover`: khuyến nghị chung = ma trận định giá × kỹ thuật `MIX_REC`/`mixedRec`, giá theo nghìn đồng, chiến lược gộp vùng mua kỹ thuật + giá trị hợp lý; rồi trang kỹ thuật 2–3, các trang định giá); định giá trong báo cáo dùng giá đóng cửa mới nhất của nến vừa tải; không có định giá thì lùi về `tech`. **Xuất Word** (`js/report-docx.js`, `VST.reportDocx.build(article, { lib, font })`, nút `#pr-report-docx`, chỉ bật cho loại trong `report.docxKinds`, hiện cả 3 loại `['tech', 'val', 'full']`; ô ký hiệu chú giải rỗng chỉ có viền trên → nét gạch cùng màu): thư viện `docx` (`report.docxUrl`, ghim `docx@9.16.2` bản iife) nạp khi bấm; dựng bản sao báo cáo ngoài màn hình áp các luật `@media print` có `.rp-` (để cỡ chữ/cột như bản in kể cả trên điện thoại), đọc kiểu tính toán chuyển sang đoạn/bảng Word, `.rp-cols`/`.rp-scns`/khối flex hàng → bảng không viền, biểu đồ SVG + nhãn HTML vẽ lại thành PNG trên canvas, đầu/chân trang Word thật (trang 1 section riêng không đầu trang), phông `report.docxFont`. Kiểm thử hàm thuần: `node tests/report-docx.test.js`; bố cục kiểm bằng cách mở file .docx. Nút "Đánh giá chi tiết" trong khung đánh
    giá tải nến ngày của mã + VN-Index (`VST.config.powerrank.report`), mở lớp phủ `#pr-report`; "Xuất PDF" = mở tab riêng (Blob URL) chỉ chứa báo cáo + CSS rồi tự in, chặn pop-up thì in tại chỗ (in từ iframe khung dễ ra file 0 KB); trước khi in đo từng trang trên bản sao kiểu in (`VST.reportDocx.printClone`), trang dài hơn 1 tờ được thu nhỏ đều bằng `.rp-fit` + `--rp-fit` (≥ 0,8) để không nhảy sang trang trống
    (CSS `@media print` khổ Letter, chỉ in báo cáo). Kiểm thử: `node tests/tech-report.test.js`.
    **Sửa trực tiếp trên báo cáo** (`js/report-edit.js`, `VST.reportEdit`): sau khi vẽ, `enable(.rp-paper)` gắn `contenteditable` + `data-rp-edit` cho từng khối chữ
    (`targets`: phần tử ngoài cùng có chữ trực tiếp — ô bảng, đoạn, ý, tiêu đề, nhãn; bỏ SVG/ảnh và khối chứa biểu đồ) → rê chuột viền đứt xanh lá, đang sửa viền navy;
    Enter = xuống dòng `<br>` trong khối, dán chỉ lấy chữ thuần, Esc thoát sửa (không đóng báo cáo). Bản sửa nằm trong DOM nên "Xuất PDF" (`cleanHtml` bỏ thuộc tính sửa) và "Xuất Word" lấy theo;
    giữ theo từng loại báo cáo trong `state.reportEdits` khi đổi ô chọn loại, nút "Bản gốc" (`#pr-report-reset`) vẽ lại bản tự động; không lưu (mở báo cáo khác / tải lại = mất). Kiểm thử: `node tests/report-edit.test.js`.
    `js/asset-quality.js` — đánh giá chất lượng tài sản thuần (`VST.assetQuality.analyze({company, row, result, companies, kind}, cfg)`, cấu hình `VST.config.powerrank.assetQuality`),
    gọi từ `VST.valuation.analyze` thành `v.aq`; trang "Chất lượng tài sản" (`assetQualityPage` trong tech-report.js) đứng trước các trang định giá ở báo cáo định giá và kết hợp.
    Ngân hàng (5 quý gần nhất, theo năm nếu không có quý): cơ cấu dư nợ, nhóm 2, NPL, nhóm 3–5, bao phủ, DP/dư nợ, lãi dự thu/dư nợ, chi phí tín dụng năm hoá, nợ xử lý ước tính
    (W = chi phí DP − Δ số dư DP), nợ xấu hình thành (ΔNPL + W), so trung vị các ngân hàng khác trong file. Doanh nghiệp (5 năm + TTM): phải thu, DSO, dự phòng phải thu, HTK, DIO,
    dự phòng HTK, DPO, chu kỳ tiền mặt, TSCĐ / XDCB / LTTM, CFO/LNST, dồn tích, so trung vị ngành; các chỉ tiêu này lấy từ trường phụ `recv`, `badDebt`, `invProv`, `pay`, `prepay`,
    `otherRec`, `loanRec`, `cip`, `gw`, `fa`... (file FiinPro bổ sung), thiếu thì ghi vào "Giới hạn dữ liệu", không tự suy. Kiểm thử: `node tests/asset-quality.test.js`.
    `js/valuation.js` — định giá cơ bản thuần (`VST.valuation.analyze({row, company, companies, result, kind, beta, overrides}, cfg)`):
    P/E, P/B, EV/EBITDA so sánh trung vị cùng ngành (ngân hàng: các ngân hàng trong file), Graham có tăng trưởng (bản 1974: × 4,4 / Y, Y = rf + spread), thu nhập thặng dư
    (P/B hợp lý = (ROE − g)/(r − g), r = rf + beta × mrp, có sàn `rMin`), DCF – FCFF 5 năm (giả định suy từ lịch sử, ghi đè tăng trưởng /
    biên EBIT theo mã, bảng độ nhạy; bỏ qua ngành loại trừ và mã dòng tiền tự do âm nhiều năm; năm cuối đầu tư TSCĐ ≥ khấu hao),
    DCF – FCFE (`fcfe`: cùng dự phóng, LNST mẹ + khấu hao − VLĐ − đầu tư + vay ròng, nợ vay tăng theo doanh thu, chiết khấu chi phí vốn chủ, cộng tiền;
    ngân hàng `bankFcfe` (id `fcfe`, tên hiển thị "Thu nhập thặng dư"): dự phóng 5 năm ROE / tăng trưởng tổng tài sản, giá trị = VCSH + PV (LNST − r × VCSH đầu kỳ) + PV cuối kỳ (`ri`), trùng FCFE = LNST − VCSH giữ lại; báo cáo có trang "Định giá thu nhập thặng dư"; ngân hàng không dùng FCFF/WACC; `ri` 1 giai đoạn của ngân hàng đổi tên "P/B hợp lý theo ROE", vẫn tính vào trung bình), chiết khấu cổ tức 2 giai đoạn (tỷ lệ chi trả tăng dần về 1 − g/ROE;
    ngân hàng cần trả tiền mặt ≥ 3/5 năm, doanh nghiệp ≥ 4/5), chất lượng lợi nhuận (Σ CFO / Σ LNST); tổng hợp **tỷ trọng bằng nhau** (trung bình cộng các phương pháp tính được), đóng góp từng phương pháp, biên độ, biên an toàn, kết luận, đoạn văn;
    trả kèm chi tiết cho báo cáo: bảng dự phóng DCF từng năm, cầu nối EV → giá/cp, độ nhạy 5×5, bảng so sánh doanh nghiệp cùng nhóm (`peers`, `peerRows` mã vốn hóa lớn nhất), thu nhập thặng dư, Graham, chiết khấu cổ tức từng năm. EPS/BVPS/ROE theo phần
    cổ đông công ty mẹ (`VST.powerrank._.parentNi/parentEq`: cột LNST công ty mẹ nếu có, không thì ước từ lợi ích CĐKKS).
    `beta(bars, index)` từ lợi suất ngày ~1 năm (điều chỉnh Blume). Tham số ở `VST.config.powerrank.valuation`; rf/mrp/g sửa được
    trên khung "Định giá cơ bản" (nút trong khung chi tiết mã, lưu `localStorage`; giả định DCF theo mã ở `vst.powerrank.dcf.v1`). Khung DCF có **bảng giả định dự phóng sửa được**: điền sẵn số tự động (`dcf().inputs` / `bankFcfe().inputs`: số đang dùng, số tự động, lịch sử, ô nhập tay), doanh nghiệp sửa theo năm tăng trưởng DT / biên EBIT / khấu hao / đầu tư TSCĐ / VLĐ (% DT) + g dài hạn, thuế, WACC, chi phí vốn chủ; ngân hàng sửa ROE / tăng trưởng tài sản theo năm + g, chi phí vốn chủ; nút "Cập nhật định giá" lưu ô khác số tự động (`overrides`: `yg ym ydep ycap ynwc yroe yga` mảng 5 năm, `gL tax wacc ke`), "Dùng số tự động" xóa; có giả định nhập tay thì bỏ chặn dòng tiền tự do âm, báo cáo PDF đánh dấu * và liệt kê (`VST.valuation.describeEdits`). Khối "Chiết khấu cổ tức" có bảng sửa tương tự (`ddm().inputs`): tăng trưởng EPS / tỷ lệ chi trả tiền mặt theo năm (`dg dp`) + tăng trưởng dài hạn `dgL`, chi phí vốn chủ `dr` (khóa riêng `DDM_KEYS`, không làm DCF thành nhập tay; nút "Dùng số tự động" xóa theo từng khối); mã trả cổ tức chưa đều vẫn có bảng, nhập tay thì tính.
    **File Excel giả định** (nút "Xuất Excel giả định" / "Nhập Excel giả định" dưới 2 khối, SheetJS): hàm thuần `VST.valuation.assumptionSheet(entries)` /
    `parseAssumptionSheet(rows, lim)`, khóa theo `VST.valuation.ASSUME_KEYS`. Trang `GiaDinh`, dòng 1 tiêu đề
    `Mã | Khóa | Chỉ tiêu (%) | Năm 1 … Năm 5 | Giá trị | Tự động N1 … N5 | Tự động giá trị`; mỗi dòng 1 khóa của 1 mã (doanh nghiệp: yg ym ydep ycap ynwc
    theo năm + gL tax wacc ke; ngân hàng: yroe yga + gL ke; cổ tức cả hai: dg dp + dgL dr); số theo % (15 = 15%, chữ "15%" cũng được), ô trống = số tự động,
    cột "Tự động" chỉ tham khảo; file nhiều mã được, mỗi mã trong file thay toàn bộ giả định nhập tay của mã đó (`vst.powerrank.dcf.v1`).
    Xuất = mã đang xem (kèm số tự động) + các mã đã có giả định; có trang `HuongDan`. Muốn tạo sẵn file cho một mã: điền đúng định dạng này (vd. openpyxl).
    DCF/EV/cổ tức cần **file FiinPro bổ sung** (dòng tiền GT, khấu hao, capex, cổ tức đã trả, tiền, ĐTTC ngắn hạn, vay ngắn/dài hạn,
    lợi ích CĐKKS, LN thuần HĐKD, LNTT, thuế…); ngân hàng bổ sung 3 chỉ tiêu: "Cổ đông của Công ty mẹ" (LNST công ty mẹ), cổ tức đã trả (GT),
    lợi ích của cổ đông không kiểm soát: `parseTable` nhận file chỉ có chỉ tiêu tùy chọn là "file bổ sung" (không cần cột ngành),
    trang ghép vào dữ liệu đang có theo mã (tự xếp vào doanh nghiệp/ngân hàng theo mã trùng). Kiểm thử: `node tests/valuation.test.js`.
  - `js/snowflake.js` — **bông tuyết điểm cơ bản** thuần (`VST.snowflake`, kiểu biểu đồ 5 trục, thiết kế riêng): 5 trục Định giá / Tăng trưởng / Hiệu quả /
    Sức khỏe / Cổ tức × 6 mục đạt–không đạt (0–6 mỗi trục, tổng 0–30; doanh nghiệp và ngân hàng có bộ mục riêng), màu hình theo tỷ lệ mục đạt / mục có số liệu
    (mức 1–5 đỏ → vàng → xanh, `--sf-1..5` suy từ màu giá). Mục thiếu số liệu không tính điểm, ghi "Cần tài khoản Pro" (bản miễn phí không có chỉ tiêu đó) hoặc "Thiếu dữ liệu".
    Số liệu chuẩn hóa `m` dựng bằng `fromFree` (mọi tài khoản: ratios.json quý gần nhất + P/E, P/B `FundamentalSource`, trung vị ngành ICB cấp 2 từ `VST.universe`;
    trung vị P/E, P/B ngành = `input.peerVals` từ `FundamentalSource.getValuations` (60 mã cùng ngành nhiều CP nhất, VNDirect 30 mã/lệnh, bỏ chính mã, P/E ≤ 0 hoặc ≥ 200, P/B ≤ 0 hoặc ≥ 50, cần ≥ 3 mã); không có tăng trưởng nhiều năm, giá trị hợp lý, chỉ tiêu ngân hàng ngoài VCSH/tổng tài sản) hoặc `fromFiin`/`buildFiin` (file FiinPro của Xếp hạng cơ bản + giá trị hợp lý
    `VST.valuation`; tăng trưởng kép 3 năm tới 12 tháng gần nhất, trung vị ngành / các ngân hàng trong file); `withPrice` tính lại P/E, P/B, lợi suất cổ tức theo giá;
    `pack`/`unpack` gói bộ số liệu; `score`, `svg`, `html` (lớp CSS tiền tố `sf-`). Ngưỡng ở `DEFAULTS` (ghi đè bằng `VST.config.snowflake` nếu đặt). Kiểm thử: `node tests/snowflake.test.js`.
    `js/snowflake-view.js` — khung một mã (`VST.SnowflakeView(el, { fund, admin, priceOf, lazy })`, dùng ở tab Cơ bản Đồ thị kỹ thuật và Tổng quan mã): tài khoản thường
    = bản miễn phí + dòng "Cần tài khoản Pro để xem đầy đủ"; **admin** = bộ FiinPro `snowflake.json` trong bucket `powerrank` (`VST.SnowflakeSource`, `PowerrankStore.saveSnowflake/loadSnowflake`;
    trang Xếp hạng cơ bản của admin tự tính và lưu sau khi tải giá, chia nhỏ để không đứng trang; thiếu thì tự dựng, xem dưới), mã không có trong file FiinPro thì về bản miễn phí kèm ghi chú.
    Admin không bao giờ thấy chữ "Cần tài khoản Pro" (`score(m, { noPro: true })`: mục thiếu ghi "Thiếu dữ liệu").
    `js/snowflake-build.js` (`VST.snowflakeBuild`, nạp ở dashboard và overview): admin mở tab Cơ bản / thẻ Tổng quan mã mà snowflake.json chưa có hoặc
    cũ hơn bộ file đã lưu (`isFresh`: `manifestAt` của gói ≥ `savedAt` của manifest; `PowerrankStore.loadManifest()`) thì `ensure` tự tải bộ file, nạp SheetJS +
    `powerrank.js`/`asset-quality.js`/`valuation.js` khi cần, đọc như Xếp hạng cơ bản (`parseSheets`), lấy giá (giá Xếp hạng cơ bản trong sessionStorage →
    `MarketSnapshotSource` → `VndirectSource`), chấm (`scoreAll`, thiết lập `settings()` đọc từ `vst.powerrank.v2` / `vst.powerrank.dcf.v1`), tính giá trị hợp lý
    (`collect`), lưu snowflake.json; một lượt dùng chung mọi trang trong khung (`sharedMap` `ensured` của `SnowflakeSource`, giữ 10 phút). Trang Xếp hạng cơ bản
    cũng lưu (cả khi tự nạp bộ file đã lưu) kèm `manifestAt`. Kiểm thử: `node tests/snowflake-build.test.js`.
    Không áp dụng cho chỉ số, phái sinh, tài sản thế giới. Xếp hạng cơ bản: khung chi tiết mã có thêm bông tuyết tính thẳng từ file đang nạp (`snowHtml` trong `powerrank-page.js`).
  - `js/powerrank-screen.js` — bộ lọc / so sánh của Xếp hạng cơ bản thuần (`VST.prScreen`, nạp trước `powerrank-page.js`): khối `#pr-scr` (lớp CSS `pr-scr`) = lọc nhanh theo `FIELDS` (tổng điểm tối thiểu, điểm nhóm thấp nhất, P/E, P/B tối đa, dưới giá trị nội tại), mẫu `PRESETS`, `apply`/`match`/`describe`; **bộ lọc đã lưu** `saved` (tối đa 20, trùng tên ghi đè) lưu `localStorage` `vst.powerrank.filters.v1` cùng bộ lọc đang bật và danh sách so sánh; khối `#pr-cmp` (lớp `pr-cmp-`) so sánh 2–4 mã cạnh nhau (`parseSymbols`, `compare` đánh dấu ô tốt nhất); nút `#pr-csv` "Xuất CSV" bảng đang hiện (`toCsv`, BOM UTF-8). Không đổi luồng lưu file Supabase của admin. Kiểm thử: `node tests/powerrank-screen.test.js`.
  - `js/powerrank-profile.js` — **hồ sơ doanh nghiệp** của Xếp hạng cơ bản, thuần (`VST.prProfile`, lớp CSS `prf-`, nạp sau `powerrank-screen.js`): bấm **mã** trong bảng xếp hạng (bấm chỗ khác trên dòng vẫn mở khung chi tiết) hoặc nút "Hồ sơ" trong khung chi tiết → lớp phủ `#pr-profile` (dùng khung `.pr-report`, nằm trước `#pr-report` để "Báo cáo chi tiết" mở đè; Esc đóng báo cáo trước rồi đến hồ sơ; đổi tab Doanh nghiệp / Ngân hàng thì đóng).
    Dải đầu: giá, vốn hóa, P/E, P/B, EPS, tổng điểm, hạng, giá trị hợp lý, tiềm năng, khuyến nghị (`recOf` = `VST.techReport.mixedRec` định giá × kỹ thuật, chưa có kỹ thuật thì `valuationRec`). 6 thẻ: Điểm Power Rank (nhóm, bông tuyết `snowHtml`, chất lượng tài sản `v.aq`), Tài chính nhiều năm (`valuation.fin` + biểu đồ cột doanh thu / TOI và LNST mẹ), Định giá (`valuationOf` như báo cáo: thang lo–hi, các phương pháp, P/E, P/B so trung vị, beta), Tín hiệu kỹ thuật (`techSummary` từ `VST.techReport.analyze`: trạng thái, 8 chỉ báo MUA/BÁN, hiệu suất, hỗ trợ / kháng cự, vùng canh mua), So sánh cùng ngành (`peers`: cùng ngành ICB cấp 2 hoặc mọi ngân hàng, xếp theo tổng điểm, giữ mã đang xem, dòng trung vị, bấm mã → hồ sơ mã đó), Cổ đông và khối ngoại (`ownership`: số CP, sở hữu nước ngoài = (`totalRoom` − `currentRoom`) / số CP từ bản ghi VNDirect `/v4/foreigns` — `ForeignSource.parseVnd` giữ 2 trường này — bỏ nếu room > số CP; mua bán ròng 20 phiên; `minority` CĐKKS / VCSH; cổ tức tiền mặt/cp; chưa có danh sách cổ đông lớn).
    Mở ngay với số liệu file, rồi `loadProfile` tải nến (`loadBars`, tính luôn beta vào `betaOf`) + khối ngoại và vẽ lại (giữ vị trí cuộn từng thẻ); giá / P/E / P/B / vốn hóa trong hồ sơ theo giá đóng cửa của nến vừa tải. Từ 1200px (cao ≥ 560px) khung cố định 4 cột × 2 hàng, mỗi thẻ tự cuộn; hẹp hơn xếp chồng (từ 768px 2 cột).
    "Xuất PDF" (`printProfile`): tab riêng Blob URL `<html class="prf-doc" data-theme="light">` + `@page A4`, thẻ không cắt giữa trang; chặn pop-up thì in tại chỗ (`html.prf-printing`). Kiểm thử: `node tests/powerrank-profile.test.js`.
  - `js/help-tips.js` — nút "?" giải thích khối (`VST.helpTips.mount({ 'id h2': 'lời giải thích' })`, chỉ chữ thuần, lớp CSS `hlp-`): gọi đầu `guard().then` ở `forex-page.js`, `crypto-page.js`, `overview-page.js` (thẻ Nổi bật phiên); nạp ở `forex.html`, `crypto.html`, `overview.html`.
  - `js/backtest.js` — công cụ backtest thuần (không DOM, không mạng), chạy được cả trong Node.
    `run` nhận `costs.slippage` (trượt giá mỗi chiều; Backtest Forex & Vàng / Coin có ô `#bt-slip`, mặc định 0,02% / 0,05%).
    `js/backtest-page.js` — logic trang `backtest.html` (thêm bảng "Lợi nhuận theo tháng" `#bt-monthly` = `VST.backtest.monthlyReturns(equity)` theo giờ VN, nút `#bt-export` "Xuất CSV" danh sách giao dịch = `VST.backtest.toCsv`; khối **Tối ưu tham số** `#bt-opt` (`<details>` trong form, lớp CSS `bt-opt-`): tích 1–2 tham số số của chiến lược đang chọn + từ / đến / bước → hàm thuần `VST.backtest.optGrid(strategy, ranges)` (kẹp min/max, tối đa `OPT_MAX` 400 tổ hợp, không cho chiến lược trong ngày) và `optimize(bars, opts, ranges)` (chạy `run` mỗi tổ hợp, `validate` sai thì ghi lỗi, xếp bằng `sortRank`); kết quả `#bt-opt-res`: câu tóm tắt (tốt nhất, tham số đang nhập, so mua và giữ), bảng nhiệt 2 tham số `#bt-opt-heat` màu theo thứ hạng, bảng 100 tổ hợp đầu (bấm tiêu đề đổi tiêu chí), nút "Dùng" điền tham số và chạy backtest). Kiểm thử: `node tests/backtest.test.js`
    (phải đạt hết trước khi commit nếu sửa `backtest.js` hoặc `indicators.js`).
  - `js/universe.js` — danh sách ~1500 cổ phiếu toàn 3 sàn (HOSE/HNX/UPCoM) theo ngành ICB (`VST.universe`: `sectors`,
    `info[mã]` = sàn/ngành, `all`). **File sinh tự động** bằng `python3 tools/build_universe.py` (nguồn: dữ liệu
    `symbols.json` của vnstock-js) — không sửa tay; chạy lại script để cập nhật mã mới niêm yết/hủy niêm yết.
    Chỉ nạp ở `rrg.html`, `scan.html`, `heatmap.html`, `quant.html`, `paper.html`, `temple.html`, `overview.html` (sau `config.js`).
  - **Quét mẫu hình** (`patterns.html`, id `patterns`, tab "Mẫu hình", `perm: 'quant'` nên không cần đổi Supabase; CSS riêng `css/patterns.css`, tiền tố `ptn-` trang, `ptc-` biểu đồ SVG; từ 23/12/2026):
    `js/patterns.js` (`VST.patterns`, thuần, chạy trong trình duyệt / Web Worker / Node): 62 mẫu `LIST` theo 6 nhóm `GROUPS` (giá, phá đỉnh đáy, khối lượng – dòng tiền, giao cắt MA, phân kỳ, nến). Đi từng phiên từ trái sang phải:
    tín hiệu ở phiên i chỉ dùng dữ liệu đến phiên i (đỉnh / đáy zigzag chỉ dùng sau phiên xác nhận `at`; kiểm thử cắt chuỗi) — khác `chart-auto.js` (AI Art) nhìn lại cả chuỗi. Mẫu giá = "thế" chờ phá vỡ theo họ (`setups`): đóng cửa vượt đường phá vỡ → sự kiện, xuyên mức hỏng → bỏ, còn chờ ở phiên cuối → `forming`.
    `scan` → `{ events, forming, ctx }`; `pack` → bản gọn theo thời gian (trạng thái `forming`/`live`/`target`/`stop`); `ownStats` (trên chính mã, kèm "ngày bất kỳ"); `Market` (cả thị trường: phần hơn trung bình các mã cùng ngày, t tính theo trung bình từng ngày, nửa đầu / nửa sau); `verdict`; `confidence` = hình dạng 30% + khối lượng 25% + xu hướng 20% + quá khứ thị trường 25%.
    Kết quả đo: mua giá mở cửa phiên sau, bán đóng cửa sau 5 / 10 / 20 phiên, bỏ phiên trần trắng bên bán, chưa trừ phí. Thêm mẫu mới: thêm vào `LIST` + luật trong `instant` / hàm thế; `form: true` nếu có dạng đang hình thành, `ohlc` / `vol` nếu cần cao – thấp / khối lượng.
    `js/pattern-worker.js` (Web Worker, nạp `indicators.js` + `patterns.js` cùng `?v=`; hỏng thì trang tự chạy tại chỗ), `js/pattern-chart.js` (`VST.patternChart.svg`), `js/patterns-page.js` (lô `VST.config.patterns.chunk` mã qua DailyBarCache, hiện dần; tab "Mẫu nào hiệu quả" `?tab=stats`; chi tiết tải 5 năm nến của mã; thống kê lần quét gần nhất lưu `vst.patterns.v1.stats`; `fx-patterns.html`, `cr-patterns.html`, `us-patterns.html` dùng chung, đọc `VST.markets.current()`: Forex bỏ mẫu cần cao – thấp / khối lượng).
    **Thẻ Mẫu hình kỹ thuật ở Tổng quan mã** (`js/pattern-card.js`, `VST.PatternCard`, lớp CSS `ptk-`; `#ov-s-patbody` ở `overview.html`, `#usp-s-patbody` ở `us.html`): mẫu của mã trong 10 phiên gần nhất + kết quả các lần trước trên chính mã, dùng nến 5 năm trang đã tải; `patterns.js`, `pattern-chart.js` nạp khi mở mã đầu tiên; điểm tin cậy dùng thống kê cả thị trường của lần quét gần nhất (`vst.patterns.v1.stats`).
    **Tab Chạy thử** (`?tab=sim`, `#ptn-pane-sim`, lớp CSS `pts-`): `js/pattern-sim.js` (`VST.patternSim`, thuần, chạy trong cùng worker sau khi quét xong; `session().sim(cfg)`) mô phỏng danh mục từng ngày với một túi tiền chung: tín hiệu cuối ngày → mua mở cửa phiên sau + trượt giá, bỏ trần trắng bên bán, T+2, sàn trắng chưa bán được, phí, thuế, lô 100, một phiên chạm cả hai mức tính là cắt lỗ;
    `exit` plan / trail (3 ATR) / time, `trend` chỉ mua khi chỉ số trên MA50, `adaptive` cứ 20 phiên chọn lại mẫu chỉ theo kết quả đã biết; `variants` 6 cách đổi luật, `luck` 20 lượt cùng ngày mua nhưng bốc mã ngẫu nhiên (< 80% → chưa chắc nhờ mẫu hình). Đã kiểm trên giá ngẫu nhiên không xu hướng: lãi TB mỗi lệnh không khác 0. `js/pattern-sim-view.js` (`VST.PatternSimView`) = form, kết luận theo luật cố định (`verdict`), biểu đồ, bảng; lưu `vst.patterns.sim.v1`. Kiểm thử: `node tests/pattern-sim.test.js`.
    "Mở Đồ thị kỹ thuật" ghi `localStorage` `vst.pattern.mark.v1` → `app.js` (`readPattern`, `framePattern`, nút `#pattern-chip`) → `ChartView.setPatternMark` vẽ nhóm overlay `pattern` (hàm thuần `VST.chartTools.patternShapes`, chỉ khung Ngày). Kiểm thử: `node tests/patterns.test.js`.
  - `js/rrg.js` — tính RRG thuần (chỉ số ngành, RS-Ratio, RS-Momentum; `summarize(points, tail, back)` cắt đuôi lùi `back` kỳ). `js/rrg-chart.js` — vẽ RRG bằng SVG.
    Thanh thời gian dưới biểu đồ (`.rrg-time`: nút ▶ `#rrg-play`, thanh trượt `#rrg-date`) xem lùi / chạy lại các ngày như RRG của StockCharts (`VST.config.rrg` `maxBack`, `playFrom`, `playMs`);
    trang giữ cả chuỗi điểm `it.full` nên kéo thanh chỉ cắt lại, không tính lại chỉ số ngành. Nút `#rrg-export` "Xuất CSV" tải bảng xếp hạng đang hiện (vùng, RS-Ratio, RS-Momentum, % giá, ngày đang xem trên thanh thời gian).
    `js/rrg-page.js` — logic trang `rrg.html`. Ngành và mã lấy từ `VST.universe.sectors`; lọc thanh khoản
    (GTGD TB20) và số mã bật sẵn khi xem một ngành ở `VST.config.rrg`.
    Kiểm thử: `node tests/rrg.test.js` (phải đạt hết nếu sửa `rrg.js` hoặc `indicators.js`).
  - `js/scan.js` — bộ lọc cổ phiếu thuần (`metrics(bars)` tính chỉ số một lần, `run(rows, filters)` lọc; danh sách
    tiêu chí `CRITERIA` và bộ lọc mẫu `PRESETS`). `js/scan-page.js` — logic trang `scan.html`; danh sách mã lấy từ
    `VST.universe` (phạm vi lọc theo sàn hoặc ngành). **Bộ lọc của tôi** (`#scan-saved`, form `#scan-save`): lưu các tiêu chí đang bật + tham số thành bộ lọc có tên, bấm để áp dụng, × để xóa; hàm thuần `VST.scan.saved` (`clean`, `save`, `remove`; tối đa 20, trùng tên ghi đè), lưu `localStorage` `vst.scan.saved.v1`. Nút `#scan-watch` "+ Danh mục theo dõi" thêm tối đa 20 mã đầu của kết quả đang hiện (đúng thứ tự) vào danh mục theo dõi của Đồ thị kỹ thuật (`vst.board.v1`, hàm thuần `VST.watchlist.addMany`, `scan.html` nạp `board.js`; Đồ thị kỹ thuật đang mở tự vẽ lại bảng qua sự kiện `storage`). Nút `#scan-export` "Xuất CSV" tải kết quả đang hiện (đúng thứ tự sắp xếp) bằng hàm thuần `VST.scan.toCsv` (BOM UTF-8, dấu phẩy). Kiểm thử: `node tests/scan.test.js` (phải đạt hết nếu sửa `scan.js` hoặc `indicators.js`).
  - `js/auth.js` — Supabase client, `VST.auth.guard()`, thanh người dùng, dịch lỗi sang tiếng Việt.
  - `js/login.js`, `js/reset.js`, `js/admin.js` — logic riêng của `login.html`,
    `reset-password.html`, `admin.html`. `login.html` kiểu trang mở đầu: tiêu đề lớn + thẻ đăng nhập trên nền video
    `media/earth.mp4` (Trái Đất ban đêm nhìn từ ISS: đèn thành phố + viền mặt trời mọc, đoạn trong video NASA JSC "Earth in 4K – Expedition 67-68" — NASA phạm vi công cộng; lật 180°, cắt bỏ khung trạm, 1600×900, làm chậm 1,6 lần bằng ffmpeg `minterpolate`, lặp xuôi–ngược ~40 s, ~8,6 MB, vùng sáng nén bớt bằng `curves`; ảnh chờ `media/earth.jpg`; sau video là bầu trời sao tĩnh canvas `#hz-stars` (`js/login.js` vẽ một lần theo `devicePixelRatio`, hạt giống ngẫu nhiên cố định, vẽ lại khi đổi kích thước); `js/login.js` đặt `top`/`height` của video để viền mặt trời nằm ngay dưới tiêu đề, từ 1000px tiêu đề và thẻ đăng nhập căn mép trên ngang nhau, màn thấp thì `fitHero` thu nhỏ bằng CSS `zoom` theo chiều cao cửa sổ (`--hz-head` ≥ 0,62, `--hz-card` ≥ 0,8 để ô nhập vẫn ~40px) cho lộ Trái Đất; `prefers-reduced-motion` → dừng ở ảnh đầu). Dưới câu giới thiệu là hàng thẻ tính năng `.hero-feats`; **trang giới thiệu** (từ 19/12/2026, người chưa đăng nhập thấy luôn ở `login.html`, không có trang riêng chen trước): đáy màn đầu có dải số liệu chạy `.lp-live` (trạng thái phiên HOSE `VST.marketClock` + `#lp-track` VN-Index, VN30, HNX, UPCoM, VN30F1M, Vàng, Bitcoin, Ethereum, EUR/USD) và lối cuộn `.lp-cue`; kéo xuống là `#lp` (lớp CSS tiền tố `lp-`, nền đặc, mép trên trong suốt để Trái Đất mờ dần; video dừng khi màn đầu bị che): Thị trường hôm nay (VN-Index trong phiên nến 1 phút, rê chuột xem từng phút, 8 thẻ chỉ số / vàng / coin có đường giá, rổ VN30 tô màu theo %), con số đếm lên, 4 thị trường, 6 tính năng có hình minh họa SVG vẽ bằng JS (`data-art`: `candles` dùng 60 phiên VN-Index thật khi đã tải, còn lại ghi "Hình minh họa"), mọi thiết bị, lời mời; thanh `#lp-bar` hiện khi cuộn qua màn đầu. Nút `data-goto` ở phần giới thiệu do `login.js` đổi màn trong thẻ, `js/landing.js` cuộn lên thẻ. `js/landing.js` chỉ dùng nguồn công khai gọi thẳng từ trình duyệt (`VndirectSource`, `BinanceSource` trong `data.js`; không Supabase / edge function), tải sau 0,6 giây, mỗi phút trong phiên / 10 phút ngoài phiên, dừng khi tab ẩn; rổ VN30 (30 lượt gọi) chỉ tải khi sắp cuộn tới. Hiện dần khi cuộn: `html.lp-anim` + `.lp-reveal.is-in`; `prefers-reduced-motion` → `html.lp-still`. Hàm thuần `VST.landing`, kiểm thử `node tests/landing.test.js`. ô mật khẩu báo "Caps Lock đang bật" (`.field-caps`, `js/login.js`); nút gửi đang xử lý có vòng xoay (`.btn.is-busy`); cuối thẻ đăng nhập dòng `.auth-legal` (dữ liệu chỉ để tham khảo). Không dùng ảnh/video của trang khác (bản quyền).
  - `supabase/schema.sql` — bảng, trigger, RLS. Phải chạy lại được nhiều lần (idempotent).
  - `supabase/functions/vst-ticks/index.ts` — **máy chủ trung gian** (Supabase Edge Function, Deno/TypeScript, không thuộc web tĩnh): GET `?symbol=`
    → lịch sử khớp lệnh trong ngày `{ source, trades: [[giây, giá nghìn đồng, KL, 'M'|'B'|'']] }` gọi hộ Vietcap (`market-watch/LEData/getAll`, POST, Origin Vietcap)
    (mỗi lượt Vietcap chỉ trả ~100 lệnh mới nhất → lật trang lùi bằng `truncTime` = mốc lệnh cũ nhất, dừng khi tới 9:00 / không còn lệnh mới; phần đã lấy trong ngày giữ trong bộ nhớ hàm để lượt sau chỉ lấy lệnh mới)
    → TCBS (`stock-insight/v1/intraday`); nguồn trước chưa phủ tới 9:16 thì thử nguồn sau và chọn nguồn có lệnh sớm nhất (không trộn). Chỉ người dùng đăng nhập + `active` (kiểm token qua `/auth/v1/user` + `profiles` theo RLS), CORS theo `ALLOWED_ORIGINS`,
    không dùng khóa bí mật, triển khai với `--no-verify-jwt` (hướng dẫn tiếng Việt: `supabase/functions/README.md`). Trình duyệt gọi qua `TradeHistorySource`
    (`VST.config.ticks`, URL mặc định `<supabase.url>/functions/v1/vst-ticks`, gửi access token + publishable key; `parseProxy` hàm thuần).
    Kiểm thử hàm: chạy dưới Node `--experimental-strip-types` với `Deno`/`fetch` giả.
  - `supabase/functions/vst-macro/index.ts` — máy chủ trung gian cho trang Vĩ mô: GET `?src=ff|fred|bis|imf|wb|vcb|ecb|rss&…` → trả nguyên văn
    nguồn công khai miễn phí đã khai báo cứng (lịch Forex Factory tuần này, FRED `fredgraph.csv`, BIS `WS_CBPOL`, IMF DataMapper, World Bank, Vietcombank XML,
    Frankfurter/ECB, RSS chỉ các tên miền trong `RSS_HOSTS`), bộ nhớ đệm theo nguồn (lịch 20 phút … IMF/WB 12 giờ, nguồn lỗi trả bản cũ), thử lại với bộ header khác
    khi bị chặn; `?health=1` (không cần đăng nhập) báo tình trạng từng nguồn. Đăng nhập + `active` và CORS như `vst-ticks`, `--no-verify-jwt`, không khóa bí mật.
    Số liệu tháng Việt Nam: `src=vnlist` (danh sách file "Biểu/Số liệu" tháng của nso.gov.vn qua WordPress REST), `src=vnfile&u=&post=&date=` (chỉ admin; đọc
    Excel bằng `npm:xlsx` + lời văn báo cáo, ghi qua RPC `vn_macro_put` bằng access token của admin), `?vncheck=list|1&u=…[&dump=titles|<sheet>]` (không cần
    đăng nhập, chỉ báo số dòng đọc được, `dump` ghi log bố cục để gỡ lỗi). Hàm đọc thuần ở `supabase/functions/vst-macro/vn.ts`
    (kiểm thử `node tests/vn-macro.test.js`, Node 22 tự bỏ kiểu TypeScript). Bảng `vn_macro`, `vn_macro_files`: mục 11 của `supabase/schema.sql`.
  - `supabase/functions/vst-val/index.ts` — máy chủ trung gian lịch sử định giá cho thẻ Dải định giá: GET `?symbol=<mã>` → `{ source: 'vietcap', quarterly: [[năm, quý, vốn hóa, số CP, P/E, P/B, P/S, P/CF]] }`
    (Vietcap IQ `company/<mã>/statistics-financial`, RATIO_TTM) hoặc `?symbol=VNINDEX` → `{ daily: { pe, pb: [['YYYY-MM-DD', v]] } }` (`market-watch/index-valuation`, `timeFrame=ALL`);
    `?health=1` không cần đăng nhập (đếm số quý có từng bội số + tên trường Vietcap, không trả số liệu). Đăng nhập + `active` + mục `overview` hoặc `dashboard` (admin mọi mục), CORS như `vst-ticks`, `--no-verify-jwt`, không khóa bí mật, bộ nhớ đệm 6 giờ/mã.
    Hàm đọc thuần `supabase/functions/vst-val/val.ts` (kiểm thử `node tests/vst-val.test.js`).
  - Các file JS dùng chung namespace `window.VST`, nạp theo thứ tự trong từng file HTML.
- **Không bao giờ đưa khóa bí mật vào code**: không API key, token, mật khẩu, chuỗi kết nối
  trong bất kỳ file nào được commit. Web tĩnh thì mọi thứ trong code đều công khai.
  Ngoại lệ duy nhất: Supabase **publishable key** (`sb_publishable_...`) trong `js/config.js` — khóa công khai
  theo thiết kế. **Tuyệt đối không dùng/yêu cầu khóa `secret` (`sb_secret_...`) hay `service_role`.**
  Khi cần quyền cao hơn, phải đi qua backend/serverless giữ bí mật phía máy chủ.

## Đăng nhập & phân quyền (Supabase Auth)

- Mọi trang dashboard (hiện là `index.html` (khung), `overview.html`, `daily.html`, `dashboard.html`, `priceboard.html`, `heatmap.html`, `scan.html`, `powerrank.html`, `rrg.html`,
  `quant.html`, `patterns.html`, `paper.html`, `reader.html`, `macro.html`, `forex.html`, `crypto.html`, `temple.html`, `admin.html`, `fx-*.html`, `cr-*.html`, `us.html`, `us-*.html`) phải: đặt `class="auth-checking"` trên `<html>`,
  nạp supabase-js + `config.js` + `auth.js`, và chỉ chạy code trang bên trong `VST.auth.guard().then(...)`
  (`guard({ admin: true })` cho trang quản trị). Chưa đăng nhập / chưa `active` → tự chuyển về `login.html`.
- Bảng `profiles`: `role` ∈ admin/user, `status` ∈ pending/active/locked. Người mới luôn là `pending`.
- **Quyền từng mục**: `profiles.pages` (text[]) = id các trang trong `PAGES` tài khoản được mở; admin luôn mở mọi mục.
  Tài khoản mới nhận `page_defaults.pages` (một dòng, trigger `profiles_default_pages`). Admin tích chọn ở trang Quản trị
  (bảng `#perm`: mỗi tài khoản một dòng, mỗi mục một cột, dòng đầu = mặc định; lưu ngay khi bấm). Trình duyệt: `VST.auth.canOpen(profile, id)`,
  `VST.auth.allowedPages(profile)` (thanh điều hướng, tìm nhanh, lối tắt Tổng quan; `guard()` đẩy trang chưa được cấp về khung, khung báo bằng `.toast`).
  Máy chủ: hàm `public.has_page('<id>')` trong RLS — `stock_comments` = `dashboard`, `paper_portfolios`, `paper_contest_entries`, `paper_contest_orders` = `paper`, `quant_strategies` = `quant`,
  `temple_prayers` = `temple`, `vn_macro` = `macro`; edge function `vst-ticks`, `vst-val` cần `overview` hoặc `dashboard`, `vst-macro` cần `macro`.
  Dữ liệu lấy thẳng từ nguồn công khai (VNDirect, SSI…) không chặn được ở máy chủ, chỉ ẩn trang.
  **Thêm trang mới vào `PAGES`**: tài khoản thường chưa thấy cho đến khi admin tích cấp (hoặc thêm id vào `pages`/`page_defaults` bằng migration);
  bảng/hàm Supabase riêng của trang mới phải kiểm `has_page('<id>')`. Kiểm thử: `node tests/permissions.test.js`.
- **Quyền thật nằm ở RLS** trong `supabase/schema.sql`; kiểm tra phía trình duyệt chỉ để hiển thị.
  Mọi bảng mới trong Supabase phải bật RLS và có policy dựa trên `auth.uid()` / `public.is_admin()`.
- Link trong email (xác nhận, quên mật khẩu) dùng `VST.auth.pageUrl(...)` để chạy đúng cả GitHub Pages lẫn localhost.
- Dùng `flowType: 'implicit'` để link email mở được trên thiết bị khác nơi đăng ký.

## Dữ liệu

- Nguồn hiện tại: `https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=HPG&from=<unix>&to=<unix>`
  trả về `{ s, t[], o[], h[], l[], c[], v[] }`. Giá cổ phiếu tính theo **nghìn đồng**.
- Gọi song song có giới hạn (mặc định 4 request cùng lúc; RRG/Lọc 10 vì tải ~1500 mã), có timeout và thử lại 1 lần.
- Vàng, tiền số, ngoại hối (`VST.config.globalAssets`): `BinanceSource` gọi
  `https://data-api.binance.vision/api/v3/klines` (công khai, không khóa, giá theo USD, tối đa 1000 nến/lượt).
  Vàng = `PAXGUSDT` (đại diện XAU/USD), EUR/USD = `EURUSDT`. `MarketRouter` chọn nguồn theo mã, nên biểu đồ
  kỹ thuật dùng chung cho mọi tài sản; tài sản này không có sổ lệnh SSI (khung sổ lệnh chỉ hiện giá).
- Sổ lệnh realtime: WebSocket `wss://iboard-pushstream.ssi.com.vn/realtime` (không chính thức, định dạng
  chuỗi `|` theo vnstock-js), lớp `SsiRealtimeFeed` trong `data.js`. Giá trong tin nhắn tính theo đồng → chia 1000.
  **Mua/bán chủ động**: trường 66 của tin SSI luôn là "s" (kiểm với bản ghi thật của vnstock-js) nên không dùng; `SsiBoardFeed` tự suy `side`
  bằng hàm thuần `SsiBoardFeed.inferSide(tin trước, tin mới)` (Lee–Ready: khớp ≥ giá bán tốt nhất trước đó → 'M', ≤ giá mua tốt nhất → 'B', ở giữa so với giá khớp trước),
  dùng chung cho Radar, Dòng tiền, sổ lệnh.
- Tin tức (`NewsSource`): file JSON mỗi ngày `https://raw.githubusercontent.com/ttqteo/news-crawler/master/docs/news/MM-DD-YYYY.json`
  (dự án mã nguồn mở, tổng hợp Vietstock, VnExpress, Markettimes, ĐTCK…; GitHub cho phép CORS). Không có lọc theo mã
  phía máy chủ → tải theo ngày (mặc định 7, tối đa 28) và lọc ở trình duyệt.
  **Tải sẵn khi vào web**: khung (`shell.js`, sau `guard`) gọi `VST.preloadNews` (`data.js`): 7 ngày tin news-crawler + mọi RSS của Đọc báo.
  Bộ nhớ đệm dùng chung mọi iframe qua `sharedMap` (Map đặt trên `window.top` cùng nguồn: `__vstNewsDays`, `__vstFeedCache`) → Tổng quan,
  tab Tin tức Đồ thị kỹ thuật, tin trong Tổng quan một mã hiện ngay, mỗi file chỉ tải 1 lần. Làm mới = nút "Tải lại" ở trang Đọc báo
  (`getDays(..., force)` đọc lại 2 ngày gần nhất, RSS bỏ cache; RSS cache `reader.cacheMinutes` = 15 phút).
- Đọc báo (`FeedSource`): RSS của VnEconomy, CafeF, Vietstock, Investing, Bloomberg; Reuters không còn RSS nên lấy qua
  Google Tin tức (`site:reuters.com`). Các báo không bật CORS → đi qua proxy công khai trong `VST.config.reader.proxies`
  (rss2json trả JSON, allorigins/codetabs trả XML), không khóa API.
- Giá cả sàn trong một phiên (`MarketSnapshotSource` trong `data.js`, thẻ Độ rộng / Tác động VN-Index ở Tổng quan): API finfo VNDirect
  `https://api-finfo.vndirect.com.vn/v4/stock_prices?q=floor:HOSE~date:YYYY-MM-DD&size=2000` (dự phòng `finfo-api.vndirect.com.vn`), mỗi sàn 1 lần gọi,
  chỉ lấy `type` STOCK; giá nghìn đồng (tự chia 1.000 nếu trả theo đồng), GTGD quy về đồng (`parse` là hàm thuần). Ngày đang giao dịch thường chưa có dữ liệu
  → trang dùng phiên trước + realtime SSI, thử lại sau `overview.board.refreshMs`. vnstock-js lấy bảng giá cả sàn qua API Vietcap cần máy chủ trung gian nên không dùng được từ trang tĩnh.
- Khối ngoại theo mã (`ForeignSource` trong `data.js`, dùng cho báo cáo kỹ thuật chi tiết): kho dữ liệu mở vnstock-js trên GitHub
  `https://raw.githubusercontent.com/ttqteo/vnstock-js/master/data/foreign/index.json` + `YYYY/MM.json`
  (`rows: [mã, sàn, KL mua, KL bán, GT mua, GT bán]`, đơn vị đồng); dự phòng API finfo VNDirect (`/v4/foreigns`, chưa chắc
  cho gọi từ trình duyệt, đơn vị tự quy đổi theo giá đóng cửa). Cả hai lỗi → báo cáo ghi "chưa có dữ liệu".
  Khối ngoại **trong phiên**: tin SSI trường 48/49 = KL/GT mua, 50/51 = KL/GT bán cộng dồn trong ngày (GT theo đồng; `parseSsiQuote` → `q.foreign`;
  kiểm với bản ghi thật: GT/KL = giá khớp). Kiểm thử: `node tests/foreign.test.js`.
- Phái sinh (`VST.config.derivatives`): hợp đồng tương lai VN30 dạng chuỗi liên tục `VN30F1M`, `VN30F2M` lấy nến từ cùng API
  VNDirect (giá theo điểm, không chia 1000). Phí/ký quỹ: `VST.backtest.costsFor(mã, cfg.derivatives)` (1 lô = 1 hợp đồng,
  `unit` = 100.000 đ/điểm, `margin` tỷ lệ ký quỹ, phí cố định/hợp đồng, T+0, `shortable`). Bán khống: `bt.run(..., { direction })`
  với `VST.backtest.DIRECTIONS` = `long` (chỉ mua) / `short` (tín hiệu bán mở short, tín hiệu mua đóng) / `both` (đảo vị thế theo
  tín hiệu); cổ phiếu luôn `long`. Giao dịch có `side`, lệnh chờ có `open`/`close`; danh mục giả lập lưu `config.direction`. Dùng ở Đồ thị kỹ thuật,
  Backtest, Cảnh báo (phạm vi "Phái sinh"), Danh mục giả lập. Không có trong `VST.universe` (bảng giá, bản đồ nhiệt, RRG, Lọc
  theo ngành) và không có sổ lệnh/giá realtime SSI theo mã này.
- Lỗi phải được đổi sang câu tiếng Việt dễ hiểu trước khi hiển thị (xem `DataError` trong `js/data.js`).
- Thời gian API là Unix UTC; khi vẽ cộng 7 giờ để hiển thị giờ Việt Nam.

## Kiểm tra trước khi commit

- Mở trang ở độ rộng ~375px và trên máy tính, kiểm tra không lỗi console.
- Thử bật/tắt từng chỉ báo và đổi cả 4 khung thời gian.
- Nếu sửa phần đăng nhập: thử chưa đăng nhập, tài khoản pending, locked, user thường vào `admin.html`, và admin.
