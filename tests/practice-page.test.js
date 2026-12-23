// Chạy khói trang Luyện đọc đồ thị (js/practice-page.js) trên DOM tối giản tự viết + giá giả lập: node tests/practice-page.test.js
// Kiểm luồng bấm nút thật của trang: tập một bài tới hết, trả lời mọi loại câu, từ điển, thành tích, nguồn giá lỗi. Quan trọng nhất: chưa xong bài thì trang không ghi tên mã hay ngày.
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..'), js = (f) => { const p = path.join(ROOT, 'js', f); delete require.cache[require.resolve(p)]; return require(p); };

// ---------- DOM tối giản ----------
const VOID = /^(input|br|meta|link|img|path|rect|circle)$/;
const dec = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.at = {}; this.kids = []; this.parent = null; this.on = {}; this.style = {}; this.scrollTop = 0; this.dataset = new Proxy({}, { get: (t, k) => this.at['data-' + String(k)], set: (t, k, v) => { this.at['data-' + String(k)] = String(v); return true; } });
    const self = this, list = () => (self.at.class || '').split(/\s+/).filter(Boolean);
    this.classList = { contains: (c) => list().indexOf(c) >= 0, add: (c) => { if (list().indexOf(c) < 0) self.at.class = list().concat(c).join(' '); }, remove: (c) => { self.at.class = list().filter((x) => x !== c).join(' '); }, toggle: (c, on) => { const h = list().indexOf(c) >= 0; if (on == null) on = !h; self.classList[on ? 'add' : 'remove'](c); return on; } }; }
  get id() { return this.at.id || ''; } get className() { return this.at.class || ''; } set className(v) { this.at.class = v; }
  get hidden() { return 'hidden' in this.at; } set hidden(v) { if (v) this.at.hidden = ''; else delete this.at.hidden; }
  get disabled() { return 'disabled' in this.at; } set disabled(v) { if (v) this.at.disabled = ''; else delete this.at.disabled; }
  get open() { return 'open' in this.at; } set open(v) { if (v) this.at.open = ''; else delete this.at.open; }
  get value() { return this._v != null ? this._v : this.at.value || ''; } set value(v) { this._v = String(v); }
  get textContent() { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); } set textContent(v) { this.kids = [String(v)]; }
  get innerHTML() { return this._h || ''; }
  set innerHTML(h) {
    this._h = h; this.kids = []; let cur = this; const re = /<!--[\s\S]*?-->|<\/([a-z0-9]+)>|<([a-z0-9]+)((?:\s+[^\s=>\/]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/gi; let m;
    if (/undefined|NaN|\[object/.test(h)) throw new Error('chữ lỗi trong HTML: ' + /.{0,60}(undefined|NaN|\[object).{0,40}/.exec(h)[0]);
    while ((m = re.exec(h))) {
      if (m[1]) { if (cur.tagName.toLowerCase() !== m[1].toLowerCase()) throw new Error('thẻ đóng lệch </' + m[1] + '> trong <' + cur.tagName + '>'); cur = cur.parent; }
      else if (m[2]) { const e = new El(m[2]); e.parent = cur; (m[3] || '').replace(/([^\s=]+)(?:="([^"]*)")?/g, (x, k, v) => { e.at[k] = dec(v || ''); }); cur.kids.push(e); if (!m[4] && !VOID.test(m[2])) cur = e; }
      else if (m[5]) cur.kids.push(dec(m[5]));
    }
    if (cur !== this) throw new Error('thiếu thẻ đóng </' + cur.tagName + '>');
  }
  get firstChild() { return this.kids[0]; } get lastChild() { return this.kids[this.kids.length - 1]; }
  all(out) { this.kids.forEach((k) => { if (k instanceof El) { out.push(k); k.all(out); } }); return out; }
  is(sel) { // từng phần: tag#id.class[attr="v"], cách nhau bởi dấu cách
    const p = sel.trim().split(/\s+(?![^[]*\])/), one = (e, s) => { let ok = true; s.replace(/^([a-z0-9]+)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/gi, (x, t, i, c, a, v) => { if (t) ok = ok && e.tagName === t.toUpperCase(); if (i) ok = ok && e.id === i; if (c) ok = ok && e.classList.contains(c); if (a) ok = ok && a in e.at && (v == null || e.at[a] === v); }); return ok; };
    if (!one(this, p[p.length - 1])) return false;
    let e = this.parent;
    for (let k = p.length - 2; k >= 0; k--) { while (e && !one(e, p[k])) e = e.parent; if (!e) return false; e = e.parent; }
    return true;
  }
  querySelectorAll(s) { return this.all([]).filter((e) => e.is(s)); } querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  closest(s) { let e = this; while (e && !e.is(s)) e = e.parent; return e; } contains(x) { while (x && x !== this) x = x.parent; return !!x; }
  addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); } setAttribute(k, v) { this.at[k] = String(v); } getAttribute(k) { return k in this.at ? this.at[k] : null; }
  focus() { document.activeElement = this; } blur() { document.activeElement = null; } getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 420 }; } setPointerCapture() {} appendChild(k) { this.kids.push(k); } remove() {}
  getContext() { return CTX; }
}
function fire(el, type, more) { const e = Object.assign({ type: type, target: el, key: '', preventDefault() {} }, more); let n = el; while (n) { (n.on[type] || []).forEach((f) => f(e)); n = n.parent; } if (type === 'keydown') docOn.keydown.forEach((f) => f(e)); }
let drawn = [];
const CTX = new Proxy({ measureText: (s) => ({ width: s.length * 6 }), fillText: (s) => drawn.push(String(s)) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { if (typeof v === 'number' && isNaN(v)) throw new Error('canvas nhận NaN: ' + String(k)); return true; } });
const docOn = { keydown: [] };
let page, timers = [];
globalThis.window = globalThis; globalThis.innerWidth = 390; window.addEventListener = () => {};
globalThis.document = { hidden: false, activeElement: null, getElementById: (id) => page.all([]).find((e) => e.id === id) || null, querySelector: (s) => page.querySelector(s), addEventListener: (t, f) => (docOn[t] = docOn[t] || []).push(f), createElement: (t) => new El(t), body: { appendChild() {} } };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#123456' });
globalThis.requestAnimationFrame = (f) => { f(); return 0; };
globalThis.setInterval = (f) => { timers.push(f); return timers.length; }; globalThis.clearInterval = (i) => { timers[i - 1] = null; };
const store = {}; globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
globalThis.location = { search: '' };

