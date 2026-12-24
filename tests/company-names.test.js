// Kiểm thử tên công ty (VST.parseCompanyNames trong data.js) và tên trong danh mục ô tìm mã (VST.assets.catalog): node tests/company-names.test.js
const path = require('path'), assert = require('assert');
globalThis.window = globalThis;
['assets.js', 'data.js'].forEach((f) => require(path.join(__dirname, '..', 'js', f)));
const VST = globalThis.VST;
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓', name); }

test('parseCompanyNames: tên ngắn, thiếu thì bỏ "Công ty Cổ phần", bỏ mã lạ', function () {
  const m = VST.parseCompanyNames({ data: [
    { code: 'hpg', shortName: 'Tập đoàn Hòa Phát', companyName: 'Công ty Cổ phần Tập đoàn Hòa Phát' },
    { code: 'VIG', shortName: '', companyName: 'Công ty Cổ phần Chứng khoán Thương mại và Công nghiệp Việt Nam (VICS) ' },
    { code: 'E1VFVN30', shortName: 'ETF', companyName: 'Quỹ' },
    { code: 'ABC', shortName: '', companyName: '' },
  ] });
  assert.deepStrictEqual(m, { HPG: 'Tập đoàn Hòa Phát', VIG: 'Chứng khoán Thương mại và Công nghiệp Việt Nam (VICS)' });
  assert.deepStrictEqual(VST.parseCompanyNames(null), {});
});

test('assets.catalog: tên công ty đứng trước ngành, tìm được theo tên', function () {
  const universe = { all: ['HPG', 'FPT'], info: { HPG: { exchange: 'hose', industry: 'Thép' }, FPT: { exchange: 'hose', industry: 'Phần mềm' } } };
  const list = VST.assets.catalog({ universe: universe, names: { HPG: 'Tập đoàn Hòa Phát' } });
  const hpg = list.find((a) => a.symbol === 'HPG'), fpt = list.find((a) => a.symbol === 'FPT');
  assert.strictEqual(hpg.name, 'Tập đoàn Hòa Phát · Thép');
  assert.strictEqual(fpt.name, 'Phần mềm', 'chưa có tên thì giữ ngành');
  assert.strictEqual(VST.assets.search('hoa phat', list)[0].symbol, 'HPG');
});

test('companyNames.get khi chưa tải: null', function () {
  assert.strictEqual(VST.companyNames.get('HPG'), null);
});

test('companyNames.find: khớp đầu tên trước, rồi đầu một từ, tên ngắn hơn, giới hạn theo allow', function () {
  const keep = VST.companyNames.all;
  VST.companyNames.all = () => ({ HPG: 'Tập đoàn Hòa Phát', HPX: 'Đầu tư Hải Phát', VNM: 'Vinamilk', HSG: 'Tôn Hoa Sen', ABC: 'Công ty Hòa Phát Mới' });
  try {
    assert.strictEqual(VST.companyNames.find('hoa phat'), 'HPG', 'cùng hạng → tên ngắn hơn');
    assert.strictEqual(VST.companyNames.find('tap doan hoa'), 'HPG');
    assert.strictEqual(VST.companyNames.find('VINAMILK'), 'VNM');
    assert.strictEqual(VST.companyNames.find('hoa phat', { HPG: true }), 'HPG', 'chỉ mã được phép');
    assert.strictEqual(VST.companyNames.find('hp'), null, 'dưới 3 ký tự');
    assert.strictEqual(VST.companyNames.find('xyz'), null);
  } finally { VST.companyNames.all = keep; }
});

console.log(n + '/4 đạt');
