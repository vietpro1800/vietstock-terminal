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
  let browserCalls = [];
  function setApp(on) {
    if (!on) { delete globalThis.Capacitor; return; }
    globalThis.Capacitor = {
      isNativePlatform: () => true,
      // Như cầu nối thật trong app: không có @capacitor/core nên Plugins trống, chỉ có nativePromise.
      Plugins: {},
      nativePromise: async (plugin, method, o) => {
        if (plugin === 'Browser') { browserCalls.push({ method: method, o: o }); return; }
        if (plugin !== 'CapacitorHttp' || method !== 'request') throw new Error('plugin lạ');
        nativeCalls.push(o); return nativeReply(o);
      },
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

  // auth.js chạy trong một ngữ cảnh riêng (trang giả) để bắt sự kiện click.
  function loadAuth(inApp) {
    const vm = require('vm');
    const fs = require('fs');
    const calls = [];
    const listeners = {};
    const opened = [];
    const sb = {
      location: { href: 'https://vietpro1800.github.io/vietstock-terminal/reader.html' },
      document: {
        documentElement: { dataset: {}, classList: { add() {}, remove() {} } },
        addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
      },
      VST: { config: { supabase: { url: '', publishableKey: '' } } },
      URL: URL,
      open: function (u) { opened.push(u); return 'win'; },
    };
    sb.window = sb; sb.top = sb;
    if (inApp) sb.Capacitor = { isNativePlatform: () => true, nativePromise: async (p, m, o) => { calls.push({ p: p, m: m, o: o }); } };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/auth.js'), 'utf8'), sb);
    function click(href, extra) {
      const a = Object.assign({ href: new URL(href, sb.location.href).href, hasAttribute: (n) => !!(extra && extra[n]) }, extra);
      const e = { button: 0, defaultPrevented: false, target: { closest: () => a }, preventDefault() { this.defaultPrevented = true; } };
      (listeners.click || []).forEach((fn) => fn(e));
      return e.defaultPrevented;
    }
    return { sb: sb, calls: calls, click: click, opened: opened };
  }

  await test('Trong app: link ra trang ngoài mở bằng khung nổi Browser, link trong web giữ nguyên', async function () {
    const t = loadAuth(true);
    eq(t.sb.VST.app.inApp(), true);
    ok(t.click('https://vnexpress.net/bai-viet.html'), 'link ngoài phải bị chặn');
    eq(t.calls[0].p, 'Browser'); eq(t.calls[0].m, 'open');
    eq(t.calls[0].o.url, 'https://vnexpress.net/bai-viet.html');
    ok(!t.click('dashboard.html?symbol=HPG'), 'link trong web không bị chặn');
    ok(!t.click('blob:https://vietpro1800.github.io/abc'), 'link blob không bị chặn');
    ok(!t.click('mailto:a@b.c'), 'mailto không bị chặn');
    ok(!t.click('https://x.example/f.csv', { download: true }), 'link tải file không bị chặn');
    eq(t.calls.length, 1);
    eq(t.sb.window.open('https://cafef.vn/x'), null);
    eq(t.calls.length, 2);
    eq(t.sb.window.open('blob:https://vietpro1800.github.io/pdf'), 'win', 'blob vẫn mở cửa sổ như cũ');
  });

  await test('Ngoài app: link ngoài không bị chặn, window.open giữ nguyên', async function () {
    const t = loadAuth(false);
    eq(t.sb.VST.app.inApp(), false);
    ok(!t.click('https://vnexpress.net/bai-viet.html'));
    eq(t.sb.window.open('https://cafef.vn/x'), 'win');
    eq(t.calls.length, 0);
  });

  setApp(false);
  const bad = results.filter((r) => !r.ok);
  results.forEach((r) => console.log((r.ok ? '✔ ' : '✘ ') + r.name + (r.ok ? '' : ' — ' + r.err)));
  console.log(results.length - bad.length + '/' + results.length + ' đạt');
  process.exit(bad.length ? 1 : 0);
})();
