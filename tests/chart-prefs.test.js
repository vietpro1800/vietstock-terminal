// Kiểm thử js/chart-prefs.js (chỉ báo, giao diện Đồ thị kỹ thuật theo tài khoản): hàm thuần + giả lập nhiều máy với máy chủ giả.
const assert = require('assert');
const path = require('path');
const js = (f) => path.join(__dirname, '..', 'js', f);
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.setInterval = () => 0;
globalThis.document = { hidden: false, addEventListener() {} };
let LS = null;
globalThis.localStorage = { getItem: (k) => (k in LS ? LS[k] : null), setItem: (k, v) => { LS[k] = String(v); }, removeItem: (k) => { delete LS[k]; } };
LS = {};
['indicators.js', 'chart-super.js', 'chart-studies.js', 'chart-settings.js'].forEach((f) => require(js(f)));
const S = VST.chartStudies, L = VST.chartLook;
const DEFS = S.fromLegacy({ ma20: true, ma50: true, ma200: true, vp: true, vol: true, rsi: true });
const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';
const copy = (x) => JSON.parse(JSON.stringify(x));
let n = 0;
const ok = (name) => { n++; console.log('✓ ' + name); };

// Máy chủ giả: một dòng mỗi tài khoản, updated_at tăng dần, jsonb trả khóa xếp theo thứ tự khác lúc ghi.
const srv = { rows: {}, clock: 0, down: false, writes: 0, before: null };
const jsonb = (x) => (Array.isArray(x) ? x.map(jsonb) : x && typeof x === 'object' ? Object.keys(x).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).reduce((o, k) => { o[k] = jsonb(x[k]); return o; }, {}) : x);
function client(uid) {
  return { from(t) {
    assert.strictEqual(t, 'chart_prefs');
    const st = { op: 'select', f: {} };
    const api = {
      select() { return api; }, maybeSingle() { st.single = true; return api; }, eq(k, v) { st.f[k] = v; return api; },
      insert(v) { st.op = 'insert'; st.v = v; return api; }, update(v) { st.op = 'update'; st.v = v; return api; },
      then(a, b) { return new Promise((res) => setImmediate(res)).then(run).then(a, b); },
    };
    function run() {
      if (srv.down) throw new Error('Failed to fetch');
      const r = srv.rows[uid];
      if (st.op === 'select') return { data: r ? copy(r) : null, error: null };
      if (srv.before) { const f = srv.before; srv.before = null; f(); }
      const cur = srv.rows[uid], data = jsonb(copy(st.v.data));
      if (st.op === 'insert' && cur) return { data: null, error: { code: '23505', message: 'duplicate key value' } };
      if (st.op === 'update' && (!cur || cur.updated_at !== st.f.updated_at)) return { data: [], error: null };
      srv.writes++;
      srv.rows[uid] = { data: data, updated_at: 't' + (++srv.clock) };
      return { data: [{ updated_at: srv.rows[uid].updated_at }], error: null };
    }
    return api;
  } };
}

