// Kiểm thử js/chart-sync.js (đồng bộ hình vẽ theo tài khoản): hàm thuần merge, plan.
const assert = require('assert');
const path = require('path');
globalThis.window = globalThis;
const CS = require(path.join(__dirname, '..', 'js', 'chart-sync.js'));
let n = 0;
function test(name, fn) { fn(); n++; console.log('✓ ' + name); }
const A = { name: 'segment', points: [{ timestamp: 1, value: 1 }] };
const B = { name: 'segment', points: [{ timestamp: 2, value: 2 }] };
const C = { name: 'priceLine', points: [{ timestamp: 3, value: 3 }] };

test('merge: gộp, bỏ hình trùng hẳn, giữ thứ tự', function () {
  assert.deepStrictEqual(CS.merge([A, B], [B, C]), [A, B, C]);
  assert.deepStrictEqual(CS.merge([], [A]), [A]);
  assert.deepStrictEqual(CS.merge(null, null), []);
});
test('lần đầu: hình ở máy này được đưa lên, mã máy chủ đã có thì gộp', function () {
  const p = CS.plan({ FPT: [A], HPG: [B] }, [{ symbol: 'HPG', items: [C], updated_at: 't1' }], null, true);
  assert.deepStrictEqual(p.local.HPG, [B, C]);
  assert.ok(p.push.indexOf('FPT') >= 0 && p.push.indexOf('HPG') >= 0);
  assert.strictEqual(p.base.HPG, 't1');
});
test('máy khác sửa, máy này không sửa: lấy bản máy chủ', function () {
  const p = CS.plan({ FPT: [A] }, [{ symbol: 'FPT', items: [B], updated_at: 't2' }], { base: { FPT: 't1' }, dirty: {} }, false);
  assert.deepStrictEqual(p.local.FPT, [B]);
  assert.deepStrictEqual(p.push, []);
});
test('cả hai máy cùng sửa: gộp, không bên nào xóa bên nào', function () {
  const p = CS.plan({ FPT: [A] }, [{ symbol: 'FPT', items: [B], updated_at: 't2' }], { base: { FPT: 't1' }, dirty: { FPT: 9 } }, false);
  assert.deepStrictEqual(p.local.FPT, [A, B]);
  assert.deepStrictEqual(p.push, ['FPT']);
});
test('máy này sửa, máy chủ chưa đổi: đưa lên', function () {
  const p = CS.plan({ FPT: [A, C] }, [{ symbol: 'FPT', items: [A], updated_at: 't1' }], { base: { FPT: 't1' }, dirty: { FPT: 9 } }, false);
  assert.deepStrictEqual(p.local, {});
  assert.deepStrictEqual(p.push, ['FPT']);
});
test('máy khác xóa hết hình của mã (dòng mất), máy này không sửa: xóa theo; có sửa: đưa lên lại', function () {
  let p = CS.plan({ FPT: [A] }, [], { base: { FPT: 't1' }, dirty: {} }, false);
  assert.strictEqual(p.local.FPT, null);
  assert.strictEqual(p.base.FPT, undefined);
  p = CS.plan({ FPT: [A] }, [], { base: { FPT: 't1' }, dirty: { FPT: 5 } }, false);
  assert.deepStrictEqual(p.push, ['FPT']);
  assert.strictEqual(p.local.FPT, undefined);
});
test('không có gì đổi: không làm gì', function () {
  const p = CS.plan({ FPT: [A] }, [{ symbol: 'FPT', items: [A], updated_at: 't1' }], { base: { FPT: 't1' }, dirty: {} }, false);
  assert.deepStrictEqual(p.local, {});
  assert.deepStrictEqual(p.push, []);
});
test('bỏ dòng sai mã', function () {
  const p = CS.plan({}, [{ symbol: '<x>', items: [A], updated_at: 't' }, { symbol: 'FPT', items: 'x', updated_at: 't' }], null, true);
  assert.deepStrictEqual(p.local, {});
});

