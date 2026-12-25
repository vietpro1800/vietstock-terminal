// node tests/corp-events.test.js: đọc sự kiện doanh nghiệp, nhãn và câu báo.
const assert = require('assert');
globalThis.window = globalThis; globalThis.VST = { escapeHtml: (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])) };
const mem = {}; globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
require('../js/corp-events.js');
const C = globalThis.VST.corpEvents, D = C.today(), plus = (n) => new Date(Date.parse(D + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const rows = [
  { code: 'FPT', type: 'DIVIDEND', dividend: 1000, ratio: 10, effectiveDate: plus(3), disclosureDate: plus(-10) }, { code: 'FPT', type: 'DIVIDEND', dividend: 1000, ratio: 10, effectiveDate: plus(3), disclosureDate: plus(-10) },
  { code: 'FPT', type: 'LISTED', numberOfShares: 16121719, effectiveDate: plus(9) }, { code: 'FPT', type: 'MEETING', effectiveDate: plus(5) }, { code: 'FPT', type: 'KINDDIV', ratio: 12.5, effectiveDate: plus(40) },
  { code: 'SFC', type: 'noticed', note: 'chậm CBTT <b>báo cáo</b>', effectiveDate: plus(-4) }, { code: 'SFC', type: 'alert', effectiveDate: plus(-300) }, { code: 'CVIC2613', type: 'LISTED', effectiveDate: plus(1) }, { code: 'ABC', type: 'POLL', effectiveDate: plus(1) }, { code: 'ABC', type: 'LISTED', effectiveDate: null }];
(async () => {
  const m = C.parse(rows);
  assert.deepStrictEqual(Object.keys(m), ['FPT', 'SFC']);
  assert.strictEqual(m.FPT.length, 4, 'bỏ bản ghi trùng');
  assert.deepStrictEqual(C.next(m.FPT, D, 14).map((e) => e.t), ['DIVIDEND', 'LISTED']);
  assert.deepStrictEqual(C.next(m.FPT, D, 14, true).map((e) => e.t), ['DIVIDEND', 'MEETING', 'LISTED']);
  assert.strictEqual(C.warns(m.SFC, D).length, 1, 'quá 180 ngày thì thôi');
  assert.ok(/không hưởng cổ tức tiền 1\.000 đồng mỗi cổ phiếu/.test(C.full(m.FPT[0]))); assert.ok(/16,1 triệu cổ phiếu/.test(C.full(m.FPT[1]))); assert.ok(/^Bị nhắc nhở \d\d\/\d\d$/.test(C.short(m.SFC[0])));
  assert.deepStrictEqual([{ t: 'noticed' }, { t: 'alert' }, { t: 'nomargin', x: 'Thời gian niêm yết dưới 06 tháng.' }, { t: 'nomargin' }, { t: 'LISTED' }].map(C.serious), [false, true, false, true, false]);
  // Tải: tên miền đầu lỗi thì sang tên miền sau, lần sau dùng bản nhớ.
  let n = 0; globalThis.fetch = async (u) => { n++; if (/api-finfo/.test(u)) throw new Error('mất mạng'); return { ok: true, json: async () => ({ data: /noticed/.test(decodeURIComponent(u)) ? rows.slice(5) : rows.slice(0, 5) }) }; };
  await C.load(); assert.strictEqual(n, 4); await C.load(); assert.strictEqual(n, 4);
  assert.ok(/Chốt cổ tức \d\d\/\d\d \+1</.test(C.tags('FPT')) && !/dly-warn/.test(C.tags('FPT'))); assert.ok(!/dly-warn/.test(C.tags('SFC')) && /Bị nhắc nhở/.test(C.tags('SFC')) && !/<b>báo/.test(C.tags('SFC'))); assert.strictEqual(C.tags('HPG'), '');
  console.log('đạt');
})().catch((e) => { console.error(e); process.exit(1); });