// Một máy = một localStorage. open() = mở trang (đọc cài đặt đã lưu như js/app.js), ô đồ thị nằm ở m.cells.
let clock = 1000;
Date.now = () => clock;
class Machine {
  constructor(desktop, cells) { this.ls = {}; this.desktop = desktop; this.notes = []; if (cells) this.ls['vst.prefs.v1'] = JSON.stringify({ cells: cells, symbol: 'FPT', recent: ['FPT'] }); }
  use() { LS = this.ls; VST.auth = { client: client(this.uid) }; VST.chartPrefs = this.cp; }
  async open(uid) {
    this.uid = uid || this.uid || U1; this.dialog = false;
    delete require.cache[require.resolve(js('chart-prefs.js'))];
    LS = this.ls; VST.auth = { client: client(this.uid) };
    this.cp = require(js('chart-prefs.js'));
    this.cp.begin(this.uid);
    const p = JSON.parse(this.ls['vst.prefs.v1'] || '{}');
    this.cells = (p.cells || [{}]).map((c) => Object.assign({ symbol: 'VNINDEX', tfKey: 'D', chartType: 'candle_solid', scale: 'normal', look: null }, c, { studies: c.studies ? S.normalizeList(c.studies) : copy(DEFS) }));
    this.applied = 0;
    await this.cp.start({ cells: () => this.cells, defaults: DEFS, desktop: this.desktop, busy: () => this.dialog, notice: (t) => this.notes.push(t),
      apply: (parts) => { this.applied++; this.cells.forEach((c, i) => Object.assign(c, copy(parts['c' + i] || {}))); this.save(); } });
    return this;
  }
  save() { this.use(); LS['vst.prefs.v1'] = JSON.stringify({ cells: this.cells, symbol: this.cells[0].symbol }); this.cp.touch(); }
  edit(fn, i) { clock += 1000; this.use(); fn(this.cells[i || 0]); this.save(); return this; }
  async sync() { clock += 10; this.use(); await this.cp.sync(); return this; }
  ids(i) { return this.cells[i || 0].studies.map((x) => x.id + (x.hidden ? '-' : '') + (x.params.len ? x.params.len : '')).join(' '); }
}
const mk = (id, params, more) => Object.assign(S.create(id, [], params), more || {});
const PC = () => [{ symbol: 'HPG', tfKey: 'D', chartType: 'candle_solid', scale: 'logarithm', look: L.clean({ watermark: { mode: 'symbol' } }), studies: [mk('ema', { len: 34 }, { width: 3 }), mk('rsi', { len: 9 }), mk('macd', {}, { hidden: true })] }];
const PHONE = () => [{ symbol: 'VNM', tfKey: '60', chartType: 'area', scale: 'normal', look: null, studies: [mk('sma', { len: 10 })] }];
const reset = () => { srv.rows = {}; srv.writes = 0; srv.down = false; srv.before = null; };