// ---------- Trang ----------
let mode = 'ok', asked = [];
function boot(search) {
  globalThis.VST = { auth: { guard: () => ({ then: (f) => f({ profile: {} }) }), mountUserBar() {} }, escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') };
  docOn.keydown = []; location.search = search || ''; timers = []; asked = []; drawn = [];
  page = new El('body'); page.innerHTML = /<main[\s\S]*<\/main>/.exec(fs.readFileSync(path.join(ROOT, 'practice.html'), 'utf8'))[0] + '<i id="status-dot"></i><i id="status-text"></i><i id="user-bar"></i>';
  ['config.js', 'universe.js', 'indicators.js', 'backtest.js', 'board.js', 'patterns.js', 'practice.js', 'practice-quiz.js', 'practice-terms.js', 'practice-chart.js'].forEach(js);
  const R = VST.practice.rng(5), g = () => Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(6.283 * R());
  VST.VndirectSource = function () {};
  VST.VndirectSource.prototype.getHistoryRange = function (s) {
    asked.push(s);
    if (mode === 'net') return Promise.reject(Object.assign(new Error('mạng'), { kind: 'network' }));
    if (mode === 'none') return Promise.reject(new Error('trống'));
    const out = []; let p = 30, mu = 0;
    for (let i = 0; i < 1500; i++) { if (R() < 0.02) mu = (R() - 0.48) * 0.008; const o = p; p *= 1 + Math.max(-0.06, Math.min(0.06, mu + g() * 0.017)); out.push({ time: 1.4e9 + i * 86400, open: o, high: Math.max(o, p) * 1.006, low: Math.min(o, p) * 0.994, close: p, volume: 2e6 * Math.exp(g() * 0.4) }); }
    return Promise.resolve(out);
  };
  js('practice-page.js');
}
const $ = (id) => document.getElementById(id), tick = () => new Promise((ok) => setTimeout(ok, 5));
const tap = (s) => { const e = page.querySelector(s); if (!e) throw new Error('không thấy ' + s); if (!e.disabled) fire(e, 'click'); return e; };
const key = (k) => fire(page, 'keydown', { key: k });
function ok(v, m) { if (!v) throw new Error(m || 'sai'); }
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e).split('\n').slice(0, 4).join('\n  ')); } }
// Chữ nhìn thấy ở phần tập (trừ ô chọn nhóm mã) + chữ trên canvas + mọi thuộc tính.
const seen = () => { const l = []; page.querySelector('.pra-trade').all([]).forEach((e) => { if (e.tagName !== 'OPTION' && e.tagName !== 'SUMMARY') { l.push(Object.values(e.at).join(' ')); e.kids.forEach((k) => typeof k === 'string' && l.push(k)); } }); return l.join(' ') + ' ' + drawn.join(' ') + ' ' + $('status-text').textContent; };

