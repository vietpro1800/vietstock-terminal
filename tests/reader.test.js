// Kiểm thử js/reader.js (đọc RSS/Atom, gộp và lọc tin trang Đọc báo): node tests/reader.test.js
const path = require('path');
require(path.join(__dirname, '..', 'js', 'reader.js'));
const rd = globalThis.VST.reader;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'sai'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'khác') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }

const RSS = '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>CafeF</title>' +
  '<item><title><![CDATA[VN-Index tăng 10 điểm & khối ngoại mua ròng]]></title>' +
  '<link>https://cafef.vn/vn-index-tang-188.chn</link>' +
  '<description><![CDATA[<a href="x"><img src="https://cafef.vn/a.jpg" /></a>Thanh khoản <b>cải thiện</b>&nbsp;mạnh.]]></description>' +
  '<pubDate>Tue, 20 Oct 2026 15:05:00 GMT+7</pubDate></item>' +
  '<item><title>Tin mã hóa &lt;b&gt;HTML&lt;/b&gt;</title><link>https://cafef.vn/b.chn</link>' +
  '<description>&lt;img src="https://cafef.vn/b.jpg"&gt;Tóm tắt &amp;amp; thêm</description>' +
  '<pubDate>Tue, 20 Oct 2026 08:00:00 +0000</pubDate><enclosure url="https://cafef.vn/enc.jpg" type="image/jpeg" length="1"/></item>' +
  '<item><title>Thiếu ngày</title><link>https://cafef.vn/c.chn</link></item>' +
  '<item><title>Link lạ</title><link>javascript:alert(1)</link><pubDate>Tue, 20 Oct 2026 08:00:00 +0000</pubDate></item>' +
  '</channel></rss>';

test('tên gọi ngắn của doanh nghiệp, gõ mã ra cả tin ghi tên', function () {
  const R = globalThis.VST.reader;
  const e = (a, b) => { if (a !== b) throw new Error('mong đợi ' + b + ', nhận ' + a); };
  e(R.brand('CTCP Tập đoàn Hòa Phát'), 'hoa phat'); e(R.brand('CTCP Đầu tư Thế Giới Di Động'), 'the gioi di dong');
  e(R.brand('Tập đoàn Vingroup - CTCP'), 'vingroup'); e(R.brand('CTCP FPT'), null); e(R.brand('Masan'), null);
  const items = [{ title: 'Hòa Phát lãi lớn', summary: '', source: 'A', cats: [] }, { title: 'HPG tăng trần', summary: '', source: 'B', cats: [] }, { title: 'FPT ký hợp đồng', summary: '', source: 'C', cats: [] }];
  e(R.filter(items, { q: 'hpg', alias: (t) => (t === 'hpg' ? ['hoa phat'] : null) }).length, 2);
  e(R.filter(items, { q: 'hpg' }).length, 1);
});

test('đọc RSS 2.0: CDATA, ảnh trong mô tả, GMT+7', function () {
  const it = rd.parseFeed(RSS);
  eq(it.length, 2, 'bỏ tin thiếu ngày và link không phải http');
  eq(it[0].title, 'VN-Index tăng 10 điểm & khối ngoại mua ròng');
  eq(it[0].link, 'https://cafef.vn/vn-index-tang-188.chn');
  eq(it[0].image, 'https://cafef.vn/a.jpg');
  eq(it[0].summary, 'Thanh khoản cải thiện mạnh.');
  eq(it[0].time, Date.UTC(2026, 9, 20, 8, 5) / 1000, 'GMT+7 → UTC');
});

test('mô tả mã hóa HTML, ảnh enclosure được ưu tiên', function () {
  const it = rd.parseFeed(RSS)[1];
  eq(it.title, 'Tin mã hóa HTML');
  eq(it.summary, 'Tóm tắt &amp; thêm'.replace('&amp;', '&'));
  eq(it.image, 'https://cafef.vn/enc.jpg');
});

test('đọc Atom: link rel=alternate, published', function () {
  const xml = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title type="html">Fed giữ lãi suất</title>' +
    '<link rel="self" href="https://x.com/self"/><link rel="alternate" href="https://x.com/fed"/>' +
    '<published>2026-10-20T12:00:00Z</published><summary>Tóm tắt</summary>' +
    '<media:thumbnail url="https://x.com/t.jpg"/></entry></feed>';
  const it = rd.parseFeed(xml);
  eq(it.length, 1);
  eq(it[0].link, 'https://x.com/fed');
  eq(it[0].image, 'https://x.com/t.jpg');
  eq(it[0].time, Date.UTC(2026, 9, 20, 12) / 1000);
});

