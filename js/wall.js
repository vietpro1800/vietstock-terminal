// Lưới ô kiểu Windows Phone (Tổng quan thị trường): mỗi thẻ thu thành một ô nhỏ hiện số chính, bấm vào thì chính ô đó nở ra thành bảng đủ chức năng.
// Hai phần:
//   VST.wallLayout (hàm thuần, kiểm thử tests/wall.test.js): bố cục { groups: [[id nhóm, [id ô]]], size: { id: 's' | 'w' | 'l' } } — clean, move, pin, unpin, nextSize, flat.
//   VST.Wall (giao diện): new VST.Wall({ root, sheet, groups: [{ id, name, col }], tiles, prefKey, phone: () => bool, onOpen(id), onClose(id) })
//     tiles: [{ id, group, title, size: [máy tính, điện thoại], el (section chi tiết, null nếu là đường dẫn), href, width (bề ngang tối đa của bảng, px), face: (cỡ) => mặt ô | null, acts: [{ label, title, run }] }]
//     mặt ô = { v (HTML số chính), cls ('up'|'down'|'ref'|''), text (true = chữ, không phải số), unit, sub, viz (HTML hình nhỏ), meter (0–100), tone }
//     refresh([id…]) vẽ lại mặt ô (bỏ trống = mọi ô), open(id), close(), current.
// Cỡ ô: s = 1 × 1, w = 2 × 1 (ngang), l = 2 × 2. Section chi tiết luôn nằm trong bảng nổi (display: none khi chưa mở) nên thẻ vẫn tải và vẽ số như cũ.
// Hiệu ứng mở: mặt phẳng nền phóng từ đúng chỗ ô tới bảng, số chính bay lên thành tiêu đề, nội dung hiện sau, đồ thị quét dần từ trái; đóng thì thu về ô.
// Máy bật "giảm chuyển động": chỉ đổi ngay, không phóng. Điện thoại: bảng kín trang, vuốt xuống hoặc nút Back để đóng.
// Bố cục người dùng xếp (ghim, đổi chỗ, đổi cỡ) lưu localStorage prefKey, chỉ trên máy đó.
window.VST = window.VST || {};

