// Tự dựng bông tuyết bản FiinPro cho admin (VST.snowflakeBuild) từ bộ file FiinPro đã lưu trong bucket riêng tư `powerrank`,
// để tab Cơ bản (Đồ thị kỹ thuật) và thẻ Tổng quan mã của admin có bản đầy đủ mà không phải mở trang Xếp hạng cơ bản.
//
// Hàm thuần (chạy được trong Node, kiểm thử tests/snowflake-build.test.js):
//   parseSheets(sheets)            sheets = [{ file, rows }] (mỗi trang tính một mục) → { data: { corp|bank: { companies, files } }, errors }
//                                  — đọc như trang Xếp hạng cơ bản: file chính theo loại tự nhận, file bổ sung ghép vào loại có
//                                  nhiều mã trùng hơn.
//   scoreAll(data, prices, opts)   chấm VST.powerrank.score từng loại (thiết lập như trang Xếp hạng cơ bản) → gắn data[k].result.
//   collect(data, opts)            async: giá trị hợp lý từng mã (VST.valuation) + VST.snowflake.buildFiin → { mã: số liệu }.
//   isFresh(snow, manifest)        snowflake.json đã lưu có tính từ bộ file hiện tại chưa.
//   settings()                     điểm vĩ mô, hệ số, giả định định giá, giả định DCF nhập tay mà trang Xếp hạng cơ bản đang lưu.
// Trình duyệt:
//   ensure({ store, onStatus })    → Promise<gói snowflake.json | null>: đọc manifest + snowflake.json; thiếu hoặc cũ hơn bộ file
//                                  thì tải file, đọc (SheetJS), lấy giá, tính, lưu snowflake.json rồi trả bản mới. Một lượt dựng
//                                  dùng chung mọi trang trong khung (sharedMap qua VST.SnowflakeSource). Mạng chỉ qua data.js.
(function () {
  const VST = (window.VST = window.VST || {});
  const KINDS = ['corp', 'bank'];
  const PREF_KEY = 'vst.powerrank.v2';
  const DCF_KEY = 'vst.powerrank.dcf.v1';
  const PRICE_KEY = 'vst.powerrank.prices.v1';
  // Thư mục và phiên bản (?v=) của chính file này, để nạp thêm powerrank.js / valuation.js đúng bản.
  const SELF = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';

  function num(v, def, lo, hi) {
    const n = Number(v);
    if (v === '' || v == null || !isFinite(n)) return def;
    return Math.min(hi, Math.max(lo, n));
  }
  function readJson(storage, key) {
    try { return JSON.parse(storage.getItem(key)); } catch (e) { return null; }
  }

  // ---------- Hàm thuần ----------

  function parseSheets(sheets) {
    const pr = VST.powerrank;
    const lists = { corp: [], bank: [] };
    const names = { corp: [], bank: [] };
    const supps = [];
    const errors = [];
    (sheets || []).forEach(function (s) {
      try {
        const p = pr.parseTable(s.rows);
        if (!lists[p.kind]) return; // công ty chứng khoán: không chấm điểm, không có bông tuyết
        if (p.supplement) supps.push({ rows: s.rows, p: p, file: s.file });
        else {
          lists[p.kind].push(p.companies);
          if (names[p.kind].indexOf(s.file) < 0) names[p.kind].push(s.file);
        }
      } catch (err) {
        errors.push(s.file + ': ' + (err && err.message ? err.message : 'không đọc được'));
      }
    });
    const sets = {};
    KINDS.forEach(function (k) {
      const set = {};
      lists[k].forEach((l) => l.forEach((c) => { set[c.symbol] = 1; }));
      sets[k] = set;
    });
    const extra = { corp: [], bank: [] };
    supps.forEach(function (x) {
      const hit = (k) => x.p.companies.filter((c) => sets[k][c.symbol]).length;
      const k = hit('bank') > hit('corp') ? 'bank' : 'corp';
      if (!lists[k].length) { errors.push(x.file + ': là file bổ sung, thiếu file chính.'); return; }
      const p = k === x.p.kind ? x.p : pr.parseTable(x.rows, { kind: k });
      extra[k].push(p.companies);
      if (names[k].indexOf(x.file) < 0) names[k].push(x.file);
    });
    const data = {};
    KINDS.forEach(function (k) {
      if (!lists[k].length) return;
      data[k] = { companies: pr.mergeCompanies(lists[k].concat(extra[k])), files: names[k], result: null };
    });
    return { data: data, errors: errors };
  }

  // opts: { macro, ivFactor: { corp, bank } } (thiếu thì lấy VST.config.powerrank).
  function scoreAll(data, prices, opts) {
    const pr = VST.powerrank;
    const cfg = VST.config.powerrank;
    opts = opts || {};
    const KCFG = {
      corp: { ivFactor: cfg.ivFactor, weights: cfg.weights, excludeSectors: cfg.excludeSectors },
      bank: { ivFactor: cfg.bank.ivFactor, weights: cfg.bank.weights, listedExchanges: cfg.bank.listedExchanges },
    };
    KINDS.forEach(function (k) {
      const d = data[k];
      if (!d) return;
      try {
        d.result = pr.score(d.companies, Object.assign({}, KCFG[k], {
          kind: k, prices: prices || {},
          macro: opts.macro != null ? opts.macro : cfg.macro,
          ivFactor: opts.ivFactor && opts.ivFactor[k] != null ? opts.ivFactor[k] : KCFG[k].ivFactor,
        }));
      } catch (err) {
        d.result = null;
      }
    });
    return data;
  }

  // opts: { valuation (giả định rf, mrp, g ghi đè), overrides ({ mã → giả định DCF nhập tay }), yieldEvery, cancelled() }.
  async function collect(data, opts) {
    opts = opts || {};
    const SF = VST.snowflake;
    const valCfg = Object.assign({}, VST.config.powerrank.valuation, opts.valuation || {});
    const overrides = opts.overrides || {};
    const every = opts.yieldEvery || 40;
    const all = {};
    for (const kind of KINDS) {
      const d = data[kind];
      if (!d || !d.result) continue;
      const map = {};
      d.companies.forEach((c) => { map[c.symbol] = c; });
      const items = [];
      for (let i = 0; i < d.result.rows.length; i++) {
        const row = d.result.rows[i];
        const company = map[row.symbol];
        let fair = null;
        if (company && VST.valuation) {
          try {
            const v = VST.valuation.analyze({ row: row, company: company, companies: d.companies, result: d.result, kind: kind,
              overrides: overrides[row.symbol] }, valCfg);
            fair = v && v.fair != null ? v.fair : null;
          } catch (e) { fair = null; }
        }
        items.push({ row: row, company: company, fair: fair });
        if (i % every === every - 1) {
          await new Promise((r) => setTimeout(r, 0)); // nhường trình duyệt, không đứng trang
          if (opts.cancelled && opts.cancelled()) return null;
        }
      }
      Object.assign(all, SF.buildFiin(items, d.result, kind));
    }
    return all;
  }

  // Bản đã lưu dùng được khi tính từ bộ file hiện tại (manifestAt) — bản cũ không ghi manifestAt thì so thời điểm lưu.
  function isFresh(snow, manifest) {
    if (!snow || !snow.items) return false;
    if (!manifest) return true;
    if (!snow.vh) return false; // bản lưu trước khi có lịch sử mỗi cổ phiếu (thẻ Dải định giá): dựng lại một lần
    const at = Number(snow.manifestAt) || Number(snow.savedAt) || 0;
    return at >= (Number(manifest.savedAt) || 0);
  }

  function settings(storage) {
    const cfg = VST.config.powerrank;
    storage = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const p = (storage && readJson(storage, PREF_KEY)) || {};
    const iv = p.ivFactor || {}, va = p.valuation || {};
    return {
      macro: num(p.macro, cfg.macro, 0, 10),
      ivFactor: { corp: num(iv.corp, cfg.ivFactor, 1, 200), bank: num(iv.bank, cfg.bank.ivFactor, 1, 200) },
      valuation: {
        rf: num(va.rf, cfg.valuation.rf, 0, 0.3),
        mrp: num(va.mrp, cfg.valuation.mrp, 0, 0.3),
        g: num(va.g, cfg.valuation.g, 0, 0.2),
      },
      overrides: (storage && readJson(storage, DCF_KEY)) || {},
    };
  }

  // ---------- Trình duyệt ----------

  const loading = {};
  function loadScript(src, ok) {
    if (ok()) return Promise.resolve();
    if (loading[src]) return loading[src];
    loading[src] = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { ok() ? resolve() : reject(new Error('Thư viện nạp không đúng.')); };
      s.onerror = function () {
        delete loading[src];
        s.remove();
        reject(new Error('Không tải được thư viện cần để đọc file FiinPro. Kiểm tra kết nối mạng rồi thử lại.'));
      };
      document.head.appendChild(s);
    });
    return loading[src];
  }
  function sibling(name) {
    const m = /^(.*\/)snowflake-build\.js(\?[^#]*)?/.exec(SELF);
    return m ? m[1] + name + (m[2] || '') : 'js/' + name;
  }
  async function loadLibs() {
    await loadScript(sibling('powerrank.js'), () => !!(VST.powerrank && VST.powerrank.parseTable));
    await loadScript(sibling('asset-quality.js'), () => !!VST.assetQuality);
    await loadScript(sibling('valuation.js'), () => !!(VST.valuation && VST.valuation.analyze));
  }

  async function readFiles(files) {
    const sheets = [];
    for (const f of files) {
      if (f.sheets) { // đã đọc ở lần mở trước (PowerrankStore.keepSheets)
        f.sheets.forEach((x) => sheets.push({ file: f.name + (f.sheets.length > 1 ? ' (' + x.name + ')' : ''), rows: x.rows }));
        continue;
      }
      await loadScript(VST.config.powerrank.xlsxUrl, () => !!window.XLSX);
      const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array', dense: true });
      wb.SheetNames.forEach(function (name) {
        sheets.push({ file: f.name + (wb.SheetNames.length > 1 ? ' (' + name + ')' : ''),
          rows: window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false }) });
      });
      await new Promise((r) => setTimeout(r, 0));
    }
    return sheets;
  }

  // Giá đóng cửa gần nhất (nghìn đồng): giá trang Xếp hạng cơ bản vừa tải (sessionStorage) → giá cả sàn một phiên
  // (3 lần gọi) → mã còn thiếu tải nến ngày từng mã như trang Xếp hạng cơ bản.
  async function loadPrices(symbols, onStatus) {
    const cfg = VST.config.powerrank;
    const prices = {};
    const c = typeof sessionStorage !== 'undefined' ? readJson(sessionStorage, PRICE_KEY) : null;
    if (c && c.prices && Date.now() - c.at < cfg.cacheMinutes * 60000) Object.assign(prices, c.prices);
    let need = symbols.filter((s) => !(prices[s] > 0));
    if (need.length > 50 && VST.MarketSnapshotSource) {
      const snap = new VST.MarketSnapshotSource();
      const day = new Date(Date.now() + 7 * 3600000); // ngày theo giờ VN
      for (let i = 0; i < 7 && need.length > 50; i++, day.setUTCDate(day.getUTCDate() - 1)) {
        if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
        try {
          const got = await snap.getDay(day.toISOString().slice(0, 10));
          Object.keys(got.rows || {}).forEach(function (s) {
            const r = got.rows[s];
            const p = r && (r.close || r.ref);
            if (p > 0 && !(prices[s] > 0)) prices[s] = p;
          });
        } catch (e) { /* thử ngày trước / tải từng mã */ }
        need = symbols.filter((s) => !(prices[s] > 0));
      }
    }
    if (need.length) {
      const src = new VST.VndirectSource({ batchSize: cfg.batchSize });
      try {
        const res = await src.getHistoryBatch(need, { label: 'Ngày', resolution: 'D', days: cfg.priceDays }, function (done, total) {
          if (onStatus) onStatus('Đang lấy giá ' + done + '/' + total + ' mã…');
        });
        need.forEach(function (s) {
          const bars = res[s] && res[s].bars;
          const last = bars && bars.length ? bars[bars.length - 1] : null;
          if (last && last.close > 0) prices[s] = last.close;
        });
      } catch (e) { /* thiếu giá: phần định giá tính theo số có được */ }
    }
    return prices;
  }

  async function build(store, manifest, onStatus) {
    const say = (t) => { if (onStatus) onStatus(t); };
    say('Đang tải file FiinPro đã lưu…');
    await loadLibs();
    const got = await store.load(function (done, total) { say('Đang tải file FiinPro đã lưu ' + done + '/' + total + '…'); });
    if (!got) return null;
    say('Đang đọc file FiinPro…');
    const parsed = parseSheets(await readFiles(got.files));
    if (!Object.keys(parsed.data).length) return null;
    const st = settings();
    const symbols = [];
    KINDS.forEach((k) => { if (parsed.data[k]) parsed.data[k].companies.forEach((c) => symbols.push(c.symbol)); });
    say('Đang lấy giá…');
    const prices = await loadPrices(symbols, say);
    scoreAll(parsed.data, prices, st);
    say('Đang tính bông tuyết từ file FiinPro…');
    const all = await collect(parsed.data, { valuation: st.valuation, overrides: st.overrides });
    if (!all || !Object.keys(all).length) return null;
    const packed = VST.snowflake.pack(all, { savedAt: Date.now(), manifestAt: (got.manifest || manifest || {}).savedAt || 0 });
    try { await store.saveSnowflake(packed); } catch (e) { /* lưu lỗi: vẫn dùng bản vừa tính trong phiên này */ }
    return packed;
  }

  // Một lượt kiểm tra / dựng dùng chung mọi trang trong khung (giữ kết quả `ttlMs`, mặc định 10 phút, kể cả khi dựng lỗi
  // để không thử lại liên tục). Lỗi → bản đã lưu (có thể cũ) hoặc null (trang dùng bản miễn phí).
  function ensure(opts) {
    opts = opts || {};
    const source = opts.source || new VST.SnowflakeSource();
    const ttl = opts.ttlMs || source.ttlMs || 10 * 60000;
    const hit = source.mem.get('ensured');
    if (hit && !opts.force && (!hit.done || Date.now() - hit.at < ttl)) {
      if (opts.onStatus && !hit.done) hit.listeners.push(opts.onStatus);
      return hit.p;
    }
    const entry = { at: Date.now(), done: false, listeners: opts.onStatus ? [opts.onStatus] : [] };
    const say = (t) => entry.listeners.forEach((fn) => { try { fn(t); } catch (e) { /* trang đã đóng */ } });
    const store = opts.store || new VST.PowerrankStore();
    entry.p = (async function () {
      const pair = await Promise.all([source.get(true), store.loadManifest().catch(() => null)]);
      const snow = pair[0], manifest = pair[1];
      if (!manifest || isFresh(snow, manifest)) return snow; // chưa có bộ file đã lưu, hoặc bản lưu đã khớp bộ file
      let fresh = null;
      try { fresh = await build(store, manifest, say); } catch (e) { fresh = null; }
      if (fresh) source.put(fresh);
      return fresh || snow;
    })().catch(function () { return null; }).then(function (r) {
      entry.done = true;
      entry.at = Date.now();
      return r;
    });
    source.mem.set('ensured', entry);
    return entry.p;
  }

  VST.snowflakeBuild = { parseSheets: parseSheets, scoreAll: scoreAll, collect: collect, isFresh: isFresh, settings: settings, ensure: ensure };
})();