test('rss2json: ngày không múi giờ là UTC', function () {
  const it = rd.fromRss2Json({ status: 'ok', items: [
    { title: 'A', link: 'https://vneconomy.vn/a.htm', pubDate: '2026-10-20 08:00:00', description: '<p>Mô tả</p>', thumbnail: 'https://i/a.jpg' },
    { title: 'B', link: '', guid: 'https://vneconomy.vn/b.htm', pubDate: '2026-10-20 09:00:00', description: '', enclosure: { link: 'https://i/b.mp4', type: 'video/mp4' } },
  ] });
  eq(it.length, 2);
  eq(it[0].time, Date.UTC(2026, 9, 20, 8) / 1000);
  eq(it[0].summary, 'Mô tả');
  eq(it[1].link, 'https://vneconomy.vn/b.htm', 'lấy guid khi thiếu link');
  eq(it[1].image, '', 'enclosure không phải ảnh');
  eq(rd.fromRss2Json({ status: 'error', message: 'x' }), null);
});

test('tag: bỏ đuôi tiêu đề, bỏ mô tả của Google Tin tức', function () {
  const src = { id: 'reuters', name: 'Reuters', stripTitle: ' - Reuters', noSummary: true };
  const t = rd.tag([{ title: 'Oil rises - Reuters', link: 'https://n/1', summary: 'links', image: '', time: 1 }], src, 'world')[0];
  eq(t.title, 'Oil rises');
  eq(t.summary, '');
  eq(t.sourceId, 'reuters');
  eq(t.source, 'Reuters');
  eq(t.cats.join(), 'world');
});

function item(over) {
  return Object.assign({ title: 'T', link: 'https://a/1', summary: '', image: '', time: 1, source: 'S', sourceId: 's', cats: ['market'] }, over);
}

test('merge: bỏ trùng link/tiêu đề, hợp chuyên mục, mới nhất trước', function () {
  const out = rd.merge([
    [item({ title: 'Lãi suất giảm', link: 'https://cafef.vn/x.chn?utm_source=fb&utm_medium=x', time: 10, cats: ['finance'] })],
    [item({ title: 'Lãi suất giảm', link: 'https://www.cafef.vn/x.chn', time: 10, cats: ['macro'], image: 'https://i/x.jpg' })],
    [item({ title: 'LÃI SUẤT GIẢM!', link: 'https://other/y', time: 10, cats: ['market'] })],
    [item({ title: 'Tin mới', link: 'https://a/2', time: 20 })],
  ]);
  eq(out.length, 2);
  eq(out[0].title, 'Tin mới');
  eq(out[1].cats.join(), 'finance,macro,market');
  eq(out[1].image, 'https://i/x.jpg', 'lấy ảnh từ bản trùng');
});

test('merge: link khác tham số ?id= là tin khác', function () {
  const out = rd.merge([[item({ title: 'A', link: 'https://x.vn/news?id=1' }), item({ title: 'B', link: 'https://x.vn/news?id=2' })]]);
  eq(out.length, 2);
});

test('filter: chuyên mục, báo, từ khóa không dấu', function () {
  const items = [
    item({ title: 'Lãi suất huy động giảm', link: 'https://a/1', cats: ['finance'], sourceId: 'cafef' }),
    item({ title: 'Đất nền tăng giá', link: 'https://a/2', cats: ['realestate'], sourceId: 'vneconomy' }),
    item({ title: 'HPG báo lãi quý 3', link: 'https://a/3', cats: ['business', 'market'], sourceId: 'cafef' }),
  ];
  eq(rd.filter(items, { cat: 'all' }).length, 3);
  eq(rd.filter(items, { cat: 'market' }).length, 1);
  eq(rd.filter(items, { cat: 'all', sources: new Set(['vneconomy']) }).length, 1);
  eq(rd.filter(items, { q: 'lai suat' })[0].link, 'https://a/1');
  eq(rd.filter(items, { q: 'dat nen' }).length, 1, 'đ → d');
  eq(rd.filter(items, { q: 'hpg quý' }).length, 1, 'mọi từ đều phải có');
  eq(rd.filter(items, { q: 'hpg vàng' }).length, 0);
});

test('parseDate: các dạng ngày hay gặp', function () {
  eq(rd.parseDate('Tue, 20 Oct 2026 15:05:00 +0700'), Date.UTC(2026, 9, 20, 8, 5) / 1000);
  eq(rd.parseDate('2026-10-20T15:05:00+07:00'), Date.UTC(2026, 9, 20, 8, 5) / 1000);
  eq(rd.parseDate('2026-10-20 15:05:00'), Date.UTC(2026, 9, 20, 8, 5) / 1000, 'không múi giờ = giờ VN');
  ok(isNaN(rd.parseDate('')));
  ok(isNaN(rd.parseDate('abc')));
});

