// Lãnh đạo, người liên quan, cổ đông lớn mua bán cổ phiếu Việt Nam (VST.insider): đọc công bố của HOSE, HNX, UPCoM. Hàm thuần + tải số.
// Nguồn: API finfo VNDirect (2 tên miền, CORS mở) /v4/news, newsType investor_trans_register (đăng ký) và investor_transaction (kết quả, đổi sở hữu),
//   và /v4/shareholders (đang nắm bao nhiêu, chức vụ, quan hệ).
//   HNX, UPCoM: nội dung công bố là chữ, đọc được đủ số. HOSE: số nằm trong tệp PDF quét ảnh, chữ chỉ có tên người và loại công bố → need = true,
//   web không đoán số: fill(công bố, { mã: [bản ghi Vietcap IQ] }) điền số từ bảng giao dịch nội bộ Vietcap IQ (company/<mã>/insider-transaction, máy chủ gọi hộ vì
//   nguồn không mở CORS: VST.InsiderNumberSource ở data.js), ghép theo mã, loại, tên người, ngày; src = 'iq'. Nguồn này chậm khoảng một phiên nên công bố mới nhất vẫn có thể thiếu.
//   parse(bản ghi) → { id, d: 'YYYY-MM-DD', t, s: mã, x: sàn, k: 'reg' | 'done' | 'own', side: 'buy' | 'sell' | 'both' | null, who, org, role, rel, via,
//                      reg, did, a: trước, ap, b: sau, bp (%), f: từ ngày, z: đến ngày, how, why, turn: 'in' | 'out', kind: 'in' | 'rel' | 'big' | 'co' | 'fund', need, url, title }
//   phase(o) đợt đăng ký đang ở đâu; mergeHolders(cổ đông, công bố, sự kiện chia) → danh sách đang nắm đã quy đổi.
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
    return String(html || '').replace(/\r|\n/g, ' ').replace(/\s*[-–]\s*(?=(?:Tên|Họ tên|Họ và tên|Chức vụ|Mã chứng khoán|Số lượng|Mục đích|Phương thức|Ngày|Quan hệ|Mối quan hệ|Tỷ lệ)[^<:]{0,90}:)/g, '\n').replace(/<br\s*\/?>|<\/(?:p|div|li|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').split('\n')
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

  // Tên người trong tiêu đề không có nội dung: phần sau dấu gạch, hoặc sau "của …". Chỉ ghi chung chung (người nội bộ…) thì trả ''.
  const GENERIC = /^(?:của\s+)?(?:các\s+)?(?:người|cổ đông|cđl|tổ chức có|chủ tịch|phó |thành viên|ủy viên|tổng giám đốc|giám đốc|kế toán|trưởng|báo cáo|thông báo|đính chính|công bố|giao dịch|cổ phiếu|quyền mua|đăng ký|đã |sở hữu|và |\/)/i;
  function nameInTitle(body) {
    const ps = body.split(/\s[-–]+\s*|\s*[-–]+\s/).map(clean).filter(Boolean), of = function (p) { const m = /\b(?:của|cho nhà đầu tư chiến lược)\s+((?:ông|bà|CTCP|Công ty|Tổng|Quỹ|Ngân hàng|Tập đoàn|Công đoàn|Cty)\b.{3,120})$/i.exec(p) || /\b(?:cổ đông lớn|người nội bộ|liên quan đến người nội bộ)\s+(.{3,90})$/i.exec(p); return m && !GENERIC.test(m[1]) ? m[1] : ''; };
    if (ps[0] && !GENERIC.test(ps[0]) && ps.length > 1) return ps[0];
    const a = of(ps[0] || ''); if (a) return a;
    for (let i = 1; i < ps.length; i++) if (!GENERIC.test(ps[i])) return ps[i];
    return '';
  }

  function parse(r) {
    const title = clean(r && r.newsTitle), tag = String(r && r.tagCodes || '').split(',')[0].trim(), m0 = /^([A-Z0-9]{3,9})\s*[:\-–]\s*/.exec(title);
    const s = m0 ? m0[1] : tag; if (!/^[A-Z0-9]{3,9}$/.test(s) || !/^\d{4}-\d\d-\d\d/.test(String(r.newsDate))) return null;
    const body = (m0 ? title.slice(m0[0].length) : title).replace(/^Bất thường khác\s*:\s*/i, ''), low = body.toLowerCase(), L = lines(r.newsContent);
    const o = { id: String(r.newsId), d: String(r.newsDate).slice(0, 10), t: String(r.newsTime || '').slice(0, 5), s: s, x: r.newsSource === 'UPCOM' ? 'UPCoM' : String(r.newsSource || ''),
      k: r.newsType === 'investor_trans_register' ? 'reg' : 'done', side: null, who: '', kind: 'in', url: /^https:\/\//.test(r.newsUrl || '') ? r.newsUrl : '', title: title };
    let rb = null, rs = null, db = null, ds = null;
    L.forEach(function (l) {
      const i = l.indexOf(':'); if (i < 3) return;
      const k = l.slice(0, i).toLowerCase(), v = l.slice(i + 1).trim(); if (!v) return;
      if (/^(?:họ (?:và )?)?tên (?:của )?(?:cá nhân|tổ chức|nhà đầu tư|người|cổ đông)[^:]*(?:thực hiện|giao d[iị]ch|đầu tư)/.test(k) && !/liên quan/.test(k)) { o.who = o.who || v; if (/tổ chức/.test(k) && !/cá nhân/.test(k)) o.org = 1; return; }
      if (/^(?:họ )?tên .*(?:người có liên quan|nclq|người nội bộ)/.test(k)) { o.via = v; return; }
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
    const big = /cổ đông lớn|cđl/.test(low) || /cổ đông lớn/.test((L[0] || '').toLowerCase());
    if (/không còn (?:là )?cổ đông lớn/.test(low)) { o.turn = 'out'; o.k = 'own'; } else if (/trở thành cổ đông lớn/.test(low)) { o.turn = 'in'; o.k = 'own'; } else if (big && !/đăng ký/.test(low) && o.k === 'done') o.k = 'own';
    const mt = /(đăng ký|đã)\s+(mua|bán)\s+(?:được\s+)?([\d.,]+)\s*(?:CP|cổ phiếu|CCQ)/i.exec(body);
    if (mt) { const q = qty(mt[3])[0], reg = /đăng ký/i.test(mt[1]), b = /mua/i.test(mt[2]); if (reg) { if (b && rb == null) rb = q; if (!b && rs == null) rs = q; } else { if (b && db == null) db = q; if (!b && ds == null) ds = q; } }
    if (!o.who) {
      const m1 = /^(.{2,140}?)\s+(?:báo cáo|thông báo|đính chính|công bố|đăng ký|CBTT)\b/i.exec(L.join(' '));
      o.who = m1 && !/^(?:báo cáo|thông báo|đính chính)/i.test(m1[1]) ? m1[1] : nameInTitle(body);
    }
    const w = /^([^,]{3,60}?)\s*[,–]\s*((?:Phó |Quyền )?(?:Chủ tịch|Thành viên|Ủy viên|TV |Tổng Giám|Giám đốc|Trưởng|Kế toán|Người phụ trách|Thư ký|TGĐ|GĐ|Phó).*)$/i.exec(clean(o.who)); // "Trần Văn Tuấn, Chủ tịch HĐQT"
    if (w) { o.who = w[1]; o.role = o.role || w[2]; }
    o.who = clean(o.who).replace(/^của\s+/i, '').replace(/^(?:Ông|Bà|ông|bà)\s+(?:\/\s*(?:bà|ông)\s+)?/, '').replace(/[.;,]+$/, '').slice(0, 140);
    if (COMPANY.test(o.who)) o.org = 1;
    // Người liên quan / tổ chức liên quan / cổ đông lớn / chính công ty mua lại.
    if (/mua lại (?:cổ phiếu|cp)|cổ phiếu quỹ/.test(low)) { o.kind = 'co'; o.side = /\bbán\b/.test(low) ? 'sell' : 'buy'; }
    else if (/chứng chỉ quỹ|ccq/.test(low) || s.length > 3) o.kind = 'fund';
    else if (o.via || /liên quan/.test(low)) o.kind = 'rel';
    else if (big && !o.role) o.kind = 'big';
    if (/esop|phát hành|quyền mua|phân phối|chào bán|chào mua công khai/.test(low)) o.issue = 1;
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

  // Đợt đăng ký đang ở đâu so với hôm nay: 'wait' chưa tới ngày, 'on' đang trong thời gian giao dịch, 'end' đã hết hạn; không có ngày thì ''.
  function phase(o, now) { if (o.k !== 'reg' || (!o.f && !o.z)) return ''; const n = now || today(); return o.f && n < o.f ? 'wait' : o.z && n > o.z ? 'end' : 'on'; }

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
  // Số cổ phần VNDirect ghi tại ngày d chưa tính các lần chia cổ phiếu sau đó: nhân theo tỷ lệ cổ tức cổ phiếu, cổ phiếu thưởng (events) → est = 1, là số ước tính.
  // Công bố mới hơn ngày đó thì lấy số "sau giao dịch" trong công bố (src = 1). Cổ đông lớn cũ quá 24 tháng mà dưới 5% thì bỏ.
  function mergeHolders(list, news, events, now) {
    const n = now || today(), old = add(n, -730), last = {};
    (news || []).slice().sort(newer).forEach(function (o) { if (o.b != null && o.who && !o.odd) { const k = nameKey(o.who); if (!last[k]) last[k] = o; } });
    const ev = (events || []).filter(function (e) { return (e.type === 'STOCKDIV' || e.type === 'KINDDIV') && +e.ratio > 0 && e.effectiveDate; }), seen = {};
    const out = (list || []).map(function (h) {
      const k = nameKey(h.n), o = last[k], x = Object.assign({}, h); seen[k] = 1;
      if (o && (o.z || o.d) > h.d) { x.q = o.b; x.p = o.bp != null ? o.bp : null; x.d = o.z || o.d; x.src = 1; delete x.g; }
      let f = 1; ev.forEach(function (e) { const d = String(e.effectiveDate).slice(0, 10); if (d > x.d && d <= n) f *= 1 + e.ratio / 100; });
      if (f > 1) { x.q = Math.round(x.q * f); if (x.p != null && !x.src) x.p *= f; else if (x.src) x.p = o.bp != null ? o.bp : null; x.est = 1; }
      return x;
    });
    Object.keys(last).forEach(function (k) { const o = last[k]; if (!seen[k] && o.b > 0) out.push({ n: o.who, r: o.role || (o.via ? (o.rel ? o.rel + ' của ' : 'Liên quan ') + o.via : 'Cổ đông lớn'), q: o.b, p: o.bp != null ? o.bp : null, d: o.z || o.d, org: o.org ? 1 : 0, src: 1 }); });
    return out.filter(function (h) { return h.q > 0 && (!/cổ đông lớn/i.test(h.r) || h.d >= old || h.p >= 5); }).sort(function (a, b) { return b.q - a.q; });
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

  // ---- Số của HOSE từ Vietcap IQ ----
  // Một dòng insider-transaction → { d, k: 'reg' | 'done', side, who, org, role, rel, via, reg, did, a, b, bp, f, z }. Nguồn ghi 0 khi không có số → null.
  const bare = function (n) { return nameKey(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/mot thanh vien/g, 'mtv').replace(/thuong mai co phan/g, 'tmcp').replace(/^tong (?:ctcp|cong ty) /, 'tct ').replace(/^(?:ctcp|tnhh|ong|ba|quy) /, ''); };
  function iqRow(x) {
    const num = function (v) { return v != null && isFinite(+v) ? Math.round(+v) : 0; }, d10 = function (v) { return /^\d{4}-\d\d-\d\d/.test(String(v || '')) ? String(v).slice(0, 10) : null; };
    const d = d10(x && x.publicDate), side = x && x.actionTypeCode === 'B' ? 'buy' : x && x.actionTypeCode === 'S' ? 'sell' : null; if (!d || !side) return null;
    const reg = num(x.shareRegister), q = Math.abs(num(x.shareAcquire)), a = num(x.shareBeforeTrade), b = num(x.shareAfterTrade), isReg = /^đăng k/i.test(clean(x.tradeStatusVi)), pct = +x.ownershipAfterTrade > 0 ? +(x.ownershipAfterTrade * 100).toFixed(4) : null;
    const o = { d: d, k: isReg ? 'reg' : 'done', side: side, who: clean(x.traderOrganNameVi || x.traderNameVi), f: d10(x.startDate), z: d10(x.endDate) }; if (!o.who) return null;
    if (x.traderOrganNameVi) o.org = 1; if (clean(x.traderPositionVi)) o.role = clean(x.traderPositionVi).replace(/\//g, ', ');
    const via = clean(x.relativeNameVi), role = clean(x.roleNameVi); if (via && role !== via && role.slice(-via.length) === via) { o.via = via; o.rel = clean(role.slice(0, -via.length)); }
    if (reg > 0) o.reg = reg; if (a > 0) o.a = a;
    if (isReg) return reg > 0 ? o : null;
    // Đã xong: lượng bằng 0 chỉ tin khi có đăng ký và số trước bằng số sau (không mua / bán được cổ phiếu nào); còn lại coi như nguồn thiếu.
    if (!q && !(reg > 0 && a > 0 && a === b)) return null;
    o.did = q; if (b > 0 || (side === 'sell' && a > 0 && a === q)) { o.b = b; if (pct != null) o.bp = pct; else if (!b) o.bp = 0; }
    if (o.a == null && o.b != null && side === 'buy' && o.b === q) o.a = 0;
    return o;
  }
  // Điền số cho công bố còn thiếu (need). Cùng mã, cùng loại, ngày công bố lệch tối đa 4 ngày, đúng tên người. Công bố ghi nhiều người thì tách mỗi người một dòng.
  // Một dòng số chỉ thuộc về công bố gần ngày nhất của người đó (quỹ báo cáo vài ngày một lần). Cùng ngày có nhiều dòng khác nhau: một công bố thì tách thành từng dòng, nhiều công bố thì để thiếu.
  // Trả danh sách mới; không sửa danh sách cũ. Người không thấy ở nguồn vẫn để thiếu, không đoán.
  function fill(list, by) {
    const cache = {}, gap = function (a, b) { return Math.abs(Date.parse(a) - Date.parse(b)) / 86400000; }, rows = function (s) { return cache[s] || (cache[s] = ((by && by[s]) || []).map(iqRow).filter(Boolean)); }, out = [];
    // Người thì phải trùng hẳn tên; tổ chức cho phép tên này nằm trọn trong tên kia (nguồn viết tắt, thêm "- CTCP"…).
    const same = function (a, b, org) { const x = ' ' + a + ' ', y = ' ' + b + ' '; return a === b || (org && Math.min(a.length, b.length) >= 10 && (x.indexOf(y) >= 0 || y.indexOf(x) >= 0)); };
    const kd = function (o) { return o.k === 'reg' ? 'reg' : 'done'; }, bySym = {}; (list || []).forEach(function (o) { if (o.need) (bySym[o.s] = bySym[o.s] || []).push(o); });
    const about = function (o, r) { return o.k && kd(o) === r.k && o.who.split(/\s*[,;]\s*/).concat(o.who).some(function (n) { return n && same(bare(r.who), bare(n), r.org); }); };
    const find = function (o, n) { const k = bare(n); if (!k) return [];
      const g = function (r) { return gap(r.d, o.d); }, l = rows(o.s).filter(function (r) { return r.k === kd(o) && g(r) <= 4 && same(bare(r.who), k, r.org) && !bySym[o.s].some(function (p) { return about(p, r) && gap(r.d, p.d) < g(r); }); });
      const min = Math.min.apply(null, l.map(g)), seen = {}, top = l.filter(function (r) { const key = [r.side, r.reg, r.did, r.a, r.b].join('|'); if (g(r) !== min || seen[key]) return false; seen[key] = 1; return true; });
      return top.length > 1 && bySym[o.s].filter(function (p) { return p.d === o.d && about(p, top[0]); }).length > 1 ? [] : top;
    };
    const put = function (o, r, extra) {
      const x = Object.assign({}, o, extra || {}); delete x.need; x.src = 'iq'; x.side = r.side;
      ['reg', 'did', 'a', 'b', 'bp', 'f', 'z'].forEach(function (k) { if (r[k] != null) x[k] = r[k]; }); ['role', 'rel', 'via', 'org'].forEach(function (k) { if (!x[k] && r[k]) x[k] = r[k]; });
      if (x.did != null && x.a != null && x.b != null && Math.abs(x.a + (x.side === 'buy' ? x.did : -x.did) - x.b) > 1) x.odd = 1;
      return x;
    };
    (list || []).forEach(function (o) {
      if (!o.need || !rows(o.s).length || o.kind === 'co') { out.push(o); return; }
      const names = o.who.split(/\s*[,;]\s*/).filter(Boolean), one = function () { const l = find(o, o.who); if (!l.length) out.push(o); l.forEach(function (r, i) { out.push(put(o, r, i ? { id: o.id + '-' + (i + 1) } : null)); }); };
      if (names.length < 2) { one(); return; }
      const hit = names.map(function (n) { return find(o, n); }), left = names.filter(function (n, i) { return !hit[i].length; });
      if (left.length === names.length) { one(); return; }
      hit.forEach(function (l, i) { l.forEach(function (r, j) { out.push(put(o, r, { id: o.id + '-' + (i + 1) + (j ? '-' + (j + 1) : ''), who: names[i] })); }); }); if (left.length) out.push(Object.assign({}, o, { who: left.join(', ') }));
    });
    return out;
  }
  // Các mã có công bố HOSE thiếu số, mới nhất trước.
  const lacking = function (list) { const seen = {}, l = []; (list || []).forEach(function (o) { if (o.need && o.x === 'HOSE' && o.kind !== 'co' && /^[A-Z0-9]{3}$/.test(o.s) && !seen[o.s]) { seen[o.s] = 1; l.push(o.s); } }); return l; };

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

  const splits = function (s) { return once('e' + s, function () { return get('events?q=' + encodeURIComponent('code:' + s + '~locale:VN~type:STOCKDIV,KINDDIV') + '&sort=effectiveDate:desc&size=60&fields=type,effectiveDate,ratio').then(function (j) { return j.data; }); }); };

  VST.insider = { parse: parse, parseAll: parseAll, parseHolders: parseHolders, holderOf: holderOf, nameKey: nameKey, sum: sum, qty: qty, recent: recent, symbol: symbol, holders: holders, splits: splits, mergeHolders: mergeHolders, iqRow: iqRow, fill: fill, lacking: lacking, phase: phase, today: today, add: add, cap: cap };
})(typeof window !== 'undefined' ? window : globalThis);