// Vào ra với máy chủ giả (bảng một tài khoản, updated_at tăng dần như trigger).
function fakeServer(rows) {
  let clock = 100;
  const db = rows || {};
  function q() {
    const st = { op: 'select', f: {} };
    const api = {
      select() { if (st.op === 'select') st.op = 'select'; st.ret = true; return api; },
      update(v) { st.op = 'update'; st.v = v; return api; },
      insert(v) { st.op = 'insert'; st.v = v; return api; },
      delete() { st.op = 'delete'; return api; },
      eq(k, v) { st.f[k] = v; return api; },
      limit() { return api; },
      maybeSingle() { st.single = true; return api; },
      then(ok, fail) { return Promise.resolve(run()).then(ok, fail); },
    };
    function run() {
      if (st.op === 'select') {
        const list = Object.keys(db).filter((s) => !st.f.symbol || s === st.f.symbol).map((s) => ({ symbol: s, items: db[s].items, updated_at: db[s].updated_at }));
        return { data: st.single ? list[0] || null : list, error: null };
      }
      if (st.op === 'insert') {
        if (db[st.v.symbol]) return { data: null, error: { code: '23505', message: 'duplicate key' } };
        db[st.v.symbol] = { items: st.v.items, updated_at: 't' + (++clock) };
        return { data: [{ updated_at: db[st.v.symbol].updated_at }], error: null };
      }
      if (st.op === 'update') {
        const r = db[st.f.symbol];
        if (!r || r.updated_at !== st.f.updated_at) return { data: [], error: null };
        r.items = st.v.items; r.updated_at = 't' + (++clock);
        return { data: [{ updated_at: r.updated_at }], error: null };
      }
      if (st.op === 'delete') { delete db[st.f.symbol]; return { data: null, error: null }; }
    }
    return api;
  }
  return { db: db, client: { from: () => q(), auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) } } };
}
async function io() {
  const store = {};
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const srv = fakeServer({ HPG: { items: [C], updated_at: 't1' } });
  globalThis.VST.auth = { client: srv.client };
  localStorage.setItem('vst.drawings.v1', JSON.stringify({ FPT: [A], HPG: [B] }));
  await CS.start();
  assert.deepStrictEqual(srv.db.FPT.items, [A]);
  assert.deepStrictEqual(srv.db.HPG.items, [B, C]);
  assert.deepStrictEqual(JSON.parse(store['vst.drawings.v1']).HPG, [B, C]);
  const m = JSON.parse(store['vst.drawings.sync.v1']);
  assert.strictEqual(m.user, 'u1');
  assert.deepStrictEqual(m.dirty, {});
  // Máy khác ghi HPG trong lúc máy này vẽ thêm: lần ghi có điều kiện lệch → tải về, gộp, ghi lại.
  srv.db.HPG = { items: [C, A], updated_at: 't999' };
  const all = JSON.parse(store['vst.drawings.v1']); all.HPG = [B, C, { name: 'x', points: [] }]; localStorage.setItem('vst.drawings.v1', JSON.stringify(all));
  CS.touch('HPG');
  await CS.flush();
  assert.deepStrictEqual(srv.db.HPG.items, [B, C, { name: 'x', points: [] }, A]);
  // Xóa hết hình của mã ở máy này → dòng trên máy chủ bị xóa.
  const all2 = JSON.parse(store['vst.drawings.v1']); delete all2.FPT; localStorage.setItem('vst.drawings.v1', JSON.stringify(all2));
  CS.touch('FPT');
  await CS.flush();
  assert.strictEqual(srv.db.FPT, undefined);
  n++; console.log('✓ vào ra: lần đầu đưa lên + gộp, ghi lệch thì gộp lại, xóa hết thì xóa dòng');
}
// Mất mạng lúc mở trang (lần tải về đầu hỏng) rồi trình duyệt trước đó thuộc tài khoản khác: không đẩy hình của người đó lên;
// có mạng lại thì tải về trước, hình vẽ lúc mất mạng vẫn được đưa lên.
async function offline() {
  const store = {};
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  delete require.cache[require.resolve('../js/chart-sync.js')];
  const CS2 = require('../js/chart-sync.js');
  const srv = fakeServer({ VNM: { items: [A], updated_at: 't1' } });
  let down = true;
  const from = srv.client.from;
  srv.client.from = function () { if (down) throw new Error('Failed to fetch'); return from(); };
  globalThis.VST.auth = { client: srv.client };
  localStorage.setItem('vst.drawings.v1', JSON.stringify({ FPT: [B] }));
  localStorage.setItem('vst.drawings.sync.v1', JSON.stringify({ user: 'u0', base: { FPT: 't0' }, dirty: {} }));
  await CS2.start();
  const all = JSON.parse(store['vst.drawings.v1']); all.FPT = [B, C]; localStorage.setItem('vst.drawings.v1', JSON.stringify(all));
  down = false; // có mạng lại rồi mới vẽ: lần gửi phải đợi tải về trước
  CS2.touch('FPT');
  await CS2.flush();
  await CS2.pull();
  assert.strictEqual(srv.db.FPT, undefined, 'hình của tài khoản trước không lên tài khoản này');
  assert.deepStrictEqual(JSON.parse(store['vst.drawings.v1']), { VNM: [A] });
  assert.strictEqual(JSON.parse(store['vst.drawings.sync.v1']).user, 'u1');
  // Cùng tài khoản, mất mạng lúc mở trang, vẽ lúc mất mạng: có mạng lại thì đưa lên.
  delete require.cache[require.resolve('../js/chart-sync.js')];
  const CS3 = require('../js/chart-sync.js');
  down = true;
  await CS3.start();
  const all3 = JSON.parse(store['vst.drawings.v1']); all3.HPG = [C]; localStorage.setItem('vst.drawings.v1', JSON.stringify(all3));
  CS3.touch('HPG');
  down = false;
  await CS3.flush();
  await CS3.pull();
  assert.deepStrictEqual(srv.db.HPG.items, [C]);
  n++; console.log('✓ vào ra: mất mạng lúc mở trang, đổi tài khoản');
}
io().then(offline).then(() => console.log(n + ' bài kiểm thử đạt.'), (e) => { console.error(e); process.exit(1); });