test('toggleSaved / cleanSaved / markRead: lưu tin đọc sau, đánh dấu đã đọc', function () {
  const a = { link: 'https://a.vn/1', title: 'Tin A', source: 'A', sourceId: 'a', time: 100, summary: 'x', cats: ['market'], extra: 1 };
  let s = rd.toggleSaved([], a);
  eq(s.length, 1);
  eq(s[0].extra, undefined, 'chỉ giữ trường cần');
  s = rd.toggleSaved(s, { link: 'https://b.vn/2', title: 'Tin B' });
  eq(s[0].link, 'https://b.vn/2', 'tin mới lưu lên đầu');
  s = rd.toggleSaved(s, a);
  eq(s.length, 1, 'bấm lại = bỏ lưu');
  eq(rd.cleanSaved([{ link: 'javascript:x', title: 't' }, { link: 'https://c.vn', title: '' }, null, { link: 'https://d.vn', title: 'D' }, { link: 'https://d.vn', title: 'D' }]).length, 1);
  let r = rd.markRead([], 'https://a.vn/1');
  r = rd.markRead(r, 'https://b.vn/2');
  r = rd.markRead(r, 'https://a.vn/1');
  eq(r.join(','), 'https://a.vn/1,https://b.vn/2');
  const many = []; for (let i = 0; i < 600; i++) many.push('https://x.vn/' + i);
  eq(rd.markRead(many, 'https://new.vn').length, rd.READ_MAX);
});

test('mục Mã theo dõi: tin nhắc tới mã hoặc tên thương hiệu', function () {
  const items = [
    { title: 'HPG báo lãi quý 4', summary: '', source: 'A', sourceId: 'a', cats: ['stock'] },
    { title: 'Hòa Phát mở rộng Dung Quất', summary: '', source: 'A', sourceId: 'a', cats: ['corp'] },
    { title: 'Cổ phiếu HPGX tăng', summary: '', source: 'A', sourceId: 'a', cats: ['stock'] },
    { title: 'Vingroup ra mắt', summary: 'Tin khác', source: 'B', sourceId: 'b', cats: ['corp'] },
  ];
  const r = rd.filter(items, { cat: 'watch', watch: ['HPG'], names: { HPG: 'hoa phat' } });
  eq(r.map((x) => x.title).join('|'), 'HPG báo lãi quý 4|Hòa Phát mở rộng Dung Quất');
  eq(rd.filter(items, { cat: 'watch', watch: [], names: {} }).length, 0);
  eq(rd.mentions(items[3], ['VIC'], { VIC: 'vingroup' }), true);
  // Mã trùng từ thường: chỉ khớp khi viết hoa đứng riêng.
  eq(rd.mentions({ title: 'Hai phiên tăng liên tiếp, nhà đầu tư bán ròng', summary: '' }, ['HAI', 'BAN'], {}), false);
  eq(rd.mentions({ title: 'Cổ phiếu HAI tăng trần', summary: '' }, ['HAI'], {}), true);
  eq(rd.mentions({ title: 'Lãi ròng (HPG) quý 4', summary: '' }, ['HPG'], {}), true);
});

console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);

// markAllRead: link mới lên đầu, không trùng, giữ tối đa READ_MAX
{
  const R = globalThis.VST.reader;
  const out = R.markAllRead(['a', 'b'], ['c', 'b', 'c']);
  if (out.join() !== 'c,b,a') throw new Error('markAllRead order ' + out.join());
  const big = []; for (let i = 0; i < 600; i++) big.push('x' + i);
  if (R.markAllRead(['a'], big).length !== R.READ_MAX) throw new Error('markAllRead max');
  if (R.markAllRead(null, null).length !== 0) throw new Error('markAllRead empty');
  console.log('markAllRead ok');
}

// mentioned: danh sách mã được nhắc, theo thứ tự syms, có giới hạn
{
  const R = globalThis.VST.reader;
  const it = { title: 'HPG và (FPT) tăng mạnh, Hòa Phát lãi lớn', summary: 'nhà đầu tư mua vào' };
  const got = R.mentioned(it, ['VNM', 'FPT', 'HPG', 'MUA'], {}, 0);
  if (got.join() !== 'FPT,HPG') throw new Error('mentioned ' + got.join());
  if (R.mentioned(it, ['FPT', 'HPG'], {}, 1).join() !== 'FPT') throw new Error('mentioned max');
  if (R.mentioned({ title: 'Hòa Phát báo lãi', summary: '' }, ['HPG'], { HPG: 'hoa phat' }).join() !== 'HPG') throw new Error('mentioned name');
  if (!R.mentions(it, ['HPG']) || R.mentions(it, ['VNM'])) throw new Error('mentions');
  console.log('mentioned ok');
}
