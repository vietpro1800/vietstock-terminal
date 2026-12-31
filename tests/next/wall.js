// Lưới ô kiểu Windows Phone (Tổng quan thị trường và Tổng quan một mã): mỗi thẻ thu thành một ô nhỏ hiện số chính, bấm vào thì chính ô đó nở ra tại chỗ, đẩy các ô quanh nó xuống.
// Hai phần:
//   VST.wallLayout (hàm thuần, kiểm thử tests/wall.test.js): bố cục { groups: [[id nhóm, [id ô]]], size: { id: 's' | 'w' | 'l' } } — clean, move, pin, unpin, nextSize, flat, spanOf.
//   VST.Wall (giao diện): new VST.Wall({ root, groups: [{ id, name, col }], tiles, prefKey, phone: () => bool, around: () => [phần tử ngoài lưới cần trượt theo khi trang cuộn], onOpen(id), onClose(id) })
//     tiles: [{ id, group, title, size: [máy tính, điện thoại], el (section chi tiết, null nếu là đường dẫn), href, width (bề ngang thẻ cần, px), face: (cỡ) => mặt ô | null, show: () => bool (bỏ trống = theo thuộc tính hidden của el), acts: [{ label, title, run }] }]
//     mặt ô = { v (HTML số chính), cls ('up'|'down'|'ref'|''), text (true = chữ, không phải số), unit, sub, viz (HTML hình nhỏ), meter (0–100), tone }
//     refresh([id…]) vẽ lại mặt ô (bỏ trống = mọi ô), open(id), close(), current. Mỗi lúc chỉ một ô mở: bấm ô khác thì ô cũ tự thu lại.
// Cỡ ô: s = 1 × 1, w = 2 × 1 (ngang), l = 2 × 2. Section chi tiết luôn nằm trong ô của nó (display: none khi chưa mở) nên thẻ vẫn tải và vẽ số như cũ.
// Ô mở (.is-open): đứng yên ở hàng của nó, rộng vừa đủ thẻ (width, tối đa hết nhóm), cao đúng nội dung. Lưới có ô mở chuyển sang hàng 2px (.is-fine) để ô cao bao nhiêu thì các ô khác xuống bấy nhiêu;
//   các lưới còn lại giữ nguyên chiều cao hàng (đóng băng), nên nửa trang kia không xê dịch. Nội dung thẻ đổi độ dài thì ResizeObserver đo lại.
// Hiệu ứng: ô lớn dần từ đúng khung cũ (clip-path), số chính bay lên thành tiêu đề, các ô khác trượt sang chỗ mới cùng lúc, đồ thị quét dần từ trái; đóng thì ngược lại. Máy bật "giảm chuyển động": đổi ngay.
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
  // Số cột ô mở chiếm: vừa đủ bề ngang thẻ cần (thiếu dưới 10% vẫn coi là đủ), ít nhất 2 cột.
  function spanOf(need, gridW, cols, gap) {
    const unit = (gridW + gap) / cols;
    for (let n = 2; n < cols; n++) if (n * unit - gap >= need * 0.9) return n;
    return cols;
  }
  function flat(l) { return l.groups.reduce((a, g) => a.concat(g[1]), []); }

  VST.wallLayout = { base: base, clean: clean, move: move, pin: pin, unpin: unpin, nextSize: nextSize, flat: flat, groupOf: groupOf, spanOf: spanOf, PIN: PIN, SIZES: SIZES };
  if (typeof document === 'undefined') return;

  // ---------- Giao diện ----------
  const L = VST.wallLayout;
  const esc = (s) => (VST.escapeHtml ? VST.escapeHtml(s) : String(s));
  const EASE = 'cubic-bezier(0.22, 0.8, 0.2, 1)';
  const OPEN_MS = 340, CLOSE_MS = 280, HOLD_MS = 480, FINE = 2;
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ICON = {
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 15v5"/></svg>',
    size: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M20 16v4h-4M4 4l6 6M20 20l-6-6"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M13 16.5h7M16.5 13v7"/></svg>',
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
          if (!d) return;
          if (m.type === 'attributes') { if (m.target === d) this._place(); } else this.touch(d.dataset.tile);
        }));
        o.tiles.forEach((t) => { if (t.el) mo.observe(t.el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] }); });
      }
      if (typeof ResizeObserver === 'function') this.ro = new ResizeObserver(() => this._grow());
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
        e.innerHTML = '<div class="tw-top">' + (t.href ? '' : '<button type="button" class="tw-hit" aria-expanded="false"></button>') + '<div class="tw-face"></div>' + (t.el ? '<span class="tw-x" title="Thu nhỏ (Esc)">' + ICON.close + '</span>' : '') + '</div>' +
          (t.acts && t.acts.length ? '<div class="tw-acts">' + t.acts.map((a, i) => '<button type="button" class="btn btn-sm' + (i ? '' : ' btn-primary') + '" data-act="' + i + '" title="' + esc(a.title || a.label) + '">' + esc(a.label) + '</button>').join('') + '</div>' : '') +
          '<div class="tw-ctl"><button type="button" data-ctl="pin"></button><button type="button" data-ctl="size"></button></div>' + (t.el ? '<div class="tw-more"></div>' : '');
        this.els[t.id] = e;
        if (t.el) { t.el.dataset.tile = t.id; e.querySelector('.tw-more').appendChild(t.el); }
      });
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
        g[1].forEach((id) => { this.els[id].hidden = !this._shown(id); });
        const some = g[1].some((id) => !this.els[id].hidden);
        sec.hidden = !some && !this.editing;
        grid.dataset.hint = g[0] === PIN && this.editing && !g[1].length ? 'Kéo ô vào đây để ghim lên đầu trang' : '';
        sec.classList.toggle('is-first', first && some);
        if (some) first = false;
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
      // Hai cột nhóm chênh nhau nhiều (vd. chỉ số ít thẻ bên phải): cột ngắn giữ cỡ ô thường, không kéo ô cao lên cho bằng cột kia.
      const cols = Array.prototype.slice.call(this.o.root.querySelectorAll('.tw-col')), units = cols.map((c) => Array.prototype.reduce.call(c.querySelectorAll('.tw-tile:not([hidden])'), (n, e) => n + ({ s: 1, w: 2, l: 4 })[e.dataset.size], 0));
      cols.forEach((c, i) => c.classList.toggle('is-short', units[i] < Math.max.apply(null, units) * 0.65));
      this.refresh(Object.keys(this.els).filter((id) => this.html[id] == null));
      if (this.current) { if (this.els[this.current].hidden) this.close({ now: true }); else this._lay(); }
      if (was) this._flip(was, 220);
    }
    sync() { this._place(); this.refresh(); } // ô nào hiện / ẩn vừa đổi (show)
    _shown(id) { const t = this.by[id]; return t.show ? !!t.show() : !(t.el && t.el.hidden); }

    // Vị trí mọi thứ có thể trượt: ô, tên nhóm, phần ngoài lưới (thẻ lời chào…).
    _movers() {
      const l = Object.keys(this.els).map((id) => this.els[id]).concat(Array.prototype.slice.call(this.o.root.querySelectorAll('.tw-gh')));
      return this.o.around ? l.concat(this.o.around()) : l;
    }
    _rects() { return this._movers().map((e) => [e, e.getBoundingClientRect()]); }
    // Trượt từ chỗ cũ sang chỗ mới; skip = ô đang mở / thu có hiệu ứng riêng.
    _flip(was, ms, skip) {
      const out = [], h = window.innerHeight + 200;
      was.forEach((x) => {
        const e = x[0], a = x[1], b = e.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
        if (e === skip || e.classList.contains('is-drag') || !b.width || !a.width || (Math.abs(dx) < 1 && Math.abs(dy) < 1) || !e.animate) return;
        if ((a.bottom < -200 && b.bottom < -200) || (a.top > h && b.top > h)) return; // ngoài màn hình ở cả hai đầu
        out.push(e.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: ms, easing: EASE }));
      });
      return out;
    }

    // ---------- Mặt ô ----------
    touch(id) {
      this.dirty[id] = true;
      if (this.timer) return;
      this.timer = setTimeout(() => { this.timer = null; const l = Object.keys(this.dirty); this.dirty = {}; this.refresh(l); }, 700);
    }

    refresh(ids) {
      (ids || Object.keys(this.els)).forEach((id) => { if (this.by[id]) this._face(id); });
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
      const e = this.els[id], t = this.by[id], on = this.current === id, z = on ? 'o' : this.layout.size[id], f = this.face(id, on ? 'w' : z);
      if (on && f.wide) f.v = f.sub = ''; // tin, bản tin: nội dung đã nằm ngay dưới
      const html = '<p class="tw-t">' + esc(t.title) + '</p>' + (f.wait ? '<div class="tw-w"><div class="skeleton"></div><div class="skeleton"></div></div>'
        : f.none ? '<p class="tw-v none">–</p><p class="tw-s">' + esc(f.sub) + '</p>'
          : '<p class="tw-v' + (f.text ? ' txt' : '') + (String(f.v).replace(/<[^>]*>/g, '').length > (f.text ? 12 : 8) ? ' long' : '') + '"><b class="' + (f.cls || '') + '">' + f.v + '</b>' + (f.unit ? '<small>' + f.unit + '</small>' : '') + '</p>' + (f.sub ? '<p class="tw-s">' + f.sub + '</p>' : '') +
            (f.viz && z !== 's' && !on ? '<div class="tw-z">' + f.viz + '</div>' : '') +
            (f.meter != null && z === 's' ? '<i class="tw-m" style="--p:' + Math.max(0, Math.min(100, f.meter)).toFixed(1) + '%"></i>' : ''));
      if (this.html[id] === html) return;
      const old = this.val[id];
      this.html[id] = html;
      this.val[id] = f.v;
      const box = e.querySelector('.tw-face');
      box.innerHTML = html;
      box.className = 'tw-face' + (f.tone || f.cls ? ' t-' + (f.tone || f.cls) : '') + (f.viz && z !== 's' && !on ? ' has-z' : '') + (f.wide ? ' is-wide' : '');
      if (f.tip) e.title = f.tip; else e.removeAttribute('title');
      const hit = e.querySelector('.tw-hit');
      if (hit) hit.setAttribute('aria-label', t.title + ': ' + (f.wait ? 'đang tải' : f.none ? 'chưa có số' : strip(f.v) + ' ' + strip(f.unit) + '. ' + strip(f.sub)) + (on ? '. Thu nhỏ' : '. Mở chi tiết'));
      // Số đổi: nháy nhẹ một lần, không lật ô.
      if (old != null && f.v != null && old !== f.v && !still()) {
        const b = box.querySelector('.tw-v b');
        if (b && b.animate) b.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 500, easing: 'ease-out' });
      }
    }

    // ---------- Mở / thu tại chỗ ----------
    // Xếp lưới khi có ô mở: đo chiều cao hàng lúc mọi ô còn nhỏ, giữ nguyên số đó, rồi đặt ô mở vào đúng hàng của nó với bề ngang vừa đủ thẻ.
    _lay() {
      const root = this.o.root, id = this.current, e = id && this.els[id], grids = Array.prototype.slice.call(root.querySelectorAll('.tw-grid'));
      grids.forEach((g) => { g.classList.remove('is-fine'); g.style.gridAutoRows = ''; });
      root.classList.remove('has-open');
      this.o.tiles.forEach((t) => { if (t.el) this.els[t.id].classList.remove('is-open'); });
      if (!id) return;
      if (!root.offsetWidth) { e.classList.add('is-open'); return; } // lưới đang ẩn: xếp khi hiện lại (resize)
      const gap = parseFloat(getComputedStyle(root).getPropertyValue('--tw-gap')) || 8, rowOf = (g) => {
        const t = Array.prototype.find.call(g.children, (x) => x.offsetHeight > 0);
        return t ? (t.dataset.size === 'l' ? (t.offsetHeight - gap) / 2 : t.offsetHeight) : 0;
      };
      const row = grids.map(rowOf), g = e.parentElement, k = grids.indexOf(g), R = Math.floor(row[k] / FINE) * FINE, box = g.getBoundingClientRect(), at = e.getBoundingClientRect();
      const cols = (getComputedStyle(g).gridTemplateColumns || '').split(' ').length || 4, side = Array.prototype.some.call(g.children, (x) => x !== e && x.dataset.size === 's' && !x.hidden), want = L.spanOf(this.by[id].width || 640, box.width, cols, gap),
        n = side ? want : cols, /* không có ô nhỏ nào lấp chỗ hở bên cạnh thì ô mở lấy trọn bề ngang nhóm */ step = (box.width + gap) / cols;
      const c = Math.min(Math.round((at.left - box.left) / step), cols - n) || 0, u = Math.round((R + gap) / FINE), x0 = box.left + c * step + 2, x1 = x0 + n * step - gap - 4;
      // Ô lớn bên cạnh bắt đầu từ hàng trên (vd. Biểu đồ giá cao 2 hàng) thì giữ nguyên chỗ, ô mở nằm ngay dưới nó.
      const from = Array.prototype.reduce.call(g.children, (y, x) => { const b = x.getBoundingClientRect(); return x !== e && b.width && b.top < at.top - 2 && b.bottom > at.top + 2 && b.left < x1 && b.right > x0 ? Math.max(y, b.bottom + gap) : y; }, at.top), r = Math.round((from - box.top) / (row[k] + gap)) || 0;
      root.classList.add('has-open');
      grids.forEach((x, i) => { if (row[i]) x.style.gridAutoRows = i === k ? '' : row[i] + 'px'; });
      g.classList.add('is-fine');
      g.style.setProperty('--u', u);
      g.style.setProperty('--u2', u * 2);
      e.classList.add('is-open');
      e.style.setProperty('--at', r * u + 1);
      e.style.setProperty('--col', c + 1);
      e.style.setProperty('--n', n);
      this.gap = gap;
      this._tall(e);
    }
    _tall(e) { const h = Math.ceil((e.offsetHeight + this.gap) / FINE) || 1; if (h === this.h && e.style.getPropertyValue('--h')) return false; this.h = h; e.style.setProperty('--h', h); return true; }
    // Nội dung thẻ đang mở dài ra / ngắn lại (tải xong, đổi khung thời gian): các ô dưới xuống lên theo.
    _grow() {
      const e = this.current && this.els[this.current];
      if (!e || !e.offsetHeight) return;
      const was = !this.run && !still() ? this._rects() : null, h = this.h;
      if (this._tall(e) && was && Math.abs(this.h - h) > 12) this._flip(was, 180, e);
    }

    _mark(id, on) {
      const h = this.els[id].querySelector('.tw-hit');
      if (h) h.setAttribute('aria-expanded', String(on));
      delete this.html[id];
      this._face(id);
    }

    // o.quiet: không thêm mốc Back (mở theo địa chỉ).
    open(id, o) {
      const t = this.by[id];
      if (!t || !t.el || this.current === id || !this._shown(id)) return;
      if (this.editing) this.edit(false);
      this._stop();
      const e = this.els[id], prev = this.current, live = this._live(), was = live ? this._rects() : [], from = e.getBoundingClientRect(), fly = live && this._spots(e);
      this.current = id;
      if (prev) { this._mark(prev, false); if (this.ro) this.ro.unobserve(this.els[prev]); if (this.o.onClose) this.o.onClose(prev); } else if (!(o && o.quiet)) this._push();
      this._mark(id, true);
      this._lay();
      if (this.o.onOpen) this.o.onOpen(id);
      window.dispatchEvent(new Event('resize')); // thẻ vẽ theo bề ngang (Mẫu hình…) đo lại
      if (this.ro) this.ro.observe(e);
      // Ô mở phía trên vừa thu lại: cuộn bù để ô vừa bấm đứng yên dưới ngón tay.
      const slip = e.getBoundingClientRect().top - from.top;
      if (prev && Math.abs(slip) > 1) window.scrollBy(0, slip);
      const to = e.getBoundingClientRect(), move = live && from.width && to.width;
      if (move) {
        const opt = { duration: OPEN_MS, easing: EASE, fill: 'both' }, k = inner(from, to);
        e.classList.add('is-moving');
        this.run = [e.animate([{ clipPath: k.clip, transform: k.shift }, { clipPath: 'inset(0px 0px 0px 0px round ' + k.round + ')', transform: 'none' }], opt),
          e.querySelector('.tw-more').animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 0, transform: 'translateY(10px)', offset: 0.25 }, { opacity: 1, transform: 'none' }], opt),
          e.querySelector('.tw-x').animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], opt)].concat(this._fly(e, fly, opt), this._flip(was, OPEN_MS, e));
        const run = this.run;
        this._draw(t.el);
        run[0].onfinish = () => { if (this.run === run) this._rest(); };
      }
      if (to.width) this._see(to);
    }
    go(id) { this.open(id); }
    _live() { return !still() && !!this.o.root.animate && this.o.root.offsetWidth > 0; } // có chạy hiệu ứng được không

    // Đưa ô vừa mở vào màn hình: cuộn ít nhất có thể, không để đầu ô trôi khỏi mép trên.
    _see(r) {
      const h = window.innerHeight, d = r.top < 12 ? r.top - 12 : r.bottom > h - 12 ? Math.min(r.bottom - h + 12, r.top - 12) : 0;
      if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: still() ? 'auto' : 'smooth' });
    }

    // o: { now: thu ngay không hiệu ứng, pop: do nút Back của trình duyệt / điện thoại }
    close(o) {
      const id = this.current;
      if (!id) return;
      o = o || {};
      this._stop();
      if (!o.pop) this._pop();
      const e = this.els[id], more = e.querySelector('.tw-more'), live = this._live() && !o.now, was = live ? this._rects() : [], from = e.getBoundingClientRect(), at = more.getBoundingClientRect(), fly = live && this._spots(e);
      if (this.ro) this.ro.unobserve(e);
      this.current = null;
      this._mark(id, false);
      this._lay();
      if (this.o.onClose) this.o.onClose(id);
      if (o.now) return;
      // Đang đọc sâu trong ô dài: thu lại xong ô vẫn phải nằm trong màn hình.
      const y = e.getBoundingClientRect(), h = window.innerHeight;
      if (y.top < 12) window.scrollBy(0, y.top - 12); else if (y.bottom > h) window.scrollBy(0, y.bottom - h + 12);
      if (e.contains(document.activeElement)) e.querySelector('.tw-hit').focus({ preventScroll: true });
      const to = e.getBoundingClientRect();
      if (!live || !from.width || !to.width) return;
      const opt = { duration: CLOSE_MS, easing: EASE, fill: 'both' }, k = inner(to, from);
      // Khung lớn cũ nằm sau mặt ô, co dần về đúng khung ô nhỏ.
      e.classList.add('is-closing');
      Object.assign(more.style, { left: from.left - to.left - 1 + 'px', top: from.top - to.top - 1 + 'px', width: from.width + 'px', height: from.height + 'px', padding: at.top - from.top + 'px ' + (from.right - at.right) + 'px 0 ' + (at.left - from.left) + 'px' });
      const plain = 'inset(0px 0px 0px 0px round ' + k.round + ')';
      this.run = [more.animate([{ clipPath: plain, transform: 'none' }, { clipPath: k.clip, transform: k.shift }], opt),
        this.by[id].el.animate([{ opacity: 1 }, { opacity: 0, offset: 0.45 }, { opacity: 0 }], opt)].concat(this._fly(e, fly, opt), this._flip(was, CLOSE_MS, e));
      const z = e.querySelector('.tw-z');
      if (z) this.run.push(z.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], opt));
      const run = this.run;
      run[0].onfinish = () => { if (this.run === run) this._rest(); };
    }

    // Tên và số chính bay giữa hai trạng thái: nhớ chỗ và cỡ chữ trước khi đổi, rồi trượt từ đó.
    _spots(e) {
      return ['.tw-t', '.tw-v b'].map((q) => { const x = e.querySelector(q); return x ? { r: x.getBoundingClientRect(), f: parseFloat(getComputedStyle(x).fontSize) } : null; });
    }
    _fly(e, was, opt) {
      const out = [];
      ['.tw-t', '.tw-v b'].forEach((q, i) => {
        const x = e.querySelector(q), b = x && (i ? x.parentElement : x), a = was[i];
        if (!b || !a || !a.r.width) return;
        const r = x.getBoundingClientRect(), s = a.f / parseFloat(getComputedStyle(x).fontSize);
        if (!r.width) return;
        out.push(b.animate([{ transform: 'translate(' + (a.r.left - r.left).toFixed(1) + 'px,' + (a.r.top - r.top).toFixed(1) + 'px) scale(' + (s || 1).toFixed(3) + ')' }, { transform: 'none' }], opt));
      });
      const s = e.querySelector('.tw-s');
      if (s) out.push(s.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], opt));
      return out;
    }

    // Đồ thị quét dần từ trái sang khi ô vừa mở.
    _draw(el) {
      el.querySelectorAll('svg').forEach((s) => {
        if (s.getBoundingClientRect().width < 180 || !s.animate) return;
        s.animate([{ clipPath: 'inset(-10% 100% -10% 0)' }, { clipPath: 'inset(-10% -2% -10% 0)' }], { duration: 620, delay: 120, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'backwards' });
      });
    }

    _rest() {
      const r = this.run || [];
      this.run = null;
      r.forEach((a) => { a.onfinish = null; a.cancel(); });
      this.o.root.querySelectorAll('.is-moving, .is-closing').forEach((e) => { e.classList.remove('is-moving', 'is-closing'); const m = e.querySelector('.tw-more'); if (m) m.removeAttribute('style'); });
      this._grow();
    }
    _stop() { if (this.run) this._rest(); }

    // ---------- Nút Back (trình duyệt, Android) thu ô đang mở ----------
    _push() {
      try { history.pushState({ tw: 1 }, ''); this.hist = { n: history.length, h: topHash() }; } catch (e) { this.hist = null; }
    }
    // Đóng bằng × / Esc: bỏ mốc đã thêm. Đã sang trang khác từ lúc mở ô (địa chỉ khung hoặc số mốc đổi) thì để yên, kẻo lùi nhầm trang.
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
      if (on) this.close({ now: true });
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
      const root = this.o.root;
      root.addEventListener('click', (e) => {
        if (this.justHeld) { this.justHeld = false; e.preventDefault(); e.stopPropagation(); return; }
        if (e.target.closest('.tw-more')) return; // nút, link trong thẻ đang mở: để thẻ tự xử lý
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
        if (!this.by[id].href) { if (this.current === id) this.close(); else this.open(id); }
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
      document.addEventListener('keydown', (e) => {
        if (!this.current || e.defaultPrevented || e.key !== 'Escape' || (e.target.matches && e.target.matches('input, textarea, select'))) return;
        if (document.querySelector('.pr-report:not([hidden]), .srv:not([hidden]), .sym-menu:not([hidden]), .sym-note:not([hidden]), dialog[open]')) return; // lớp phủ khác đang nằm trên
        e.preventDefault();
        this.close();
      });
      let w = window.innerWidth, late = 0;
      window.addEventListener('resize', () => { // xoay máy, kéo cửa sổ: xếp lại ô đang mở
        if (window.innerWidth === w) return;
        w = window.innerWidth;
        clearTimeout(late);
        late = setTimeout(() => { if (this.current && root.offsetWidth) { this._stop(); this._lay(); } }, 120);
      });
      window.addEventListener('popstate', () => {
        if (this.skip && Date.now() - this.skip < 1500) { this.skip = 0; return; }
        if (this.current) { this.hist = null; this.close({ pop: true }); }
      });
    }

    // Kéo ô: chuột kéo ngay khi đang sắp xếp; cảm ứng giữ ngón một chút (giữ lâu ở trang thường cũng vào chế độ sắp xếp), để vuốt vẫn cuộn được trang.
    _drag(root) {
      let d = null;
      const start = (id, x, y) => {
        const e = this.els[id], r = e.getBoundingClientRect(), g = e.cloneNode(true), m = g.querySelector('.tw-more');
        if (m) m.remove(); // không nhân đôi id của thẻ chi tiết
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
        if (!t || t.classList.contains('is-open') || e.target.closest('[data-ctl], [data-act]')) return;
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
  // Khung nhỏ a nằm trong khung lớn b: clip-path cắt b còn đúng a, kèm phần lệch nếu a thò ra ngoài b (shift).
  function inner(a, b) {
    const cl = (v, m) => Math.max(0, Math.min(v, Math.max(0, m))), l = cl(a.left - b.left, b.width - a.width), t = cl(a.top - b.top, b.height - a.height);
    const x = a.left - b.left - l, y = a.top - b.top - t, f = (v) => Math.max(0, v).toFixed(1) + 'px', round = 'var(--radius)', go = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    return { clip: 'inset(' + f(t) + ' ' + f(b.width - a.width - l) + ' ' + f(b.height - a.height - t) + ' ' + f(l) + ' round ' + round + ')', shift: go, round: round };
  }
  function topHash() { try { return window.top.location.hash; } catch (e) { return ''; } }

  VST.Wall = Wall;
})();
