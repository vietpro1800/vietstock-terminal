// Mọi trang HTML phải nguyên vẹn: không rỗng, đóng </html>, tệp js / css được nhắc tới phải có thật, cùng một số ?v=.
// (Đêm 23/12/2026 một lần gộp nhánh đã làm dashboard.html và overview.html thành tệp rỗng mà các kiểm thử khác không phát hiện.)
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
let n = 0;
const versions = {};
fs.readdirSync(root).filter((f) => f.endsWith('.html')).forEach((f) => {
  const s = fs.readFileSync(path.join(root, f), 'utf8');
  assert(s.length > 200, f + ' rỗng hoặc quá ngắn (' + s.length + ' ký tự)');
  assert(/<\/html>\s*$/.test(s), f + ' thiếu </html> ở cuối');
  for (const m of s.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)(\?v=(\d+))?"/g)) {
    assert(fs.existsSync(path.join(root, m[1])), f + ' nhắc tới tệp không có: ' + m[1]);
    if (m[3]) (versions[m[3]] = versions[m[3]] || []).push(f);
  }
  n++;
});
assert(Object.keys(versions).length === 1, 'Nhiều số ?v= khác nhau: ' + Object.keys(versions).map((v) => v + ' (' + [...new Set(versions[v])].slice(0, 3).join(', ') + ')').join('; '));
const dash = fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8');
['chart-auto-tools.js', 'chart-auto.js', 'chart-auto-check.js', 'chart.js', 'app.js'].reduce((at, f) => {
  const i = dash.indexOf('src="js/' + f);
  assert(i > at, 'dashboard.html thiếu hoặc sai thứ tự ' + f);
  return i;
}, 0);
// Trong khung, auth.guard() trả kết quả ngay (khung vừa kiểm hồ sơ) nên paper-page.js gọi VST.contestPage ngay sau khi nó chạy:
// contest-page.js phải nạp trước, nếu không tab Giải đấu không bấm được.
['paper.html', 'us-paper.html'].forEach((f) => {
  const s = fs.readFileSync(path.join(root, f), 'utf8');
  const c = s.indexOf('src="js/contest-page.js'), p = s.indexOf('src="js/paper-page.js');
  assert(c > 0 && p > c, f + ': contest-page.js phải nạp trước paper-page.js');
});
// Tab Nhật ký lệnh (chỉ trang VN) cũng được gọi ngay lúc đó; journal.html cũ chỉ còn chuyển hướng, giữ mã / chiều / giá và đổi ?tab=stats → ?sec=stats.
{
  const s = fs.readFileSync(path.join(root, 'paper.html'), 'utf8'), p = s.indexOf('src="js/paper-page.js');
  ['lab-chart.js', 'journal.js', 'journal-review.js', 'journal-io.js', 'journal-page.js'].forEach((f) => { const i = s.indexOf('src="js/' + f); assert(i > 0 && i < p, 'paper.html: ' + f + ' phải nạp trước paper-page.js'); });
  assert(!fs.readFileSync(path.join(root, 'us-paper.html'), 'utf8').includes('data-tab="journal"'), 'us-paper.html không có Nhật ký lệnh');
  const code = fs.readFileSync(path.join(root, 'journal.html'), 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  const go = (search, framed) => { let to = ''; const w = { location: { search: search, replace: (u) => { to = u; } } }; w.self = w; w.top = framed ? {} : w; new Function('window', code)(w); return to; };
  assert.strictEqual(go('', false), 'index.html#paper?tab=journal');
  assert.strictEqual(go('?tab=stats&_v=1', true), 'paper.html?tab=journal&sec=stats');
  assert.strictEqual(go('?symbol=HPG&side=S&price=27.5', true), 'paper.html?symbol=HPG&side=S&price=27.5&tab=journal');
}
// games.html phải nạp đủ các tệp js/games/ mà trang thử tests/games-preview.html nạp (27/12/2026: thiếu estate.js làm cả trang Trò chơi không mở được).
{
  const live = [...fs.readFileSync(path.join(root, 'games.html'), 'utf8').matchAll(/src="js\/games\/([\w-]+)\.js/g)].map((m) => m[1]).filter((f) => f !== 'boot');
  const list = fs.readFileSync(path.join(root, 'tests', 'games-preview.html'), 'utf8').match(/\[('cards'[^\]]*)\]/)[1].replace(/['\s]/g, '').split(',');
  assert.deepStrictEqual([...live].sort(), [...list].sort(), 'games.html và tests/games-preview.html nạp khác nhau');
}
console.log('✓ html-files: ' + n + ' trang nguyên vẹn');