(function () {
  'use strict';
  const PIN = 'pin';
  const SIZES = ['s', 'w', 'l'];

  // ---------- Bố cục (thuần) ----------
  // tiles: [{ id, group, size: [máy tính, điện thoại] }], groups: [{ id }]
  function base(tiles, groups, phone) {
    const size = {};
    tiles.forEach((t) => { size[t.id] = t.size[phone ? 1 : 0]; });
    return { groups: [[PIN, []]].concat(groups.map((g) => [g.id, tiles.filter((t) => t.group === g.id).map((t) => t.id)])), size: size };
  }

  // Bản đã lưu → bố cục hợp lệ: bỏ ô lạ, ô trùng; ô mới (web vừa thêm) về nhóm gốc của nó.
  function clean(saved, tiles, groups, phone) {
    const b = base(tiles, groups, phone);
    if (!saved || !Array.isArray(saved.groups)) return b;
    const seen = {}, out = {};
    const known = {};
    tiles.forEach((t) => { known[t.id] = t; });
    saved.groups.forEach((g) => {
      if (!Array.isArray(g) || !Array.isArray(g[1]) || !b.groups.some((x) => x[0] === g[0])) return;
      out[g[0]] = (out[g[0]] || []).concat(g[1].filter((id) => known[id] && !seen[id] && (seen[id] = true)));
    });
    const res = { groups: b.groups.map((g) => [g[0], out[g[0]] || []]), size: b.size };
    b.groups.forEach((g, k) => g[1].forEach((id, i) => { if (!seen[id]) res.groups[k][1].splice(Math.min(i, res.groups[k][1].length), 0, id); }));
    Object.keys(saved.size || {}).forEach((id) => { if (known[id] && SIZES.indexOf(saved.size[id]) >= 0) res.size[id] = saved.size[id]; });
    return res;
  }

  function copy(l) { return { groups: l.groups.map((g) => [g[0], g[1].slice()]), size: Object.assign({}, l.size) }; }
  function groupOf(l, id) { const g = l.groups.find((x) => x[1].indexOf(id) >= 0); return g ? g[0] : null; }

  // Đưa ô `id` vào nhóm `group`, đứng trước ô `before` (null = cuối nhóm).
  function move(l, id, group, before) {
    if (!groupOf(l, id) || !l.groups.some((g) => g[0] === group) || before === id) return l;
    const r = copy(l);
    r.groups.forEach((g) => { g[1] = g[1].filter((x) => x !== id); });
    const to = r.groups.find((g) => g[0] === group)[1], i = before ? to.indexOf(before) : -1;
    to.splice(i < 0 ? to.length : i, 0, id);
    return r;
  }

  // Ghim = đưa lên cuối nhóm "Đã ghim" trên cùng; bỏ ghim = về nhóm gốc.
  function pin(l, id) { return groupOf(l, id) === PIN ? l : move(l, id, PIN, null); }
  function unpin(l, id, tiles) {
    const t = tiles.find((x) => x.id === id);
    if (!t || groupOf(l, id) !== PIN) return l;
    // Đứng trước ô đầu tiên vốn nằm sau nó trong nhóm gốc.
    const order = tiles.filter((x) => x.group === t.group).map((x) => x.id), here = l.groups.find((g) => g[0] === t.group)[1];
    const next = order.slice(order.indexOf(id) + 1).find((x) => here.indexOf(x) >= 0);
    return move(l, id, t.group, next || null);
  }
  function nextSize(l, id) {
    const r = copy(l);
    r.size[id] = SIZES[(SIZES.indexOf(r.size[id]) + 1) % SIZES.length];
    return r;
  }
  function flat(l) { return l.groups.reduce((a, g) => a.concat(g[1]), []); }

  VST.wallLayout = { base: base, clean: clean, move: move, pin: pin, unpin: unpin, nextSize: nextSize, flat: flat, groupOf: groupOf, PIN: PIN, SIZES: SIZES };
  if (typeof document === 'undefined') return;

  // ---------- Giao diện ----------
  const L = VST.wallLayout;
  const esc = (s) => (VST.escapeHtml ? VST.escapeHtml(s) : String(s));
  const EASE = 'cubic-bezier(0.22, 0.8, 0.2, 1)';
  const OPEN_MS = 320, CLOSE_MS = 240, HOLD_MS = 480;
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ICON = {
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 15v5"/></svg>',
    size: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M20 16v4h-4M4 4l6 6M20 20l-6-6"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M13 16.5h7M16.5 13v7"/></svg>',
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5l7 7-7 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };
  const SIZE_NAME = { s: 'nhỏ', w: 'ngang', l: 'lớn' };

  class Wall {
    constructor(o) {
      this.o = o;
      this.by = {};
      o.tiles.forEach((t) => { this.by[t.id] = t; });
      this.els = {};      // id → phần tử ô
      this.html = {};     // id → HTML mặt ô đang hiện
      this.val = {};      // id → số chính đang hiện (để nháy khi đổi)
      this.current = null;
      this.editing = false;
      this.layout = L.clean(this._load(), o.tiles, o.groups, o.phone());
      this._shell();
      this._place();
      this._bind();
      // Thẻ chi tiết tự vẽ lại (giá mới, tải xong, báo lỗi) → vẽ lại mặt ô tương ứng, tối đa ~1 lần / giây.
      this.dirty = {};
      if (typeof MutationObserver === 'function') {
        const mo = new MutationObserver((l) => l.forEach((m) => {
          const s = (m.target.nodeType === 1 ? m.target : m.target.parentElement);
          const d = s && s.closest('[data-tile]');
          if (d) this.touch(d.dataset.tile);
        }));
        o.tiles.forEach((t) => { if (t.el) mo.observe(t.el, { childList: true, subtree: true, characterData: true }); });
      }
    }

    // ---------- Khung ----------
    _shell() {
      const o = this.o;
      o.root.classList.add('tw');
      o.root.innerHTML = '<div class="tw-bar" hidden><p>Kéo ô để đổi chỗ. Trên mỗi ô: nút ghim đưa lên đầu trang, nút mũi tên đổi cỡ.</p>' +
        '<button type="button" class="btn btn-sm" data-tw="reset">Mặc định</button><button type="button" class="btn btn-sm btn-primary" data-tw="done">Xong</button></div>' +
        this._group({ id: PIN, name: 'Đã ghim' }, '') +
        '<div class="tw-cols">' + [0, 1].map((c) => '<div class="tw-col">' + o.groups.map((g, i) => (g.col === c ? this._group(g, ' style="--o:' + i + '"') : '')).join('') + '</div>').join('') + '</div>';
      o.tiles.forEach((t) => {
        const e = document.createElement(t.href ? 'a' : 'div');
        e.className = 'panel tw-tile';
        e.dataset.id = t.id;
        if (t.href) { e.href = t.href; e.draggable = false; }
        e.innerHTML = (t.href ? '' : '<button type="button" class="tw-hit" aria-haspopup="dialog"></button>') + '<div class="tw-face"></div>' +
          (t.acts && t.acts.length ? '<div class="tw-acts">' + t.acts.map((a, i) => '<button type="button" class="btn btn-sm' + (i ? '' : ' btn-primary') + '" data-act="' + i + '" title="' + esc(a.title || a.label) + '">' + esc(a.label) + '</button>').join('') + '</div>' : '') +
          '<div class="tw-ctl"><button type="button" data-ctl="pin"></button><button type="button" data-ctl="size"></button></div>';
        this.els[t.id] = e;
        if (t.el) { t.el.dataset.tile = t.id; }
      });
      const s = o.sheet;
      s.classList.add('tws');
      s.hidden = true;
      const body = document.createElement('div');
      body.className = 'tws-body';
      o.tiles.forEach((t) => { if (t.el) body.appendChild(t.el); });
      s.innerHTML = '<div class="tws-scrim" data-tws="close"></div><div class="tws-plane" aria-hidden="true"></div>' +
        '<div class="tws-box" role="dialog" aria-modal="true" aria-labelledby="tws-title" tabindex="-1"><div class="tws-grab" aria-hidden="true"></div>' +
        '<header class="tws-head"><div class="tws-id"><p id="tws-title" class="tws-t"></p><p class="tws-fig"><b class="tws-v"></b><span class="tws-sub"></span></p></div>' +
        '<div class="tws-btns"><button type="button" data-tws="prev" title="Ô trước" aria-label="Ô trước">' + ICON.prev + '</button><button type="button" data-tws="next" title="Ô sau" aria-label="Ô sau">' + ICON.next +
        '</button><button type="button" data-tws="close" title="Đóng (Esc)" aria-label="Đóng">' + ICON.close + '</button></div></header></div>';
      this.box = s.querySelector('.tws-box');
      this.plane = s.querySelector('.tws-plane');
      this.scrim = s.querySelector('.tws-scrim');
      this.head = s.querySelector('.tws-head');
      this.body = body;
      this.box.appendChild(body);
    }

    _group(g, style) {
      return '<section class="tw-group" data-g="' + g.id + '"' + style + ' aria-label="' + esc(g.name) + '"><div class="tw-gh"><h2>' + esc(g.name) + '</h2>' +
        '<button type="button" class="tw-edit" data-tw="edit">' + ICON.edit + '<span>Sắp xếp ô</span></button></div><div class="tw-grid"></div></section>';
    }

    // Đặt ô vào nhóm theo bố cục. flip = true: ô trượt từ chỗ cũ sang chỗ mới.
    _place(flip) {
      const was = flip && !still() ? this._rects() : null;
      let first = true;
      this.layout.groups.forEach((g) => {
        const sec = this.o.root.querySelector('.tw-group[data-g="' + g[0] + '"]'), grid = sec.querySelector('.tw-grid');
        g[1].forEach((id, i) => { const e = this.els[id]; if (grid.children[i] !== e) grid.insertBefore(e, grid.children[i] || null); });
        sec.hidden = !g[1].length && !this.editing;
        grid.dataset.hint = g[0] === PIN && this.editing && !g[1].length ? 'Kéo ô vào đây để ghim lên đầu trang' : '';
        sec.classList.toggle('is-first', first && !!g[1].length);
        if (g[1].length) first = false;
      });
      Object.keys(this.els).forEach((id) => {
        const e = this.els[id], z = this.layout.size[id], t = this.by[id], pinned = L.groupOf(this.layout, id) === PIN;
        if (e.dataset.size !== z) { e.dataset.size = z; delete this.html[id]; }
        const p = e.querySelector('[data-ctl="pin"]'), s = e.querySelector('[data-ctl="size"]');
        p.innerHTML = ICON.pin; s.innerHTML = ICON.size;
        p.classList.toggle('on', pinned);
        p.setAttribute('aria-label', (pinned ? 'Bỏ ghim ' : 'Ghim ') + t.title);
        p.title = pinned ? 'Bỏ ghim' : 'Ghim lên đầu trang';
        s.setAttribute('aria-label', 'Đổi cỡ ô ' + t.title + ', đang là ô ' + SIZE_NAME[z]);
        s.title = 'Đổi cỡ (đang là ô ' + SIZE_NAME[z] + ')';
      });
      this.refresh(Object.keys(this.els).filter((id) => this.html[id] == null));
      if (was) this._flip(was);
    }

    _rects() { const r = {}; Object.keys(this.els).forEach((id) => { r[id] = this.els[id].getBoundingClientRect(); }); return r; }
    _flip(was) {
      Object.keys(this.els).forEach((id) => {
        const e = this.els[id], a = was[id], b = e.getBoundingClientRect();
        const dx = a.left - b.left, dy = a.top - b.top;
        if (e.classList.contains('is-drag') || !b.width || !a.width || (Math.abs(dx) < 1 && Math.abs(dy) < 1) || !e.animate) return;
        e.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 220, easing: EASE });
      });
    }

    // ---------- Mặt ô ----------
    touch(id) {
      this.dirty[id] = true;
      if (this.timer) return;
      this.timer = setTimeout(() => { this.timer = null; const l = Object.keys(this.dirty); this.dirty = {}; this.refresh(l); }, 700);
    }

    refresh(ids) {
      (ids || Object.keys(this.els)).forEach((id) => { if (this.by[id]) this._face(id); });
      if (this.current && (!ids || ids.indexOf(this.current) >= 0)) this._headFill();
    }

    face(id, size) {
      const t = this.by[id];
      let f = null;
      try { f = t.face(size); } catch (e) { console.error('ô ' + id, e); }
      if (f) return f;
      // Chưa có số: đọc trạng thái của thẻ chi tiết (đang tải / nguồn lỗi). Không bao giờ điền số thay.
      const m = t.el && t.el.querySelector('.state-msg.is-error, .ov-err, .state-msg.is-empty');
      return m ? { none: true, sub: 'Chưa có số', tip: m.textContent.trim() } : { wait: true };
    }

    _face(id) {
      const e = this.els[id], t = this.by[id], z = this.layout.size[id], f = this.face(id, z);
      const html = '<p class="tw-t">' + esc(t.title) + '</p>' + (f.wait ? '<div class="tw-w"><div class="skeleton"></div><div class="skeleton"></div></div>'
        : f.none ? '<p class="tw-v none">–</p><p class="tw-s">' + esc(f.sub) + '</p>'
          : '<p class="tw-v' + (f.text ? ' txt' : '') + '"><b class="' + (f.cls || '') + '">' + f.v + '</b>' + (f.unit ? '<small>' + f.unit + '</small>' : '') + '</p>' + (f.sub ? '<p class="tw-s">' + f.sub + '</p>' : '') +
            (f.viz && z !== 's' ? '<div class="tw-z">' + f.viz + '</div>' : '') +
            (f.meter != null && z === 's' ? '<i class="tw-m" style="--p:' + Math.max(0, Math.min(100, f.meter)).toFixed(1) + '%"></i>' : ''));
      if (this.html[id] === html) return;
      const old = this.val[id];
      this.html[id] = html;
      this.val[id] = f.v;
      const box = e.querySelector('.tw-face');
      box.innerHTML = html;
      box.className = 'tw-face' + (f.tone || f.cls ? ' t-' + (f.tone || f.cls) : '') + (f.viz && z !== 's' ? ' has-z' : '') + (f.wide ? ' is-wide' : '');
      if (f.tip) e.title = f.tip; else e.removeAttribute('title');
      const hit = e.querySelector('.tw-hit');
      if (hit) hit.setAttribute('aria-label', t.title + ': ' + (f.wait ? 'đang tải' : f.none ? 'chưa có số' : strip(f.v) + ' ' + strip(f.unit) + '. ' + strip(f.sub)) + '. Mở chi tiết');
      // Số đổi: nháy nhẹ một lần, không lật ô.
      if (old != null && f.v != null && old !== f.v && !still()) {
        const b = box.querySelector('.tw-v b');
        if (b && b.animate) b.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 500, easing: 'ease-out' });
      }
    }

    // ---------- Mở / đóng ----------
    _headFill() {
      const t = this.by[this.current], f = this.face(t.id, 'w');
      this.box.querySelector('.tws-t').textContent = t.title;
      const v = this.box.querySelector('.tws-v'), s = this.box.querySelector('.tws-sub');
      const vh = f.wait || f.none ? '' : f.v + (f.unit ? '<small>' + f.unit + '</small>' : '');
      if (v.innerHTML !== vh) v.innerHTML = vh;
      v.className = 'tws-v ' + (f.text ? 'txt ' : '') + (f.cls || '');
      s.innerHTML = f.wait ? 'Đang tải số liệu…' : f.none ? 'Chưa có số' : f.sub || '';
    }

    _show(id) {
      this.o.tiles.forEach((t) => { if (t.el) t.el.classList.toggle('is-open', t.id === id); });
      this.current = id;
      this.box.style.maxWidth = (this.by[id].width || 1080) + 'px';
      this._headFill();
      this.body.scrollTop = 0;
      this.box.scrollTop = 0;
    }

    open(id, o) {
      const t = this.by[id];
      if (!t || !t.el || this.current === id) return;
      if (this.editing) this.edit(false);
      if (this.current) return this.go(id);
      this._stop();
      const e = this.els[id], from = this._rectOf(e), html = document.documentElement;
      const bar = window.innerWidth - html.clientWidth;
      this.o.sheet.hidden = false;
      this._show(id);
      html.style.setProperty('--tws-bar', (bar > 0 ? bar : 0) + 'px');
      html.classList.add('tws-open');
      this.o.root.inert = true;
      this.back = document.activeElement;
      if (!(o && o.quiet)) this._push();
      this.box.focus({ preventScroll: true });
      if (this.o.onOpen) this.o.onOpen(id);
      if (still() || !this.box.animate || !from) { this._fade(true); return; }
      const to = this.box.getBoundingClientRect(), opt = { duration: OPEN_MS, easing: EASE, fill: 'both' };
      e.classList.add('is-src');
      this.o.sheet.classList.add('is-moving');
      Object.assign(this.plane.style, { left: to.left + 'px', top: to.top + 'px', width: to.width + 'px', height: to.height + 'px' });
      this.run = [
        this.plane.animate([{ transform: morph(from, to), opacity: 1 }, { transform: 'none', opacity: 1 }], opt),
        this.scrim.animate([{ opacity: 0 }, { opacity: 1 }], opt),
        this.body.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 0, transform: 'translateY(14px)', offset: 0.35 }, { opacity: 1, transform: 'none' }], opt),
        this.box.querySelector('.tws-btns').animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], opt),
      ].concat(this._fly(e, true, opt));
      const run = this.run;
      this._draw(t.el);
      run[0].onfinish = () => { if (this.run === run) this._rest(); };
    }

    // Đổi sang ô khác ngay trong bảng (nút ‹ ›, bấm một phần của Nhiệt kế).
    go(id) {
      const t = this.by[id];
      if (!t || !t.el || this.current === id) return;
      this._stop();
      const old = this.els[this.current];
      if (old) old.classList.remove('is-src');
      this._show(id);
      if (this.o.onOpen) this.o.onOpen(id);
      if (still() || !this.body.animate) return;
      this.body.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE });
      this.head.querySelector('.tws-id').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      this._draw(t.el);
    }

    step(d) {
      const l = L.flat(this.layout).filter((id) => this.by[id].el), i = l.indexOf(this.current);
      this.go(l[(i + d + l.length) % l.length]);
    }

    // o: { now: đóng ngay không hiệu ứng, pop: do nút Back của trình duyệt / điện thoại }
    close(o) {
      const id = this.current;
      if (!id) return;
      o = o || {};
      this._stop();
      if (!o.pop) this._pop();
      const e = this.els[id], y = this.pull || 0;
      this.current = null;
      this.pull = 0;
      this.o.root.inert = false;
      const html = document.documentElement;
      const end = () => {
        this.o.sheet.hidden = true;
        this.o.sheet.classList.remove('is-moving');
        html.classList.remove('tws-open');
        this.box.style.transform = '';
        this.scrim.style.opacity = '';
        this.o.tiles.forEach((t) => { if (t.el) t.el.classList.remove('is-open'); });
        e.classList.remove('is-src');
        this._cancel();
      };
      if (!o.now) (this.back && this.back.isConnected && this.back !== document.body ? this.back : e.querySelector('.tw-hit') || e).focus({ preventScroll: true });
      if (this.o.onClose) this.o.onClose(id);
      if (o.now) return end();
      const to = this._rectOf(e);
      if (still() || !this.box.animate) return end();
      const opt = { duration: CLOSE_MS, easing: EASE, fill: 'both' }, dim = this.scrim.style.opacity || 1;
      if (!to) { // ô không còn trong màn hình: mờ đi tại chỗ
        this.run = [this.box.animate([{ opacity: 1, transform: 'translateY(' + y + 'px)' }, { opacity: 0, transform: 'translateY(' + (y + 24) + 'px)' }], opt), this.scrim.animate([{ opacity: dim }, { opacity: 0 }], opt)];
      } else {
        const at = this.box.getBoundingClientRect();
        this.o.sheet.classList.add('is-moving');
        Object.assign(this.plane.style, { left: at.left + 'px', top: at.top + 'px', width: at.width + 'px', height: at.height + 'px' });
        e.classList.add('is-src');
        this.run = [
          this.plane.animate([{ transform: 'none', opacity: 1 }, { transform: morph(to, at), opacity: 1 }], opt),
          this.scrim.animate([{ opacity: dim }, { opacity: 0 }], opt),
          this.body.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], opt),
          this.box.querySelector('.tws-btns').animate([{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], opt),
        ].concat(this._fly(e, false, opt));
      }
      const run = this.run;
      this.ending = end;
      run[0].onfinish = () => { if (this.run === run) { this.ending = null; end(); } };
    }

    // Số chính và tên bay giữa ô và tiêu đề bảng.
    _fly(e, open, opt) {
      const out = [];
      [['.tw-v', '.tws-v'], ['.tw-t', '.tws-t']].forEach((p) => {
        const a = e.querySelector(p[0]), b = this.box.querySelector(p[1]);
        if (!a || !b || !b.textContent) return;
        const r = a.getBoundingClientRect(), q = b.getBoundingClientRect();
        if (!r.width || !q.width) return;
        const k = parseFloat(getComputedStyle(a.querySelector('b') || a).fontSize) / parseFloat(getComputedStyle(b).fontSize);
        const far = 'translate(' + (r.left - q.left).toFixed(1) + 'px,' + (r.top - q.top).toFixed(1) + 'px) scale(' + k.toFixed(3) + ')';
        out.push(b.animate(open ? [{ transform: far }, { transform: 'none' }] : [{ transform: 'none' }, { transform: far }], opt));
      });
      const s = this.box.querySelector('.tws-sub');
      out.push(s.animate(open ? [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], opt));
      return out;
    }

    // Đồ thị quét dần từ trái sang khi bảng vừa mở.
    _draw(el) {
      el.querySelectorAll('svg').forEach((s) => {
        if (s.getBoundingClientRect().width < 180 || !s.animate) return;
        s.animate([{ clipPath: 'inset(-10% 100% -10% 0)' }, { clipPath: 'inset(-10% -2% -10% 0)' }], { duration: 620, delay: 120, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'backwards' });
      });
    }

    _fade(on) { if (!this.box.animate) return; this.box.animate([{ opacity: on ? 0 : 1 }, { opacity: on ? 1 : 0 }], { duration: 90 }); }
    _rest() { this.o.sheet.classList.remove('is-moving'); this._cancel(); }
    _cancel() { const r = this.run || []; this.run = null; r.forEach((a) => { a.onfinish = null; a.cancel(); }); }
    _stop() { const end = this.ending; this.ending = null; if (end) end(); else if (this.run) this._rest(); }

    // Khung của ô nếu còn thấy trong màn hình, không thì null.
    _rectOf(e) {
      const r = e.getBoundingClientRect();
      return r.width && r.bottom > 0 && r.top < window.innerHeight ? r : null;
    }

    // ---------- Nút Back (trình duyệt, Android) đóng bảng đang mở ----------
    _push() {
      try { history.pushState({ tw: 1 }, ''); this.hist = { n: history.length, h: topHash() }; } catch (e) { this.hist = null; }
    }
    // Đóng bằng × / Esc: bỏ mốc đã thêm. Đã sang trang khác từ lúc mở bảng (địa chỉ khung hoặc số mốc đổi) thì để yên, kẻo lùi nhầm trang.
    _pop() {
      const h = this.hist;
      this.hist = null;
      if (!h || h.n !== history.length || h.h !== topHash()) return;
      this.skip = Date.now();
      try { history.back(); } catch (e) { this.skip = 0; }
    }

    // ---------- Sắp xếp ----------
    edit(on) {
      if (this.editing === on) return;
      this.editing = on;
      this.o.root.classList.toggle('is-edit', on);
      this.o.root.querySelector('.tw-bar').hidden = !on;
      Object.keys(this.els).forEach((id) => { const h = this.els[id].querySelector('.tw-hit'); if (h) h.tabIndex = on ? -1 : 0; });
      this._place();
    }
    _set(l, flip) { this.layout = l; this._place(flip); this._save(); }
    _load() { try { const p = JSON.parse(localStorage.getItem(this.o.prefKey)); return p && p.groups ? p : null; } catch (e) { return null; } }
    _save() { try { localStorage.setItem(this.o.prefKey, JSON.stringify(this.layout)); } catch (e) { /* đầy bộ nhớ: chỉ mất bố cục */ } }
    reset() { try { localStorage.removeItem(this.o.prefKey); } catch (e) { /* bỏ qua */ } const l = L.base(this.o.tiles, this.o.groups, this.o.phone()); this.layout = l; this._place(true); }

    // ---------- Sự kiện ----------
    _bind() {
      const root = this.o.root, sheet = this.o.sheet;
      root.addEventListener('click', (e) => {
        if (this.justHeld) { this.justHeld = false; e.preventDefault(); e.stopPropagation(); return; }
        const tw = e.target.closest('[data-tw]');
        if (tw) {
          if (tw.dataset.tw === 'edit') this.edit(true);
          if (tw.dataset.tw === 'done') this.edit(false);
          if (tw.dataset.tw === 'reset') this.reset();
          return;
        }
        const tile = e.target.closest('.tw-tile');
        if (!tile) return;
        const id = tile.dataset.id, ctl = e.target.closest('[data-ctl]'), act = e.target.closest('[data-act]');
        if (this.editing) {
          e.preventDefault();
          if (ctl && ctl.dataset.ctl === 'size') this._set(L.nextSize(this.layout, id), true);
          if (ctl && ctl.dataset.ctl === 'pin') this._set(L.groupOf(this.layout, id) === PIN ? L.unpin(this.layout, id, this.o.tiles) : L.pin(this.layout, id), true);
          return;
        }
        if (act) { this.by[id].acts[+act.dataset.act].run(); return; }
        if (!this.by[id].href) this.open(id);
      }, true);
      // Sắp xếp bằng bàn phím: mũi tên khi đứng ở nút ghim / đổi cỡ của ô.
      root.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.editing) { this.edit(false); return; }
        const c = e.target.closest('[data-ctl]');
        if (!this.editing || !c || !/^Arrow/.test(e.key)) return;
        e.preventDefault();
        const id = c.closest('.tw-tile').dataset.id, g = this.layout.groups.find((x) => x[1].indexOf(id) >= 0), i = g[1].indexOf(id), fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown';
        if (fwd ? i === g[1].length - 1 : i === 0) return;
        this._set(L.move(this.layout, id, g[0], fwd ? g[1][i + 2] || null : g[1][i - 1]), true);
        c.focus();
      });
      this._drag(root);
      sheet.addEventListener('click', (e) => {
        const b = e.target.closest('[data-tws]');
        if (!b) return;
        if (b.dataset.tws === 'close') this.close(); else this.step(b.dataset.tws === 'next' ? 1 : -1);
      });
      document.addEventListener('keydown', (e) => {
        if (!this.current || e.defaultPrevented) return;
        const top = document.querySelector('.pr-report:not([hidden]), .srv:not([hidden]), .sym-menu:not([hidden]), .sym-note:not([hidden])');
        if (top) return; // lớp phủ khác đang nằm trên
        if (e.key === 'Escape') { e.preventDefault(); this.close(); }
        if (e.key === 'Tab') { // giữ tiêu điểm trong bảng
          const l = Array.prototype.filter.call(this.box.querySelectorAll('button, a[href], input, select, summary, [tabindex="0"]'), (x) => x.offsetParent && !x.disabled);
          if (!l.length) return;
          const a = document.activeElement, end = l[l.length - 1];
          if (e.shiftKey && (a === l[0] || a === this.box)) { e.preventDefault(); end.focus(); } else if (!e.shiftKey && a === end) { e.preventDefault(); l[0].focus(); }
        }
      });
      window.addEventListener('popstate', () => {
        if (this.skip && Date.now() - this.skip < 1500) { this.skip = 0; return; }
        if (this.current) { this.hist = null; this.close({ pop: true }); }
      });
      this._swipe();
    }

    // Vuốt xuống để đóng (cảm ứng): chỉ khi mọi vùng cuộn dưới ngón đang ở trên cùng và ngón đi dọc.
    _swipe() {
      const box = this.box;
      let s = null;
      box.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1 || this.run) { s = null; return; }
        const t = e.touches[0];
        s = { x: t.clientX, y: t.clientY, at: Date.now(), on: null, el: e.target };
      }, { passive: true });
      box.addEventListener('touchmove', (e) => {
        if (!s || s.on === false) return;
        const t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
        if (s.on == null) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          let ok = dy > 0 && dy > Math.abs(dx) * 1.4 && e.touches.length === 1;
          for (let n = s.el; ok && n && n !== box.parentElement; n = n.parentElement) if (n.scrollTop > 0 || (n.matches && n.matches('input, textarea, select'))) ok = false;
          s.on = ok;
          if (!ok) return;
          s.y = t.clientY;
        }
        if (e.cancelable) e.preventDefault();
        this.pull = Math.max(0, t.clientY - s.y);
        box.style.transform = 'translateY(' + this.pull + 'px)';
        this.scrim.style.opacity = String(Math.max(0.2, 1 - this.pull / 500));
      }, { passive: false });
      const up = () => {
        if (!s) return;
        const on = s.on, v = this.pull / Math.max(1, Date.now() - s.at);
        s = null;
        if (!on) return;
        if (this.pull > 120 || (v > 0.5 && this.pull > 40)) { this.close(); return; }
        const y = this.pull;
        this.pull = 0;
        box.style.transform = '';
        this.scrim.style.opacity = '';
        if (box.animate) box.animate([{ transform: 'translateY(' + y + 'px)' }, { transform: 'none' }], { duration: 200, easing: EASE });
      };
      box.addEventListener('touchend', up);
      box.addEventListener('touchcancel', up);
    }

    // Kéo ô: chuột kéo ngay khi đang sắp xếp; cảm ứng giữ ngón một chút (giữ lâu ở trang thường cũng vào chế độ sắp xếp), để vuốt vẫn cuộn được trang.
    _drag(root) {
      let d = null;
      const start = (id, x, y) => {
        const e = this.els[id], r = e.getBoundingClientRect(), g = e.cloneNode(true);
        g.className += ' tw-ghost';
        g.removeAttribute('href');
        Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        root.appendChild(g);
        e.classList.add('is-drag');
        d = { id: id, ghost: g, dx: x - r.left, dy: y - r.top, x: x, y: y, at: 0 };
        d.scroll = setInterval(() => { // tới mép màn hình thì trang tự cuộn
          const h = window.innerHeight, k = d.y < 70 ? -12 : d.y > h - 70 ? 12 : 0;
          if (k) { window.scrollBy(0, k); over(); }
        }, 16);
      };
      const over = () => {
        d.ghost.style.left = d.x - d.dx + 'px';
        d.ghost.style.top = d.y - d.dy + 'px';
        if (Date.now() - d.at < 90) return;
        const el = document.elementFromPoint(d.x, d.y), sec = el && el.closest && el.closest('.tw-group');
        if (!sec || !root.contains(sec)) return;
        const t = el.closest('.tw-tile');
        if (t === this.els[d.id]) return;
        let before = null;
        if (t) {
          const r = t.getBoundingClientRect(), sib = t.parentElement.children, i = Array.prototype.indexOf.call(sib, t);
          const after = d.x > r.left + r.width / 2;
          const n = after ? sib[i + 1] : t;
          before = n ? n.dataset.id : null;
          if (before === d.id) return;
        }
        const next = L.move(this.layout, d.id, sec.dataset.g, before);
        if (JSON.stringify(next.groups) === JSON.stringify(this.layout.groups)) return;
        d.at = Date.now() + 130; // chờ các ô trượt xong rồi mới xét chỗ mới
        this.layout = next;
        this._place(true);
      };
      const end = () => {
        if (!d) return;
        const x = d;
        d = null;
        clearInterval(x.scroll);
        const e = this.els[x.id], r = e.getBoundingClientRect(), g = x.ghost;
        const done = () => { g.remove(); e.classList.remove('is-drag'); };
        this._save();
        if (still() || !g.animate) return done();
        const a = g.animate([{ left: g.style.left, top: g.style.top }, { left: r.left + 'px', top: r.top + 'px' }], { duration: 160, easing: EASE });
        a.onfinish = done; a.oncancel = done;
      };

      root.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0 || !this.editing || e.target.closest('[data-ctl]')) return;
        const t = e.target.closest('.tw-tile');
        if (!t) return;
        e.preventDefault();
        start(t.dataset.id, e.clientX, e.clientY);
        const mv = (m) => { if (d) { d.x = m.clientX; d.y = m.clientY; over(); } };
        const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); end(); };
        window.addEventListener('pointermove', mv);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      });

      let hold = null;
      root.addEventListener('touchstart', (e) => {
        clearTimeout(hold && hold.t);
        hold = null;
        const t = e.touches.length === 1 && e.target.closest('.tw-tile');
        if (!t || e.target.closest('[data-ctl], [data-act]')) return;
        const p = e.touches[0], h = hold = { x: p.clientX, y: p.clientY };
        h.t = setTimeout(() => {
          if (hold !== h) return;
          if (!this.editing) this.edit(true);
          this.justHeld = true;
          setTimeout(() => { this.justHeld = false; }, 2500);
          if (navigator.vibrate) { try { navigator.vibrate(12); } catch (x) { /* bỏ qua */ } }
          start(t.dataset.id, h.x, h.y);
        }, this.editing ? 160 : HOLD_MS);
      }, { passive: true });
      root.addEventListener('touchmove', (e) => {
        const p = e.touches[0];
        if (d) { if (e.cancelable) e.preventDefault(); d.x = p.clientX; d.y = p.clientY; over(); return; }
        if (hold && (Math.abs(p.clientX - hold.x) > 8 || Math.abs(p.clientY - hold.y) > 8)) { clearTimeout(hold.t); hold = null; }
      }, { passive: false });
      const stop = (e) => { if (hold) clearTimeout(hold.t); hold = null; if (d) { if (e.cancelable) e.preventDefault(); this.justHeld = false; end(); } };
      root.addEventListener('touchend', stop);
      root.addEventListener('touchcancel', stop);
      // Giữ ngón trên ô có đường dẫn: không hiện menu của trình duyệt.
      root.addEventListener('contextmenu', (e) => { if ((hold || d) && e.target.closest('.tw-tile')) e.preventDefault(); });
    }
  }

  function strip(h) { return String(h || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }
  function morph(a, b) { return 'translate(' + (a.left - b.left).toFixed(1) + 'px,' + (a.top - b.top).toFixed(1) + 'px) scale(' + (a.width / b.width).toFixed(4) + ',' + (a.height / b.height).toFixed(4) + ')'; }
  function topHash() { try { return window.top.location.hash; } catch (e) { return ''; } }

  VST.Wall = Wall;
})();
