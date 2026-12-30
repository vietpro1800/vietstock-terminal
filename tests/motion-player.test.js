// Trình xem bản tin động chạy thật trên DOM rút gọn (tests/mini-dom.js): bảng 4 màu, nhớ màu, xuất MP4 (WebCodecs giả), hủy, lỗi; và js/motion-mp4.js đóng gói đúng khuôn.
const assert = require('assert'), path = require('path'), fs = require('fs'), J = (f) => path.join(__dirname, '..', 'js', f);
const D = require('./mini-dom')('<html><head></head><body><button id="mo">mở</button></body></html>'), G = globalThis, doc = D.document;
const N = Object.getPrototypeOf(doc.createElement('p')).constructor;
let raf = [], drawn = 0, shared = null, focus = null;
Object.defineProperty(G, 'navigator', { value: { userAgent: 'x', canShare: () => true, share: (o) => { shared = o.files[0]; return Promise.resolve(); } }, configurable: true });
Object.assign(G, { window: G, top: G, document: doc, localStorage: D.localStorage, innerWidth: 390, innerHeight: 800, devicePixelRatio: 2, addEventListener() {}, removeEventListener() {}, requestAnimationFrame: (f) => { raf.push(f); return raf.length; }, cancelAnimationFrame() {} });
G.location = { origin: 'https://x', href: 'https://x/overview.html' }; doc.baseURI = 'https://x/overview.html'; doc.defaultView = G; doc.removeEventListener = () => {}; doc.head = doc.head || doc.querySelector('head'); doc.body = doc.body || doc.querySelector('body');
G.URL.createObjectURL = () => 'blob:x'; G.URL.revokeObjectURL = () => {};
const ctx = (c) => new Proxy({ canvas: c, font: '10px x' }, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? (s) => ({ width: s.length * 9 }) : k === 'getImageData' ? (a, b, w, h) => ({ data: new Uint8Array(w * h * 4).fill(255) }) : /^create/.test(k) ? () => ({ addColorStop() {} }) : k === 'drawImage' ? () => { drawn++; } : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
N.prototype.getContext = function () { return this.cx || (this.cx = ctx(this)); };
N.prototype.focus = function () { doc.activeElement = this; focus = this; }; Object.defineProperty(N.prototype, 'offsetParent', { get() { return this.hidden ? null : this; }, configurable: true });
G.Image = class { set src(v) { this.url = v; this.naturalWidth = 60; this.naturalHeight = 20; setTimeout(() => this.onload(), 0); } };
['config.js', 'motion.js', 'motion-market.js', 'motion-symbol.js', 'motion-data.js', 'motion-music.js', 'motion-mp4.js', 'motion-open.js', 'motion-player.js'].forEach((f) => require(J(f)));
require('./motion-sample.js');
VST.escapeHtml = (s) => String(s); VST.motionMusic.render = async () => ({ length: 44100, sampleRate: 44100, numberOfChannels: 2, getChannelData: () => new Float32Array(44100) });
const loaded = []; VST.openMotion.load = async (f) => { loaded.push(f); if (f === 'motion-export.js') require(J(f)); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 0)), $ = (s) => doc.querySelector(s), act = (a) => { const b = $('.mvp [data-a="' + a + '"]'); assert.ok(b, 'không có nút ' + a); b.click(); };
let n = 0; const test = async (name, f) => { await f(); n++; console.log('  ✓ ' + name); };
const openIt = async (mp4) => { const d = JSON.parse(JSON.stringify(MAU.market)); d.value.avg = d.value.avg20; d.live = ''; VST.motionPlayer.open({ kind: 'market', name: 'thị trường', collect: async () => d, mp4: mp4 }); for (let i = 0; i < 40 && !$('.mvp').dataset.scenes && !$('.mvp-pal button'); i++) await wait(100); };
G.setTimeout0 = 0;

