// Bảng đối chiếu chức năng web và công cụ MCP phải đủ: node tests/mcp-coverage.test.js
// Hỏng ở đây nghĩa là web vừa có trang / khối / tệp js mới mà Jarvis chưa đọc được: làm công cụ rồi ghi vào supabase/functions/vst-mcp/coverage.json (hoặc ghi rõ vì sao không).
const F = require('./mcp-fake.js'), { test, ok, eq, M } = F, fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..'), rd = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const G = require('../tools/mcp_coverage.js'), C = JSON.parse(rd('supabase/functions/vst-mcp/coverage.json')), auth = rd('js/auth.js');
const block = auth, pages = Array.from(new Set(Array.from(block.matchAll(/\{ id: '([a-z-]+)', label: '[^']+', (?:tab|desc|markets|perm|also|optIn|file)/g)).map((m) => m[1]).filter((p) => fs.existsSync(path.join(ROOT, p + '.html')))));
const heads = (p) => Array.from(rd(p + '.html').matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)).map((m) => m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()).filter(Boolean);
const tools = {}; M.tools.forEach((t) => { const p = (t.inputSchema || {}).properties || {}; tools[t.name] = [].concat((M.sections || {})[t.name] || [], ...['muc', 'viec', 'xem', 'phan', 'nhom', 'loai'].map((k) => (p[k] && p[k].enum) || [])); });
const all = []; Object.keys(C.pages).forEach((p) => Object.keys(C.pages[p]).forEach((k) => all.push([p + ' › ' + k, C.pages[p][k]])));

test('mọi trang của web có trong bảng', async () => { ok(pages.length > 25, 'đọc được ' + pages.length + ' trang'); eq(pages.filter((p) => !C.pages[p] && !C.skip[p]), []); });
test('mọi khối của từng trang có trong bảng, không ghi khối đã bỏ', async () => { Object.keys(C.pages).forEach((p) => { const h = heads(p); eq(h.filter((x) => !(x in C.pages[p])), [], p + ' thiếu'); eq(Object.keys(C.pages[p]).filter((k) => k[0] !== '+' && h.indexOf(k) < 0), [], p + ' thừa'); }); });
test('công cụ và mục ghi trong bảng có thật; mọi công cụ, mọi mục đều được nhắc tới', async () => {
  const used = {}; all.forEach(([k, v]) => { if (v[0] === '-') return ok(v.length > 12, k + ': ghi rõ lý do'); v.split(' + ').forEach((x) => { const [t, m] = x.split(':'); ok(tools[t], k + ': không có công cụ ' + t); ok(!m || tools[t].indexOf(m) >= 0, k + ': ' + t + ' không có mục ' + m); used[t] = 1; used[t + ':' + m] = 1; }); });
  eq(Object.keys(tools).filter((t) => !used[t] && ['so_cuoi_phien'].indexOf(t) < 0), []); Object.keys(M.sections).forEach((t) => { if (/^phan_tich_nhieu|^phan_tich_ma|^thi_truong|^ho_so_ma|^tinh_toan/.test(t)) eq(M.sections[t].filter((m) => !used[t + ':' + m]), [], t + ' có mục chưa ghi'); });
});
test('mọi công cụ của Phòng phân tích có trong bảng', async () => { const names = Array.from(rd('js/lab-page.js').matchAll(/^\s+(\w+): \{ g/gm)).length; const ids = fs.readdirSync(path.join(ROOT, 'js')).filter((f) => /^lab-/.test(f)).map((f) => (/VST\.labTools[\s\S]{0,80}?label: '([^']+)'/.exec(rd('js/' + f)) || [])[1]).filter(Boolean); ok(ids.length > 14 && names >= 0, ids.join()); eq(ids.filter((x) => !C.pages.lab['+ ' + x]), []); });
test('mọi tệp js/ hoặc được máy chủ nạp, hoặc ghi lý do', async () => {
  const src = rd('supabase/functions/vst-mcp/all.js') + rd('supabase/functions/vst-daily/index.ts'), loaded = new Set(Array.from(src.matchAll(/\/js\/([\w-]+)\.js/g)).map((m) => m[1])), listed = [].concat(...Object.values(C.js)), files = fs.readdirSync(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3));
  eq(files.filter((f) => !loaded.has(f) && listed.indexOf(f) < 0), [], 'tệp mới chưa ghi'); eq(listed.filter((f) => files.indexOf(f) < 0 || loaded.has(f)), [], 'ghi thừa'); eq(listed.length, new Set(listed).size);
});
test('BANG_DOI_CHIEU.md khớp coverage.json', async () => { ok(rd('supabase/functions/vst-mcp/BANG_DOI_CHIEU.md') === G.render(C, G.labels()), 'chạy lại node tools/mcp_coverage.js'); });
F.run();
