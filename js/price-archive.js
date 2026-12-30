// Khối "Giá từ ngày lên sàn" ở trang Quản trị: trình duyệt tự lấy giá ngày của mọi mã (cả mã đã hủy niêm yết) từ ngày lên sàn, gói thành một file ZIP
// để giữ làm bản gốc phòng khi nguồn giá đóng. Không gửi gì lên máy chủ, đồ thị trên web không dùng file này.
//   VST.priceArchive: hàm thuần series, csv, listCsv, lackCsv, guide, zip (có kiểm thử); Runner (tải, tạm dừng, tải tiếp); mount(ô).
// Mỗi mã một file CSV: chuỗi dùng luôn (mo … kl, đúng cách nối của Đồ thị kỹ thuật, VST.ChartHistory.splice) đặt cạnh số gốc của VPS (vps_mo … vps_kl)
// và giá đóng cửa chưa điều chỉnh, nên sau này nối lại theo cách khác vẫn được.
// Phần đã tải nén sẵn, giữ trong IndexedDB 'vst-archive' (mỗi mã một dòng) tới khi bấm xóa: đóng trang hay mất mạng thì tải tiếp.
(function () {
  'use strict';
  const VST = (window.VST = window.VST || {});
  const DAY = 86400;
  const HEAD = ['ngay', 'mo', 'cao', 'thap', 'dong', 'kl', 'nguon', 'uoc_tinh', 'dong_chua_dc', 'vps_mo', 'vps_cao', 'vps_thap', 'vps_dong', 'vps_kl'];
  const INDEX = [['VNINDEX', 'VN-Index'], ['VN30', 'VN30'], ['HNX', 'HNX-Index'], ['HNX30', 'HNX30'], ['UPCOM', 'UPCoM-Index'], ['VN100', 'VN100'], ['VNMID', 'VNMidcap'], ['VNSML', 'VNSmallcap'],
    ['VN30F1M', 'Hợp đồng tương lai VN30 tháng gần nhất'], ['VN30F2M', 'Hợp đồng tương lai VN30 tháng kế tiếp']];
  const DIR = { INDEX: 'chi-so', ETF: 'quy-etf', STOCK: 'co-phieu' };
  const GROUP = 3, WORKERS = 3, GAP_MS = 150;   // tối đa 3 lượt hỏi cùng lúc, mỗi lượt nghỉ một chút: tải đều, không làm nghẽn nguồn
  const WAITS = [2000, 8000], BAD_STOP = 3;     // lỗi đường truyền: thử lại 2 lần; 3 lượt hỏng liền nhau thì dừng hẳn
  const dayOf = (t) => Math.floor(t / DAY), iso = (d) => new Date(d * DAY * 1000).toISOString().slice(0, 10);
  const vn = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '');
  const n0 = (v) => (+v || 0).toLocaleString('vi-VN');
  const num = (v) => (v > 0 ? String(+(+v).toPrecision(7)) : v === 0 ? '0' : '');
  const vol = (v) => String(Math.round(v) || 0);
  const EX = { HOSE: 'HOSE', HNX: 'HNX', UPCOM: 'UPCoM' };

  // ---------- Nguồn ----------
  // Để ở đây chứ không ở data.js vì data.js nằm trong bộ tệp ghim của máy chủ vst-mcp; gọi mạng vẫn qua VST.http của data.js.
  // Danh sách mọi mã từng có trên ba sàn (cả mã đã hủy niêm yết) và giá ngày từng nhóm nhỏ của VNDirect (finfo: có cả mã đã hủy, có thêm giá chưa điều chỉnh).
  // Phần trước 2013 và chỉ số: DeepHistorySource, VndirectSource như Đồ thị kỹ thuật.
  class PriceArchiveSource {
    constructor(opts) {
      opts = opts || {}; this.fetchJson = opts.fetchJson || VST.http.fetchJson;
      this.vnd = opts.vnd || new VST.VndirectSource(); this.deep = opts.deep || new VST.DeepHistorySource();
      this.hosts = opts.hosts || ['https://api-finfo.vndirect.com.vn', 'https://finfo-api.vndirect.com.vn'];
    }
    // Tên miền thứ nhất lỗi đường truyền thì thử tên miền thứ hai; nguồn từ chối (4xx) thì báo lỗi luôn, không hỏi vòng.
    async _get(path) {
      let err = null;
      for (const h of this.hosts) {
        try { return await this.fetchJson(h + path); } catch (e) { err = e; if (e && e.kind === 'http' && e.status < 500) break; }
      }
      throw err;
    }
    // → [{ s: mã, name, ex: sàn (HOSE | HNX | UPCOM), type: STOCK | ETF, off: ngày hủy niêm yết hoặc null }]
    async list() {
      let rows = [];
      for (const type of ['STOCK', 'ETF']) {
        for (let page = 1, pages = 1; page <= pages; page++) {
          const j = await this._get('/v4/stocks?fields=code,type,floor,status,shortName,companyName,delistedDate&size=1000&page=' + page + '&sort=code:asc&q=type:' + type + '~floor:HOSE,HNX,UPCOM');
          if (!j || !Array.isArray(j.data)) { const e = new Error('Danh sách hỏng'); e.kind = 'parse'; throw e; }
          rows = rows.concat(j.data); pages = Math.min(20, Math.ceil((j.totalElements || 0) / Math.max(1, j.size || 1000)));
        }
      }
      return PriceArchiveSource.parseList(rows);
    }
    // Giá ngày từ 2013 của vài mã → { MÃ: [{ time, open, high, low, close (điều chỉnh), volume, raw: đóng cửa chưa điều chỉnh }] }; thiếu dòng thì báo lỗi.
    async rows(list) {
      const size = list.length * 4500;
      const j = await this._get('/v4/stock_prices?sort=date:asc&size=' + size + '&fields=code,date,adOpen,adHigh,adLow,adClose,close,nmVolume&q=code:' + list.join(',') + '~date:gte:2000-01-01');
      if (!j || !Array.isArray(j.data) || (j.totalElements || 0) > j.data.length) { const e = new Error('Trả thiếu dòng'); e.kind = 'parse'; throw e; }
      return PriceArchiveSource.parseRows(j.data);
    }
    index(symbol) { return this.vnd.getHistoryRange(symbol, 0, Date.now() / 1000 + 86400); }
    old(symbol, to) { return this.deep.getDaily(symbol, to); }

    static parseList(rows) {
      const by = {};
      rows.forEach(function (o) {
        const s = String((o && o.code) || '').trim().toUpperCase(), ex = String(o.floor || '').toUpperCase();
        if (!/^[A-Z0-9]{3,10}$/.test(s) || ['HOSE', 'HNX', 'UPCOM'].indexOf(ex) < 0 || (o.type === 'STOCK' && s.length !== 3)) return;
        const off = o.status === 'delisted' ? o.delistedDate || '?' : null, had = by[s];
        if (had && (!had.off || (off && off <= had.off))) return; // một mã có thể có dòng hủy (chuyển sàn) bên cạnh dòng đang giao dịch
        by[s] = { s: s, name: String(o.shortName || o.companyName || '').trim(), ex: ex, type: o.type, off: off };
      });
      return Object.keys(by).sort().map((s) => by[s]);
    }
    static parseRows(rows) {
      const by = {};
      rows.forEach(function (o) {
        const b = { time: Date.parse(o.date + 'T00:00:00Z') / 1000, open: +o.adOpen, high: +o.adHigh, low: +o.adLow, close: +o.adClose, volume: +o.nmVolume || 0, raw: +o.close || 0 };
        if (b.time > 0 && b.open > 0 && b.high > 0 && b.low > 0 && b.close > 0) (by[o.code] = by[o.code] || []).push(b);
      });
      Object.keys(by).forEach(function (s) { const l = by[s].sort((a, b) => a.time - b.time).filter((b, i, a) => i === a.length - 1 || a[i + 1].time !== b.time); by[s] = VST.exchanges ? VST.exchanges.cleanBars(s, l) : l; });
      return by;
    }
  }
  VST.PriceArchiveSource = PriceArchiveSource;

  // ---------- Thuần: ghép một mã ----------
  // item: { s, type, off, ex, name }; main: nến VNDirect (hoặc []), old: nến gốc VPS (hoặc []); end: ngày cuối lấy (số ngày từ 1970).
  // → { rows: [mảng theo HEAD], info: { n, from, to, join: ngày đầu của VNDirect, nv: số phiên nguồn VPS, ratio, est, why, lack } }
  function series(item, main, old, end) {
    const H = VST.ChartHistory, stock = item.type === 'STOCK';
    main = (main || []).filter((b) => dayOf(b.time) <= end); old = (old || []).filter((b) => dayOf(b.time) <= end);
    let bars = main, nv = 0, info = { ratio: null, est: 0, why: '' }, cut = 0;
    if (main.length && old.length) {
      const g = H.splice(main, old, { stock: stock });
      bars = g.bars; nv = g.n; info = { ratio: g.n ? g.ratio : null, est: g.est || 0, why: g.why && g.why !== 'không cũ hơn' ? g.why : '' };
      if (g.n && g.est) cut = dayOf(Math.max.apply(null, g.estAt));
    } else if (old.length) {
      bars = H.cleanDaily(old); nv = bars.length;
      if (stock) { const f = H.fixSplits(bars); bars = f.bars; info.est = f.n; if (f.n) cut = dayOf(Math.max.apply(null, f.at)); }
      info.ratio = 1;
    }
    const by = new Map(), line = (d) => { let r = by.get(d); if (!r) by.set(d, (r = [iso(d)].concat(Array(HEAD.length - 1).fill('')))); return r; };
    bars.forEach(function (b, i) {
      const d = dayOf(b.time), r = line(d);
      r[1] = num(b.open); r[2] = num(b.high); r[3] = num(b.low); r[4] = num(b.close); r[5] = vol(b.volume);
      r[6] = i < nv ? 'VPS' : 'VNDirect'; r[7] = d < cut ? '1' : '';
      if (b.raw > 0) r[8] = num(b.raw);
    });
    old.forEach(function (b) { const r = line(dayOf(b.time)); [b.open, b.high, b.low, b.close].forEach((v, i) => { r[9 + i] = num(v); }); r[13] = vol(b.volume); });
    const days = Array.from(by.keys()).sort((a, b) => a - b);
    const lack = !days.length ? 'none' : info.why ? 'unjoined' : stock && !nv && main.length && iso(dayOf(main[0].time)) < '2013-02-01' ? 'before' : '';
    return { rows: days.map((d) => by.get(d)), info: Object.assign(info, { n: bars.length, nv: nv, from: bars.length ? iso(dayOf(bars[0].time)) : '', to: bars.length ? iso(dayOf(bars[bars.length - 1].time)) : '',
      join: nv && main.length ? iso(dayOf(main[0].time)) : '', raw0: days.length ? iso(days[0]) : '', lack: lack }) };
  }
  const cell = (v) => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const csv = (head, rows) => [head].concat(rows).map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

  const LACK = { none: 'Không nguồn nào có giá', unjoined: 'Phần cũ chưa nối được, số gốc để riêng ở các cột vps_', before: 'Có thể thiếu phần trước 2013', error: 'Lỗi khi tải' };
  const kindOf = (it) => (it.type === 'INDEX' ? 'Chỉ số, phái sinh' : it.type === 'ETF' ? 'Quỹ ETF' : 'Cổ phiếu');
  const dirOf = (it) => (it.off && it.type === 'STOCK' ? 'da-huy-niem-yet' : DIR[it.type]);
  // Windows không cho đặt tên file là CON, PRN, AUX, NUL.
  const fileOf = (it) => dirOf(it) + '/' + it.s + (/^(CON|PRN|AUX|NUL)$/.test(it.s) ? '_' : '') + '.csv';
  function listCsv(items, infos) {
    return '\ufeff' + csv(['ma', 'ten', 'loai', 'san', 'huy_niem_yet', 'file', 'tu_ngay', 'den_ngay', 'so_phien', 'so_phien_vps', 'ngay_noi', 'ty_le_noi', 'so_dot_chia_tach_uoc_tinh', 'ngay_tai', 'ghi_chu'],
      items.filter((it) => infos[it.s] && infos[it.s].lack !== 'none').map(function (it) {
        const f = infos[it.s];
        return [it.s, it.name, kindOf(it), EX[it.ex] || '', it.off || '', fileOf(it), f.from, f.to, f.n, f.nv, f.join, f.ratio == null ? '' : num(f.ratio), f.est || '', f.day, f.lack ? LACK[f.lack] + (f.why ? ' (' + f.why + ')' : '') : ''];
      }));
  }
  function lackRows(items, infos) {
    return items.map(function (it) {
      const f = infos[it.s], k = f ? f.lack : 'error';
      return k ? [it.s, it.name, kindOf(it), EX[it.ex] || '', it.off || '', LACK[k] + (f && f.why ? ' (' + f.why + ')' : '')] : null;
    }).filter(Boolean);
  }
  const lackCsv = (items, infos) => '\ufeff' + csv(['ma', 'ten', 'loai', 'san', 'huy_niem_yet', 'van_de'], lackRows(items, infos));

  function guide(meta, count) {
    return '\ufeff' + [
      'GIÁ NGÀY CỦA MỌI MÃ TỪ NGÀY LÊN SÀN',
      'Tải từ web ThảoChi Stock, bắt đầu ngày ' + vn(meta.day) + '. Giá đến hết phiên ' + vn(iso(meta.end)) + '. Có ' + n0(count) + ' mã.',
      'Giữ để dùng riêng, không chia sẻ lại: số là của VNDirect và VPS.',
      '',
      '1. TRONG FILE NÉN CÓ GÌ',
      'co-phieu, da-huy-niem-yet, quy-etf, chi-so: mỗi mã một file CSV, mỗi phiên một dòng, cũ ở trên.',
      'danh-sach-ma.csv: mọi mã có giá, từ ngày nào, nối ở đâu, ngày tải của từng mã.',
      'ma-thieu.csv: mã không có giá, thiếu phần cũ hoặc chưa nối được, kèm lý do.',
      '',
      '2. CÁC CỘT CỦA MỘT MÃ',
      'ngay: ngày giao dịch, năm-tháng-ngày.',
      'mo, cao, thap, dong: giá mở, cao, thấp, đóng ĐÃ ĐIỀU CHỈNH cổ tức và chia tách tới ngày tải. Đơn vị nghìn đồng (24.35 là 24.350 đồng), chỉ số tính bằng điểm.',
      'kl: khối lượng khớp lệnh (cổ phiếu).',
      'nguon: phiên đó lấy số của VNDirect hay VPS. VNDirect có từ 2/1/2013 (chỉ số từ 24/8/2017), trước đó là VPS.',
      'uoc_tinh: ghi 1 khi VPS bỏ sót một đợt chia tách sau ngày đó nên giá phải ước lượng lại.',
      'dong_chua_dc: giá đóng cửa thật trên bảng điện hôm đó, chưa điều chỉnh. Số này không đổi theo thời gian.',
      'vps_mo, vps_cao, vps_thap, vps_dong, vps_kl: số gốc của VPS, chưa sửa gì. Có cả đoạn trùng với VNDirect để so.',
      'Ô trống là nguồn không có số, không phải bằng 0. Các cột mo đến kl trống mà cột vps_ có số là phần cũ chưa nối được.',
      '',
      '3. NỐI VÀO SỐ MỚI SAU NÀY',
      'Sau ngày tải, mã nào chia cổ tức hay chia tách thì nguồn mới sẽ hạ giá cũ xuống, nên không dán thẳng được. Làm cho từng mã:',
      'a) Lấy giá điều chỉnh của nguồn mới, tìm khoảng 30 phiên đầu tiên của nó mà file này cũng có.',
      'b) Mỗi phiên lấy giá đóng nguồn mới chia cho cột dong. Các kết quả phải gần bằng nhau; lấy số ở giữa, gọi là k.',
      'c) Nhân mo, cao, thap, dong của các phiên cũ hơn với k, rồi đặt trước số của nguồn mới.',
      'd) Kết quả ở bước b lệch nhau nhiều thì đừng nối mã đó: hai nguồn điều chỉnh khác nhau.',
      'Phải có đoạn trùng mới nối được. Nguồn mới chỉ cho 10 năm gần nhất thì file này không được cũ quá 10 năm, nên mỗi năm bấm tải lại một lần và giữ cả bản cũ.',
      'Có thể đưa file này cho Claude hoặc người làm web, kèm tờ hướng dẫn, để nối tự động mọi mã.',
      '',
      '4. MỞ BẰNG EXCEL',
      'Bấm đúp vào file CSV. Nếu mọi cột dồn vào một ô: Excel, Data, From Text/CSV, chọn dấu phân cách là dấu phẩy và số thập phân kiểu Anh (dấu chấm).',
      '',
    ].join('\r\n');
  }

  // ---------- ZIP (chuẩn, không cần thư viện) ----------
  const CRC = (function () { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  // Chữ → { z: dữ liệu nén, crc, size, m: 8 nén | 0 để nguyên (trình duyệt cũ) }
  async function pack(text) {
    const u8 = new TextEncoder().encode(text), out = { z: u8, crc: crc32(u8), size: u8.length, m: 0 };
    let cs = null; try { cs = new CompressionStream('deflate-raw'); } catch (e) { return out; }
    out.z = new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(cs)).arrayBuffer()); out.m = 8;
    return out;
  }
  // files: hàm lặp async trả { name, z, crc, size, m }; when: Date. → các mảnh để dựng Blob.
  async function zip(files, when) {
    const parts = [], central = [], enc = new TextEncoder(); let at = 0, count = 0;
    const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1), date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
    const head = function (sig, f, name, extra) {
      const c = sig === 0x02014b50, b = new Uint8Array((c ? 46 : 30) + name.length), v = new DataView(b.buffer); let p = 0;
      const u2 = (x) => { v.setUint16(p, x, true); p += 2; }, u4 = (x) => { v.setUint32(p, x, true); p += 4; };
      u4(sig); if (c) u2(20); u2(20); u2(0x800); u2(f.m); u2(time); u2(date); u4(f.crc); u4(f.z.length); u4(f.size); u2(name.length); u2(0);
      if (c) { u2(0); u2(0); u2(0); u4(0); u4(extra); }
      b.set(name, p); return b;
    };
    for await (const f of files) {
      const name = enc.encode(f.name), h = head(0x04034b50, f, name);
      central.push(head(0x02014b50, f, name, at)); parts.push(h, new Blob([f.z])); // Blob: dữ liệu ra khỏi bộ nhớ trang
      at += h.length + f.z.length; count++;
    }
    const size = central.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, count, true); e.setUint16(10, count, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
    return parts.concat(central, new Uint8Array(e.buffer));
  }

  // ---------- Kho tạm trên máy ----------
  // Khác VST.kvStore: ghi không được (hết chỗ) thì báo lỗi, không im lặng.
  function store(name) {
    let p = null;
    const open = () => p || (p = new Promise(function (ok, no) {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result); r.onerror = () => { p = null; no(r.error); };
    }));
    const run = (mode, fn) => open().then((db) => new Promise(function (ok, no) {
      const tx = db.transaction('kv', mode), q = fn(tx.objectStore('kv'));
      tx.oncomplete = () => ok(q && q.result); tx.onerror = tx.onabort = () => no(tx.error || new Error('kho'));
    }));
    return {
      get: (k) => run('readonly', (s) => s.get(k)), put: (o) => run('readwrite', (s) => { Object.keys(o).forEach((k) => s.put(o[k], k)); }), clear: () => run('readwrite', (s) => s.clear()),
      // { MÃ: info } của mọi mã đã tải, không đọc phần dữ liệu.
      infos: () => run('readonly', (s) => s.getAll(IDBKeyRange.bound('i:', 'i:\uffff'))).then((l) => { const o = {}; (l || []).forEach((x) => { o[x.s] = x; }); return o; }),
    };
  }

  // ---------- Tải ----------
  const STOP = {
    refused: 'Nguồn giá đang từ chối nên đã dừng. Phần đã tải vẫn giữ, để vài giờ nữa hãy bấm Tải tiếp.',
    net: 'Mất mạng hoặc nguồn giá không trả lời nên đã dừng. Phần đã tải vẫn giữ, có mạng lại thì bấm Tải tiếp.',
    space: 'Trình duyệt hết chỗ lưu tạm nên đã dừng. Dọn bớt ổ đĩa rồi bấm Tải tiếp.',
    busy: 'Đang có một thẻ khác tải. Chỉ cần để thẻ đó chạy.',
  };
  function stopErr(k) { const e = new Error(k); e.stop = k; return e; }

  class Runner {
    // opts: source (PriceArchiveSource), db (kho), only: [mã] (trang thử), now(), wait(ms), onStep(trạng thái)
    constructor(opts) {
      opts = opts || {};
      this.src = opts.source || new VST.PriceArchiveSource(); this.db = opts.db || store('vst-archive'); this.only = opts.only || null;
      this.now = opts.now || (() => Date.now()); this.wait = opts.wait || ((ms) => new Promise((r) => setTimeout(r, ms))); this.onStep = opts.onStep || function () {};
      this.meta = null; this.infos = {}; this.running = false; this.asked = false; this.failed = {};
    }
    async open() { this.meta = (await this.db.get('meta')) || null; this.infos = this.meta ? await this.db.infos() : {}; return this.state(); }
    async reset() { await this.db.clear(); this.meta = null; this.infos = {}; this.failed = {}; }
    state() {
      const l = this.meta ? this.meta.list : [], done = l.filter((x) => this.infos[x.s]).length;
      let bytes = 0; l.forEach((x) => { const f = this.infos[x.s]; if (f) bytes += f.z || 0; });
      return { total: l.length, done: done, failed: Object.keys(this.failed).length, bytes: bytes, end: this.meta && iso(this.meta.end), day: this.meta && this.meta.day, running: this.running };
    }
    pause() { this.asked = true; }

    // Gọi nguồn, thử lại khi lỗi đường truyền. Nguồn từ chối hoặc hỏng liền nhiều lượt thì dừng cả việc.
    async _ask(who, fn) {
      this.bad = this.bad || {};
      for (let i = 0; ; i++) {
        try { const r = await fn(); this.bad[who] = 0; await this.wait(GAP_MS); return r; } catch (e) {
          if (e && e.name === 'DataError' && !e.kind) { this.bad[who] = 0; return null; } // nguồn trả lời: không có mã này
          if (e && e.kind === 'http' && [401, 403, 406, 418, 429].indexOf(e.status) >= 0) throw stopErr('refused');
          if (this.asked || this.halt) throw e;
          if (i >= WAITS.length) { this.bad[who] = (this.bad[who] || 0) + 1; if (this.bad[who] >= BAD_STOP) throw stopErr('net'); throw e; }
          await this.wait(WAITS[i]);
        }
      }
    }
    async _begin() {
      const ms = this.now() + 7 * 3600000, today = Math.floor(ms / 86400000), closed = Math.floor(ms / 3600000) % 24 >= 16; // trước 16:00 chưa lấy phiên hôm nay
      const list = INDEX.map((x) => ({ s: x[0], name: x[1], ex: '', type: 'INDEX', off: null })).concat(await this._ask('vnd', () => this.src.list()) || []);
      if (list.length < 1500 && !this.only) throw stopErr('net');
      this.meta = { v: 1, day: iso(today), end: closed ? today : today - 1, list: this.only ? list.filter((x) => this.only.indexOf(x.s) >= 0) : list };
      await this.db.clear(); await this.db.put({ meta: this.meta });
    }
    async _save(it, main, old) {
      const r = series(it, main, old, this.meta.end), info = Object.assign({ s: it.s, day: iso(Math.floor((this.now() + 7 * 3600000) / 86400000)) }, r.info), put = {};
      if (r.rows.length) { const p = await pack(csv(HEAD, r.rows)); info.z = p.z.length; put['f:' + it.s] = p; }
      put['i:' + it.s] = info;
      try { await this.db.put(put); } catch (e) { throw stopErr('space'); }
      this.infos[it.s] = info; delete this.failed[it.s];
    }
    async _group(g) {
      let by = {};
      const idx = g[0].type === 'INDEX';
      if (!idx) by = await this._ask('vnd', () => this.src.rows(g.map((x) => x.s)));
      for (const it of g) {
        if (this.asked || this.halt) return;
        const main = (idx ? await this._ask('chart', () => this.src.index(it.s)) : by[it.s]) || [];
        // Xin thêm nửa năm sau phiên đầu của VNDirect để có đoạn trùng; mã VNDirect không có thì xin cả chuỗi.
        const to = main.length ? Math.max(Date.UTC(2013, 11, 31) / 1000, main[0].time + 180 * DAY) : this.now() / 1000;
        await this._save(it, main, it.type === 'ETF' ? [] : await this._ask('vps', () => this.src.old(it.s, to)));
      }
    }
    // Tải tới khi đủ, bấm tạm dừng hoặc gặp lỗi phải dừng. → { stop: null | 'paused' | khóa của STOP }
    async run() {
      if (this.running) return { stop: null };
      this.running = true; this.asked = false; this.halt = null; this.failed = {}; this.bad = {};
      let free = null;
      try {
        if (navigator.locks && !this.only) {
          const got = await new Promise((ok) => { navigator.locks.request('vst-archive', { ifAvailable: true }, (l) => { ok(!!l); return l ? new Promise((r) => { free = r; }) : null; }); });
          if (!got) throw stopErr('busy');
          await this.open();
        }
        if (!this.meta) await this._begin();
        this.onStep(this.state());
        const todo = this.meta.list.filter((x) => !this.infos[x.s]), groups = [];
        ['INDEX', 'STOCK', 'ETF'].forEach((t) => { const l = todo.filter((x) => x.type === t), n = t === 'INDEX' ? 1 : GROUP; for (let i = 0; i < l.length; i += n) groups.push(l.slice(i, i + n)); });
        let next = 0;
        const work = async () => {
          while (next < groups.length && !this.asked && !this.halt) {
            const g = groups[next++];
            try { await this._group(g); } catch (e) {
              if (e && e.stop) this.halt = e;
              else if (!this.asked) g.forEach((x) => { if (!this.infos[x.s]) this.failed[x.s] = 1; });
            }
            this.onStep(this.state());
          }
        };
        await Promise.all(Array.from({ length: WORKERS }, work));
        if (this.halt) throw this.halt;
        return { stop: this.asked && this.state().done < this.meta.list.length ? 'paused' : null };
      } catch (e) {
        if (e && e.stop) return { stop: e.stop };
        return { stop: 'net' };
      } finally { this.running = false; if (free) free(); }
    }
    name() { const s = this.state(); return 'gia-tu-ngay-len-san_' + s.end + (s.done < s.total ? '_mot-phan' : '') + '.zip'; }
    async build() {
      const self = this, items = this.meta.list, infos = this.infos, have = items.filter((x) => infos[x.s] && infos[x.s].z);
      const files = (async function* () {
        yield Object.assign(await pack(guide(self.meta, have.length)), { name: 'huong-dan.txt' });
        yield Object.assign(await pack(listCsv(items, infos)), { name: 'danh-sach-ma.csv' });
        yield Object.assign(await pack(lackCsv(items, infos)), { name: 'ma-thieu.csv' });
        for (const it of have) {
          const f = await self.db.get('f:' + it.s);
          if (!f) throw new Error('kho');
          yield Object.assign({}, f, { name: fileOf(it) });
        }
      })();
      return new Blob(await zip(files, new Date(this.now())), { type: 'application/zip' });
    }
    lacks() { return lackRows(this.meta ? this.meta.list : [], this.infos); }
  }

  // ---------- Giao diện ----------
  const mb = (b) => (b / 1048576).toLocaleString('vi-VN', { maximumFractionDigits: b < 10485760 ? 1 : 0 }) + ' MB';
  function save(blob, name) {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 600000); // file lớn: giữ đủ lâu cho máy ghi xong
  }
  // st = Runner.state(); left: số phút còn lại ước theo nhịp đang tải (null = chưa biết) → { cls, text, bar, btns: [[khóa, chữ, chính]] }
  function view(st, left) {
    if (!st.total && !st.running) return { cls: '', text: 'Chưa tải lần nào trên trình duyệt này.', btns: [['go', 'Tải giá mọi mã', 1]] };
    const part = n0(st.done) + ' / ' + n0(st.total) + ' mã', bar = st.total ? Math.floor(st.done / st.total * 100) : 0;
    if (st.running) return { cls: 'is-on', bar: bar, text: st.total ? 'Đang tải ' + part + ', ' + mb(st.bytes) + (left ? ', còn khoảng ' + left + ' phút' : '') + '. Cứ để trang này mở.' : 'Đang lấy danh sách mã…', btns: [['pause', 'Tạm dừng']] };
    if (st.done < st.total) return { cls: '', bar: bar, text: 'Đang tải dở ' + part + ', ' + mb(st.bytes) + ', giá đến ' + vn(st.end) + '.', btns: [['go', 'Tải tiếp', 1]].concat(st.done ? [['save', 'Lưu phần đã có']] : [], [['new', 'Làm lại từ đầu']]) };
    return { cls: 'is-on', text: 'Đã tải đủ ' + n0(st.total) + ' mã, giá đến ' + vn(st.end) + ', file ' + mb(st.bytes) + '.', btns: [['save', 'Lưu file về máy', 1], ['new', 'Tải bản mới'], ['drop', 'Xóa bản tạm']] };
  }

  async function mount(el, opts) {
    const esc = VST.escapeHtml, run = new Runner(Object.assign({}, opts, { onStep: () => draw() }));
    let err = '', msg = '', busy = '', t0 = 0, d0 = 0, shown = '';
    function left() {
      const st = run.state(), dt = run.now() - t0, dn = st.done - d0;
      return dt > 20000 && dn > 15 ? Math.max(1, Math.round((st.total - st.done) * dt / dn / 60000)) : null;
    }
    function draw() {
      const v = view(run.state(), left()), key = v.btns.map((b) => b[0]).join() + busy + err + msg + v.cls;
      const lines = '<i class="seen-dot" aria-hidden="true"></i>' + esc(v.text);
      if (key === shown) { // chỉ đổi số, không dựng lại nút đang chờ bấm
        el.querySelector('.mk-s').innerHTML = lines; const b = el.querySelector('.pa-bar i'); if (b) b.style.width = v.bar + '%'; return;
      }
      shown = key;
      el.innerHTML = '<p class="mk-s' + (v.cls ? ' ' + v.cls : '') + '">' + lines + '</p>' + (v.bar != null ? '<div class="pa-bar" aria-hidden="true"><i style="width:' + v.bar + '%"></i></div>' : '') +
        (err ? '<p class="mk-e" role="alert">' + esc(err) + '</p>' : '') + (msg ? '<p class="fi-ok" role="status">' + esc(msg) + '</p>' : '') +
        '<div class="mk-b pa-b">' + v.btns.map((b) => '<button type="button" class="btn btn-sm' + (b[2] ? ' btn-primary' : '') + '" data-a="' + b[0] + '"' + (busy ? ' disabled' : '') + '>' + b[1] + '</button>').join('') +
        (busy ? '<span class="dim small" role="status">' + esc(busy) + '</span>' : '') + '</div>';
    }
    async function keep() {
      busy = 'Đang gói file…'; draw();
      try {
        const b = await run.build(), l = run.lacks().length; save(b, run.name());
        msg = 'Đã lưu ' + run.name() + ', ' + mb(b.size) + '. ' + (l ? n0(l) + ' mã thiếu hoặc chưa nối được ghi trong ma-thieu.csv.' : '') + ' Không thấy file trong mục Tải xuống thì bấm lưu lần nữa.';
      } catch (e) { err = 'Không gói được file. Tải lại trang rồi bấm lưu lần nữa.'; }
      busy = ''; draw();
    }
    async function go() {
      const st = run.state(); t0 = run.now(); d0 = st.done;
      const p = run.run(); draw(); const r = await p, s = run.state();
      if (r.stop && r.stop !== 'paused') err = STOP[r.stop];
      else if (!r.stop && s.failed) err = n0(s.failed) + ' mã bị lỗi khi tải. Bấm Tải tiếp để thử lại các mã này.';
      draw();
      if (!r.stop && !s.failed && s.total) await keep();
    }
    el.addEventListener('click', async function (e) {
      const b = e.target.closest('[data-a]'); if (!b || busy) return;
      const a = b.dataset.a; err = ''; msg = '';
      if (a === 'pause') { run.pause(); busy = 'Đang dừng…'; draw(); while (run.running) await run.wait(200); busy = ''; draw(); return; }
      if (a === 'save') return keep();
      if ((a === 'new' || a === 'drop') && !window.confirm(a === 'new' ? 'Bỏ phần đang giữ trên trình duyệt và tải lại từ đầu? File đã lưu về máy không bị ảnh hưởng.' : 'Xóa bản tạm trên trình duyệt? File đã lưu về máy không bị ảnh hưởng.')) return;
      if (a !== 'go') await run.reset();
      if (a === 'drop') { msg = 'Đã xóa bản tạm.'; draw(); return; }
      return go();
    });
    try { await run.open(); } catch (e) { err = 'Trình duyệt này không cho lưu tạm (thường do chế độ ẩn danh) nên chưa tải được.'; }
    draw();
    return run;
  }
  VST.priceArchive = { HEAD: HEAD, INDEX: INDEX, series: series, csv: csv, listCsv: listCsv, lackCsv: lackCsv, guide: guide, crc32: crc32, pack: pack, zip: zip, fileOf: fileOf, store: store, Runner: Runner, view: view, mount: mount, STOP: STOP };
})();
