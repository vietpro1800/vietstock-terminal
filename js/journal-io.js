// Nhật ký lệnh — xuất / nhập CSV và sao lưu (thêm vào VST.journal; thuần, chạy được trong Node).
// CSV của trang: mỗi dòng một dòng sổ, giá theo đồng (phái sinh theo điểm). Nhập được cả sao kê có cột Ngày, Mã, Mua/Bán, Khối lượng, Giá (có thể kèm Phí, Thuế)
// và file "Xuất CSV" của Danh mục giả lập, Quant (mỗi dòng một lượt mua rồi bán: Ngày mở / Giá mở / Ngày đóng / Giá đóng…).
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const J = VST.journal;

  const HEAD = ['Ngày', 'Mã', 'Loại', 'Giá (đồng)', 'Khối lượng', 'Phí và thuế', 'Cắt lỗ', 'Chốt lời', 'Chiến lược', 'Lý do', 'Cảm xúc', 'Lý do bán', 'Ghi chú'];
  function out(v, deriv) { return v == null ? '' : deriv ? String(v) : String(Math.round(v * 1000 * 100) / 100); }
  function cell(v) {
    let t = v == null ? '' : String(v);
    if (/^[=+@\t]|^-(?![\d.])/.test(t)) t = "'" + t; // chữ bắt đầu bằng = + @ - không để Excel hiểu là công thức
    return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }
  function csvOf(rows) { return '\ufeff' + rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n'); }
  function toCsv(fills) {
    const rows = fills.slice().sort(function (a, b) { return a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1; }).map(function (f) {
      const d = J.kindOf(f.sym) === 'deriv';
      return [f.date, f.sym, J.SIDES[f.side], out(f.price, d), f.qty || '', f.fee == null ? '' : f.fee, out(f.stop, d), out(f.target, d), f.setup || '', f.reason || '',
        J.labelOf(J.MOODS, f.mood), J.labelOf(J.EXITS, f.exit), f.note || ''];
    });
    return csvOf([HEAD].concat(rows));
  }
  // Lệnh đã đóng, mỗi dòng một vị thế (để tự phân tích trong Excel).
  function tradesCsv(trades) {
    const r2 = function (x) { return x == null || !isFinite(x) ? '' : Math.round(x * 100) / 100; };
    return csvOf([['Mã', 'Chiều', 'Ngày vào', 'Ngày ra', 'Số phiên', 'Khối lượng', 'Giá vào TB (đồng)', 'Giá ra TB (đồng)', 'Phí và thuế', 'Lãi lỗ (đ)', 'Lãi lỗ (%)', 'Bội số R', 'Chiến lược', 'Ngành', 'Lý do bán']]
      .concat(trades.map(function (t) {
        const d = t.kind === 'deriv';
        return [t.sym, t.side > 0 ? 'Mua' : 'Bán khống', t.openDate, t.closeDate, t.sess, t.qty, out(t.avgIn, d), out(t.avgOut, d), Math.round(t.fees + t.tax), t.pnl, r2(t.pct * 100), r2(t.R), t.setup, t.sector, J.labelOf(J.EXITS, t.exit)];
      })));
  }

  // ---------- Đọc bảng chữ ----------
  function table(text) {
    const s = String(text || '').replace(/^\ufeff/, '');
    const head = s.split(/\r?\n/).slice(0, 15).join('\n');
    const count = function (c) { return head.split(c).length - 1; };
    const sep = count('\t') ? '\t' : count(';') > count(',') ? ';' : ',';
    const rows = [];
    let row = [], cur = '', q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
      if (c === '"' && !cur.trim()) { q = true; cur = ''; }
      else if (c === sep) { row.push(cur.trim()); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur.trim()); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur || row.length) { row.push(cur.trim()); rows.push(row); }
    return rows.filter(function (r) { return r.some(Boolean); });
  }
  const NAMES = {
    date: /^(ngay|ngay (giao dich|gd|khop|khop lenh|dat|dat lenh)|thoi gian|thoi gian khop|date|trade date)$/,
    sym: /^(ma|ma (ck|cp|chung khoan|co phieu|cw)|chung khoan|co phieu|symbol|ticker)$/,
    side: /^(loai|loai (lenh|gd|giao dich|mua ban)|mua ban|lenh mua ban|m b|b s|lenh|chieu|giao dich|side|type)$/,
    price: /^(gia|gia (khop|khop tb|khop lenh|tb|trung binh|khop trung binh|dong|vnd|giao dich)|price)$/,
    qty: /^(khoi luong|kl|klgd|kl khop|kl khop lenh|khoi luong khop|khoi luong khop lenh|khoi luong giao dich|so luong|so luong khop|sl|sl khop|so cp|so co phieu|quantity|qty|volume)$/,
    fee: /^(phi|phi (va thue|thue|gd|giao dich|mua ban|dong|vnd)|tong phi|fee)$/, tax: /^(thue|thue (tncn|ban|dong|vnd)|tax)$/,
    stop: /^(cat lo|gia cat lo|stop)$/, target: /^(chot loi|gia chot loi|muc tieu|target)$/, setup: /^(chien luoc|mau|mau hinh|setup|strategy)$/,
    reason: /^(ly do|ly do (vao|mua)|reason)$/, mood: /^(cam xuc)$/, exit: /^(ly do ban)$/, note: /^(ghi chu|note)$/,
    status: /^(trang thai|trang thai lenh|tinh trang|status)$/,
    inDate: /^ngay (mua|mo|vao)$/, inPrice: /^gia (mua|mo|vao)$/, outDate: /^ngay (ban|dong|ra)$/, outPrice: /^gia (ban|ra)$/,
  };
  const norm = function (h) { return J.plain(h).replace(/[^a-z0-9]+/g, ' ').trim(); };
  function header(rows) {
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const map = {}, all = {};
      rows[i].forEach(function (h, k) {
        const n = norm(h);
        Object.keys(NAMES).forEach(function (id) { if (NAMES[id].test(n)) { if (map[id] == null) map[id] = k; (all[id] = all[id] || []).push(k); } });
      });
      if (map.sym == null || map.qty == null) continue;
      // Sổ lệnh có cả cột đặt và cột khớp ("Khối lượng" + "KL khớp"): lấy cột khớp.
      ['qty', 'price'].forEach(function (id) { const k = (all[id] || []).filter(function (c) { return /khop/.test(norm(rows[i][c])); })[0]; if (k != null) map[id] = k; });
      // Nhiều cột giống cột Mua/Bán ("Loại lệnh" ghi LO/MP, "Mua/Bán" ghi Mua/Bán): lấy cột mà các dòng dưới đọc ra mua hay bán.
      if ((all.side || []).length > 1) {
        const body = rows.slice(i + 1, i + 21);
        const score = function (c) { return body.filter(function (r) { return sideOf(r[c] || ''); }).length; };
        map.side = all.side.reduce(function (best, c) { return score(c) > score(best) ? c : best; }, map.side);
      }
      if (map.inDate != null && map.inPrice != null) {
        if (map.outPrice == null && map.price != null) map.outPrice = map.price; // "Giá đóng" bỏ dấu trùng "Giá (đồng)"
        return { at: i, map: map, round: true };
      }
      if (map.date != null && map.price != null && map.side != null) return { at: i, map: map, round: false, dong: /đồng|vnd/i.test(rows[i][map.price]) };
    }
    return null;
  }
  function sideOf(s) {
    const n = norm(s);
    if (/thuong|chia tach|co tuc (bang )?co phieu|quyen/.test(n)) return 'X';
    if (/co tuc/.test(n)) return 'D';
    if (/doi/.test(n)) return 'M';
    if (/\bban\b|^b$|^s$|sell|short/.test(n) && !/\bmua\b/.test(n)) return 'S';
    if (/\bmua\b|^m$|buy|long/.test(n)) return 'B';
    return null;
  }
  const idOf = function (list, label) { const n = norm(label), x = n && list.filter(function (y) { return norm(y.label) === n; })[0]; return x ? x.id : ''; };
  const key = function (f) { return [f.date, f.sym, f.side, f.price || 0, f.qty || 0, f.stop && f.side === 'M' ? f.stop : ''].join('|'); };

  // → { fills: dòng mới, dup: số dòng đã có trong sổ, bad: [{ row, text }], kind } hoặc { error }
  function parseCsv(text, existing, now) {
    const rows = table(text);
    if (!rows.length) return { error: 'File trống.' };
    const h = header(rows);
    if (!h) return { error: 'Không nhận ra các cột. File cần có hàng tiêu đề với các cột Ngày, Mã, Loại (Mua / Bán), Khối lượng, Giá.' };
    const m = h.map, bad = [], fills = [];
    let skipped = 0;
    let at = now || Date.now();
    const get = function (r, k) { return m[k] == null ? '' : r[m[k]] || ''; };
    // Cột Mua/Bán một chữ: "M"/"B" là Mua/Bán (kiểu Việt), nhưng file chỉ có "B"/"S" là Buy/Sell (kiểu tiếng Anh) thì B = Mua.
    const letters = {};
    if (m.side != null) rows.slice(h.at + 1).forEach(function (r) { const v = norm(r[m.side] || ''); if (v.length === 1) letters[v] = true; });
    const buyB = letters.b && letters.s && !letters.m;
    rows.slice(h.at + 1).forEach(function (r, i) {
      const no = h.at + i + 2, sym = get(r, 'sym').toUpperCase().replace(/^'/, '').replace(/^(HOSE|HSX|HNX|UPCOM):/, '');
      if (!sym || /^(tong|cong)/.test(norm(get(r, 'sym')))) return;
      const deriv = J.kindOf(sym) === 'deriv';
      const px = function (v) { return J.parsePrice(v, { deriv: deriv, cw: J.kindOf(sym) === 'cw', dong: h.dong }); };
      const add = function (raw, what) {
        const f = J.cleanFill(Object.assign({ sym: sym, at: at++ }, raw));
        if (f) fills.push(f); else bad.push({ row: no, text: (sym || 'Dòng trống') + ': ' + what });
        return f;
      };
      if (h.round) {
        const short = /khong|short/.test(norm(get(r, 'side'))), qty = Math.abs(J.parseNum(get(r, 'qty')) || 0);
        const a = add({ side: short ? 'S' : 'B', date: get(r, 'inDate'), price: px(get(r, 'inPrice')), qty: qty, setup: get(r, 'setup') }, 'thiếu ngày mua, giá mua hoặc khối lượng');
        const od = J.parseDate(get(r, 'outDate'));
        if (a && od) add({ side: short ? 'B' : 'S', date: od, price: px(get(r, 'outPrice')), qty: qty, note: get(r, 'reason') }, 'thiếu giá bán');
        return;
      }
      // Sổ lệnh của công ty chứng khoán có cả lệnh hủy / bị từ chối / chưa khớp (khối lượng khớp 0): bỏ qua, không coi là dòng lỗi.
      if (!(J.parseNum(get(r, 'qty')) > 0) && /huy|tu choi|het hieu luc|chua khop|cho khop|cancel|reject|expired/.test(norm(get(r, 'status')))) { skipped++; return; }
      let side = sideOf(get(r, 'side'));
      if (buyB && norm(get(r, 'side')) === 'b') side = 'B';
      if (!side) { bad.push({ row: no, text: sym + ': không rõ mua hay bán' }); return; }
      const fee = J.parseNum(get(r, 'fee')), tax = J.parseNum(get(r, 'tax'));
      add({ side: side, date: get(r, 'date'), price: px(get(r, 'price')), qty: Math.abs(J.parseNum(get(r, 'qty')) || 0), fee: fee == null && tax == null ? null : (fee || 0) + (tax || 0),
        stop: px(get(r, 'stop')), target: px(get(r, 'target')), setup: get(r, 'setup'), reason: get(r, 'reason'), mood: idOf(J.MOODS, get(r, 'mood')), exit: idOf(J.EXITS, get(r, 'exit')), note: get(r, 'note') }, 'thiếu ngày, giá hoặc khối lượng');
    });
    // Sao kê thường xếp mới trước: đảo lại để thứ tự ghi trong ngày đúng chiều thời gian.
    if (fills.length > 1 && fills[0].date > fills[fills.length - 1].date) { const t = fills.map(function (f) { return f.at; }); fills.reverse().forEach(function (f, i) { f.at = t[i]; }); }
    const have = {};
    (existing || []).forEach(function (f) { have[key(f)] = (have[key(f)] || 0) + 1; });
    const fresh = fills.filter(function (f) { const k = key(f); if (have[k]) { have[k]--; return false; } return true; });
    return { fills: fresh, dup: fills.length - fresh.length, bad: bad, round: h.round, skipped: skipped };
  }

  // ---------- Sao lưu ----------
  function backup(state, nowIso) { return JSON.stringify({ app: J.APP, v: 1, at: nowIso || new Date().toISOString(), fills: state.fills, setups: state.setups, settings: state.settings, days: state.days || {} }, null, 1); }
  // → { state, at, lost } hoặc { error }
  function restore(text) {
    let raw;
    try { raw = JSON.parse(String(text || '').replace(/^\ufeff/, '')); } catch (e) { return { error: 'File không đọc được. Hãy chọn đúng file sao lưu .json đã tải từ trang này.' }; }
    if (!raw || raw.app !== J.APP || !Array.isArray(raw.fills)) return { error: 'Đây không phải file sao lưu của Nhật ký lệnh.' };
    const st = J.clean(raw);
    return { state: st, at: typeof raw.at === 'string' ? raw.at.slice(0, 10) : '', lost: raw.fills.length - st.fills.length };
  }

  // Chữ của file CSV: UTF-8 (có hoặc không BOM), UTF-16 (BOM FF FE); file Excel tiếng Việt lưu "CSV" thường theo bảng mã
  // Windows-1258 (dấu tách rời) — không đọc được theo UTF-8 thì đọc theo Windows-1258 rồi ghép dấu (NFC).
  function decodeBytes(u) {
    if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(u);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (e) { /* không phải UTF-8 */ }
    try { return new TextDecoder('windows-1258').decode(u).normalize('NFC'); } catch (e) { return new TextDecoder('utf-8').decode(u); }
  }

  Object.assign(J, { HEAD: HEAD, decodeBytes: decodeBytes, toCsv: toCsv, tradesCsv: tradesCsv, table: table, parseCsv: parseCsv, backup: backup, restore: restore });
})(typeof window !== 'undefined' ? window : globalThis);
