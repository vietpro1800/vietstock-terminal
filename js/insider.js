// Lãnh đạo, người liên quan, cổ đông lớn mua bán cổ phiếu Việt Nam (VST.insider): đọc công bố của HOSE, HNX, UPCoM. Hàm thuần + tải số.
// Nguồn: API finfo VNDirect (2 tên miền, CORS mở) /v4/news, newsType investor_trans_register (đăng ký) và investor_transaction (kết quả, đổi sở hữu),
//   và /v4/shareholders (đang nắm bao nhiêu, chức vụ, quan hệ).
//   HNX, UPCoM: nội dung công bố là chữ, đọc được đủ số. HOSE: số nằm trong tệp PDF quét ảnh, chữ chỉ có tên người và loại công bố → need = true,
//   web không đoán số, chỉ dẫn tới công bố gốc và lấy "đang nắm" từ /v4/shareholders.
//   parse(bản ghi) → { id, d: 'YYYY-MM-DD', t, s: mã, x: sàn, k: 'reg' | 'done' | 'own', side: 'buy' | 'sell' | 'both' | null, who, org, role, rel, via,
//                      reg, did, a: trước, ap, b: sau, bp (%), f: từ ngày, z: đến ngày, how, why, turn: 'in' | 'out', kind: 'in' | 'rel' | 'big' | 'co' | 'fund', need, url, title }
//   recent(số ngày) / symbol(mã) → Promise<[bản ghi]> mới nhất trước; holders(mã) → Promise<[{ n, r, q, p, g, d, org }]>.
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const HOSTS = ['https://api-finfo.vndirect.com.vn/v4/', 'https://finfo-api.vndirect.com.vn/v4/'];
  const TYPES = 'investor_transaction,investor_trans_register', FIELDS = 'newsId,newsType,newsTitle,newsDate,newsTime,newsSource,tagCodes,newsUrl,newsContent';

  const iso = function (ms) { return new Date(ms).toISOString().slice(0, 10); };
  const today = function () { return iso(Date.now() + 7 * 3600000); };
  const add = function (day, n) { return iso(Date.parse(day + 'T00:00:00Z') + n * 86400000); };
  const clean = function (s) { return String(s == null ? '' : s).normalize('NFC').replace(/&nbsp;|\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim(); };
  const lines = function (html) {
    return String(html || '').replace(/\r|\n/g, ' ').replace(/<br\s*\/?>|<\/(?:p|div|li|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').split('\n')
      .map(function (l) { return clean(l).replace(/^[-–•+*]\s*/, ''); }).filter(function (l) { return l && l !== '.'; });
  };
  // "530.000 CP (tỷ lệ 4,53%)" → [530000, 4.53]. Số kiểu Việt Nam: dấu chấm (hoặc phẩy) nhóm ba chữ số. Không đọc chắc thì null.
  function qty(v) {
    const m = /(?:^|[^\d.,])(\d{1,3}(?:[.,]\d{3})+|\d+)(?![\d]|[.,]\d)/.exec(' ' + v), p = /(\d{1,3}(?:[.,]\d+)?)\s*%/.exec(v);
    let q = m ? +m[1].replace(/[.,]/g, '') : null;
    if (m && /^\s*%/.test((' ' + v).slice(m.index + m[0].length))) q = null; // số đầu tiên lại là tỷ lệ
    const pct = p ? +p[1].replace(',', '.') : null;
    return [q, pct != null && pct <= 100 ? pct : null];
  }
  function day(v) { const m = /(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/.exec(v); if (!m || +m[2] > 12 || +m[1] > 31) return null; return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
  const cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
  const COMPANY = /^(?:CTCP|Công ty|Cty|Tổng (?:Công ty|cty)|Tập đoàn|Ngân hàng|NHTM|Quỹ|Công đoàn|TNHH|UBND|Ủy ban|Bộ |Nhóm|Chi nhánh|Đảng|Hội|Trường|Viện|SCIC)|\b(?:Fund|Ltd|Limited|LLC|Inc|Corporation|Corp|Capital|Bank|PTE|Partners|Holdings?|Investments?|Trust|S\.?A\.?|Co\.)\b/i;

  function parse(r) {
    const title = clean(r && r.newsTitle), tag = String(r && r.tagCodes || '').split(',')[0].trim(), m0 = /^([A-Z0-9]{3,9})\s*[:\-–]\s*/.exec(title);
    const s = m0 ? m0[1] : tag; if (!/^[A-Z0-9]{3,9}$/.test(s) || !/^\d{4}-\d\d-\d\d/.test(String(r.newsDate))) return null;
    const body = m0 ? title.slice(m0[0].length) : title, low = body.toLowerCase(), L = lines(r.newsContent);
    const o = { id: String(r.newsId), d: String(r.newsDate).slice(0, 10), t: String(r.newsTime || '').slice(0, 5), s: s, x: r.newsSource === 'UPCOM' ? 'UPCoM' : String(r.newsSource || ''),
      k: r.newsType === 'investor_trans_register' ? 'reg' : 'done', side: null, who: '', kind: 'in', url: /^https:\/\//.test(r.newsUrl || '') ? r.newsUrl : '', title: title };
    let rb = null, rs = null, db = null, ds = null;
    L.forEach(function (l) {
      const i = l.indexOf(':'); if (i < 3) return;
      const k = l.slice(0, i).toLowerCase(), v = l.slice(i + 1).trim(); if (!v) return;
      if (/^tên (?:của )?(?:cá nhân|tổ chức|nhà đầu tư|người|cổ đông)[^:]*(?:thực hiện|giao d[iị]ch|đầu tư)/.test(k) && !/liên quan/.test(k)) { o.who = o.who || v; if (/tổ chức/.test(k) && !/cá nhân/.test(k)) o.org = 1; return; }
      if (/^tên .*(?:người có liên quan|nclq|người nội bộ)/.test(k)) { o.via = v; return; }
      if (/^chức vụ/.test(k)) { if (/nclq|liên quan/.test(k)) { if (!/tổ chức thực hiện|tổ chức đầu tư/.test(k)) o.viaRole = v; } else o.role = o.role || v; return; }
      if (/^(?:mối )?quan hệ/.test(k)) { o.rel = v; return; }
      if (/^mục đích/.test(k)) { o.why = v.slice(0, 120); return; }
      if (/^phương thức/.test(k)) { o.how = v.slice(0, 60); return; }
      if (/^(?:số lượng|số cổ phiếu|tổng số|tỷ lệ|khối lượng)/.test(k) || /cổ phiếu/.test(k)) {
        if (/nclq|người có liên quan|quyền mua/.test(k)) return;
        const q = qty(v);
        if (/trước/.test(k)) { if (q[0] != null && o.a == null) o.a = q[0]; if (q[1] != null && o.ap == null) o.ap = q[1]; return; }
        if (/\bsau\b/.test(k)) { if (q[0] != null && o.b == null) o.b = q[0]; if (q[1] != null && o.bp == null) o.bp = q[1]; return; }
        if (q[0] == null) return;
        const buy = /mua|nhận/.test(k), sell = /bán|chuyển nhượng|cho tặng|tặng cho/.test(k);
        if (/đăng ký|dự kiến/.test(k)) { if (buy && rb == null) rb = q[0]; if (sell && !buy && rs == null) rs = q[0]; return; }
        if (/đã|giao dịch|thực hiện/.test(k)) { if (buy && !sell && db == null) db = q[0]; if (sell && !buy && ds == null) ds = q[0]; }
        return;
      }
      if (/^(?:ngày|thời gian)/.test(k)) {
        const g = day(v); if (!g) return;
        if (/bắt đầu/.test(k)) o.f = g; else if (/kết thúc/.test(k)) o.z = g; else if (/thay đổi|trở thành|không còn|giao dịch|thực hiện/.test(k)) o.z = o.z || g;
      }
    });
    // Tiêu đề: "Tên - chức vụ - đăng ký bán 530.000 CP" (HNX, UPCoM) hoặc "Báo cáo kết quả giao dịch cổ phiếu của người nội bộ Tên" (HOSE).
    const big = /cổ đông lớn/.test(low) || /cổ đông lớn/.test((L[0] || '').toLowerCase());
    if (/không còn (?:là )?cổ đông lớn/.test(low)) { o.turn = 'out'; o.k = 'own'; } else if (/trở thành cổ đông lớn/.test(low)) { o.turn = 'in'; o.k = 'own'; } else if (big && !/đăng ký/.test(low) && o.k === 'done') o.k = 'own';
    const mt = /(đăng ký|đã)\s+(mua|bán)\s+(?:được\s+)?([\d.,]+)\s*(?:CP|cổ phiếu|CCQ)/i.exec(body);
    if (mt) { const q = qty(mt[3])[0], reg = /đăng ký/i.test(mt[1]), b = /mua/i.test(mt[2]); if (reg) { if (b && rb == null) rb = q; if (!b && rs == null) rs = q; } else { if (b && db == null) db = q; if (!b && ds == null) ds = q; } }
    if (!o.who) {
      const c = L.join(' '), m1 = /^(.{2,140}?)\s+(?:báo cáo|thông báo|đính chính|công bố|đăng ký|CBTT)\b/i.exec(c), m2 = /(?:của|cổ đông lớn|nội bộ|liên quan(?: đến| của)?(?: người nội bộ)?)\s*[-–:]?\s*([^-–]{3,120})$/i.exec(body), m3 = /^(.{3,90}?)\s+[-–]\s+/.exec(body);
      o.who = m1 && !/^(?:báo cáo|thông báo|đính chính)/i.test(m1[1]) ? m1[1] : m3 && !/^(?:báo cáo|thông báo|đính chính|công bố)/i.test(m3[1]) ? m3[1] : m2 ? m2[1] : '';
    }
    o.who = clean(o.who).replace(/^(?:Ông|Bà|ông|bà)\s+(?:\/\s*(?:bà|ông)\s+)?/, '').replace(/[.;,]+$/, '').slice(0, 140);
    if (COMPANY.test(o.who)) o.org = 1;
    // Người liên quan / tổ chức liên quan / cổ đông lớn / chính công ty mua lại.
    if (/mua lại (?:cổ phiếu|cp)|cổ phiếu quỹ/.test(low)) { o.kind = 'co'; o.side = 'buy'; }
    else if (/chứng chỉ quỹ|ccq/.test(low) || s.length > 3) o.kind = 'fund';
    else if (o.via || /liên quan/.test(low)) o.kind = 'rel';
    else if (big && !o.role) o.kind = 'big';
    if (/esop|phát hành|quyền mua|phân phối/.test(low)) o.issue = 1;
    if (/đính chính/.test(low)) o.fix = 1;
    const B = o.k === 'reg' ? rb : db, S = o.k === 'reg' ? rs : ds;
    if (o.kind !== 'co') o.side = (B > 0 && S > 0) || (B === 0 && S === 0) ? 'both' : B > 0 ? 'buy' : S > 0 ? 'sell' : null;
    if (!o.side || o.side === 'both') { // đã mua / bán được 0 cổ phiếu: hướng lấy theo lượng đăng ký
      const one = rb > 0 && !(rs > 0) ? 'buy' : rs > 0 && !(rb > 0) ? 'sell' : null;
      if (one && !(B > 0) && !(S > 0)) o.side = one; else if (o.side === 'both' && !(B > 0)) o.side = null;
    }
    const pick = function (b, z) { return o.side === 'buy' ? b : o.side === 'sell' ? z : o.side === 'both' ? null : (b != null ? b : z); };
    if (o.side === 'both') { o.nb = B; o.ns = S; }
    const g = pick(rb, rs), h = pick(db, ds); if (g != null) o.reg = g; if (h != null) o.did = h;
    // Thiếu chữ mua / bán nhưng có trước và sau (thường ở báo cáo cổ đông lớn): chênh lệch là lượng đã giao dịch.
    if (o.k !== 'reg' && o.did == null && o.side !== 'both' && o.a != null && o.b != null) { const e = o.b - o.a; if (e) { o.side = e > 0 ? 'buy' : 'sell'; o.did = Math.abs(e); } else if (o.reg != null) o.did = 0; }
    // Trước ± đã giao dịch phải bằng sau; lệch thì ghi cờ để trang nói rõ, không tự sửa.
    if (o.did != null && o.a != null && o.b != null && (o.side === 'buy' || o.side === 'sell') && Math.abs(o.a + (o.side === 'buy' ? o.did : -o.did) - o.b) > 1) o.odd = 1;
    if (o.reg == null && o.did == null && o.side !== 'both') o.need = 1;
    return o;
  }

  // Khóa so tên: bỏ dấu cách thừa, ngoặc, viết tắt công ty, không phân biệt hoa thường.
  const nameKey = function (n) { return clean(n).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/công ty cổ phần|công ty cp|ctcp/g, 'ctcp').replace(/công ty tnhh|cty tnhh/g, 'tnhh').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); };
  function parseHolders(rows) {
    const by = {};
    (rows || []).forEach(function (r) {
      const n = clean(r && r.shareholderName), q = +r.numberOfShares; if (!n || !(q >= 0)) return;
      const k = nameKey(n), x = { n: n, r: clean(r.roleType), q: q, p: +r.ownershipPct >= 0 ? +r.ownershipPct : null, g: +r.groupPct > 0 ? +r.groupPct : null, d: String(r.effectiveDate || '').slice(0, 10), org: r.shareholderType === 'COMPANY' ? 1 : 0 }, o = by[k];
      if (!o || x.d > o.d || (x.d === o.d && /cổ đông lớn/i.test(o.r) && !/cổ đông lớn/i.test(x.r))) by[k] = x;
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.q - a.q; });
  }
  const holderOf = function (list, who) { const k = nameKey(who); return (list || []).filter(function (h) { return nameKey(h.n) === k; })[0] || null; };

  const newer = function (a, b) { return a.d === b.d ? (a.t < b.t ? 1 : a.t > b.t ? -1 : +b.id - +a.id) : a.d < b.d ? 1 : -1; };
  function parseAll(rows) { const seen = {}; return (rows || []).map(parse).filter(function (o) { if (!o || seen[o.id]) return false; seen[o.id] = 1; return true; }).sort(newer); }

  // Cộng theo mã trong n ngày: số lần, lượng đăng ký, lượng đã giao dịch. Không cộng quyền mua, ESOP, công ty tự mua lại, chứng chỉ quỹ, bản đính chính.
  function sum(rows, from) {
    const z = { regBuy: 0, regSell: 0, buy: 0, sell: 0, nRegBuy: 0, nRegSell: 0, nBuy: 0, nSell: 0, need: 0, n: 0 };
    (rows || []).forEach(function (o) {
      if (o.d < from || o.issue || o.fix || o.kind === 'co' || o.kind === 'fund') return;
      z.n++; if (o.need) { z.need++; return; }
      const add1 = function (side, q) { if (!(q > 0)) return; const K = (o.k === 'reg' ? 'reg' : '') + (side === 'buy' ? 'Buy' : 'Sell'), key = o.k === 'reg' ? K : side; z[key] += q; z['n' + (o.k === 'reg' ? 'Reg' : '') + (side === 'buy' ? 'Buy' : 'Sell')]++; };
      if (o.side === 'both') { add1('buy', o.nb); add1('sell', o.ns); } else if (o.side) add1(o.side, o.k === 'reg' ? o.reg : o.did);
    });
    return z;
  }

  async function get(path) {
    let err;
    for (const h of HOSTS) {
      try { const r = await fetch(h + path); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); if (!Array.isArray(j.data)) throw new Error('dữ liệu lạ'); return j; } catch (e) { err = e; }
    }
    throw err;
  }
  async function news(q, size, page) { return get('news?q=' + encodeURIComponent('locale:VN~newsType:' + TYPES + (q ? '~' + q : '')) + '&sort=newsDate:desc&size=' + size + '&page=' + (page || 1) + '&fields=' + FIELDS); }
  const mem = {}, TTL = 10 * 60000;
  function once(key, run) {
    const c = mem[key]; if (c && (c.busy || Date.now() - c.at < TTL)) return c.p;
    const e = mem[key] = { at: Date.now(), busy: true };
    e.p = run().then(function (v) { e.busy = false; e.at = Date.now(); return v; }, function (x) { if (mem[key] === e) delete mem[key]; throw x; });
    return e.p;
  }
  function recent(days) {
    const from = add(today(), -(days || 30));
    return once('m' + from, async function () {
      let all = [], p = 1, j;
      do { j = await news('newsDate:gte:' + from, 500, p); all = all.concat(j.data); p++; } while (j.data.length && p <= (j.totalPages || 1) && p <= 8);
      return parseAll(all);
    });
  }
  const symbol = function (s) { return once('s' + s, function () { return news('tagCodes:' + s, 100).then(function (j) { return parseAll(j.data).filter(function (o) { return o.s === s; }); }); }); };
  const holders = function (s) { return once('h' + s, function () { return get('shareholders?q=' + encodeURIComponent('code:' + s) + '&sort=effectiveDate:desc&size=300').then(function (j) { return parseHolders(j.data); }); }); };

  VST.insider = { parse: parse, parseAll: parseAll, parseHolders: parseHolders, holderOf: holderOf, nameKey: nameKey, sum: sum, qty: qty, recent: recent, symbol: symbol, holders: holders, today: today, add: add, cap: cap };
})(typeof window !== 'undefined' ? window : globalThis);
