/* Đế Chế Việt (tên cũ Dựng Nước) — màn hình cốt truyện: danh sách màn, lời dẫn, chọn độ khó, nhớ màn đã qua trên máy này. Nội dung ở dn-story.js. */
(function (root) {
  'use strict';
  const DN = root.DN, el = DN.el, esc = DN.esc, KEY = 'vst.dn.story', LV = ['', 'Dễ', 'Vừa', 'Khó'];
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
  const done = (id, lv, t) => { const d = read(), o = d[id] || {}; d[id] = { lv: Math.max(o.lv || 0, lv), t: o.t && o.lv >= lv ? Math.min(o.t, t) : t }; try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* bỏ qua */ } };
  function screen(host, h) { host.innerHTML = ''; host.classList.add('dn'); const s = el('<div class="dn-scr"><div class="dn-card">' + h + '</div></div>'); host.appendChild(s); return s; }
  function tales(host, cfg) {
    const d = read(), L = DN.story.MIS, last = L.findIndex((m) => !d[m.id]), s = screen(host, '<div style="display:flex;gap:10px;align-items:start"><div><h1>Cốt truyện</h1><p>Tám màn, từ bếp lửa đầu tiên tới lúc thành một cõi. Qua màn trước thì mở màn sau.</p></div><span class="dn-sp"></span><button type="button" class="dn-tb" data-a="back">Quay lại</button></div><div class="dn-mis">' +
      L.map((m, i) => { const q = d[m.id], open = q || i === 0 || d[L[i - 1].id]; return '<button type="button" class="dn-opt' + (i === last ? ' on' : '') + '" data-id="' + m.id + '"' + (open ? '' : ' disabled') + '><i>' + (i + 1) + '</i>' + DN.misIcon(m.id) + '<span><b>' + esc(m.n) + '</b><small>' + (open ? esc(m.goals[m.goals.length - 1].or ? m.goals[0].t : m.goals[m.goals.length - 1].t.split(':')[0]) : 'Qua màn trước để mở') + '</small></span><span>' + (q ? '✓ ' + LV[q.lv] : '') + '</span></button>'; }).join('') + '</div>');
    s.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; DN.sound.start(); DN.sound.play('click'); if (b.dataset.a) DN.start(host, cfg); else intro(host, cfg, b.dataset.id); });
  }
  function intro(host, cfg, id, lv) {
    const m = DN.story.get(id), i = DN.story.MIS.indexOf(m); lv = lv || 2; const s = screen(host, '');
    const paint = () => { s.firstChild.innerHTML = '<p>Màn ' + (i + 1) + '</p><h1>' + esc(m.n) + '</h1>' + m.intro.map((t) => '<p style="font-size:16px;line-height:1.55;color:var(--tx);margin:12px 0">' + esc(t) + '</p>').join('') + '<h2>Việc cần làm</h2><ol style="margin:0;padding-left:22px">' + m.goals.map((g) => '<li style="margin:4px 0">' + esc(g.t) + '</li>').join('') + '</ol><h2>Độ khó</h2><div class="dn-seg">' + [1, 2, 3].map((l) => '<button type="button" class="dn-opt' + (l === lv ? ' on' : '') + '" data-l="' + l + '"><b>' + LV[l] + '</b></button>').join('') + '</div><div class="dn-go"><button type="button" class="dn-big" data-a="go">Vào màn</button><button type="button" class="dn-big alt" data-a="back">Danh sách màn</button></div>'; };
    paint(); s.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; DN.sound.start(); DN.sound.play('click'); if (b.dataset.l) { lv = Number(b.dataset.l); paint(); } else if (b.dataset.a === 'back') tales(host, cfg); else { s.firstChild.innerHTML = '<h1>Đang dựng màn…</h1>'; setTimeout(() => DN.play(host, DN.story.create(id, lv), 1, { speed: DN.loadOpt().speed, cfg: cfg }), 30); } });
  }
  DN.tales = tales; DN.taleIntro = intro; DN.taleDone = done;
})(typeof self !== 'undefined' ? self : globalThis);
