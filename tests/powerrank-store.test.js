// Kiểm thử kế hoạch lưu file Xếp hạng cơ bản (VST.PowerrankStore.plan / parseManifest trong js/data.js):
// node tests/powerrank-store.test.js
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'data.js'));
const PS = globalThis.VST.PowerrankStore;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); }
}
function eq(a, b, msg) {
  const x = JSON.stringify(a), y = JSON.stringify(b);
  if (x !== y) throw new Error((msg ? msg + ': ' : '') + 'mong đợi ' + y + ', nhận ' + x);
}

test('lần đầu: tải lên mọi file, đường dẫn không dấu, giữ tên gốc', function () {
  const p = PS.plan(null, ['DE - Doanh nghiệp.xlsx', 'Ngân hàng.XLS'], ['DE - Doanh nghiệp.xlsx', 'Ngân hàng.XLS'], 1000);
  eq(p.uploads, [{ name: 'DE - Doanh nghiệp.xlsx', path: 'files/1000-0.xlsx' }, { name: 'Ngân hàng.XLS', path: 'files/1000-1.xls' }]);
  eq(p.manifest.files.map((e) => e.name), ['DE - Doanh nghiệp.xlsx', 'Ngân hàng.XLS']);
  eq(p.manifest.savedAt, 1000);
  eq(p.remove, []);
});

test('nạp bổ sung: giữ file cũ, chỉ tải file mới', function () {
  const prev = { files: [{ name: 'a.xlsx', path: 'files/1-0.xlsx', size: 5 }, { name: 'b.xlsx', path: 'files/1-1.xlsx', size: 6 }] };
  const p = PS.plan(prev, ['a.xlsx', 'b.xlsx', 'c.xlsx'], ['c.xlsx'], 2000);
  eq(p.uploads, [{ name: 'c.xlsx', path: 'files/2000-0.xlsx' }]);
  eq(p.manifest.files.map((e) => e.path), ['files/1-0.xlsx', 'files/1-1.xlsx', 'files/2000-0.xlsx']);
  eq(p.remove, []);
});

test('thay bộ mới: xóa file cũ không còn dùng, file trùng tên được tải lại', function () {
  const prev = { files: [{ name: 'a.xlsx', path: 'files/1-0.xlsx' }, { name: 'b.xlsx', path: 'files/1-1.xlsx' }] };
  const p = PS.plan(prev, ['a.xlsx'], ['a.xlsx'], 3000);
  eq(p.uploads, [{ name: 'a.xlsx', path: 'files/3000-0.xlsx' }]);
  eq(p.remove.sort(), ['files/1-0.xlsx', 'files/1-1.xlsx']);
});

test('tên không có file mới và không có trong bản cũ thì bỏ qua; tên trùng chỉ tính 1 lần', function () {
  const p = PS.plan(null, ['x.xlsx', 'y.csv', 'y.csv'], ['y.csv'], 4000);
  eq(p.manifest.files, [{ name: 'y.csv', path: 'files/4000-0.csv', size: 0 }]);
});

test('đọc manifest: bỏ dòng sai và đường dẫn lạ', function () {
  const m = PS.parseManifest(JSON.stringify({ savedAt: 5, files: [
    { name: 'a.xlsx', path: 'files/5-0.xlsx', size: 10 },
    { name: 'b.xlsx', path: '../x' },
    { path: 'files/5-1.xlsx' },
  ] }));
  eq(m, { v: 1, savedAt: 5, files: [{ name: 'a.xlsx', path: 'files/5-0.xlsx', size: 10 }] });
  eq(PS.parseManifest('không phải json'), null);
  eq(PS.parseManifest('{}'), null);
});

// load: file đã giữ trên máy thì không tải lại; file mới thì tải; đăng xuất xóa hết.
(async function () {
  const mem = {}, got = [];
  const kv = { getMany: async (ks) => { const o = {}; ks.forEach((k) => { if (mem[k] !== undefined) o[k] = mem[k]; }); return o; },
    setMany: async (o) => { Object.assign(mem, o); } };
  let manifest = { savedAt: 1, files: [{ name: 'a.xlsx', path: 'files/1-0.xlsx' }, { name: 'b.xlsx', path: 'files/1-1.xlsx' }] };
  const api = { list: async () => ({ data: [{ name: 'manifest.json' }] }),
    download: async (p) => { got.push(p); return { data: new Blob([p === 'manifest.json' ? JSON.stringify(manifest) : 'x']) }; } };
  const st = new PS({ client: { storage: { from: () => api } }, kv: kv });
  const steps = [];
  try {
    let r = await st.load((d, n) => steps.push(d + '/' + n));
    eq(r.files.map((f) => [f.name, !!f.sheets]), [['a.xlsx', false], ['b.xlsx', false]], 'lần đầu tải cả hai');
    eq(steps, ['0/2', '1/2', '2/2']);
    await st.keepSheets(r.manifest, { 'a.xlsx': [{ name: 'S', rows: [[1]] }], 'b.xlsx': [{ name: 'S', rows: [[2]] }], 'la.xlsx': [] });
    got.length = 0;
    r = await st.load();
    eq(got, ['manifest.json'], 'lần sau chỉ đọc manifest');
    eq(r.files[1].sheets[0].rows, [[2]]);
    manifest = { savedAt: 2, files: [{ name: 'a.xlsx', path: 'files/1-0.xlsx' }, { name: 'b.xlsx', path: 'files/2-0.xlsx' }] };
    got.length = 0;
    r = await st.load();
    eq(got, ['manifest.json', 'files/2-0.xlsx'], 'file nạp lại thì tải bản mới');
    await PS.forget(kv);
    got.length = 0;
    await st.load();
    eq(got.length, 3, 'đăng xuất rồi thì tải lại từ đầu');
    pass++;
  } catch (e) { fail++; console.error('✗ load / keepSheets / forget\n  ' + e.message); }
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  if (fail) process.exit(1);
})();
