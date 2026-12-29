// Kiểm thử supabase/functions/vst-val/val.ts (đọc phản hồi Vietcap IQ cho Dải định giá): node tests/vst-val.test.js
// Node ≥ 22 tự bỏ kiểu TypeScript khi import file .ts (bản cũ hơn thì bỏ qua).
const path = require('path');
const { pathToFileURL } = require('url');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}
function eq(a, b, msg) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || 'khác') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b));
}

(async function main() {
  let v;
  const warn = process.emitWarning;
  process.emitWarning = function () {};
  try {
    v = await import(pathToFileURL(path.join(__dirname, '..', 'supabase', 'functions', 'vst-val', 'val.ts')).href);
  } catch (e) {
    console.log('vst-val: bỏ qua (Node này không import được .ts: ' + String(e.message).slice(0, 80) + ')');
    return;
  } finally {
    process.emitWarning = warn;
  }

  test('parseStats: chỉ RATIO_TTM, quý 1–4, sắp cũ → mới, bội số 0/thiếu → null', function () {
    const rows = v.parseStats({ data: [
      { year: 2024, quarter: 2, ratioType: 'RATIO_TTM', marketCap: 2e12, numberOfSharesMktCap: 2e8, pe: 10, pb: 0, ps: '2', priceToCashFlow: null },
      { yearReport: 2024, quarter: 1, marketCap: 1e12, numberOfSharesMktCap: 1e8, pe: -8, pb: 1.5 },
      { year: 2024, quarter: 1, ratioType: 'RATIO_YEAR', marketCap: 1, numberOfSharesMktCap: 1, pe: 1 },
      { year: 2023, quarter: 5, marketCap: 1e12, numberOfSharesMktCap: 1e8, pe: 9 },
      { year: 2023, quarter: 4, marketCap: 0, numberOfSharesMktCap: 1e8, pe: 9 },
    ] });
    eq(rows, [[2024, 1, 1e12, 1e8, -8, 1.5, null, null], [2024, 2, 2e12, 2e8, 10, null, 2, null]]);
    eq(v.parseStats(null), []);
  });

  test('parseIndexSeries: data.values → [ngày, bội số] cũ → mới, bỏ ngày sai / bội số ≤ 0', function () {
    eq(v.parseIndexSeries({ data: { values: [
      { date: '2024-01-03T00:00:00', value: 12 }, { date: '2024-01-02', value: '11.5' }, { date: 'x', value: 3 }, { date: '2024-01-04', value: 0 },
    ] } }), [['2024-01-02', 11.5], ['2024-01-03', 12]]);
    eq(v.parseIndexSeries({}), []);
  });

  test('parseDeals: giữ trường cần dùng, bỏ dòng không có ngày; dạng lạ thì báo lỗi', function () {
    eq(v.parseDeals({ data: { content: [{ publicDate: '2026-12-25T00:00:00', shareAcquire: -5, id: 'x', traderNameVi: '' }, { shareAcquire: 1 }] } }), [{ publicDate: '2026-12-25T00:00:00', shareAcquire: -5 }]);
    let e = null; try { v.parseDeals({ data: null }); } catch (x) { e = x; } eq(!!e, true);
  });
  test('dealSymbols: mã 3 ký tự, không trùng, không quá số cho phép', function () {
    eq(v.dealSymbols('hpg, VCB,HPG', 30), ['HPG', 'VCB']); eq(v.dealSymbols('HPG,VCB', 1), null); eq(v.dealSymbols('', 30), null); eq(v.dealSymbols('../x', 30), null);
  });

  console.log('\n' + pass + ' đạt, ' + fail + ' lỗi');
  if (fail) process.exit(1);
})();
