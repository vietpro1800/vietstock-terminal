// Kiểm thử CSS chia đôi màn hình (js/shell.js setupSplit): iframe là phần tử thay thế, `width: auto` + left/right KHÔNG giãn
// (trình duyệt giữ 300px mặc định) → hai nửa phải ghi rõ độ rộng theo --split. node tests/shell-split.test.js
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
let fail = 0;
function ok(cond, msg) { if (!cond) { fail++; console.error('✗', msg); } else console.log('✓', msg); }
function rule(sel) {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) if (m[1].split(',').some((s) => s.replace(/\/\*[\s\S]*?\*\//g, '').trim() === sel)) return m[2];
  return null;
}
const left = rule('.shell-frames.is-split > .shell-frame.active');
const right = rule('.shell-frames.is-split > .shell-frame.split-r');
ok(left, 'có quy tắc nửa trái');
ok(right, 'có quy tắc nửa phải');
[['trái', left], ['phải', right]].forEach(function (x) {
  const b = x[1] || '';
  ok(!/width\s*:\s*auto/.test(b), 'nửa ' + x[0] + ' không dùng width: auto (iframe sẽ chỉ rộng 300px)');
  ok(/width\s*:\s*calc\([^;]*var\(--split/.test(b), 'nửa ' + x[0] + ' có width tính theo --split');
});
ok(/left\s*:\s*calc\(var\(--split/.test(right || ''), 'nửa phải bắt đầu sau vạch chia');
ok(/visibility\s*:\s*visible/.test(right || ''), 'trang ghim bên phải hiện (visibility: visible)');
const boot = rule('.shell-frames.is-split > .shell-boot');
ok(boot && /right\s*:/.test(boot), 'khung "Đang mở…" chỉ phủ nửa trái khi chia đôi');
if (fail) { console.error(fail + ' lỗi'); process.exit(1); }
