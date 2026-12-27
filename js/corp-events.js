// Sự kiện doanh nghiệp của mã (VST.corpEvents): chốt cổ tức, chia cổ phiếu, quyền mua thêm, cổ phiếu mới về, đại hội trong những ngày tới,
// và các lần mã bị sở nhắc nhở, cảnh báo, cắt margin trong 180 ngày qua. Nguồn: API finfo VNDirect /v4/events (2 tên miền), có từ 2022.
//   load() → Promise<{ MÃ: [sự kiện] }> (nhớ 3 giờ trong localStorage 'vst.corpev.v1'; lỗi mạng thì trả bản cũ hoặc {}, không ném lỗi).
//   next(sự kiện của mã, ngày, số ngày tới) / warns(…, ngày) / short(e) nhãn ngắn / full(e) câu đủ. Ngày là 'YYYY-MM-DD'. Hàm thuần.
// Đo từ 2022 (tests/strategy-research.js, money=26&ev=1): lệnh ở mã bị nhắc nhở trong 180 ngày trung bình -2,1% (100 lệnh), mã khác +0,5% (1.162 lệnh);
// bỏ các mã đó thì cả danh mục gần như không đổi (6,8% → 7,4%), nên chỉ ghi nhãn, không thêm luật. Các sự kiện khác quá ít lệnh để kết luận.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const URLS = ['https://api-finfo.vndirect.com.vn/v4/events', 'https://finfo-api.vndirect.com.vn/v4/events'], KEY = 'vst.corpev.v1', TTL = 3 * 3600000, BACK = 180, AHEAD = 45;
  const COMING = ['DIVIDEND', 'STOCKDIV', 'KINDDIV', 'ISSUE', 'LISTED', 'MEETING'], WARN = { noticed: 'bị nhắc nhở', alert: 'bị cảnh báo', control: 'bị kiểm soát', halt: 'bị kiểm soát đặc biệt, hạn chế giao dịch', nomargin: 'bị cắt margin' };
  // Nhắc nhở (thường vì chậm công bố thông tin) là mức nhẹ; mã mới niêm yết dưới 6 tháng chưa được margin cũng không phải lỗi của mã.
  const serious = function (e) { return !!WARN[e.t] && e.t !== 'noticed' && !/niêm yết dưới 0?6 tháng/i.test(e.x || ''); };
  const FACT = { warn: [100, -2.1], rest: [1162, 0.5] };

  const iso = function (ms) { return new Date(ms).toISOString().slice(0, 10); };
  const today = function () { return iso(Date.now() + 7 * 3600000); };
  const add = function (day, n) { return iso(Date.parse(day + 'T00:00:00Z') + n * 86400000); };
  const dm = function (day) { return day.slice(8, 10) + '/' + day.slice(5, 7); };
  const nf = function (v, d) { return (+v).toLocaleString('vi-VN', { maximumFractionDigits: d || 0 }); };

  // Bản ghi của API → { MÃ: [{ t, d, p, n?, r?, c?, x? }] }: loại, ngày hiệu lực, ngày công bố, số cổ phiếu, tỷ lệ %, tiền (đồng), ghi chú. Bỏ trùng.
  function parse(rows) {
    const out = {}, seen = {};
    (rows || []).forEach(function (e) {
      const s = String(e && e.code || ''), t = String(e && e.type || ''), d = String(e && e.effectiveDate || '').slice(0, 10);
      if (!/^[A-Z0-9]{3}$/.test(s) || !/^\d{4}-\d\d-\d\d$/.test(d) || (COMING.indexOf(t) < 0 && !WARN[t])) return;
      const x = { t: t, d: d, p: String(e.disclosureDate || d).slice(0, 10) }, k = [s, t, d, e.numberOfShares || e.dividend || ''].join('|');
      if (seen[k]) return; seen[k] = 1;
      if (+e.numberOfShares > 0) x.n = +e.numberOfShares;
      if (+e.ratio > 0) x.r = +e.ratio;
      if (t === 'DIVIDEND' && +e.dividend > 0) x.c = +e.dividend;
      if (WARN[t] && e.note) x.x = String(e.note).replace(/\s+/g, ' ').trim().slice(0, 140);
      (out[s] = out[s] || []).push(x);
    });
    return out;
  }
  // Sự kiện sắp tới trong n ngày (tính cả hôm nay), gần nhất trước. Đại hội chỉ khi meeting = true.
  function next(list, day, n, meeting) {
    const z = add(day, n);
    return (list || []).filter(function (e) { return COMING.indexOf(e.t) >= 0 && (meeting || e.t !== 'MEETING') && e.d >= day && e.d <= z; }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  }
  // Các lần bị nhắc nhở, cảnh báo trong 180 ngày tới ngày day, mới nhất trước.
  function warns(list, day) {
    const a = add(day, -BACK);
    return (list || []).filter(function (e) { return WARN[e.t] && e.d <= day && e.d >= a; }).sort(function (x, y) { return x.d < y.d ? 1 : x.d > y.d ? -1 : 0; });
  }
  function short(e) {
    if (WARN[e.t]) { const w = WARN[e.t].split(',')[0]; return w.charAt(0).toUpperCase() + w.slice(1) + ' ' + dm(e.d); }
    return { DIVIDEND: 'Chốt cổ tức ', STOCKDIV: 'Chia cổ phiếu ', KINDDIV: 'Chia cổ phiếu ', ISSUE: 'Chốt quyền mua ', LISTED: 'Cổ phiếu mới về ', MEETING: 'Đại hội ' }[e.t] + dm(e.d);
  }
  function full(e) {
    const day = dm(e.d);
    if (WARN[e.t]) return day + ' ' + WARN[e.t] + (e.x ? ' (' + e.x + ')' : '');
    if (e.t === 'DIVIDEND') return day + ' giao dịch không hưởng cổ tức tiền' + (e.c ? ' ' + nf(e.c) + ' đồng mỗi cổ phiếu' : '');
    if (e.t === 'STOCKDIV' || e.t === 'KINDDIV') return day + ' giao dịch không hưởng quyền nhận cổ phiếu' + (e.r ? ', tỷ lệ 100:' + nf(e.r, 1) : '');
    if (e.t === 'ISSUE') return day + ' giao dịch không hưởng quyền mua thêm' + (e.r ? ', tỷ lệ 100:' + nf(e.r, 1) : '');
    if (e.t === 'LISTED') return day + (e.n ? ' có thêm ' + (e.n >= 1e6 ? nf(e.n / 1e6, 1) + ' triệu' : nf(e.n)) + ' cổ phiếu được giao dịch' : ' có thêm cổ phiếu được giao dịch');
    return day + ' họp đại hội cổ đông';
  }
  // Sự kiện sắp tới làm giá tham chiếu bị trừ: giá xuống phiên đó chưa chắc là lỗ.
  function cuts(e) { return e.t === 'DIVIDEND' || e.t === 'STOCKDIV' || e.t === 'KINDDIV' || e.t === 'ISSUE'; }

  let mem = null, busy = null;
  function read() { try { const o = JSON.parse(localStorage.getItem(KEY)); return o && o.at && o.map ? o : null; } catch (e) { return null; } }
  async function get(q, size) {
    let err;
    for (const u of URLS) {
      try {
        const r = await fetch(u + '?q=' + encodeURIComponent(q) + '&sort=effectiveDate:asc&size=' + size + '&fields=code,type,note,effectiveDate,disclosureDate,dividend,ratio,numberOfShares');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json(); if (!Array.isArray(j.data)) throw new Error('dữ liệu lạ');
        return j.data;
      } catch (e) { err = e; }
    }
    throw err;
  }
  function load() {
    const now = Date.now(); mem = mem || read();
    if (mem && now - mem.at < TTL && mem.day === today()) return Promise.resolve(mem.map);
    if (busy) return busy;
    const day = today();
    busy = Promise.all([get('locale:VN~type:' + COMING.join(',') + '~effectiveDate:gte:' + day + '~effectiveDate:lte:' + add(day, AHEAD), 2500), get('locale:VN~type:' + Object.keys(WARN).join(',') + '~effectiveDate:gte:' + add(day, -BACK) + '~effectiveDate:lte:' + day, 2500)])
      .then(function (l) {
        mem = { at: now, day: day, map: parse(l[0].concat(l[1])) };
        try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* đầy bộ nhớ */ }
        return mem.map;
      }).catch(function () { return mem ? mem.map : {}; }).then(function (m) { busy = null; return m; });
    return busy;
  }
  const of = function (s) { return (mem && mem.map[s]) || []; };
  // Mọi sự kiện của một mã từ `days` ngày trước tới 45 ngày tới (đồ thị kỹ thuật): Promise<[sự kiện]>, cũ → mới. Lỗi mạng thì ném lỗi.
  const symMem = {};
  function forSymbol(sym, days) {
    sym = String(sym || '').toUpperCase(); days = days || 730;
    const k = sym + '|' + days, hit = symMem[k];
    if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.list);
    const day = today();
    return get('code:' + sym + '~type:' + COMING.concat(Object.keys(WARN)).join(',') + '~effectiveDate:gte:' + add(day, -days) + '~effectiveDate:lte:' + add(day, AHEAD), 500)
      .then(function (rows) {
        const list = (parse(rows)[sym] || []).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
        symMem[k] = { at: Date.now(), list: list };
        return list;
      });
  }
  // Nhãn rất ngắn trên nến (đồ thị): Cổ tức 1.500đ, CP 100:20, Quyền mua, Thêm CP, ĐHCĐ, Nhắc nhở / Cảnh báo…
  function mark(e) {
    if (WARN[e.t]) { const w = WARN[e.t].split(',')[0].replace(/^bị /, ''); return w.charAt(0).toUpperCase() + w.slice(1); }
    if (e.t === 'DIVIDEND') return 'Cổ tức' + (e.c ? ' ' + nf(e.c) + 'đ' : '');
    if (e.t === 'STOCKDIV' || e.t === 'KINDDIV') return 'Chia CP' + (e.r ? ' ' + nf(e.r, 1) + '%' : '');
    if (e.t === 'ISSUE') return 'Quyền mua' + (e.r ? ' ' + nf(e.r, 1) + '%' : '');
    if (e.t === 'LISTED') return 'Thêm CP';
    return 'ĐHCĐ';
  }

  // Nhãn trong danh sách mã (HTML đã thoát ký tự): sự kiện gần nhất trong 14 ngày và lần bị nhắc nhở mới nhất.
  function tags(s) {
    const esc = VST.escapeHtml, day = today(), l = of(s), n = next(l, day, 14), w = warns(l, day);
    return (n.length ? ' <span class="dly-tag" title="' + esc(n.map(full).join('; ') + '.' + (n.some(cuts) ? ' Phiên không hưởng quyền giá tham chiếu bị trừ phần quyền, giá xuống phiên đó chưa chắc là lỗ.' : '')) + '">' + esc(short(n[0])) + (n.length > 1 ? ' +' + (n.length - 1) : '') + '</span>' : '') +
      (w.length ? ' <span class="dly-tag' + (w.some(serious) ? ' dly-warn' : '') + '" title="' + esc(w.slice(0, 3).map(full).join('; ') + '. ' + warnText) + '">' + esc(short(w.filter(serious)[0] || w[0])) + '</span>' : '');
  }
  const warnText = 'Từ 2022, lệnh mua ở mã bị nhắc nhở, cảnh báo trong 180 ngày trước đó trung bình ' + String(FACT.warn[1]).replace('-', '−').replace('.', ',') + '% (' + FACT.warn[0] + ' lệnh), mã khác +' + String(FACT.rest[1]).replace('.', ',') + '%.';

  VST.corpEvents = { load: load, of: of, forSymbol: forSymbol, mark: mark, parse: parse, next: next, warns: warns, short: short, full: full, cuts: cuts, serious: serious, tags: tags, today: today, warnText: warnText, FACT: FACT };
})(typeof window !== 'undefined' ? window : globalThis);
