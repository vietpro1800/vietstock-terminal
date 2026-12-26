// Kiểm thử thứ tự CSS: nền mặc định của ô bản đồ (.mf-tile, .hm-tile) không được khai báo SAU các lớp màu .hm-d5 … .hm-u5
// (cùng độ ưu tiên → quy tắc sau thắng → ô mất màu). node tests/css-order.test.js
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
let fail = 0;
function ok(cond, msg) { if (!cond) { fail++; console.error('✗', msg); } else console.log('✓', msg); }
const colorAt = css.indexOf('.hm-d5 { background: var(--hm-d5); }');
ok(colorAt > 0, 'có nhóm lớp màu .hm-d5');
// Mọi quy tắc sau nhóm màu mà bộ chọn kết thúc bằng .mf-tile / .hm-tile (không kèm lớp màu) thì không được đặt background.
const re = /([^{}]+)\{([^{}]*)\}/g;
let m, bad = [];
while ((m = re.exec(css))) {
  if (m.index < colorAt) continue;
  const sels = m[1].split(',').map((x) => x.trim().replace(/^\/\*[\s\S]*?\*\/\s*/, ''));
  const hit = sels.some((sel) => /\.(mf|hm)-tile(:hover|:focus-visible)?$/.test(sel) && !/\.hm-(d|u)\d|\.hm-(z|ceil|floor)/.test(sel));
  if (hit && /(^|;)\s*background(-color)?\s*:/.test(m[2])) bad.push(m[1].trim().slice(-60));
}
ok(bad.length === 0, 'không có nền .mf-tile / .hm-tile đè lớp màu: ' + bad.join(' | '));
// Các file CSS nạp sau style.css cũng không được đặt nền cho .mf-tile / .hm-tile.
fs.readdirSync(path.join(__dirname, '..', 'css')).filter((f) => f !== 'style.css' && f.endsWith('.css')).forEach(function (f) {
  const c = fs.readFileSync(path.join(__dirname, '..', 'css', f), 'utf8');
  let mm, b = 0;
  const r2 = /([^{}]+)\{([^{}]*)\}/g;
  while ((mm = r2.exec(c))) {
    if (/\.(mf|hm)-tile\s*$/.test(mm[1].trim()) && /background/.test(mm[2])) b++;
  }
  ok(b === 0, f + ': không đặt nền cho ô bản đồ');
});
// Ô .fit-pane dạng lưới ở màn rộng: hàng phải cao theo nội dung, nếu không các bảng có thanh cuộn riêng bị ép còn dòng tiêu đề
// (đã gặp ở Danh mục giả lập và Giải đấu).
['fitpage', 'fitpage-xl', 'fitpage-2xl'].forEach((c) => {
  const m = new RegExp('body\\.' + c + ' \\.fit-pane \\{([^}]*)\\}').exec(css);
  ok(m && /grid-auto-rows: max-content/.test(m[1]), c + ': .fit-pane có grid-auto-rows: max-content');
});
// Khối thu gọn sổ lệnh cho cột phải hẹp phải đứng sau quy tắc gốc .ob-book td (cùng độ ưu tiên), nếu không sẽ không có tác dụng.
ok(css.indexOf('.ob-trades th { padding-left: 3px') > css.indexOf('.ob-book td, .ob-trades td { padding: 0 6px'), 'thu gọn sổ lệnh (768–1199px) khai báo sau quy tắc gốc');
// Màn chạm: các ô nhập / ô chọn nhỏ phải 16px để iPhone không tự phóng to trang khi chạm vào.
{
  const m = /@media \(hover: none\) and \(pointer: coarse\) \{\s*:root body :is\(([^)]*)\) \{ font-size: 16px; \}/.exec(css);
  ok(m, 'có quy tắc 16px cho ô nhập trên màn chạm');
  ['#wl-input', '.pb-sector', '.mf-scope', '.hm-find .input', '#cwt-text', '#mc-dlg-cmp', '#cr-al-val', '#tv-person', '.crs-in', '.input', '.pbd-alert-row input', '.cwd-terms textarea'].forEach((s) => ok(m && m[1].indexOf(s) >= 0, 'ô ' + s + ' 16px trên màn chạm'));
}
// Ô chọn trên thanh công cụ Đồ thị kỹ thuật: Android giữ chữ gọn như nút bên cạnh; iPhone / iPad vẫn 16px qua quy tắc @supports.
ok(/@supports \(-webkit-touch-callout: none\) \{[\s\S]{0,200}select, textarea \{ font-size: 16px !important; \}/.test(css), 'iPhone / iPad: mọi ô chọn 16px');
ok(/\.fa-type select \{[^}]*field-sizing: content/.test(css), 'ô chọn thanh công cụ rộng vừa chữ');
ok(/body\.fitpage-xl \.rrg-controls \.seg button \{ white-space: nowrap; \}/.test(css), 'RRG màn rộng: nút nhóm không gãy chữ 2 dòng');
ok(/body\.fitpage-xl \.rrg-table > tbody > tr > td:nth-child\(2\) \{ white-space: normal;/.test(css), 'RRG màn rộng: tên ngành xuống dòng để bảng không cuộn ngang');
ok(/@media \(hover: none\) \{ \.swl-del \{ opacity: \.6; \} \}/.test(css), 'danh mục theo dõi nổi: nút xóa hiện trên màn chạm');
if (fail) { console.error(fail + ' lỗi'); process.exit(1); }
console.log('Tất cả đạt.');
