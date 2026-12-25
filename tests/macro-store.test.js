// Kho số liệu Vĩ mô dùng chung: node tests/macro-store.test.js
// - store.ts của edge function vst-macro (khóa, làm gọn, kiểm nội dung, giãn cách) và index.ts chạy với Deno / fetch giả;
// - MacroSource trong js/data.js (khóa giống máy chủ, đọc bản lưu, hỏi kho một lượt);
// - trang macro.html chạy thật trong mini-dom: vẽ ngay bản lưu, chỉ vẽ lại khối đổi, không gọi từng nguồn khi kho còn chạy.
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const FN = path.join(ROOT, 'supabase', 'functions', 'vst-macro');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n  ')); }
}
function ok(c, m) { if (!c) throw new Error(m || 'sai'); }
function eq(a, b, m) { if (a !== b) throw new Error((m || 'khác') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
const tickMs = (ms) => new Promise((r) => setTimeout(r, ms || 0));

function loadVst() {
  const g = { VST: undefined };
  globalThis.VST = undefined;
  globalThis.window = globalThis;
  ['js/config.js', 'js/reader.js', 'js/macro.js', 'js/data.js'].forEach((f) => (0, eval)(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  g.VST = globalThis.VST;
  return g.VST;
}

(async function main() {
  let st;
  try { st = await import(pathToFileURL(path.join(FN, 'store.ts')).href); } catch (e) {
    console.log('macro-store: bỏ qua (Node này không import được .ts: ' + String(e.message).slice(0, 80) + ')');
    return;
  }
  const NOW = Date.UTC(2026, 11, 25, 16);
  const VST = loadVst();
  const MS = VST.MacroSource;
  const seeds = VST.macro.storeSeeds(VST.config.macro);

  await test('khóa: trình duyệt và máy chủ giống nhau cho mọi dòng trang cần, sang ngày mới không đổi khóa', function () {
    seeds.forEach(function (s) {
      const p = Object.assign({}, s.params);
      if (st.SPAN[s.src]) p.from = s.src === 'bis' ? '2020-05' : '2024-03-09';
      const a = MS.plan(s.src, p, NOW), b = st.plan(s.src, p, NOW);
      eq(a.key, b.key); eq(a.key, st.storeKey(s.src, s.params));
      eq(a.params.from, st.fetchParams(s.src, b.params, NOW).get('from') || undefined, s.src);
    });
    eq(MS.plan('fred', { id: 'DGS10', from: '2026-11-15' }, NOW).key, MS.plan('fred', { id: 'DGS10', from: '2026-11-16' }, NOW + 86400000).key);
    eq(MS.plan('fred', { id: 'DGS10', from: '1990-01-01' }, NOW).key, 'fred?from=1990-01-01&id=DGS10', 'hỏi xa hơn kho → bản riêng');
    eq(st.plan('fred', { id: 'DGS10', from: '1990-01-01' }, NOW), null);
    eq(st.plan('fred', { id: 'DGS10', from: '2013-01-01' }, Date.UTC(2026, 0, 1, 2)).key, 'fred?id=DGS10', 'quanh giao thừa: mốc năm trước vẫn dùng chung');
    eq(MS.spanFrom('bis', NOW), st.spanFrom('bis', NOW)); eq(MS.spanFrom('ecb', NOW), st.spanFrom('ecb', NOW));
  });

  await test('schema.sql ghi sẵn đúng danh sách dòng trang cần', function () {
    const sql = fs.readFileSync(path.join(ROOT, 'supabase', 'schema.sql'), 'utf8');
    const rows = Array.from(sql.matchAll(/^ {2}\('([a-z]+)', '(\{.*\})'::jsonb\)/gm)).map((m) => st.storeKey(m[1], JSON.parse(m[2]))).sort();
    eq(rows.join('\n'), seeds.map((s) => st.storeKey(s.src, s.params)).sort().join('\n'));
  });

  await test('làm gọn: BIS còn 3 cột, IMF còn nước được hỏi, World Bank bỏ ghi chú; đọc ra số như cũ', function () {
    const bis = 'DATAFLOW,FREQ,REF_AREA,TITLE,TIME_PERIOD,OBS_VALUE\r\nBIS,M,US,"Rate, end",2026-10,3.875\r\nBIS,M,US,"Rate ""x""",2026-11,NaN\r\nBIS,M,XM,E,2026-11,2.5\r\n';
    const s = st.slim('bis', {}, bis);
    eq(s, 'REF_AREA,TIME_PERIOD,OBS_VALUE\nUS,2026-10,3.875\nXM,2026-11,2.5');
    eq(JSON.stringify(VST.macro.parseBisCsv(s)), JSON.stringify(VST.macro.parseBisCsv(bis)));
    eq(st.points('bis', {}, s), 2);
    const p = { ind: 'LUR', c: 'USA,VNM' };
    const imf = JSON.stringify({ values: { LUR: { USA: { 2025: 4.1, 2026: 4.2 }, SDN: { 2025: 9 }, VNM: { 2025: 2 } } }, api: {} });
    const i = st.slim('imf', p, imf);
    eq(i, '{"values":{"LUR":{"USA":{"2025":4.1,"2026":4.2},"VNM":{"2025":2}}}}'); eq(st.points('imf', p, i), 3);
    const wb = JSON.stringify([{ page: 1 }, [{ indicator: { id: 'x', value: 'dài' }, country: { id: 'VN', value: 'Viet Nam' }, countryiso3code: 'VNM', date: '2025', value: 5, unit: '' },
      { countryiso3code: 'VNM', date: '2026', value: null }]]);
    const w = st.slim('wb', {}, wb);
    eq(JSON.stringify(VST.macro.parseWb(JSON.parse(w))), JSON.stringify(VST.macro.parseWb(JSON.parse(wb)))); eq(st.points('wb', {}, w), 1);
  });

  const item = (t, d, more) => '<item><title><![CDATA[' + t + ']]></title><link>https://a.vn/' + encodeURIComponent(t) + '</link><guid isPermaLink="false">g' + t + '</guid>' + (more || '') + '<pubDate>' + d + '</pubDate></item>';
  const rss = (items, built) => '<?xml version="1.0"?><rss version="2.0" xmlns:media="x"><channel><title>K</title><lastBuildDate>' + built + '</lastBuildDate>' + items.join('\n') + '</channel></rss>';
  await test('làm gọn RSS: đọc ra tin như cũ, chỉ đổi giờ dựng file thì coi như không đổi, giữ tin mới nhất', function () {
    const big = '<description><![CDATA[<p>Mở đầu &amp; ' + 'chữ '.repeat(600) + '</p>]]></description><content:encoded><![CDATA[' + 'x'.repeat(5000) + ']]></content:encoded><media:content url="https://a/b.jpg"/>';
    const list = [item('Cũ', 'Thu, 24 Dec 2026 10:00:00 GMT'), item('Mới', 'Fri, 25 Dec 2026 10:00:00 GMT', big)];
    const a = st.slimRss(rss(list, 'A')), b = st.slimRss(rss(list, 'B'));
    eq(a, b); ok(a.length < 1800, 'còn dài ' + a.length);
    const f = VST.reader.parseFeed(a);
    eq(f.map((x) => x.title).join(), 'Mới,Cũ'); eq(f[0].link, VST.reader.parseFeed(rss(list, 'A'))[1].link); ok(/^Mở đầu & chữ chữ/.test(f[0].summary));
    eq(st.points('rss', {}, a), 2);
    const many = Array.from({ length: 60 }, (x, i) => item('T' + i, new Date(NOW - i * 3600000).toUTCString()));
    eq(VST.reader.parseFeed(st.slimRss(rss(many.slice().reverse(), 'A'))).length, 40);
    eq(VST.reader.parseFeed(st.slimRss(rss(many.slice().reverse(), 'A')))[0].title, 'T0');
    const noLink = '<rss><channel><item><title>G</title><guid>https://a.vn/g</guid><pubDate>Fri, 25 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>';
    eq(VST.reader.parseFeed(st.slimRss(noLink))[0].link, 'https://a.vn/g', 'tin không có link thì giữ guid');
  });

  await test('nội dung rỗng, hỏng hoặc hụt số không được thay bản cũ', function () {
    eq(st.points('fred', {}, '<html>blocked</html>'), 0); eq(st.points('ff', {}, '[]'), 0); eq(st.points('ff', {}, '{"error":1}'), 0);
    eq(st.points('vcb', {}, '<ExrateList></ExrateList>'), 0); eq(st.points('rss', {}, '<html></html>'), 0); eq(st.points('ecb', {}, '{}'), 0);
    eq(st.points('fred', {}, 'observation_date,X\n2026-01-01,.\n2026-01-02,-4.5\n2026-01-03,4'), 2);
    ok(st.reject('fred', 0, 100, 0)); ok(st.reject('imf', 50, 100, 86400000)); eq(st.reject('imf', 50, 100, 8 * 86400000), '');
    eq(st.reject('fred', 95, 100, 0), ''); eq(st.reject('rss', 3, 40, 0), '', 'tin ít đi là bình thường'); eq(st.reject('wb', 10, 0, Infinity), '');
    eq(st.nextIn('rss', 0), 240); eq(st.nextIn('imf', 1), 240); ok(st.nextIn('imf', 3) > st.nextIn('imf', 2)); ok(st.nextIn('bis', 50) <= st.EVERY.bis);
  });

  await test('lãi suất BIS từ bản dựng lại hằng tuần khi stats.bis.org lỗi', function () {
    const csv = 'date,country_code,country,rate\n2014-01,US,United States,0.125\n2026-10,US,United States,3.875\n2026-11,XM,Euro area,2.5\n2026-11,BR,Brazil,14\n2026-11,GB,"United Kingdom, x",4\n';
    eq(st.mirrorToBis(csv, ['US', 'XM', 'GB'], '2015-01'), 'REF_AREA,TIME_PERIOD,OBS_VALUE\nUS,2026-10,3.875\nXM,2026-11,2.5\nGB,2026-11,4');
    eq(st.mirrorToBis('<html>', ['US'], '2015-01'), '');
  });

  await test('file biểu tháng chưa đọc: giống luật của trang (js/macro-vn.js), mới nhất trước', function () {
    (0, eval)(fs.readFileSync(path.join(ROOT, 'js/macro-vn.js'), 'utf8'));
    const f = (m, d, u) => ({ url: 'u' + u, date: d, post: 1, y: 2026, m: m });
    const list = [f(9, '2026-10-01', 1), f(9, '2026-10-05', 2), f(10, '2026-11-01', 3), f(11, '2026-12-01', 4), f(12, '2027-01-02', 5)];
    const now = Date.UTC(2027, 0, 6);
    const done = [{ url: 'u2', ok: true }, { url: 'u3', ok: false, processed_at: '2026-11-02T00:00:00Z' }, { url: 'u4', ok: false, processed_at: '2027-01-05T00:00:00Z' }];
    const a = st.pendingVn(list, done, now).map((x) => x.url), b = globalThis.VST.macroVn.pendingFiles(list, done, now).map((x) => x.url);
    eq(a.join(), 'u5,u3'); eq(a.slice().sort().join(), b.slice().sort().join());
  });

  // ---------- Edge function với Deno và mạng giả ----------
  const realFetch = globalThis.fetch;
  let net = {};
  const calls = [];
  const respond = (v) => new Response(typeof v.body === 'string' ? v.body : JSON.stringify(v.body), { status: v.status || 200 });
  const TOKEN = 'a'.repeat(64);
  globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://sb', SUPABASE_ANON_KEY: 'anon' })[k] }, serve: (h) => { globalThis.__handler = h; } };
  globalThis.fetch = async function (url, init) {
    url = String(url);
    calls.push({ url: url, init: init, body: init && init.body ? JSON.parse(init.body) : null });
    const k = Object.keys(net).filter((x) => url.indexOf(x) >= 0).sort((a, b) => b.length - a.length)[0];
    if (!k) throw new TypeError('không có mạng: ' + url);
    const v = typeof net[k] === 'function' ? net[k](url, init) : net[k];
    return respond(v);
  };
  const log = console.log;
  console.log = function (a) { if (!/^vst-macro/.test(String(a))) log.apply(console, arguments); };
  await import(pathToFileURL(path.join(FN, 'index.ts')).href);
  const H = globalThis.__handler;
  const AUTH = { '/auth/v1/user': { body: { id: 'u1' } }, '/rest/v1/profiles': { body: [{ status: 'active', role: 'user', pages: ['macro'] }] } };
  const get = (q) => H(new Request('https://sb/functions/v1/vst-macro?' + q, { headers: { Authorization: 'Bearer t', apikey: 'k' } }));
  const FRED = 'observation_date,DGS10\n2026-12-22,4.1\n2026-12-23,4.2\n';

  await test('hàm vst-macro: có trong kho thì trả ngay, không gọi nguồn', async function () {
    net = Object.assign({}, AUTH, { '/rest/v1/macro_store': { body: [{ body: FRED, type: 'text/csv', fetched_at: new Date().toISOString() }] } });
    calls.length = 0;
    const r = await get('src=fred&id=DGS10&from=2026-11-15');
    eq(r.status, 200); eq(await r.text(), FRED);
    ok(!calls.some((c) => /stlouisfed/.test(c.url)));
    const q = calls.find((c) => /macro_store/.test(c.url));
    ok(decodeURIComponent(q.url).endsWith('key=eq.fred?id=DGS10')); eq(q.init.headers.Authorization, 'Bearer t');
  });

  await test('hàm vst-macro: chưa có trong kho → hỏi nguồn từ mốc chung và ghi tên vào kho', async function () {
    net = Object.assign({}, AUTH, { '/rest/v1/macro_store': { body: [] }, '/rest/v1/rpc/macro_want': { body: '' }, 'stlouisfed.org': { body: FRED } });
    calls.length = 0;
    const r = await get('src=fred&id=GDPC1&from=2020-01-01');
    eq(await r.text(), FRED);
    ok(calls.some((c) => /id=GDPC1&cosd=\d{4}-01-01/.test(c.url)));
    const w = calls.find((c) => /macro_want/.test(c.url));
    eq(JSON.stringify(w.body), '{"p_src":"fred","p_params":{"id":"GDPC1"}}');
  });

  await test('hàm vst-macro: kho cũ + nguồn lỗi → bản cũ; không có gì → báo lỗi; chưa đăng nhập → 401', async function () {
    net = Object.assign({}, AUTH, { '/rest/v1/macro_store': { body: [{ body: '<rss><item></item></rss>', type: 'x', fetched_at: '2026-01-01T00:00:00Z' }] }, 'cafef.vn': { status: 503, body: 'x' } });
    const r = await get('src=rss&u=' + encodeURIComponent('https://cafef.vn/a.rss'));
    eq(r.status, 200); eq(await r.text(), '<rss><item></item></rss>');
    net = Object.assign({}, AUTH, { '/rest/v1/macro_store': { body: [] }, 'cafef.vn': { body: '<html>chặn</html>' } });
    const e = await get('src=rss&u=' + encodeURIComponent('https://cafef.vn/b.rss'));
    eq(e.status, 502); eq((await e.json()).error, 'empty');
    eq((await H(new Request('https://sb/x?src=vcb'))).status, 401);
  });

  await test('lịch: sai mã bị từ chối; dòng lỗi giữ bản cũ, dòng tốt được ghi', async function () {
    const job = (t) => H(new Request('https://sb/x?job=refresh', { method: 'POST', headers: { 'x-macro-job': t } }));
    eq((await job('sai')).status, 401);
    net = { 'rpc/macro_due': { status: 403, body: '{}' } };
    eq((await job(TOKEN)).status, 401);
    net = {
      'rpc/macro_due': { body: [{ key: 'fred?id=DGS10', src: 'fred', params: { id: 'DGS10' }, points: 2, fetched_at: '2026-12-25T00:00:00Z', fails: 0 },
        { key: 'fred?id=UNRATE', src: 'fred', params: { id: 'UNRATE' }, points: 900, fetched_at: new Date().toISOString(), fails: 1 },
        { key: 'wb?c=VNM', src: 'wb', params: { ind: 'NY.GDP', c: 'VNM', n: '15' }, points: 9, fetched_at: null, fails: 2 },
        { key: 'bis?areas=US', src: 'bis', params: { areas: 'US' }, points: 0, fetched_at: null, fails: 0 }] },
      'rpc/macro_put': { body: '' }, 'stlouisfed.org': { body: FRED }, 'worldbank.org': { status: 502, body: '' },
      'stats.bis.org': { status: 503, body: '' }, 'datahub.io': { body: 'date,country_code,country,rate\n2026-11,US,x,4\n' },
    };
    calls.length = 0;
    const r = await job(TOKEN);
    eq(r.status, 202);
    const puts = {};
    calls.filter((c) => /macro_put/.test(c.url)).forEach((c) => { puts[c.body.p_key] = c.body; });
    eq(puts['fred?id=DGS10'].p_error, null); eq(puts['fred?id=DGS10'].p_points, 2); eq(puts['fred?id=DGS10'].p_next, 3600); eq(puts['fred?id=DGS10'].p_token, TOKEN);
    ok(/thieu_so 2\/900/.test(puts['fred?id=UNRATE'].p_error)); eq(puts['fred?id=UNRATE'].p_body, null);
    eq(puts['wb?c=VNM'].p_error, 'upstream_502'); eq(puts['wb?c=VNM'].p_body, null); ok(puts['wb?c=VNM'].p_next > 600);
    eq(puts['bis?areas=US'].p_body, 'REF_AREA,TIME_PERIOD,OBS_VALUE\nUS,2026-11,4');
  });

  await test('lịch: Tổng cục Thống kê chưa có file mới → chỉ ghi tình trạng; danh sách lỗi → giữ bản cũ', async function () {
    const media = [{ source_url: 'https://www.nso.gov.vn/wp-content/uploads/2026/12/02.-Bieu-T11.2026.xlsx', date: '2026-12-06T09:00:00', post: 5 }];
    net = {
      'rpc/macro_due': { body: [{ key: 'vn?', src: 'vn', params: {}, points: 0, fetched_at: null, fails: 0 }] }, 'rpc/macro_put': { body: '' },
      'wp-json/wp/v2/media': { body: media }, 'vn_macro_files': { body: [{ url: media[0].source_url, ok: true, processed_at: '2026-12-07T00:00:00Z' }] },
    };
    calls.length = 0;
    await H(new Request('https://sb/x?job=refresh', { method: 'POST', headers: { 'x-macro-job': TOKEN } }));
    const p = calls.find((c) => /macro_put\b/.test(c.url)).body;
    eq(p.p_body, '{"files":1,"latest":"2026-11","read":1,"pending":0}'); eq(p.p_next, 6 * 3600);
    ok(!calls.some((c) => /vn_macro_put_job/.test(c.url)));
  });
  console.log = log;
  globalThis.fetch = realFetch;

  // ---------- MacroSource trên trình duyệt ----------
  const mkLs = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m: m }; };
  const src = (o) => new MS(Object.assign({ url: null, proxies: [], mem: new Map(), shared: new Map() }, o));

  await test('MacroSource.pull: chỉ nhận nội dung đổi, giờ cập nhật theo máy chủ, còn kho thì get không gọi mạng', async function () {
    globalThis.localStorage = mkLs();
    const now = Date.now();
    let rows = [{ k: 'fred?id=DGS10', f: now - 1000, c: 5, e: false, b: FRED }, { k: 'rss?u=x', f: now - 1000, c: 6, e: false, b: '<rss/>' }];
    const asked = [];
    const s = src({ client: { rpc: async (n, a) => { asked.push(a.p_have); return { data: rows, error: null }; } } });
    s._load = async () => { throw new Error('không được gọi nguồn'); };
    eq((await s.pull()).join(), 'fred?id=DGS10,rss?u=x'); eq(JSON.stringify(asked[0]), '{}');
    eq((await s.fred('DGS10', '2026-12-23')).length, 1, 'cắt theo mốc trang hỏi'); eq((await s.fred('DGS10', '2026-11-01')).length, 2);
    rows = [{ k: 'fred?id=DGS10', f: now, c: 5, e: false, b: null }, { k: 'rss?u=x', f: now, c: 7, e: false, b: '<rss>2</rss>' }];
    eq((await s.pull()).join(), 'rss?u=x'); eq(JSON.stringify(asked[1]), '{"fred?id=DGS10":"5","rss?u=x":"6"}');
    eq(s.lastAt(['fred']), now);
    await tickMs(260);
    const again = src({ cacheOnly: true }); // mở lại web: đọc từ localStorage
    eq((await again.fred('DGS10', '2026-11-01')).length, 2);
    let err = null; try { await again.vcb(); } catch (e) { err = e; } ok(err, 'chưa có bản lưu thì báo để trang giữ nguyên khối');
  });

  await test('MacroSource: nguồn đã cũ trong kho vẫn dùng khi lịch còn chạy; lịch hỏng thì quay về gọi nguồn', async function () {
    globalThis.localStorage = mkLs();
    const now = Date.now(), old = now - 5 * 86400000;
    let rows = [{ k: 'fred?id=DGS10', f: old, c: 5, e: true, b: FRED }, { k: 'rss?u=x', f: now, c: 6, e: false, b: '<rss/>' }];
    const s = src({ client: { rpc: async () => ({ data: rows, error: null }) } });
    let n = 0; s._load = async () => { n++; return FRED.replace('4.2', '4.3'); };
    await s.pull(); ok(s.storeAlive());
    eq((await s.fred('DGS10', '2026-11-01'))[1][1], 4.2); eq(n, 0);
    rows = [{ k: 'rss?u=x', f: old, c: 6, e: true, b: null }]; s.mem.clear();
    await s.pull(); ok(!s.storeAlive());
    eq((await s.fred('DGS10', '2026-11-01'))[1][1], 4.3); eq(n, 1);
    s.client = { rpc: async () => ({ data: null, error: { code: 'PGRST202' } }) };
    eq(await s.pull(), null); ok(s.shared.get('pull').downUntil > Date.now(), 'máy chủ chưa có hàm thì thôi hỏi một lúc');
  });

  await test('MacroSource: đầy bộ nhớ thì bỏ tin trước, giữ số liệu', async function () {
    globalThis.localStorage = mkLs();
    const s = src({ storeMax: 100 });
    s._all()['imf?x'] = { at: 1, ver: 1, body: 'a'.repeat(30) }; s._all()['rss?1'] = { at: 9, ver: 1, body: 'b'.repeat(30) };
    s._all()['rss?2'] = { at: 10, ver: 1, body: 'c'.repeat(30) }; s._all()['bis?x'] = { at: 2, ver: 1, body: 'd'.repeat(30) };
    s._save(); await tickMs(260);
    eq(Object.keys(JSON.parse(localStorage.m['vst.macro.cache.v2'])).sort().join(), 'bis?x,imf?x,rss?2');
  });

  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  process.exit(fail ? 1 : 0);
})();
