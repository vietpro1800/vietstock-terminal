// Kiểm thử đường gọi HTTP gốc trong app Android (js/data.js: nativeHttp / fetchNative, FeedSource, pwa.js).
// Ngoài app web giữ nguyên hành vi; trong app (window.Capacitor giả) lỗi CORS được gọi lại bằng CapacitorHttp.
// Chạy: `node tests/app-native.test.js`.
(async function () {
  const path = require('path');
  globalThis.window = globalThis;
  ['config', 'data', 'reader'].forEach((f) => require(path.join(__dirname, '../js/' + f + '.js')));
  const results = [];
  async function test(name, fn) {
    try { await fn(); results.push({ name: name, ok: true }); } catch (e) { results.push({ name: name, ok: false, err: e.message }); }
  }
  function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + JSON.stringify(b) + ', nhận ' + JSON.stringify(a)); }
  function ok(c, msg) { if (!c) throw new Error(msg || 'điều kiện sai'); }

  // Trình duyệt chặn CORS: fetch ném TypeError.
  let fetchCalls = [];
  globalThis.fetch = async function (url) { fetchCalls.push(url); throw new TypeError('Failed to fetch'); };
  let nativeCalls = [];
  let nativeReply = null;
  function setApp(on) {
    if (!on) { delete globalThis.Capacitor; return; }
    globalThis.Capacitor = {
      isNativePlatform: () => true,
      Plugins: { CapacitorHttp: { request: async (o) => { nativeCalls.push(o); return nativeReply(o); } } },
    };
  }
  function reset() { fetchCalls = []; nativeCalls = []; }

  await test('Ngoài app: lỗi CORS vẫn là lỗi mạng, không gọi HTTP gốc', async function () {
    setApp(false); reset();
    eq(VST.http.inApp(), false);
    let err = null;
    try { await VST.http.fetchJson('https://a.example/x.json'); } catch (e) { err = e; }
    ok(err && err.kind === 'network', 'phải báo lỗi mạng');
    eq(nativeCalls.length, 0);
  });

  await test('Trong app: lỗi CORS → gọi lại bằng CapacitorHttp, dữ liệu JSON dạng đối tượng', async function () {
    setApp(true); reset();
    nativeReply = () => ({ status: 200, data: { gia: 1 } });
    eq(VST.http.inApp(), true);
    eq(await VST.http.fetchJson('https://a.example/1.json'), { gia: 1 });
    eq(nativeCalls[0].method, 'GET');
    eq(nativeCalls[0].url, 'https://a.example/1.json');
    eq(nativeCalls[0].responseType, 'json');
  });

  await test('Trong app: JSON trả về dạng chữ thì tự đọc; chữ mà nhận đối tượng thì đổi lại thành chữ', async function () {
    setApp(true); reset();
    nativeReply = () => ({ status: 200, data: '{"a":[1,2]}' });
    eq(await VST.http.fetchJson('https://a.example/2.json'), { a: [1, 2] });
    nativeReply = () => ({ status: 200, data: { b: 3 } });
    eq(await VST.http.fetchText('https://a.example/3.txt'), '{"b":3}');
  });

  await test('Trong app: máy chủ trả lỗi HTTP / hỏng mạng / JSON hỏng → đúng loại lỗi', async function () {
    setApp(true); reset();
    nativeReply = () => ({ status: 503, data: 'x' });
    let e1 = null; try { await VST.http.fetchJson('https://a.example/4.json'); } catch (e) { e1 = e; }
    ok(e1 && e1.kind === 'http' && e1.status === 503 && e1.retryable, 'lỗi http 503');
    nativeReply = () => { throw new Error('io'); };
    let e2 = null; try { await VST.http.fetchJson('https://a.example/5.json'); } catch (e) { e2 = e; }
    ok(e2 && e2.kind === 'network', 'lỗi mạng');
    nativeReply = () => ({ status: 200, data: '<html>' });
    let e3 = null; try { await VST.http.fetchJson('https://a.example/6.json'); } catch (e) { e3 = e; }
    ok(e3 && e3.kind === 'parse', 'lỗi định dạng');
  });

  await test('Trong app: Đọc báo đọc thẳng RSS, không qua proxy công khai', async function () {
    setApp(true); reset();
    const rss = '<rss><channel><item><title>Tin A</title><link>https://b.example/a</link><pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>';
    nativeReply = () => ({ status: 200, data: rss });
    const fs = new VST.FeedSource({ proxies: [{ url: 'https://proxy.example/?u=', type: 'raw' }], cacheMs: 0 });
    const items = await fs.getFeed('https://b.example/rss');
    eq(items.length, 1);
    eq(items[0].title, 'Tin A');
    ok(nativeCalls.every((c) => c.url.indexOf('proxy.example') < 0), 'không gọi proxy');
  });

  await test('pwa.js không đăng ký service worker trong app', async function () {
    const fs = require('fs');
    const src = fs.readFileSync(path.join(__dirname, '../js/pwa.js'), 'utf8');
    ok(/ThaoChiApp/.test(src), 'thiếu kiểm user agent ThaoChiApp');
  });

  setApp(false);
  const bad = results.filter((r) => !r.ok);
  results.forEach((r) => console.log((r.ok ? '✔ ' : '✘ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
  console.log(results.length - bad.length + '/' + results.length + ' đạt');
  process.exit(bad.length ? 1 : 0);
})();
