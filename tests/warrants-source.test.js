// Kiểm thử nguồn điều khoản chứng quyền và khối lượng mở phái sinh (VST.WarrantSource trong js/data.js), mạng giả: node tests/warrants-source.test.js
(async function () {
  globalThis.window = globalThis;
  const box = {}; globalThis.localStorage = { getItem: (k) => (k in box ? box[k] : null), setItem: (k, v) => { box[k] = String(v); }, removeItem: (k) => { delete box[k]; } };
  ['config', 'data', 'market-clock', 'warrants-data', 'warrants', 'futures'].forEach((f) => require('../js/' + f + '.js'));
  const S = VST.WarrantSource, W = VST.warrants;
  let pass = 0, fail = 0, calls = [], down = false, body = {};
  globalThis.fetch = async function (url) {
    url = decodeURIComponent(String(url)); calls.push(url);
    if (down) throw new TypeError('Failed to fetch');
    const t = /\/v4\/(\w+)\?/.exec(url)[1], text = JSON.stringify({ data: body[t] || [] });
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => JSON.parse(text), text: async () => text };
  };
  async function test(name, fn) { try { Object.keys(box).forEach((k) => delete box[k]); calls = []; down = false; await fn(); pass++; } catch (e) { fail++; console.log('✗ ' + name + '\n   ' + e.message); } }
  function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' nhận ' + JSON.stringify(a) + ', cần ' + JSON.stringify(b)); }
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const row = (code, strike, more) => Object.assign({ code: code, cwType: 'C', issuer: 'KISVN', exercisePrice: strike, exerciseRatio: '4:1', expiryDate: '2028-03-20', lastTradingDate: '2028-03-16', firstTradingDate: '2026-12-23', underlyingAsset: code.slice(1, 4) }, more);
  const many = Array.from({ length: 150 }, (x, i) => row('CHPG' + (2700 + i), 26000 + i)); body.derivatives = many;
  const term = (sym, strike) => W.parseTerms(sym + '|SSI|' + strike + '|2|2028-03-20|2028-03-16|2026-01-05')[sym];

  await test('lấy mới từ VNDirect, giữ trên máy, lần sau không gọi lại', async function () {
    const r = await new S().loadTerms();
    eq([r.by, r.date, r.pasted, Object.keys(r.terms).length], ['vnd', today, false, 150]);
    eq(r.terms.CHPG2700, { sym: 'CHPG2700', under: 'HPG', issuer: 'KIS', type: 'C', strike: 26000, ratio: 4, maturity: '2028-03-20', last: '2028-03-16', first: '2026-12-23' });
    eq(calls.length, 1); eq(/derType:CW~lastTradingDate:gte:\d{4}-\d\d-\d\d/.test(calls[0]), true);
    const again = await new S().loadTerms(); eq(calls.length, 1, 'dùng bản vừa lấy'); eq(again.by, 'vnd'); eq(Object.keys(again.terms).length, 150);
  });
  await test('bản dán cũ không đè số mới, chỉ bù mã nguồn chưa có; bản dán hôm nay thì được dùng', async function () {
    const paste = (date) => ({ date: date, terms: { CHPG2700: term('CHPG2700', 11111), CMWG2799: term('CMWG2799', 50000) } });
    const a = await new S().loadTerms(paste('2026-12-23'));
    eq([a.terms.CHPG2700.strike, a.terms.CMWG2799.strike, a.pasted, a.by], [26000, 50000, false, 'vnd']);
    const b = await new S().loadTerms(paste(today)); eq([b.terms.CHPG2700.strike, b.pasted], [11111, true]);
  });
  await test('bản dán đọc từ máy khi không truyền vào', async function () {
    box['vst.warrants.terms.v1'] = JSON.stringify({ date: '2026-12-20', terms: { CHPG2700: term('CHPG2700', 11111) } });
    eq((await new S().loadTerms()).terms.CHPG2700.strike, 26000);
  });
  await test('nguồn lỗi, chưa có gì trên máy: dùng bảng nền và nói đúng ngày bảng', async function () {
    down = true; const r = await new S().loadTerms();
    eq([r.by, r.date], ['base', VST.warrantTerms.date]); eq(Object.keys(r.terms).length, Object.keys(W.parseTerms(VST.warrantTerms.text)).length);
  });
  await test('nguồn lỗi: bản mới nhất nằm trên, dù là lần lấy trước hay bản dán', async function () {
    down = true; const c = (date) => { box['vst.warrants.vnd.v1'] = JSON.stringify({ at: 1, date: date, terms: { CHPG2700: term('CHPG2700', 26000) } }); }, p = (date) => ({ date: date, terms: { CHPG2700: term('CHPG2700', 11111) } });
    c('2026-12-28'); let r = await new S().loadTerms(p('2026-12-24')); eq([r.by, r.date, r.terms.CHPG2700.strike], ['cache', '2026-12-28', 26000]);
    r = await new S().loadTerms(p('2026-12-29')); eq([r.by, r.date, r.terms.CHPG2700.strike], ['paste', '2026-12-29', 11111]);
    c('2026-12-01'); r = await new S().loadTerms(p('2026-12-02')); eq([r.by, r.date], ['base', VST.warrantTerms.date]);
  });
  await test('nguồn trả thiếu thì coi như lỗi, không lưu', async function () {
    body.derivatives = many.slice(0, 20); try { eq((await new S().loadTerms()).by, 'base'); eq('vst.warrants.vnd.v1' in box, false); } finally { body.derivatives = many; }
  });
  await test('khối lượng mở theo đúng ngày của nguồn, số 0 trong phiên là chưa có', async function () {
    body.derivative_prices = [{ code: '41I1H1000', date: '2026-12-21', openInterest: 31908 }, { code: '41I1H1000', date: '2026-12-28', openInterest: 36852 }, { code: '41I1H1000', date: '2026-12-29', openInterest: 0 }, { code: '41I2H1000', date: '2026-12-28', openInterest: 9 }];
    body.foreigns = [{ code: '41I1H1000', tradingDate: '2026-12-28', netVol: -917 }, { code: '41I2H1000', tradingDate: '2026-12-28', netVol: 5 }];
    const r = await new S().getFutures();
    eq(r, { oi: { '2026-12-21': { '41I1H1000': 31908 }, '2026-12-28': { '41I1H1000': 36852 } }, nn: { '2026-12-28': { '41I1H1000': -917 } } });
    const n = calls.length; await new S().getFutures(); eq(calls.length, n, 'giữ 10 phút');
  });
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  if (fail) process.exit(1);
})();
