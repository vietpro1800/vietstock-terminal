// Kiểm thử mọi trang HTML còn nguyên: không rỗng, đủ thẻ đóng, một số ?v= chung, tệp js / css được nạp có thật. node tests/html.test.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
let bad = 0;
const fail = (m) => { bad++; console.error('✗ ' + m); };
const pages = fs.readdirSync(root).filter((f) => f.endsWith('.html'));
const versions = new Set();
pages.forEach(function (f) {
  const s = fs.readFileSync(path.join(root, f), 'utf8');
  if (!/^<!DOCTYPE html>/i.test(s.trim()) || !/<\/html>\s*$/.test(s)) fail(f + ': trang rỗng hoặc bị cắt cụt');
  if (/^(<{7}|={7}|>{7})/m.test(s)) fail(f + ': còn dấu xung đột');
  for (const m of s.matchAll(/(?:src|href)="((?:js|css)\/[^"?#]+)(?:\?v=(\d+))?"/g)) {
    if (!fs.existsSync(path.join(root, m[1]))) fail(f + ': không có tệp ' + m[1]);
    if (m[2]) versions.add(m[2]); else fail(f + ': thiếu ?v= ở ' + m[1]);
  }
  const ids = Array.from(s.replace(/<script[\s\S]*?<\/script>/g, '').matchAll(/\sid="([^"]+)"/g), (m) => m[1]);
  ids.forEach((id, i) => { if (ids.indexOf(id) !== i) console.warn('! ' + f + ': trùng id ' + id); });
});
if (versions.size > 1) fail('nhiều số ?v= khác nhau: ' + Array.from(versions).join(', '));
if (pages.length < 20) fail('thiếu trang HTML');
console.log((bad ? bad + ' lỗi' : 'đạt') + ' trên ' + pages.length + ' trang');
if (bad) process.exit(1);
