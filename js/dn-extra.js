/* Đế Chế Việt (tên cũ Dựng Nước) — phần phụ của giao diện: bộ hình cho nút lệnh (DN.ico), cây công nghệ (DN.techTree), bảng điểm trong trận (DN.scoreRows). */
(function (root) {
  'use strict';
  const DN = root.DN, D = DN.data, X = DN.sim;
  // Hình vẽ tay 24x24, tô bằng màu đồng; nét chính sáng, nét phụ tối hơn.
  const A = '#f3d38b', B = '#b9812f', C = '#dfe6ea', R = '#d9583c', G = '#8fc765';
  const P = {
    box: '<rect x="3.5" y="3.5" width="14" height="14" rx="1.5" fill="none" stroke="' + A + '" stroke-width="2" stroke-dasharray="3.6 2.6"/><path d="M12 11l10 4-4.3 1.7L16 21z" fill="' + C + '" stroke="#24180c" stroke-width="1"/>',
    say: '<path d="M3 5.5A2.5 2.5 0 0 1 5.5 3h13A2.5 2.5 0 0 1 21 5.500v8a2.5 2.5 0 0 1-2.5 2.500H11l-5 5v-5h-.5A2.5 2.5 0 0 1 3 13.500z" fill="' + A + '"/><circle cx="8" cy="9.5" r="1.4" fill="#3a2612"/><circle cx="12" cy="9.5" r="1.4" fill="#3a2612"/><circle cx="16" cy="9.5" r="1.4" fill="#3a2612"/>',
    am: '<path d="M4 20l3-1 9.5-9.5-2-2L5 17z" fill="' + B + '"/><path d="M12.5 5.500L20 3l-2.5 7.5-3.5 3-4.5-4.500z" fill="' + C + '"/><path d="M7.5 12.500l4 4" stroke="' + A + '" stroke-width="2.6" stroke-linecap="round"/>',
    pt: '<path d="M4 9.500h12" stroke="' + A + '" stroke-width="2.6"/><path d="M14.5 5l6 4.5-6 4.500z" fill="' + A + '"/><path d="M20 17H8" stroke="' + B + '" stroke-width="2.6"/><path d="M9.5 12.500l-6 4.5 6 4.500z" fill="' + B + '"/>',
    st0: '<path d="M4 4l12.5 10-2.5 2.500L4 4z" fill="' + C + '"/><path d="M20 4L7.5 14l2.5 2.500L20 4z" fill="' + C + '"/><path d="M5 14l5 5M19 14l-5 5" stroke="' + A + '" stroke-width="2.2" stroke-linecap="round"/><path d="M7 17l-3 3M17 17l3 3" stroke="' + B + '" stroke-width="2.8" stroke-linecap="round"/>',
    st1: '<path d="M12 2.500l8 2.800v6c0 5-3.3 8.6-8 10.4-4.7-1.8-8-5.4-8-10.400v-6z" fill="' + B + '" stroke="' + A + '" stroke-width="1.6"/><path d="M12 6v12M7 10h10" stroke="' + A + '" stroke-width="2"/>',
    st2: '<path d="M6 3v19" stroke="' + B + '" stroke-width="2.2" stroke-linecap="round"/><path d="M7 4c4-2 7 2 12 0v9c-5 2-8-2-12 0z" fill="' + C + '"/>',
    fm: '<g fill="' + A + '"><circle cx="6" cy="6" r="2.2"/><circle cx="12" cy="6" r="2.2"/><circle cx="18" cy="6" r="2.2"/></g><g fill="' + B + '"><circle cx="6" cy="12.5" r="2.2"/><circle cx="12" cy="12.5" r="2.2"/><circle cx="18" cy="12.5" r="2.2"/></g><path d="M5 20h12M14.5 17.200l4 2.8-4 2.8" stroke="' + C + '" stroke-width="1.8" fill="none"/>',
    stp: '<path d="M8 2.500h8L21.5 8v8L16 21.500H8L2.5 16V8z" fill="' + R + '" stroke="#ffd9c9" stroke-width="1.4"/><rect x="8" y="8" width="8" height="8" rx="1" fill="#fff3ea"/>',
    del: '<path d="M5 7h14l-1.2 13a2 2 0 0 1-2 1.800H8.200a2 2 0 0 1-2-1.800z" fill="' + R + '"/><path d="M3.5 6.500h17M9 6V3.500h6V6" stroke="#ffd9c9" stroke-width="1.8" fill="none"/><path d="M10 10.500v7.500M14 10.500v7.5" stroke="#ffd9c9" stroke-width="1.5"/>',
    boom: '<path d="M4 21V10l5-3v3l5-3v3l6-3v14z" fill="' + B + '"/><path d="M13 21l-2-4 2.5-2-2-3.5 2.5-2" stroke="#24180c" stroke-width="1.8" fill="none"/><path d="M17 1.500l1.2 2.6 2.8.4-2 2 .5 2.800L17 8" fill="' + R + '"/>',
    rl: '<path d="M6 2.500V22" stroke="' + B + '" stroke-width="2.2" stroke-linecap="round"/><path d="M7 3.500l13 4.5-13 4.500z" fill="' + G + '"/><ellipse cx="6.5" cy="21.5" rx="5" ry="1.5" fill="' + A + '" opacity=".7"/>',
    mil: '<path d="M3 21V8h3v2h2.500V8h3v2H14V8h3v2h1.500V8H21v13z" fill="' + B + '"/><path d="M9.5 21v-4.500a2.5 2.5 0 0 1 5 0V21z" fill="#24180c"/><path d="M12 7V2l5 1.7-5 1.7" fill="' + R + '" stroke="' + A + '" stroke-width="1"/>',
    eco: '<path d="M2.5 12L12 4l9.5 8z" fill="' + A + '"/><path d="M5 12h14v9H5z" fill="' + B + '"/><path d="M10 21v-5.500h4V21z" fill="#24180c"/>',
    unl: '<path d="M2.5 13h13l-2.5 6H5z" fill="' + B + '"/><path d="M8 12V3l5 6H8" fill="' + C + '"/><path d="M17 8.500h4.500M19 5.500l3 3-3 3" stroke="' + G + '" stroke-width="2.2" fill="none"/><path d="M2 21.500c2-1.5 4 1 6 0s4 1 6 0" stroke="#6fb3d8" stroke-width="1.6" fill="none"/>',
    tr: '<rect x="3" y="9" width="9" height="9" fill="' + B + '" stroke="' + A + '" stroke-width="1.3"/><path d="M3 13.500h9M7.5 9v9" stroke="' + A + '" stroke-width="1.1"/><circle cx="17" cy="8" r="4.5" fill="' + A + '" stroke="' + B + '" stroke-width="1.4"/><path d="M14 17h7M18.5 14.500l2.7 2.5-2.7 2.5" stroke="' + C + '" stroke-width="1.7" fill="none"/>',
    mk: '<circle cx="8" cy="8" r="5" fill="' + A + '" stroke="' + B + '" stroke-width="1.5"/><circle cx="16" cy="16" r="5" fill="' + B + '" stroke="' + A + '" stroke-width="1.5"/><path d="M15 3.500h5V8M9 20.500H4V16" stroke="' + C + '" stroke-width="1.9" fill="none"/>',
    tb: '<rect x="4" y="10" width="16" height="11" rx="1" fill="' + B + '"/><rect x="2.5" y="7" width="19" height="4.5" rx="1" fill="' + A + '"/><path d="M12 7v14" stroke="' + R + '" stroke-width="2.6"/><path d="M12 7C6 7 6 1.5 9.5 2.5 11.5 3 12 7 12 7s.5-4 2.5-4.500C18 1.5 18 7 12 7" fill="none" stroke="' + R + '" stroke-width="1.9"/>',
    rs: '<path d="M12 21v-9" stroke="' + G + '" stroke-width="2.4"/><path d="M12 13C5 13 4 8 4 5c5 0 8 2 8 8zM12 11c0-5 3-7 8-7 0 4-2 7-8 7z" fill="' + G + '"/><path d="M4 21.500h16" stroke="' + B + '" stroke-width="2.4"/>',
    ping: '<path d="M4 14V9.500l9-5v14.500l-9-5z" fill="' + A + '"/><path d="M6 14.500V20h3.500v-4" fill="' + B + '"/><path d="M16 8.500c2 1.5 2 5 0 6.500M18.5 5.500c4 3 4 9.5 0 12.5" stroke="' + R + '" stroke-width="2" fill="none" stroke-linecap="round"/>'
  };
  DN.ico = (k, n) => (P[k] ? '<svg viewBox="0 0 24 24" width="' + (n || 26) + '" height="' + (n || 26) + '" aria-hidden="true">' + P[k] + '</svg>' : '');
  // Nhóm quân: cờ mang số.
  DN.icoGroup = (n) => '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M5 2.500V22" stroke="' + B + '" stroke-width="2.2" stroke-linecap="round"/><path d="M6 3h15l-3 5.5 3 5.500H6z" fill="' + B + '" stroke="' + A + '" stroke-width="1.2"/><text x="12.5" y="12.2" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff3d6" font-family="inherit">' + n + '</text></svg>';

  // Cây công nghệ của một dân tộc: hàng là công trình, cột là thời; thứ dân tộc không có thì mờ và gạch chéo.
  DN.techTree = function (host, civ, w, me) {
    const icon = (k) => DN.View.icon(k, '#2f6fd6', 72), esc = DN.esc; let cur = civ || 'vanlang', pick = null; const m = DN.el('<div class="dn-scr dim"><div class="dn-card dn-tree"></div></div>'), card = m.firstChild; host.appendChild(m);
    const cost = (c) => D.RES.filter((r) => c && c[r]).map((r) => '<b class="r' + r + '">' + c[r] + ' ' + D.RES_NAMES[r].toLowerCase() + '</b>').join(' · ');
    const paint = () => {
      const no = (k) => D.C[cur].no.indexOf(k) >= 0, own = w && w.pl[me] && w.pl[me].civ === cur ? w.pl[me] : null, all = {}; let n = 0;
      const cell = (id, ic, off, ok, up) => '<button type="button" data-n="' + id + '" class="' + (off ? 'no' : '') + (ok ? ' ok' : '') + (pick === id ? ' on' : '') + '" title="' + esc(all[id].n) + '"><img alt="' + esc(all[id].n) + '" src="' + icon(ic) + '">' + (up ? '<i>▲</i>' : '') + '</button>';
      const rows = Object.keys(D.B).filter((b) => b !== 'ruin').map((b) => {
        const cols = [[], [], [], [], []], put = (age, o, ic, off, ok, up) => { const id = 'n' + (n++); all[id] = o; cols[Math.min(4, Math.max(1, age))].push(cell(id, ic, off, ok, up)); };
        put(D.B[b].age, D.B[b], 'b:' + b + ':' + D.B[b].age + ':1', no(b), false);
        Object.keys(D.U).filter((k) => D.U[k].from === b).forEach((k) => put(D.U[k].age, { n: D.U[k].lv && D.U[k].lv[0] && D.U[k].lv[0].n ? D.U[k].lv[0].n : D.U[k].n, d: D.U[k].d, cost: D.U[k].cost }, 'u:' + k + ':1', no(k), false));
        Object.keys(D.T).filter((k) => D.T[k].at === b).forEach((k) => { const lv = (D.T[k].e || []).find((e) => e[0] === 'lv'); put(D.T[k].age, D.T[k], lv ? 'u:' + lv[1] + ':' + lv[2] : (DN.TI && DN.TI[k]) || 'b:' + b + ':' + D.B[b].age + ':1', no(k), own && own.tech[k], true); });
        return '<tr><th>' + esc(D.B[b].n) + '</th>' + [1, 2, 3, 4].map((a) => '<td><div>' + cols[a].join('') + '</div></td>').join('') + '</tr>';
      }).join('');
      const p = pick && all[pick], keep = [card.scrollTop, card.querySelector('.sc') ? card.querySelector('.sc').scrollLeft : 0, card.querySelector('.sc') ? card.querySelector('.sc').scrollTop : 0];
      card.innerHTML = '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h1 style="margin:0">Cây công nghệ</h1><select aria-label="Dân tộc">' + Object.keys(D.C).map((k) => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + esc(D.C[k].n) + '</option>').join('') + '</select><span style="flex:1"></span><button type="button" class="dn-tb" data-x="1">Đóng</button></div><p class="info">' + (p ? '<b>' + esc(p.n) + '</b> ' + cost(p.cost) + '<br>' + esc(p.d || '') : 'Chạm vào hình để đọc. ▲ là nghiên cứu, hình mờ là dân tộc này không có' + (own ? ', viền xanh là bạn đã nghiên cứu' : '') + '.') + '</p><div class="sc"><table><tr><td></td>' + [1, 2, 3, 4].map((a) => '<td class="ag">' + esc(D.AGES[a].n) + '</td>').join('') + '</tr>' + rows + '</table></div>';
      const sc = card.querySelector('.sc'); sc.scrollLeft = keep[1]; sc.scrollTop = keep[2];
    };
    m.addEventListener('change', (e) => { cur = e.target.value; pick = null; paint(); }); m.addEventListener('keydown', (e) => e.stopPropagation());
    m.addEventListener('click', (e) => { if (e.target === m) { m.remove(); return; } const b = e.target.closest('button'); if (!b) return; if (b.dataset.x) { m.remove(); return; } if (b.dataset.n) { pick = b.dataset.n; paint(); } }); paint(); return m;
  };

  // Hình nhỏ của một kiểu bản đồ (vẽ từ chính bản đồ sinh ra) và hình tiêu biểu của từng dân tộc, từng màn cốt truyện.
  const TH = {}, COL = [[104, 150, 58], [176, 150, 92], [224, 203, 150], [44, 88, 34], [122, 190, 200], [48, 118, 176], [30, 78, 134]];
  DN.mapThumb = function (type, own) {
    const key = own ? 'my:' + own.id : type; if (TH[key]) return TH[key]; let u = '';
    try {
      const m = own ? DN.map.fromMap(own.map) : DN.map.generate({ seed: 23, type: type, size: 80, players: 2, teams: [1, 2], relics: 0, ruins: 0 }), N = m.size, c = document.createElement('canvas'), b = document.createElement('canvas'); b.width = b.height = N; const g = b.getContext('2d'), im = g.createImageData(N, N), d = im.data, set = (q, k) => { d[q * 4] = k[0]; d[q * 4 + 1] = k[1]; d[q * 4 + 2] = k[2]; d[q * 4 + 3] = 255; };
      for (let q = 0; q < N * N; q++) set(q, COL[m.terr[q]] || COL[0]); m.objs.forEach((e) => set(e.y * N + e.x, e.t === 'tree' ? [38, 78, 28] : e.t === 'gold' ? [240, 196, 50] : e.t === 'stone' ? [184, 188, 196] : e.t === 'berry' ? [196, 66, 66] : [150, 205, 225]));
      (m.starts || []).forEach((h, i) => { for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) { const X0 = h[0] + x, Y0 = h[1] + y; if (X0 >= 0 && Y0 >= 0 && X0 < N && Y0 < N) set(Y0 * N + X0, i ? [226, 62, 48] : [58, 122, 240]); } });
      g.putImageData(im, 0, 0); c.width = 192; c.height = 96; const h = c.getContext('2d'), s = 192 / (2 * N), t = 96 / (2 * N); h.setTransform(s, t, -s, t, 96, 0); h.drawImage(b, 0, 0); u = c.toDataURL();
    } catch (e) { u = ''; }
    return (TH[key] = u ? '<img class="th" alt="" src="' + u + '">' : '');
  };
  const CU = { vanlang: 'u:vil:1', aulac: 'u:balls:1', champa: 'u:eleph:1', phunam: 'u:fish:1', thuong: 'b:wall:1:1', aicap: 'u:chariot:1', hylap: 'u:phal:1', batu: 'u:cav:1', assyria: 'u:bow:1', babylon: 'b:tower:1:3', roma: 'u:sword:3', hung: 'u:harch:1' };
  DN.civIcon = (k, col) => '<img class="ci" alt="" src="' + DN.View.icon(CU[k] || 'u:sword:1', col || '#2f6fd6', 84) + '">';
  const MU = { lua: 'r:berry', cop: 'u:tiger:1', da: 'u:sling:1', giong: 'u:cav:2', nuoc: 'u:war:1', oc: 'b:wall:1:1', no: 'u:bow:2', coi: 'b:wonder:4:1' };
  DN.misIcon = (id) => (MU[id] ? '<img class="ci" alt="" src="' + DN.View.icon(MU[id], '#2f6fd6', 84) + '">' : '');

  DN.scoreRows = (w, me) => w.pl.filter((q) => q.i).map((q) => ({ q: q, s: X.score(w, q.i).all })).sort((a, b) => b.s - a.s || a.q.i - b.q.i).map((r) => '<div class="' + (r.q.dead ? 'x' : '') + (r.q.i === me ? ' me' : '') + '"><i style="background:' + D.COLORS[r.q.color].c + '"></i><span>' + DN.esc(r.q.i === me ? 'Bạn' : r.q.name) + '</span><b>' + r.s + '</b></div>').join('');
})(typeof self !== 'undefined' ? self : globalThis);
