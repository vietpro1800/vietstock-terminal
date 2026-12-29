// Công cụ cua_toi: danh mục theo dõi, ghi chú mã, cảnh báo giá, chiến lược và bộ lọc chủ web đã lưu. Chỉ đọc.
// Nguồn: bảng user_prefs (js/my-sync.js chép từ từng máy của tài khoản quản trị, mục 21 schema.sql) và bảng quant_strategies (chiến lược Quant Việt Nam).
// Tính toán dùng nguyên js/watch-report.js, js/my-strategies.js, js/quant-mix.js. Không đọc Nhật ký lệnh. Nạp sau quant.js, buy.js. Kiểm thử: node tests/mcp-own.test.js
(function (root) {
  'use strict';
  const VST = root.VST, M = VST.mcp, K = M.kit, bad = K.bad, rnd = K.rnd, str = K.str, Q = VST.quant, R = K.stratRun;
  const vn = function (t) { const x = new Date((typeof t === 'number' ? t : Date.parse(t)) + 7 * 3600000).toISOString(); return x.slice(0, 10) + ' ' + x.slice(11, 16); };
  const arr = function (x) { return Array.isArray(x) ? x : []; }, clip = function (s, n) { return String(s == null ? '' : s).slice(0, n); };
  const NONE = 'chưa có bản chép nào: chủ web cần mở web bằng tài khoản quản trị trên máy đang dùng một lần (web tự chép lên sau vài giây)';
  const PART = { theo_doi: 'danh mục theo dõi', ghi_chu: 'ghi chú', canh_bao: 'cảnh báo', thong_bao: 'thông báo', chien_luoc: 'chiến lược', bo_loc: 'bộ lọc', xep_hang: 'thiết lập Xếp hạng cơ bản' };

  // Các bản của một phần, máy vừa đổi gần nhất đứng đầu. → [{ may, luc, body }]
  function copies(part) {
    return K.memo('prefs ' + part, 20000, async function () {
      const u = await K.owner(); if (!/^[0-9a-f-]{36}$|^[a-z]$/.test(u)) throw bad('Tài khoản không hợp lệ.');
      return (await M.host.rest('user_prefs?select=label,body,updated_at&user_id=eq.' + u + '&key=eq.' + part + '&order=updated_at.desc&limit=6').catch(function (e) { if (/404/.test(String(e && e.message))) return []; throw e; })).map(function (r) { return { may: r.label || 'Máy tính', luc: vn(r.updated_at), body: r.body }; });
    });
  }
  async function newest(part, miss) { const l = await copies(part); if (!l.length) { miss.push(PART[part] + ': ' + NONE); return null; } return l[0]; }
  // Danh sách ở máy khác khác bản mới nhất thì nêu ra, không tự gộp (mã đã xóa ở máy này có thể còn ở máy kia).
  function others(l, get) { const a = JSON.stringify(get(l[0].body)); return l.slice(1).filter(function (x) { return JSON.stringify(get(x.body)) !== a; }).map(function (x) { return { may: x.may, doi_lan_cuoi: x.luc, danh_sach: get(x.body) }; }); }
  const stocks = function (l) { return arr(l).filter(function (s, i) { return typeof s === 'string' && VST.universe.info[s] && l.indexOf(s) === i; }); };

  async function watch(a, now, miss) {
    const l = await copies('theo_doi'); if (!l.length) { miss.push(PART.theo_doi + ': ' + NONE); return {}; }
    const w = l[0].body, get = function (k) { return function (b) { return arr(b[k]); }; }, names = { vn: 'viet_nam', my: 'my', fx: 'forex_vang', coin: 'coin', cw: 'chung_quyen' }, out = { may: l[0].may, doi_lan_cuoi: l[0].luc };
    const day = function (s) { const t = w.tu && +w.tu[s]; return t > 0 ? vn(t).slice(0, 10) : null; };
    if (!w.vn) miss.push('Danh mục Việt Nam: chủ web chưa sửa lần nào nên web đang dùng danh sách mặc định, đã trả danh sách đó');
    const list = w.vn || VST.config.boardSymbols; out.viet_nam = list.map(function (s) { return { ma: s, theo_doi_tu: day(s) }; });
    Object.keys(names).forEach(function (k) { if (k !== 'vn' && w[k]) out[names[k]] = w[k]; else if (k !== 'vn') miss.push(names[k] + ': chưa có danh sách theo dõi trên máy này'); });
    const o = others(l, get('vn')); if (o.length) out.may_khac = o; return out;
  }
  async function report(a, now, miss) {
    const src = await newest('theo_doi', miss), notes = await copies('ghi_chu'), w = src ? src.body : {}, all = stocks(a.ma ? K.symbols(a.ma) : w.vn || VST.config.boardSymbols), want = all.slice(0, 30); if (!want.length) throw bad('Danh mục theo dõi chưa có cổ phiếu Việt Nam nào.');
    if (all.length > 30) miss.push('Chỉ tính 30 mã đầu, còn ' + all.slice(30).join(', '));
    const got = await K.many(['VNINDEX'].concat(want), 1.6, now, miss), items = want.filter(function (s) { return got[s] && got[s].length; }), info = VST.universe.info, tu = w.tu || {}, note = notes.length ? notes[0].body : {};
    const r = VST.watchReport.build({ items: items.map(function (s) { const n = note[s]; return { symbol: s, exchange: info[s].exchange, industry: info[s].sector, bars: got[s], hold: null, since: VST.watchStore.sinceRef(+tu[s], got[s]), note: n ? n.text || (typeof n === 'string' ? n : '') : '' }; }), index: got.VNINDEX, missing: want.filter(function (s) { return items.indexOf(s) < 0; }), created: Math.floor(now / 1000) });
    if (!r) throw bad('Các mã trong danh mục chưa đủ 60 phiên giao dịch.'); const p = K.pct, d = K.dong; r.missing.forEach(function (s) { miss.push(s + ': không đủ giá'); });
    return { phien: K.dayOf(got.VNINDEX ? got.VNINDEX[got.VNINDEX.length - 1].time : got[items[0]][got[items[0]].length - 1].time), nhan_xet: r.text,
      ma: r.rows.map(function (x) { return { ma: x.symbol, nganh: x.industry, gia_dong: d(x.close), phien_pct: p(x.d1), tuan_pct: p(x.w1), thang_pct: p(x.m1), ba_thang_pct: p(x.m3), xu_huong: STATE[x.state] || x.state, rsi: rnd(x.rsi, 0), ho_tro_dong: d(x.sup), khang_cu_dong: d(x.res), diem_ky_thuat: rnd(x.score, 0), dang_chu_y: x.tags.map(function (t) { return t[1]; }), tu_luc_theo_doi: x.since ? { tu_ngay: x.since.label, pct: p(x.since.g) } : undefined, ghi_chu: x.note || undefined }; }) };
  }
  const STATE = { up: 'tăng', pullback: 'điều chỉnh', recover: 'hồi phục', side: 'đi ngang', rebound: 'hồi kỹ thuật', down: 'giảm' };
  async function notes(a, now, miss) {
    const x = await newest('ghi_chu', miss); if (!x) return {}; const only = a.ma ? K.symbols(a.ma) : null, o = x.body;
    const l = Object.keys(o).filter(function (s) { return !only || only.indexOf(s) >= 0; }).map(function (s) { const n = o[s]; return { ma: s, ghi_chu: clip(n && n.text != null ? n.text : n, 500), luc: n && n.at ? vn(+n.at) : null }; }); return { may: x.may, doi_lan_cuoi: x.luc, so_ghi_chu: l.length, ghi_chu: l };
  }
  async function alerts(a, now, miss) {
    const x = await newest('canh_bao', miss); if (!x) return {}; const P = VST.priceAlerts, S = VST.studyAlerts, b = x.body, out = { may: x.may, doi_lan_cuoi: x.luc }, unit = { vn: 'nghìn đồng', cw: 'đồng', my: 'USD', fx: 'tỷ giá', coin: 'USD' }, name = { vn: 'viet_nam', cw: 'chung_quyen', my: 'my', fx: 'forex_vang', coin: 'coin' };
    const state = function (y, ex) { return y.firedAt ? 'đã báo ' + vn(+y.firedAt) : ex ? 'hết hạn' : 'đang chờ'; };
    Object.keys(name).forEach(function (k) { const l = P.normalize(b[k]); if (l.length) out[name[k]] = { don_vi_gia: unit[k], danh_sach: l.map(function (y) { return { canh_bao: P.describe(y), trang_thai: state(y, P.expired(y, now)), gia_luc_bao: y.firedPrice || undefined, dat_luc: y.created ? vn(+y.created) : undefined, ghi_chu: y.note || undefined }; }) }; });
    const c = S.normalize(b.chi_bao); if (c.length) out.theo_chi_bao = c.map(function (y) { const t = VST.config.timeframes[y.tf]; return { canh_bao: S.describe(y, t && t.label), trang_thai: state(y, S.expired(y, now)) }; });
    if (Object.keys(out).length === 2) miss.push('Chưa đặt cảnh báo nào trên máy này'); return out;
  }
  async function log(a, now, miss) { const x = await newest('thong_bao', miss); return x ? { may: x.may, doi_lan_cuoi: x.luc, thong_bao: arr(x.body).slice(0, K.count(a.so_dong, 30, 100)).map(function (y) { return { luc: vn(+y.t), noi_dung: clip(y.text, 300), ma: y.sym }; }) } : {}; }

  // ---------- Chiến lược đã lưu ----------
  const MK = { vn: 'Việt Nam', my: 'Mỹ', fx: 'Forex và vàng', coin: 'Coin' };
  async function strategies(miss) {
    const u = await K.owner(), db = await M.host.rest('quant_strategies?select=id,name,config,created_at&user_id=eq.' + u + '&order=created_at.desc&limit=60'), l = await copies('chien_luoc'), b = l.length ? l[0].body : {}, told = b.bao || {}, out = [];
    if (!l.length) miss.push('Chiến lược Mỹ, Forex, Coin và nút Báo: ' + NONE);
    const add = function (mk, x, at) { if (x && x.config && x.name) out.push({ id: x.id, ten: clip(x.name, 60), mk: mk, config: x.config, at: at, bao: told[x.id] || null }); };
    db.forEach(function (x) { add('vn', x, x.created_at); }); if (!db.length) arr(b.vn).forEach(function (x) { add('vn', x, +x.at || null); });
    ['my', 'fx', 'coin'].forEach(function (k) { arr(b[k]).forEach(function (x) { add(k, x, +x.at || null); }); }); return out;
  }
  const said = function (c) { try { return Q.describe(Q.normalizeConfig(c)); } catch (e) { return 'cấu hình không còn hợp lệ: ' + e.message; } };
  async function saved(a, now, miss) {
    const l = await strategies(miss); return { so_chien_luoc: l.length, chien_luoc: l.map(function (x) { return { ten: x.ten, thi_truong: MK[x.mk], luat: said(x.config), cong_thuc: x.config.mode === 'formula' ? x.config.code : undefined, bao_moi_ngay: !!(x.bao && x.bao.day), bao_trong_phien: !!(x.bao && x.bao.live), luu_luc: x.at ? vn(x.at) : null }; }) };
  }
  function find(l, name) {
    const t = K.fold(name), x = l.find(function (y) { return K.fold(y.ten) === t; }) || l.find(function (y) { return K.fold(y.ten).indexOf(t) >= 0; }); if (!x) throw bad('Không có chiến lược đã lưu tên "' + clip(name, 40) + '". Đang có: ' + (l.map(function (y) { return y.ten; }).join('; ') || 'chưa có cái nào') + '.'); return x;
  }
  // Rổ chạy: mã riêng, hoặc rổ của chiến lược; rổ cả sàn quá lớn cho một lượt nên thay bằng VN30 và nói rõ.
  function basketOf(x, a, miss) {
    if (a.ma) return a.ma; const c = x.config; if (c.universe === 'symbol' && c.symbol) return c.symbol; if (x.mk !== 'vn') return { my: 'mag7', fx: 'majors', coin: 'top10' }[x.mk];
    if (c.universe !== 'vn30') miss.push(x.ten + ': trên web chạy cả ' + { hose: 'sàn HOSE', hnx: 'sàn HNX', upcom: 'sàn UPCoM', all: 'thị trường' }[c.universe] + ', ở đây chạy trên VN30 (mỗi lượt tối đa 30 mã; truyền ma để chọn rổ khác)'); return 'VN30';
  }
  const noScore = function (x, miss) { if (x.config.byScore) miss.push(x.ten + ': phần "chỉ mua mã từ 80 điểm" cần điểm từng phiên của cả thị trường nên không áp dụng ở đây; xem trên trang Quant'); };
  async function runOne(a, now, miss) {
    const l = await strategies(miss); if (!a.ten) throw bad('Cần ten = tên một chiến lược đã lưu. Đang có: ' + l.map(function (y) { return y.ten; }).join('; ') + '.');
    const x = find(l, a.ten); noScore(x, miss); return Object.assign({ ten: x.ten }, await R.run(Object.assign({}, a, { ma: basketOf(x, a, miss), so_nam: a.so_nam || x.config.period }), now, miss, x.config));
  }
  async function mix(a, now, miss) {
    const l = await strategies(miss), pick = a.ten ? String(a.ten).split(/[;,]/).filter(function (x) { return x.trim(); }).map(function (n) { return find(l, n); }) : l.filter(function (x) { return x.mk === 'vn'; }).slice(0, VST.quantMix.MAX);
    if (pick.length < 2) throw bad('Chạy chung cần từ hai chiến lược đã lưu trở lên.'); pick.forEach(function (x) { noScore(x, miss); }); return R.together(pick.map(function (x) { return { ten: x.ten, a: { ma: basketOf(x, a, miss) }, def: x.config }; }), a, now, miss);
  }
  // Tín hiệu hôm nay của mọi chiến lược Việt Nam đã lưu, như khối "Chiến lược đã lưu" ở tab Hôm nay nhưng trên rổ nhỏ hơn.
  async function signals(a, now, miss) {
    const l = (await strategies(miss)).filter(function (x) { return x.mk === 'vn' && (!a.ten || K.fold(x.ten).indexOf(K.fold(a.ten)) >= 0); }); if (!l.length) throw bad('Chưa có chiến lược Việt Nam nào được lưu.');
    const w = await copies('theo_doi'), base = a.ma ? K.codes(a.ma, 1, 60) : K.basket('VN30').symbols.concat(stocks(w.length ? w[0].body.vn : [])), one = l.map(function (x) { return x.config.universe === 'symbol' ? x.config.symbol : null; }).filter(function (s) { return s && VST.universe.info[s]; });
    const syms = stocks(one.concat(base).filter(function (s, i, z) { return z.indexOf(s) === i; })).slice(0, 60), long = l.reduce(function (n, x) { try { return Math.max(n, Q.signalFn(Q.defOf(Q.normalizeConfig(x.config))).lookback); } catch (e) { return n; } }, 200), got = await K.many(['VNINDEX'].concat(syms), Math.min(5, (long * 1.6 + 60) / 365), now, miss);
    const bars = {}; syms.forEach(function (s) { if (got[s] && got[s].length > 30) bars[s] = got[s]; }); l.filter(function (x) { return x.config.byScore; }).forEach(function (x) { noScore(x, miss); });
    const r = VST.myStrategies.evaluate(l.map(function (x, i) { return { id: i, name: x.ten, config: Object.assign({}, x.config, { byScore: 0 }) }; }), { data: { symbols: Object.keys(bars), bars: bars }, index: got.VNINDEX, holds: {}, pn: null }), S = function (z) { return z.map(function (y) { return y.s; }); };
    return { phien: got.VNINDEX ? K.dayOf(got.VNINDEX[got.VNINDEX.length - 1].time) : null, da_quet: Object.keys(bars).length + ' mã: ' + (a.ma ? 'theo yêu cầu' : 'VN30 và danh mục theo dõi'), chien_luoc: r.map(function (o) { return { ten: o.name, moi_bao_mua: S(o.fresh), van_bao_mua: S(o.still), chua_mua_vi_thi_truong: o.blocked ? 'VN-Index đang dưới đường trung bình của bộ lọc' : undefined, loi: o.error || undefined }; }), ghi_chu: 'web quét cả rổ mã thanh khoản, ở đây chỉ quét các mã trên; không xét mã đang nắm' };
  }
  // ---------- Bộ lọc đã lưu ----------
  async function filters(a, now, miss) {
    const x = await newest('bo_loc', miss); if (!x) return {}; const b = x.body, S = VST.scan, P = VST.prScreen, vnl = S.saved.clean(b.vn), show = function (l) { return l.map(function (y) { return { ten: y.name, dieu_kien: K.readable(y.filters), cong_thuc: y.code }; }); };
    if (a.ten) {
      const f = vnl.find(function (y) { return K.fold(y.name) === K.fold(a.ten); }) || vnl.find(function (y) { return K.fold(y.name).indexOf(K.fold(a.ten)) >= 0; }); if (!f) throw bad('Không có bộ lọc Lọc mã tên "' + clip(a.ten, 40) + '". Đang có: ' + (vnl.map(function (y) { return y.name; }).join('; ') || 'chưa có') + '.');
      if (f.code) miss.push('Dòng công thức của bộ lọc này không chạy trên cả thị trường ở đây; dùng chay_chien_luoc viec=loc_cong_thuc trên một rổ'); if (!Object.keys(f.filters).length) return { ten: f.name, cong_thuc: f.code };
      const s = await K.scanSession(a.ngay), t = await K.scanTable(s), hit = S.run(t.rows, f.filters, 0).sort(function (p, q) { return (q.m.value20 || 0) - (p.m.value20 || 0); }); return { ten: f.name, phien: s.day, dieu_kien: K.readable(f.filters), cong_thuc: f.code, so_ma_dat: hit.length, xep_theo: 'GTGD trung bình 20 phiên', ma: hit.slice(0, K.count(a.so_dong, 30, 100)).map(function (r) { return { ma: r.symbol, nganh: r.sector, gia_dong: rnd(r.m.price * 1000, 0), thay_doi_pct: rnd(r.m.chg1), diem_manh_ma_em: r.m.edge }; }) };
    }
    const label = function (id) { const z = VST.patterns.LIST.find(function (y) { return y.id === id; }); return z ? z.name || z.label : id; };
    return { may: x.may, doi_lan_cuoi: x.luc, loc_ma: show(vnl), loc_ma_my: show(S.saved.clean(b.my)), loc_cap_forex: show(S.saved.clean(b.fx)), loc_coin_dang_bat: b.coin ? { dieu_kien: (function (f) { return Object.keys(f).map(function (id) { return VST.cryptoScan.describe(id, f[id]); }); })(VST.cryptoScan.clean(b.coin.filters || {})), cong_thuc: b.coin.code || undefined } : undefined, coin_dang_bao: b.coin_bao ? b.coin_bao.code : undefined,
      mau_hinh: VST.patterns.saved.clean(b.mau_hinh).map(function (y) { return { ten: y.name, mau: y.set.ids.map(label), so_phien: y.set.within }; }), xep_hang_co_ban: P.saved.clean(b.xep_hang).map(function (y) { return { ten: y.name, dieu_kien: P.describe(y.f) }; }), ghi_chu: 'truyền ten để chạy một bộ lọc của trang Lọc mã trên phiên mới nhất' };
  }

  const MUC = { theo_doi: ['Danh mục theo dõi mọi thị trường', watch], bao_cao_theo_doi: ['Báo cáo từng mã trong danh mục theo dõi', report], ghi_chu: ['Ghi chú riêng cho từng mã', notes], canh_bao: ['Cảnh báo giá và cảnh báo theo chỉ báo', alerts], thong_bao: ['Các thông báo web vừa hiện', log],
    chien_luoc: ['Chiến lược Quant đã lưu', saved], tin_hieu_chien_luoc: ['Chiến lược đã lưu đang báo mua mã nào', signals], chay_chien_luoc: ['Chạy thử một chiến lược đã lưu (cần ten)', runOne], chay_chung: ['Chạy chung các chiến lược đã lưu', mix], bo_loc: ['Bộ lọc đã lưu; có ten thì chạy bộ lọc đó', filters] };
  async function mine(a, now) {
    const k = K.oneOf(a.muc, Object.keys(MUC), 'theo_doi', 'muc'), miss = [], r = await MUC[k][1](a, now, miss);
    return Object.assign({ muc: MUC[k][0] }, r, { thieu: miss, luu_y: ['Bản chép từ trình duyệt của chủ web lúc mở web gần nhất, mỗi máy một bản; ở đây dùng máy vừa sửa gần nhất.', 'Chỉ đọc: muốn thêm mã, sửa cảnh báo thì chủ web làm trên web.'], nguon: 'Thiết lập chủ web lưu trên web ThảoChi Stock; giá VNDirect' });
  }
  // Thiết lập chỉnh tay của trang Xếp hạng cơ bản, đúng dạng js/snowflake-build.js settings() đọc. → null khi chưa có bản chép.
  async function tuned() { try { const l = await copies('xep_hang'); return l.length ? { luc: l[0].luc, v: l[0].body } : null; } catch (e) { return null; } }
  Object.assign(K, { ownCopies: copies, rankTuned: tuned });
  M.add([{ name: 'cua_toi', title: 'Phần riêng của chủ web', run: mine,
    description: 'Phần chủ web tự lưu trên web: danh mục theo dõi, ghi chú mã, cảnh báo giá, chiến lược Quant, bộ lọc. Chỉ đọc. muc: ' + Object.keys(MUC).map(function (k) { return k + ' = ' + MUC[k][0]; }).join('; ') + '.',
    inputSchema: K.obj({ muc: { type: 'string', enum: Object.keys(MUC), description: 'Phần cần xem (mặc định theo_doi)' }, ten: str('Tên chiến lược hoặc bộ lọc đã lưu; chay_chung nhận nhiều tên cách nhau dấu phẩy'), ma: str('Chỉ xem các mã này, hoặc rổ để chạy chiến lược'), so_nam: { type: 'number', description: 'Số năm chạy thử' }, so_dong: { type: 'integer', minimum: 1, maximum: 100, description: 'Số dòng trả về' }, ngay: str('bo_loc: phiên cần lọc, dạng 2026-12-29') }) }]);
})(typeof window !== 'undefined' ? window : globalThis);
