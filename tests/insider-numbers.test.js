// Kiểm thử phần lấy số cổ phiếu của HOSE: nguồn VST.InsiderNumberSource (js/data.js) và thẻ (js/insider-card.js). Chạy: node tests/insider-numbers.test.js
(async function () {
  const path = require('path'), js = (f) => require(path.join(__dirname, '../js/' + f + '.js'));
  const dom = require('./mini-dom')('<html><body><div id="b"></div><p id="n"></p></body></html>'), kept = {};
  globalThis.window = globalThis; globalThis.document = dom.document; document.hidden = false; document.addEventListener = document.addEventListener || (() => {});
  globalThis.localStorage = { getItem: (k) => kept[k] || null, setItem: (k, v) => { kept[k] = v; } }; globalThis.setInterval = () => 0;
  ['config', 'data', 'insider'].forEach(js); VST.escapeHtml = VST.escapeHtml || ((s) => String(s)); js('insider-card');
  let pass = 0, fail = 0;
  async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e)); } }
  function eq(a, b) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error('mong đợi ' + y + ', nhận ' + x); }
  const kv = () => { const m = {}; return { m, get: async (k) => m[k], set: async (k, v) => { m[k] = v; } }; };
  const src = (o) => new VST.InsiderNumberSource(Object.assign({ url: 'https://f/vst-val', apikey: 'k', token: async () => 't', kv: kv() }, o));
  const syms = Array.from({ length: 35 }, (_, i) => 'A' + String(i).padStart(2, '0'));

  await test('mỗi lượt 30 mã, báo dần, lần sau dùng bản đã giữ, hỏi xa hơn thì tải lại', async () => {
    const calls = [], step = []; const s = src({ fetch: async (u, k, h) => { calls.push(u); eq(h.Authorization, 'Bearer t'); const by = {}; /insider=([^&]+)/.exec(u)[1].split(',').forEach((x) => { by[x] = [{ x }]; }); return { by }; } });
    const r = await s.get(syms, '2026-12-01', (by) => step.push(Object.keys(by).length)); eq([calls.length, step, Object.keys(r).length], [2, [30, 35], 35]); eq(/from=2026-12-01$/.test(calls[0]), true);
    await s.get(syms.slice(0, 3), '2026-12-10'); eq(calls.length, 2); await s.get(['A00'], '2026-01-01'); eq(calls.length, 3);
  });
  await test('chưa đăng nhập: không gọi mạng; một lượt lỗi thì giữ phần có; lỗi hết thì báo lỗi', async () => {
    let n = 0; eq(await src({ token: async () => null, fetch: async () => { n++; } }).get(['HPG'], '2026-12-01'), {}); eq(n, 0);
    const r = await src({ fetch: async (u) => { if (u.includes('A34')) throw new Error('x'); return { by: { A00: [] } }; } }).get(syms, '2026-12-01'); eq(r, { A00: [] });
    let e = null; try { await src({ fetch: async () => { throw new Error('x'); } }).get(['HPG'], '2026-12-01'); } catch (x) { e = x.message; } eq(e, 'x');
  });

  const T = VST.insider.today(), need = (s, who, x) => Object.assign({ id: s, s, x: 'HOSE', d: T, t: '08:00', k: 'done', kind: 'in', who, need: 1, title: s, url: 'https://hsx/' + s }, x);
  const row = { publicDate: T, startDate: T, endDate: T, actionTypeCode: 'S', tradeStatusVi: 'Đã thực hiện xong', shareRegister: 2e6, shareAcquire: -1e6, shareBeforeTrade: 3e6, shareAfterTrade: 2e6, ownershipAfterTrade: 0.01, traderNameVi: 'Lê A' };
  await test('thẻ: hiện danh sách trước, điền số sau, công bố nguồn chưa có thì vẫn ghi thiếu', async () => {
    VST.insider.recent = async () => [need('SSB', 'Lê A'), need('VCB', 'Trần B')];
    let go; const body = document.getElementById('b'), c = new VST.InsiderCard({ body, note: document.getElementById('n'), price: () => 20, numbers: { get: (l, from, step) => new Promise((ok) => { eq(l, ['SSB', 'VCB']); go = () => { step({ SSB: [row], VCB: [] }); ok(); }; }) } });
    c.near = true; c.start(); await new Promise((r) => setTimeout(r, 20));
    eq([/đang lấy số…/.test(body.innerHTML), /Đang lấy số của 2 công bố/.test(body.innerHTML)], [true, true]);
    go(); await new Promise((r) => setTimeout(r, 20)); const h = body.innerHTML;
    eq([/Đã bán 1,0 triệu/.test(h), /còn 2,0 triệu/.test(h), /chưa có số/.test(h), /đang lấy số/.test(h), /Chưa gồm 1 công bố trên HOSE/.test(h)], [true, true, true, false, true]);
  });
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.'); process.exit(fail ? 1 : 0);
})();