(async function () {
  await test('tập trọn một bài, giấu mã và ngày tới khi xong', async () => {
    boot(''); await tick();
    ok(/Đặt lệnh/.test($('pra-side').textContent), 'chưa ra bài'); const syms = asked.slice();
    const hidden = () => { const t = seen(); syms.forEach((s) => ok(!new RegExp('\\b' + s + '\\b').test(t), 'lộ mã ' + s)); ok(!/\d\d\/\d\d\/\d\d/.test(t), 'lộ ngày'); };
    hidden(); tap('[data-stop]'); ok($('pra-stop').value !== ''); tap('[data-v="r2"]'); tap('.pra-buy'); ok(/Chờ mua/.test($('pra-act').textContent)); key('ArrowRight');
    ok(/Mua .* cp giá/.test($('pra-side').textContent), 'chưa khớp mua'); ok(/T\+2/.test($('pra-side').textContent)); hidden();
    $('pra-target').value = 'abc'; fire($('pra-target'), 'change'); $('pra-stop').value = '999'; fire($('pra-stop'), 'change'); ok(/thấp hơn giá hiện tại/.test($('pra-act').textContent));
    $('pra-stop').focus(); $('pra-stop').value = '1,5'; fire($('pra-stop'), 'keydown', { key: 'Enter' }); ok($('pra-stop').value === '1,50' && !document.activeElement, 'Enter không nhận mức cắt lỗ');
    tap('[data-ind="rsi"]'); tap('[data-ind="bb"]'); tap('[data-tool="t"]'); tap('[data-do="in"]'); tap('[data-do="now"]');
    let n = 0; while (page.querySelector('[data-do="step"]') && n++ < 200) { if (n % 9 === 0) key('m'); if (n % 9 === 6) key('b'); key('ArrowRight'); if (page.querySelector('[data-do="step"]')) hidden(); }
    ok(n < 70 && /Nhận xét/.test($('pra-side').textContent), 'không kết thúc'); const st = JSON.parse(store['vst.practice.v1']); ok(st.runs.length === 1 && syms.indexOf(st.runs[0].sym) >= 0);
    ok($('pra-strip').textContent.indexOf(st.runs[0].sym) >= 0 && /\d\d\/\d\d\/\d{4}/.test($('pra-strip').textContent), 'chưa mở mã'); key('Enter'); await tick(); ok(/Đặt lệnh/.test($('pra-side').textContent), 'chưa ra bài mới');
  });
  await test('tự chạy, kết thúc sớm, đổi nhóm mã', async () => {
    tap('[data-do="auto"]'); const f = timers.find(Boolean); for (let i = 0; i < 12; i++) f(); tap('[data-do="auto"]'); ok(!timers.some(Boolean)); tap('[data-do="end"]'); ok(JSON.parse(store['vst.practice.v1']).runs.length === 2);
    $('pra-pool').value = 'bank'; fire($('pra-pool'), 'change'); tap('[data-v="30"]'); asked = []; tap('.pra-setup [data-do="start"]'); await tick(); ok(asked.length && VST.config.priceboard.sectors[0].symbols.indexOf(asked[0]) >= 0); ok(/0\/30/.test($('pra-strip').textContent), $('pra-strip').textContent);
  });
  await test('bài đoán: cả bốn loại, chấm và lưu', async () => {
    boot('?tab=quiz'); await tick();
    for (const k of ['pattern', 'next', 'read', 'money']) for (let j = 0; j < 3; j++) {
      if (j) tap('[data-do="ask"]'); else tap('[data-kind="' + k + '"]'); await tick(); await tick(); ok($('prq-box').querySelectorAll('[data-opt]').length >= 3, k + ' không ra câu: ' + $('prq-cover').textContent);
      ok(!$('prq-box').querySelector('.prq-after')); key(String(1 + j)); ok($('prq-box').querySelectorAll('.right').length === 1 && $('prq-box').querySelector('.prq-after'), k);
    }
    const l = JSON.parse(store['vst.practice.v1']).quiz; ok(l.length === 12); ok(page.querySelector('.pra-quiz').classList.contains('no-chart'));
  });
  await test('từ điển: tìm, lọc nhóm, luyện ngay', async () => {
    VST.pageNav('?tab=terms&q=c%E1%BA%AFt%20l%E1%BB%97'); ok(/^Cắt lỗ/.test($('prt-list').textContent.trim())); $('prt-q').value = 'qqqq'; fire($('prt-q'), 'input'); ok(/Không có thuật ngữ/.test($('prt-list').textContent)); $('prt-q').value = ''; fire($('prt-q'), 'input');
    tap('[data-g="pat"]'); ok($('prt-list').querySelectorAll('.prt-card').length === VST.patterns.LIST.length); tap('[data-train="p-hammer"]'); for (let i = 0; i < 6 && !$('prq-box').querySelector('[data-opt]'); i++) await tick();
    ok(/Luyện: /.test($('prq-groups').textContent)); ok(/Búa/i.test($('prq-box').textContent) || $('prq-cover').querySelector('.is-error'), 'không ra bài búa');
  });
  await test('thành tích và xóa hai bước', async () => {
    VST.pageNav('?tab=record'); ok(/Chưa đủ bài/.test($('pra-record').textContent)); tap('[data-do="wipe"]'); ok(JSON.parse(store['vst.practice.v1']).runs.length === 2); tap('[data-do="wipe"]'); ok(JSON.parse(store['vst.practice.v1']).runs.length === 0); ok(/Chưa có bài nào/.test($('pra-record').textContent));
  });
  await test('nguồn giá lỗi hoặc trống: báo rõ, có nút thử lại', async () => {
    mode = 'net'; boot(''); await tick(); ok(/VNDirect chưa trả lời/.test($('pra-cover').textContent)); ok(asked.length === 2, 'gọi ' + asked.length);
    mode = 'none'; tap('#pra-cover [data-do="start"]'); await tick(); ok(/không có dữ liệu/.test($('pra-cover').textContent), $('pra-cover').textContent); mode = 'ok'; tap('#pra-cover [data-do="start"]'); await tick(); ok(/Đặt lệnh/.test($('pra-side').textContent) && !$('pra-cover').kids.length);
    mode = 'net'; boot('?tab=quiz'); tap('[data-kind="next"]'); await tick(); ok($('prq-cover').querySelector('[data-do="ask"]'));
  });
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  process.exit(fail ? 1 : 0);
})();
