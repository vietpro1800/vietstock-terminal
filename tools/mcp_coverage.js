// Sinh supabase/functions/vst-mcp/BANG_DOI_CHIEU.md từ coverage.json: node tools/mcp_coverage.js (tests/mcp-coverage.test.js kiểm hai bên khớp).
const fs = require('fs'), path = require('path'), DIR = path.join(__dirname, '../supabase/functions/vst-mcp');
function render(c, label) {
  const o = ['# Chức năng web và công cụ của Jarvis', '', 'Tệp này sinh từ `coverage.json` bằng `node tools/mcp_coverage.js`, đừng sửa tay. Mỗi khối số liệu, phân tích của web phải có một công cụ đọc được, hoặc ghi rõ vì sao không.', ''];
  Object.keys(c.pages).forEach((p) => {
    o.push('## ' + (label[p] || p) + ' (`' + p + '.html`)', '', '| Chức năng web | Công cụ |', '|---|---|');
    Object.keys(c.pages[p]).forEach((k) => { const v = c.pages[p][k]; o.push('| ' + (k === '—' ? 'Giá và thông tin mã' : k.replace(/^\+ /, '')).replace(/\|/g, '/') + ' | ' + (v[0] === '-' ? 'Không có: ' + v.slice(2) : v.split(' + ').map((x) => '`' + x.replace(':', '` mục `') + '`').join(', ')) + ' |'); }); o.push('');
  });
  o.push('## Trang không làm', ''); Object.keys(c.skip).forEach((p) => o.push('- ' + c.skip[p])); return o.join('\n') + '\n';
}
function labels() { const s = fs.readFileSync(path.join(__dirname, '../js/auth.js'), 'utf8'), r = {}; Array.from(s.matchAll(/\{ id: '([a-z-]+)', label: '([^']+)', (?:tab|desc|markets|perm|also|optIn)/g)).forEach((m) => { r[m[1]] = m[2]; }); return r; }
module.exports = { render, labels, DIR };
if (require.main === module) { const c = JSON.parse(fs.readFileSync(path.join(DIR, 'coverage.json'), 'utf8')); fs.writeFileSync(path.join(DIR, 'BANG_DOI_CHIEU.md'), render(c, labels())); console.log('đã ghi BANG_DOI_CHIEU.md'); }
