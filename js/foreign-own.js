// Tỷ lệ sở hữu nước ngoài của một cổ phiếu theo từng phiên: hàm thuần, không DOM, không mạng; chạy được trong Node và trên máy chủ MCP.
// Dùng ở đường % của thẻ Khối ngoại trong Tổng quan mã (vẽ: js/foreign-card.js) và công cụ MCP ho_so_ma mục khoi_ngoai. Lấy số: ForeignSource.getOwnership (js/data.js).
//
// Nguồn (VNDirect /v4/foreigns, từ 30/08/2018) chỉ cho room: totalRoom = số CP nước ngoài được nắm tối đa, currentRoom = số CP còn được mua. Nắm giữ = totalRoom − currentRoom.
// Tỷ lệ = nắm giữ / số cổ phiếu CỦA LÚC ĐÓ (chia cho số cổ phiếu hôm nay thì sai mọi năm trước lần chia tách, phát hành). Số cổ phiếu lúc đó = vốn hóa / giá đóng cửa chưa điều chỉnh.
// Hai số đổi lệch ngày: vốn hóa đổi từ ngày không hưởng quyền, room đổi sau đó vài tuần khi cổ phiếu mới về → mỗi đoạn totalRoom không đổi dùng đúng một số cổ phiếu, là số gặp nhiều nhất trong đoạn.
// Số hỏng của nguồn đã gặp (đo 30/12/2026, đối chiếu FiinPro) và cách xử lý; ngày không chắc thì để trống, không đoán:
//   totalRoom = 0, currentRoom > 0  lẻ tẻ ở HNX, UPCoM (29/12/2023, 31/12/2024…) → dùng totalRoom liền trước.
//   totalRoom = 0, currentRoom < 0  mã không cho nước ngoài mua thêm (GVR, VEA…): nắm giữ = −currentRoom, nguồn chỉ ghi vài ngày. Cả hai bằng 0 → không có số.
//   currentRoom = 0                  hết room thật (ACB, MWG) hoặc nguồn quên ghi (HPG 18/06/2021, VCR từ 16/09/2026) → chỉ tin khi phiên có số gần nhất đã dùng từ 97% room.
//   currentRoom > totalRoom          totalRoom chưa cập nhật (VND 02–09/08/2021) → bỏ.
//   totalRoom nhảy mà currentRoom đứng yên (GVR 9/2018: room 4 tỷ, còn lại vẫn số cũ) → bỏ tới khi hai số khớp lại.
//   đứng yên trong lúc khối ngoại vẫn mua bán (IDC 11/2018) → bỏ cả quãng đứng yên, trừ mã đang hết room.
//   lệch hẳn một khối lớn (từ 6% room) không có mua bán tương ứng rồi về lại (BSR 19/12/2018 – 19/06/2023 cao hơn thật 38%, BCM 10/2018 – 09/2019) → bỏ quãng giữa.
//   nhảy lên / xuống rồi về chỗ cũ trong 1–2 phiên (VIC 26/12/2019) → bỏ.
//
// Mẫu số là cổ phiếu niêm yết (gồm cả cổ phiếu quỹ) như cách tính room và như FiinPro; vốn hóa của nguồn trừ cổ phiếu quỹ nên tỷ lệ room ra 49,3%, 51,8%…:
// khi nhỉnh hơn một mức quen thuộc (20, 30, 49, 100%) dưới 8% thì lấy đúng mức đó.
//
// held(recs)            recs: [{ date, totalRoom, currentRoom, netVol (mua − bán, để nhận ra số đứng yên; không có thì bỏ qua bước này) }] cũ → mới → [{ date, total, held (null = không có số) }]
// samples(recs)         → các ngày cần hỏi vốn hóa và giá (vài ngày mỗi đoạn totalRoom)
// build(recs, shares)   shares: { ngày: số cổ phiếu } → [{ date, own, limit }] theo %, chỉ ngày có số; limit = null khi nguồn ghi room bằng 0
// at(list, from, to)    → dòng cuối cùng trong khoảng ngày (để đặt vào cột tuần, tháng, quý), không có thì null
(function (root) {
  const VST = root.VST = root.VST || {};
  const FULL = 0.97, MAX_SAMPLES = 7;
  const has = (v) => v != null && isFinite(v);

  function held(recs) {
    let lastT = 0;
    const l = (recs || []).map(function (r) {
      const t = +r.totalRoom, c = +r.currentRoom, o = { date: r.date, total: null, held: null, cur: null };
      if (!has(r.totalRoom) || !has(r.currentRoom)) return o;
      if (t > 0) { lastT = o.total = t; o.cur = c; if (c === 0) o.zero = true; else if (c <= t * 1.001) o.held = Math.max(0, t - c); return o; }
      if (c > 0) { if (lastT && c <= lastT * 1.001) { o.total = lastT; o.cur = c; o.held = Math.max(0, lastT - c); } } // chỉ thiếu totalRoom ngày đó
      else if (c < 0) { o.total = 0; o.held = -c; }
      else o.total = 0;
      return o;
    });
    mismatch(l); full(l); frozen(l, recs); spikes(l); offset(l, recs);
    return l.map((o) => ({ date: o.date, total: o.total, held: o.held }));
  }

  // totalRoom vừa đổi mà currentRoom gần như đứng yên, làm số nắm giữ và tỷ lệ dùng room cùng nhảy → chưa khớp nhau.
  function mismatch(l) {
    let ok = null;
    l.forEach(function (o) {
      if (!(o.total > 0) || !(o.cur > 0) || o.held == null) return;
      if (ok && Math.abs(o.total - ok.total) > ok.total * 0.03) {
        const dT = Math.abs(o.total - ok.total), used = o.held / o.total, was = ok.held / ok.total;
        if (Math.abs(o.cur - ok.cur) < dT * 0.3 && Math.abs(used - was) > 0.05 && Math.abs(o.held - ok.held) > o.total * 0.05) { o.held = null; return; }
      }
      ok = { total: o.total, cur: o.cur, held: o.held };
    });
  }

  // Các phiên currentRoom = 0: xem phiên có số gần nhất ở hai bên đã gần hết room chưa.
  function full(l) {
    const used = (o) => (o.total > 0 && o.held != null ? o.held / o.total : null);
    for (let i = 0; i < l.length; i++) {
      if (!l[i].zero) continue;
      let j = i, a = i - 1, b;
      while (j + 1 < l.length && (l[j + 1].zero || used(l[j + 1]) == null)) j++;
      while (a >= 0 && used(l[a]) == null) a--;
      b = j + 1;
      const yes = (a >= 0 && used(l[a]) >= FULL) || (b < l.length && used(l[b]) >= FULL);
      for (let k = i; k <= j; k++) if (l[k].zero) { if (yes) l[k].held = l[k].total; delete l[k].zero; }
      i = j;
    }
  }

  // Khối ngoại mua khác bán ở ít nhất 5 phiên mà số nắm giữ không nhúc nhích: nguồn ngừng cập nhật.
  function frozen(l, recs) {
    for (let i = 0; i < l.length; i++) {
      if (l[i].held == null) continue;
      let j = i, last = i, n = 0;
      while (j + 1 < l.length && (l[j + 1].held == null || (l[j + 1].held === l[i].held && l[j + 1].total === l[i].total))) { j++; if (l[j].held != null) { last = j; if (+recs[j].netVol) n++; } }
      if (n >= 5 && !(l[i].total > 0 && l[i].held / l[i].total >= FULL)) for (let k = i; k <= last; k++) l[k].held = null;
      i = last;
    }
  }

  function spikes(l) {
    const k = l.filter((o) => o.held != null);
    for (let i = 1; i < k.length - 1; i++) {
      const p = k[i - 1].held, tol = Math.max(k[i].total || 0, k[i].held);
      if (Math.abs(k[i].held - p) <= tol * 0.015) continue;
      for (let n = 1; n <= 2 && i + n < k.length; n++) {
        if (Math.abs(k[i + n].held - p) <= tol * 0.004) { for (let q = 0; q < n; q++) k[i + q].held = null; k.splice(i, n); i--; break; }
      }
    }
  }

  // Hai cú nhảy ngược chiều, cỡ gần bằng nhau (so theo % room), mà mua − bán của các phiên quanh đó không giải thích được: quãng giữa nguồn ghi lệch gốc.
  // Cú nhảy đầu tiên mà là tụt hẳn quá 30% room không ai bán (IDC 04/2019): phần trước đó cũng lệch. Tăng một chiều thì có thật (phát hành riêng, chào mua công khai) nên giữ.
  function offset(l, recs) {
    if (!recs.some((r) => has(r.netVol))) return;
    const j = [];
    let p = -1, big = 0;
    for (let i = 0; i < l.length; i++) {
      if (l[i].held == null) continue;
      if (p >= 0 && l[p].total > 0 && l[i].total > 0) {
        const T = l[i].total, d0 = l[i].held - l[p].held, d1 = l[i].held - l[p].held * T / l[p].total, d = Math.abs(d1) < Math.abs(d0) ? d1 : d0; // room đổi: chia tách thì nắm giữ nhân theo
        if (Math.abs(d) > T * 0.06) {
          let f = 0; big++;
          for (let k = Math.max(0, p - 5); k <= Math.min(l.length - 1, i + 5); k++) f += +recs[k].netVol || 0;
          const rest = l[i].held / T - l[p].held / l[p].total - f / T; // phần tỷ lệ dùng room đổi mà mua bán không giải thích
          if ((d - f) * d > 0 && Math.abs(d - f) > Math.abs(d) * 0.55) j.push({ i: i, d: d / T, rest: rest, first: big === 1 && T === l[p].total && Math.abs(d - f) > Math.abs(d) * 0.7 });
        }
      }
      p = i;
    }
    if (j.length && j[0].first && j[0].d < -0.3) for (let q = 0; q < j[0].i; q++) l[q].held = null;
    for (let k = 0; k < j.length; k++) {
      const a = j[k], n = j.slice(k + 1, k + 4).findIndex((b) => a.rest * b.rest < 0 && Math.abs(a.rest + b.rest) < 0.15 * Math.abs(a.rest));
      if (n >= 0) { for (let q = a.i; q < j[k + 1 + n].i; q++) l[q].held = null; k += 1 + n; }
    }
  }

  // Đoạn liên tiếp có cùng totalRoom → [{ total, rows }].
  function segments(l) {
    const out = [];
    l.forEach(function (o) {
      if (o.held == null) return;
      const s = out[out.length - 1];
      if (s && s.total === o.total) s.rows.push(o); else out.push({ total: o.total, rows: [o] });
    });
    return out;
  }

  // Dày ở đầu đoạn: cuối đoạn hay rơi vào quãng đã qua ngày không hưởng quyền mà room chưa đổi.
  function pickDays(s) {
    const n = s.rows.length, at = [0, 0.05, 0.12, 0.2, 0.35, 0.5, 0.65].slice(0, MAX_SAMPLES);
    return Array.from(new Set(at.map((x) => Math.min(n - 1, Math.floor(x * n))))).map((i) => s.rows[i].date);
  }
  function samples(recs) {
    const out = {};
    segments(held(recs)).forEach((s) => pickDays(s).forEach((d) => { out[d] = true; }));
    return Object.keys(out).sort();
  }

  // Số cổ phiếu gặp nhiều nhất trong đoạn (sai khác dưới 0,3% coi là một), bằng nhau thì lấy số gặp trước.
  function sharesOf(s, shares) {
    const g = [];
    pickDays(s).forEach(function (d) {
      const v = shares[d];
      if (!(v > 0)) return;
      const x = g.find((y) => Math.abs(y.v / v - 1) < 0.003);
      if (x) x.n++; else g.push({ v: v, n: 1 });
    });
    return g.length ? g.reduce((a, b) => (b.n > a.n ? b : a)).v : null;
  }

  // Hai đoạn liền nhau mà số nắm giữ đổi đúng theo tỷ lệ của room tối đa = cổ phiếu thưởng, chia tách mới về (room và nắm giữ cùng nhân lên), không phải nới room.
  function split(s, t) {
    if (!(s.total > 0) || !(t.total > 0) || !(s.rows[s.rows.length - 1].held > 0)) return 0;
    const rT = t.total / s.total, rH = t.rows[0].held / s.rows[s.rows.length - 1].held;
    return rT > 1.01 && Math.abs(rH / rT - 1) < 0.25 * (rT - 1) ? rT : 0; // room giảm (VPB hạ mức trần 5/2021) thì không phải chia tách
  }

  // Mức trần (% cổ phiếu) đổi rồi trở lại đúng mức cũ, và lấy mức cũ thì đường liền hẳn ở cả hai đầu: trần không đổi, chỉ là vốn hóa của nguồn cộng sớm
  // số cổ phiếu chưa về (SSI 2–7/2026, HCM 1–6/2024) → số cổ phiếu = room / mức trần cũ.
  function sameCap(g) {
    const cap = (s) => (s && s.n && s.total > 0 ? s.total / s.n : 0), near = (a, b, e) => a > 0 && b > 0 && Math.abs(a / b - 1) < e;
    for (let i = 1; i < g.length - 1; i++) {
      const p = g[i - 1], x = cap(p);
      if (!x || !cap(g[i]) || near(cap(g[i]), x, 0.02)) continue;
      let j = i;
      while (j + 1 < g.length && j - i < 3 && cap(g[j + 1]) && !near(cap(g[j + 1]), x, 0.005)) j++;
      const z = g[j + 1];
      if (!z || !near(cap(z), x, 0.005)) continue;
      const a = p.rows[p.rows.length - 1].held / p.n, b = z.rows[0].held / z.n, h = g[i].rows[0].held, k = g[j].rows[g[j].rows.length - 1].held;
      const was = Math.abs(h / g[i].n - a) + Math.abs(k / g[j].n - b), now = Math.abs(h / g[i].total * x - a) + Math.abs(k / g[j].total * x - b);
      if (now < was * 0.5) { for (let q = i; q <= j; q++) g[q].n = g[q].total / x; i = j; }
    }
  }

  function build(recs, shares) {
    const out = [], g = segments(held(recs)), std = (s, n) => { const cap = s.total / n * 100, x = [20, 30, 49, 100].find((k) => cap > k * 1.0005 && cap < k * 1.08); return x ? s.total / x * 100 : n; };
    // Đi từ mới về cũ: qua một lần chia tách thì suy số cổ phiếu từ đoạn sau, vì đoạn ngắn ngay trước đó có khi nằm trọn sau ngày không hưởng quyền (VNM 9/2018, ACB 8/2019).
    for (let i = g.length - 1; i >= 0; i--) {
      const s = g[i], t = g[i + 1], r = t && t.n ? split(s, t) : 0;
      const tol = Math.min(0.06, 0.25 * (r - 1)); // quyền mua không ai cũng mua đủ nên số thật ít hơn vốn hóa của nguồn vài % (HCM 2/2024)
      let n = s.raw = sharesOf(s, shares || {});
      if (r && (!n || Math.abs(n / t.n - 1) < tol || (t.raw && Math.abs(n / t.raw - 1) < tol))) n = t.n / r; // chỉ sửa khi số lấy được đúng là số của đoạn sau; không thì đó là nới room kèm phát hành riêng (VPB 11/2023)
      if (n && s.total > n) n = s.total; // room không thể quá 100% số cổ phiếu: vốn hóa của nguồn chưa cập nhật
      s.n = n ? std(s, n) : null;
    }
    sameCap(g);
    g.forEach(function (s, i) {
      const n = s.n || (i && g[i - 1].total === s.total ? g[i - 1].n : null);
      if (!n) return;
      s.n = n;
      s.rows.forEach(function (o) { const own = o.held / n * 100; if (own <= 100.001) out.push({ date: o.date, own: own, limit: s.total > 0 ? s.total / n * 100 : null }); });
    });
    return out;
  }

  function at(list, from, to) {
    for (let i = (list || []).length - 1; i >= 0; i--) { const d = list[i].date; if (d < from) return null; if (d <= to) return list[i]; }
    return null;
  }

  VST.foreignOwn = { held: held, samples: samples, build: build, at: at, _: { segments: segments, pickDays: pickDays } };
})(typeof window !== 'undefined' ? window : globalThis);