(async function () {
  let CP = require(js('chart-prefs.js'));
  assert.ok(CP.same({ a: 1, b: { c: [1], d: undefined } }, { b: { c: [1] }, a: 1 }) && !CP.same([1, 2], [2, 1]));
  assert.deepStrictEqual(CP.resolve({ c0: 1, tpl: 1 }, { c0: 1, tpl: 2 }, {}, { c0: { at: 5, v: 9 } }), { parts: { c0: 9, tpl: 2 }, push: ['c0'] });
  assert.deepStrictEqual(CP.resolve({ c0: 1 }, { c0: 2 }, { c0: 8 }, { c0: { at: 5, v: 9 } }), { parts: { c0: 2 }, push: [] }, 'máy khác sửa sau thì bản đó thắng');
  assert.deepStrictEqual(CP.resolve({ c0: 1 }, { c0: 2 }, { c0: 4 }, { c0: { at: 5, v: 9 } }), { parts: { c0: 9 }, push: ['c0'] });
  assert.deepStrictEqual(CP.resolve({}, { c0: 2 }, {}, { c0: { at: 5, v: 2 }, c1: { at: 1, v: 3 } }), { parts: { c0: 2, c1: 3 }, push: ['c1'] });
  ok('resolve: từng phần, sửa sau thắng');
  const W = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140', d = (o) => CP.isDesktop(Object.assign({ ua: W, touch: 0, fine: true, app: false }, o));
  assert.ok(d({}) && d({ touch: 10 }));
  assert.ok(!d({ fine: false }) && !d({ app: true }) && !d({ ua: 'Mozilla/5.0 (Linux; Android 16; SM-S938B) Chrome/140 Mobile' }) && !d({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', touch: 5 }));
  assert.ok(d({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari' }));
  ok('isDesktop: điện thoại, iPad, app không phải máy tính');
  assert.ok(!CP.custom({ c0: { studies: copy(DEFS), chartType: 'candle_solid', scale: 'normal', look: null }, tpl: [], look: null }, DEFS));
  assert.ok(CP.custom({ c0: { studies: copy(DEFS).slice(1), chartType: 'candle_solid', scale: 'normal', look: null } }, DEFS));
  ok('custom: khác mặc định');

  // Máy tính trước, điện thoại sau.
  let pc = await new Machine(true, PC()).open(), ph = new Machine(false, PHONE());
  assert.strictEqual(srv.writes, 1);
  await ph.open();
  assert.strictEqual(ph.ids(), 'ema34 rsi9 macd-');
  assert.strictEqual(ph.cells[0].studies[0].width, 3);
  assert.strictEqual(ph.cells[0].scale, 'logarithm'); assert.strictEqual(ph.cells[0].chartType, 'candle_solid'); assert.strictEqual(ph.cells[0].look.watermark.mode, 'symbol');
  assert.strictEqual(ph.cells[0].symbol, 'VNM'); assert.strictEqual(ph.cells[0].tfKey, '60');
  assert.strictEqual(srv.writes, 1, 'điện thoại không ghi gì');
  assert.strictEqual(ph.notes.length, 1); assert.ok(ph.cp.backup()); assert.strictEqual(pc.notes.length, 0); pc.use(); assert.strictEqual(pc.cp.backup(), null);
  ok('máy tính mở trước: điện thoại theo máy tính, giữ mã và khung thời gian, cất bản cũ');

  // Đổi qua lại; không sửa gì thì không ghi, không vẽ lại.
  ph.edit((c) => { c.studies[1].params.len = 21; c.studies[2].hidden = false; }); await ph.sync();
  await pc.sync(); assert.strictEqual(pc.ids(), 'ema34 rsi21 macd');
  const w = srv.writes, a = pc.applied; pc.edit((c) => { c.symbol = 'SSI'; c.tfKey = 'W'; }); await pc.sync(); await ph.sync(); await pc.sync();
  assert.strictEqual(srv.writes, w); assert.strictEqual(pc.applied, a);
  ok('sửa ở điện thoại thì máy tính theo; đổi mã, khung thời gian không ghi gì');

  // Chỉ báo Jarvis không lên tài khoản.
  pc.edit((c) => { c.studies.push(Object.assign(mk('mfi'), { uid: 'jv_1' })); }); await pc.sync();
  assert.ok(JSON.stringify(srv.rows).indexOf('jv_') < 0); assert.strictEqual(srv.writes, w); pc.edit((c) => { c.studies.pop(); });
  ok('chỉ báo Jarvis (jv_) không đồng bộ');

  // Điện thoại mất mạng, sửa; máy tính sửa SAU → bản máy tính thắng. Rồi ngược lại.
  srv.down = true; ph.edit((c) => { c.studies[0].params.len = 5; }); await ph.sync(); srv.down = false;
  pc.edit((c) => { c.studies[0].params.len = 55; }); await pc.sync();
  await ph.open(); assert.ok(/ema55/.test(ph.ids())); await pc.sync(); assert.ok(/ema55/.test(pc.ids()));
  srv.down = true; pc.edit((c) => { c.studies[0].params.len = 60; }); await pc.sync(); await pc.open(); assert.ok(/ema60/.test(pc.ids()), 'mất mạng, tải lại trang vẫn còn bản vừa sửa'); srv.down = false;
  await pc.sync(); await ph.sync(); assert.ok(/ema60/.test(ph.ids()));
  ok('mất mạng: sửa sau thắng, phần chưa gửi còn nguyên và được gửi khi có mạng');

  // Máy cũ mở lại sau nhiều ngày, không sửa gì: theo bản mới. Trang để mở lâu mà sửa phần khác: không kéo lùi phần kia.
  const old = copy(ph.ls); ph.edit((c) => { c.studies = [mk('boll')]; }); await ph.sync();
  ph.ls = old; await ph.open(); assert.strictEqual(ph.ids(), S.normalizeList([mk('boll')])[0].id + (mk('boll').params.len || '')); await pc.sync();
  pc.use(); LS[S.templates.KEY] = JSON.stringify(S.templates.save([], 'Lướt sóng', [mk('rsi')], 5).list); clock += 50; pc.cp.touch();
  ph.edit((c) => { c.studies.push(mk('obv')); }); await ph.sync(); await pc.sync(); await ph.sync();
  assert.ok(/obv/.test(pc.ids()) && /obv/.test(ph.ids())); assert.strictEqual(JSON.parse(ph.ls[S.templates.KEY])[0].name, 'Lướt sóng');
  ok('máy cũ mở lại không ghi đè; hai máy sửa hai phần khác nhau thì giữ cả hai; mẫu chỉ báo theo tài khoản');

  // Máy khác ghi chen giữa lúc đọc và lúc ghi.
  ph.edit((c) => { c.scale = 'percentage'; });
  srv.before = () => { const r = srv.rows[U1]; r.data.parts.look = L.clean({ tz: 'UTC' }); r.data.at.look = clock; r.updated_at = 't' + (++srv.clock); };
  await ph.sync(); assert.strictEqual(srv.rows[U1].data.parts.c0.scale, 'percentage'); assert.strictEqual(JSON.parse(ph.ls[L.DEFAULT_KEY]).tz, 'UTC');
  ok('ghi chen: tải lại, gộp, ghi lại');

  // Khôi phục bản cũ của điện thoại, rồi đổi lại.
  await pc.sync(); ph.use(); clock += 100; assert.ok(ph.cp.restore()); assert.strictEqual(ph.ids(), 'sma10'); assert.strictEqual(ph.cells[0].chartType, 'area');
  await ph.sync(); await pc.sync(); assert.strictEqual(pc.ids(), 'sma10');
  ph.use(); clock += 100; assert.ok(ph.cp.restore()); assert.ok(/obv/.test(ph.ids())); await ph.sync();
  ok('dùng lại chỉ báo cũ của máy này, đổi lại được');

  // Điện thoại mở trước: chờ, không ghi, kể cả khi sửa; máy tính mở sau làm gốc.
  reset(); ph = await new Machine(false, PHONE()).open(); ph.edit((c) => { c.studies.push(mk('cci')); }); await ph.sync();
  assert.strictEqual(srv.writes, 0); assert.strictEqual(ph.ids().split(' ').length, 2);
  await new Machine(true).open(); assert.strictEqual(srv.writes, 0, 'máy tính chưa chỉnh gì không làm gốc');
  pc = await new Machine(true, PC()).open(); assert.strictEqual(srv.writes, 1);
  await ph.sync(); assert.strictEqual(ph.ids(), 'ema34 rsi9 macd-'); assert.strictEqual(srv.writes, 1); assert.ok(/cci/.test(ph.ls[ph.cp.BAK]));
  ok('điện thoại mở trước: không ghi gì, đợi máy tính rồi theo máy tính');

  // Hai máy tính cùng đưa lên lần đầu: máy sau theo máy trước.
  reset(); srv.before = () => { const p = copy(PC()); srv.rows[U1] = { data: jsonb({ v: 1, parts: { c0: p[0], tpl: [], look: null }, at: { c0: 1 } }), updated_at: 't' + (++srv.clock) }; };
  const pc2 = await new Machine(true, [Object.assign(PC()[0], { studies: [mk('cci')] })]).open();
  assert.strictEqual(pc2.ids(), 'ema34 rsi9 macd-'); assert.ok(pc2.cp.backup());
  ok('hai máy tính đưa lên cùng lúc: theo bản tới trước, cất bản kia');

  // Ô máy này nhiều hơn / ít hơn máy chủ.
  reset(); await new Machine(true, PC().concat([Object.assign(PC()[0], { studies: [mk('trix')] })])).open();
  ph = await new Machine(false, PHONE()).open(); ph.use(); assert.strictEqual(ph.cells.length, 1); assert.strictEqual(ph.cp.cell(1).studies[0].id, 'trix'); assert.strictEqual(ph.cp.cell(2), null);
  ph.edit((c) => { c.scale = 'normal'; }); await ph.sync(); assert.strictEqual(srv.rows[U1].data.parts.c1.studies[0].id, 'trix');
  ok('máy ít ô không xóa chỉ báo của ô khác; ô mới mở lấy đúng chỉ báo đã có');

  // Đang mở hộp thoại: không đổi đồ thị giữa chừng.
  ph.dialog = true; const st = JSON.stringify(ph.cells); srv.rows[U1].data.parts.c0.scale = 'logarithm'; srv.rows[U1].updated_at = 't' + (++srv.clock);
  await ph.sync(); assert.strictEqual(JSON.stringify(ph.cells), st); ph.dialog = false; await ph.sync(); assert.strictEqual(ph.cells[0].scale, 'logarithm');
  ok('đang mở hộp cài đặt thì đợi đóng');

  // Đổi tài khoản trên cùng trình duyệt.
  reset(); pc = await new Machine(true, PC()).open(U1);
  srv.down = true; pc.edit((c) => { c.studies[1].params.len = 77; }); await pc.sync(); srv.down = false;
  await pc.open(U2); assert.strictEqual(pc.ids(), new Machine().ids.call({ cells: [{ studies: copy(DEFS) }] })); assert.strictEqual(srv.rows[U2], undefined, 'không đẩy bản của người trước lên');
  assert.strictEqual(pc.cells[0].look, null); assert.strictEqual(pc.cells[0].symbol, 'HPG'); assert.strictEqual(pc.cp.backup(), null);
  pc.edit((c) => { c.studies = [mk('obv')]; }); await pc.sync(); assert.strictEqual(srv.rows[U2].data.parts.c0.studies[0].id, 'obv');
  await pc.open(U1); assert.strictEqual(pc.ids(), 'ema34 rsi77 macd-', 'phần chưa gửi của người trước còn nguyên'); assert.ok(JSON.stringify(srv.rows[U1].data).indexOf('77') > 0);
  await pc.open(U2); assert.strictEqual(pc.ids(), 'obv');
  ok('đổi tài khoản: không lẫn bản của nhau, quay lại vẫn còn');
  // Lần đầu có đồng bộ mà trình duyệt vừa được tài khoản khác dùng (biết qua sổ hình vẽ).
  reset(); pc = new Machine(true, PC()); pc.ls['vst.drawings.sync.v1'] = JSON.stringify({ user: U2 }); await pc.open(U1); assert.strictEqual(srv.rows[U1], undefined);
  ok('bản do tài khoản khác để lại không làm gốc cho tài khoản này');

  // Không đăng nhập (trang xem thử) và bảng chưa có trên máy chủ.
  reset(); ph = await new Machine(true, PC()).open('x'); ph.edit((c) => { c.studies.pop(); }); assert.strictEqual(srv.writes, 0); assert.ok(!('vst.chart.prefs.sync.v1' in ph.ls));
  srv.down = true; ph = await new Machine(true, PC()).open(); assert.strictEqual(ph.ids(), 'ema34 rsi9 macd-'); srv.down = false;
  ok('không đăng nhập hoặc máy chủ lỗi: đồ thị chạy như cũ, không đụng gì');

  // Hai thẻ cùng trình duyệt: thẻ cũ lưu đổi mã không kéo lùi bản mới.
  reset(); pc = await new Machine(true, PC()).open(); const tab = new Machine(true); tab.ls = pc.ls; await tab.open();
  pc.edit((c) => { c.studies[0].params.len = 99; }); await pc.sync(); const w2 = srv.writes;
  tab.edit((c) => { c.symbol = 'MWG'; }); await tab.sync(); assert.strictEqual(srv.writes, w2); assert.ok(/ema99/.test(tab.ids())); assert.ok(JSON.stringify(srv.rows).indexOf('99') > 0);
  ok('hai thẻ cùng máy: thẻ cũ không ghi đè bản mới');
  console.log(n + ' nhóm kiểm thử đạt.');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