(async function () {
  doc.fonts = null;
  const link = doc.createElement('link'); link.id = 'mvp-css'; doc.head.appendChild(link);
  await test('mở lần đầu là màu Lục ngọc navy, có 4 màu, ẩn nút xuất khi chưa bật', async () => {
    await openIt(false); assert.strictEqual($('.mvp-pal').children.length, 4); assert.ok($('.mvp-pal').hidden && $('.mvp [data-a="file"]').hidden);
    assert.strictEqual($('.mvp-pal [aria-checked="true"]').dataset.k, 'ngoc'); assert.ok(/Lục ngọc navy/.test($('.mvp [data-a="color"]').getAttribute('aria-label')));
  });
  await test('bấm màu: đổi ngay, không chạy lại từ đầu, nhớ lựa chọn mà không mất lựa chọn tiếng', async () => {
    act('sound'); act('color'); assert.ok(!$('.mvp-pal').hidden); raf.splice(0).forEach((f) => f(performance.now() + 900)); const at = $('.mvp-time').textContent;
    $('.mvp-pal [data-k="hong"]').click(); assert.strictEqual($('.mvp-pal [aria-checked="true"]').dataset.k, 'hong'); assert.strictEqual($('.mvp-time').textContent, at); assert.ok(!$('.mvp-pal').hidden);
    assert.deepStrictEqual(JSON.parse(D.mem['vst.motion.v1']), { muted: true, theme: 'hong' }); act('close'); assert.ok(!$('.mvp'));
    await openIt(true); assert.strictEqual($('.mvp-pal [aria-checked="true"]').dataset.k, 'hong'); assert.ok(!$('.mvp [data-a="file"]').hidden);
  });
  await test('trình duyệt không mã hóa được thì nói rõ, không cho xuất', async () => { act('file'); await wait(20); assert.ok(/không tạo được tệp MP4/.test($('.mvp-exp').textContent)); assert.ok(!$('.mvp [data-a="make"]')); act('fileclose'); assert.ok($('.mvp-exp').hidden); });
  // WebCodecs giả: khung H.264 giả 10 byte dạng Annex B, tiếng 5 byte
  const enc = (out) => class { constructor(o) { this.o = o; this.state = 'unconfigured'; this.encodeQueueSize = 0; this.k = 0; } static async isConfigSupported(c) { return { supported: out.ok(c) }; } configure(c) { this.c = c; out.used = c; this.state = 'configured'; } encode(f, q) { out.put(this, f, q); } async flush() {} close() { this.state = 'closed'; } };
  const chunk = (b, ts, type) => ({ byteLength: b.length, timestamp: ts, type: type, copyTo: (d) => d.set(b) });
  const V = { ok: (c) => c.codec === 'avc1.42e028', count: 0, put: (e, f, q) => { V.count++; if (V.fail) { e.o.error(new Error('hỏng')); return; } e.o.output(chunk(Uint8Array.from(q.keyFrame ? [0, 0, 0, 1, 0x67, 0x42, 0xe0, 0x28, 9, 0, 0, 0, 1, 0x68, 7, 7, 0, 0, 1, 0x65, 1, 2, 3] : [0, 0, 0, 1, 0x41, 5, 6]), f.timestamp, q.keyFrame ? 'key' : 'delta'), {}); } };
  G.VideoEncoder = enc(V); G.VideoFrame = class { constructor(c, o) { this.timestamp = o.timestamp; this.cv = c; V.size = c.width + 'x' + c.height; } close() {} };
  const boxes = (d, a, e, o) => { o = o || []; const v = new DataView(d.buffer, d.byteOffset); for (let i = a || 0; i < (e || d.length);) { const s = v.getUint32(i), t = String.fromCharCode(...d.subarray(i + 4, i + 8)); o.push([t, i, s]); if (/^(moov|trak|mdia|minf|stbl)$/.test(t)) boxes(d, i + 8, i + s, o); assert.ok(s >= 8, t); i += s; } return o; };
  let blob = null; const B0 = G.Blob; G.Blob = class extends B0 { constructor(p, o) { super(p, o); blob = this; } };
  await test('xuất dọc không có tiếng: đủ khung, tên file có ngày, MP4 đúng khuôn', async () => {
    act('file'); await wait(20); assert.ok(/không có nhạc/.test($('.mvp-exp').textContent)); act('make'); for (let i = 0; i < 200 && !$('.mvp-exp a'); i++) await wait(50);
    const a = $('.mvp-exp a'); assert.ok(a, $('.mvp-exp').textContent); assert.strictEqual(a.getAttribute('download'), 'ban-tin-thi-truong-' + MAU.market.date + '.mp4'); assert.strictEqual(V.used.width + 'x' + V.used.height, '1080x1920');
    const d = new Uint8Array(await blob.arrayBuffer()), l = boxes(d), names = l.map((x) => x[0]); assert.deepStrictEqual(names.filter((x) => /ftyp|moov|mdat/.test(x)), ['ftyp', 'moov', 'mdat']); assert.strictEqual(names.filter((x) => x === 'trak').length, 1);
    const v = new DataView(d.buffer), sz = l.find((x) => x[0] === 'stsz')[1], co = l.find((x) => x[0] === 'stco')[1], md = l.find((x) => x[0] === 'mdat'); assert.strictEqual(v.getUint32(sz + 16), V.count); assert.strictEqual(v.getUint32(co + 16), md[1] + 8); assert.strictEqual(md[1] + md[2], d.length);
    assert.strictEqual(v.getUint32(md[1] + 8), 4); assert.strictEqual(d[md[1] + 12], 0x65); // SPS, PPS đã chuyển vào avcC, khung còn khối 4 byte
    act('share'); assert.ok(/\.mp4$/.test(shared.name)); act('fileclose');
  });
  const A = { ok: (c) => c.codec === 'mp4a.40.2', put: (e, f) => { for (let i = 0; i < f.n; i += 1024) e.o.output(chunk(Uint8Array.from([1, 2, 3, 4, 5]), 0, 'key'), {}); } };
  G.AudioEncoder = enc(A); G.AudioData = class { constructor(o) { this.n = o.numberOfFrames; } close() {} };
  await test('xuất ngang có tiếng: hai rãnh, tên có đuôi -ngang', async () => {
    act('file'); await wait(20); assert.ok(/có nhạc/.test($('.mvp-exp').textContent)); $('.mvp-exp [data-w="1"]').click(); act('make'); for (let i = 0; i < 200 && !$('.mvp-exp a'); i++) await wait(50);
    assert.ok(/-ngang\.mp4$/.test($('.mvp-exp a').getAttribute('download'))); assert.strictEqual(V.used.width + 'x' + V.used.height, '1920x1080'); const l = boxes(new Uint8Array(await blob.arrayBuffer())).map((x) => x[0]); assert.strictEqual(l.filter((x) => x === 'trak').length, 2); act('fileclose');
  });
  await test('hủy giữa chừng thì dừng, không ra file; bộ mã hóa hỏng thì báo và cho thử lại', async () => {
    act('file'); await wait(20); act('make'); await wait(5); act('cancel'); for (let i = 0; i < 100 && !$('.mvp-exp').hidden; i++) await wait(20); assert.ok($('.mvp-exp').hidden);
    V.fail = true; const e0 = console.error, w0 = console.warn; console.error = console.warn = () => {}; act('file'); await wait(20); act('make'); for (let i = 0; i < 100 && !/Chưa xuất được/.test($('.mvp-exp').textContent); i++) await wait(20); console.error = e0; console.warn = w0;
    assert.ok(/Không tạo được tệp MP4/.test($('.mvp-exp').textContent) && $('.mvp [data-a="make"]')); act('fileclose'); act('close');
  });
  await test('khung hiện lệch thứ tự (khung B) thì ghi ctts và danh sách cắt; mô tả AAC tự dựng đúng', () => {
    const X = VST.motionMp4, c = [0, 3, 1, 2].map((k, i) => ({ data: Uint8Array.from([0, 0, 0, 1, 65]), ts: Math.round(k * 1e6 / 30), key: !i })), p = X.mux({ video: { w: 16, h: 16, fps: 30, avcC: Uint8Array.from([1]), chunks: c }, audio: null });
    const s = Buffer.concat(p.map((x) => Buffer.from(x))).toString('latin1'); assert.ok(s.includes('ctts') && s.includes('elst')); assert.deepStrictEqual(Array.from(X.ascOf(44100, 2)), [0x12, 0x10]); assert.throws(() => X.mux({ video: { fps: 30, chunks: [] } }));
  });
  await test('thêm tệp thì không gọi mạng', () => { ['motion-mp4.js', 'motion-export.js', 'motion-player.js'].forEach((f) => assert.ok(!/fetch\(|XMLHttpRequest|WebSocket/.test(fs.readFileSync(J(f), 'utf8')), f)); assert.deepStrictEqual(loaded.slice(0, 2), ['motion-mp4.js', 'motion-export.js']); });
  console.log('motion-player.test.js: ' + n + ' kiểm thử đạt'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
