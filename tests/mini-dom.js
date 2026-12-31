// DOM rút gọn cho kiểm thử khói giao diện trong Node (không thư viện): đọc HTML, tìm bằng bộ chọn CSS đơn giản, nổi bọt sự kiện.
// Đủ dùng để chạy file trang thật với journal.html; không tính bố cục (kích thước luôn là 0). Dùng: const { window, document } = require('./mini-dom')(html).
module.exports = function (html) {
  const VOID = /^(br|img|input|hr|meta|link|path|rect|circle|line|polyline|polygon|ellipse|stop|use)$/;
  const camel = (s) => s.replace(/-([a-z])/g, (x, c) => c.toUpperCase()), dash = (s) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
  const dec = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (x, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[k]);
  const enc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  class Node {
    constructor(tag, text) { this.tag = tag; this.text = text; this.kids = []; this.attrs = {}; this.parentElement = null; this.ls = {}; this.scrollTop = 0; this.style = Object.defineProperty({}, 'setProperty', { value(k, v) { this[k] = v; } }); this.open = false; }
    get tagName() { return this.tag.toUpperCase(); }
    get children() { return this.kids.filter((k) => k.tag); }
    get childNodes() { return this.kids; } get nodeType() { return this.tag ? 1 : 3; } get nodeValue() { return this.tag ? null : this.text; } get parentNode() { return this.parentElement; }
    get firstChild() { return this.kids[0] || null; }
    get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = v; }
    get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = v; }
    get hidden() { return 'hidden' in this.attrs; } set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
    get name() { return this.attrs.name; }
    get isConnected() { let n = this; while (n.parentElement) n = n.parentElement; return n === doc.root; }
    get clientWidth() { return 0; }
    get value() {
      if (this.val != null) return this.val;
      if (this.tag === 'select') { const o = this.querySelectorAll('option'); return o.length ? o[0].attrs.value || '' : ''; }
      return this.tag === 'textarea' ? this.textContent : this.attrs.value || '';
    }
    set value(v) { v = String(v); this.val = this.tag === 'select' && !this.querySelectorAll('option').some((o) => o.attrs.value === v) ? '' : v; }
    get options() { return this.querySelectorAll('option'); }
    insertAdjacentHTML(at, h) { if (at !== 'beforeend') throw new Error('mini-dom chỉ có beforeend'); parse(String(h)).forEach((k) => { k.parentElement = this; this.kids.push(k); }); }
    get selectedOptions() { return this.querySelectorAll('option').filter((o) => (o.attrs.value || '') === this.value).slice(0, 1); }
    get elements() { const o = {}; this.querySelectorAll('input, select, textarea').forEach((e) => { if (e.name) o[e.name] = e; }); return o; }
    get dataset() { return new Proxy(this.attrs, { get: (t, k) => t['data-' + dash(String(k))], set: (t, k, v) => { t['data-' + dash(k)] = String(v); return true; }, deleteProperty: (t, k) => delete t['data-' + dash(k)] }); }
    get classList() {
      const me = this, list = () => me.className.split(/\s+/).filter(Boolean), put = (l) => { me.className = l.join(' '); };
      return { contains: (c) => list().includes(c), add: (c) => { if (!list().includes(c)) put(list().concat(c)); }, remove: (c) => put(list().filter((x) => x !== c)), toggle(c, on) { if (on === undefined) on = !this.contains(c); if (on) this.add(c); else this.remove(c); return on; } };
    }
    get textContent() { return this.tag ? this.kids.map((k) => k.textContent).join('') : this.text; }
    set textContent(t) { const n = new Node(null, String(t)); n.parentElement = this; this.kids = [n]; }
    get outerHTML() { return this.tag ? '<' + this.tag + Object.keys(this.attrs).map((k) => ' ' + k + '="' + enc(this.attrs[k]) + '"').join('') + '>' + (VOID.test(this.tag) ? '' : this.innerHTML + '</' + this.tag + '>') : enc(this.text); }
    get innerHTML() { return this.kids.map((k) => k.outerHTML).join(''); }
    set innerHTML(h) { this.kids = parse(String(h)); this.kids.forEach((k) => { k.parentElement = this; }); }
    setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } removeAttribute(k) { delete this.attrs[k]; }
    appendChild(n) { n.remove(); n.parentElement = this; this.kids.push(n); return n; }
    insertBefore(n, b) { if (!b) return this.appendChild(n); n.remove(); n.parentElement = this; this.kids.splice(this.kids.indexOf(b), 0, n); return n; }
    remove() { const p = this.parentElement; if (p) p.kids = p.kids.filter((k) => k !== this); this.parentElement = null; }
    contains(n) { while (n && n !== this) n = n.parentElement; return !!n; }
    matches(sel) { return sel.split(',').some((s) => match(this, s.trim())); }
    closest(sel) { let n = this; while (n && !n.matches(sel)) n = n.parentElement; return n; }
    querySelectorAll(sel) { const out = []; (function go(n) { n.children.forEach((k) => { if (k.matches(sel)) out.push(k); go(k); }); })(this); return out; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    addEventListener(t, f) { (this.ls[t] = this.ls[t] || []).push(f); }
    dispatch(t, more) { const e = Object.assign({ type: t, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} }, more); let n = this; while (n) { (n.ls[t] || []).forEach((f) => f.call(n, e)); n = n.parentElement; } (doc.ls[t] || []).forEach((f) => f(e)); return e; }
    click() {
      this.dispatch('click');
      const b = this.closest('button');
      if (b && b.attrs.type === 'submit') { const f = b.closest('form'); if (f) f.dispatch('submit'); }
    }
    type(v) { this.value = v; this.dispatch('input'); this.dispatch('change'); }
    focus() { doc.activeElement = this; } blur() { doc.activeElement = null; } scrollIntoView() {} getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; }
  }
  function simple(n, s) {
    const re = /^([a-z][a-z0-9]*)?((?:[#.][\w-]+|\[[^\]]+\]|:not\([^)]+\))*)$/i.exec(s);
    if (!re) throw new Error('mini-dom chưa hỗ trợ bộ chọn ' + s);
    if (re[1] && n.tag !== re[1].toLowerCase()) return false;
    return (re[2].match(/[#.][\w-]+|\[[^\]]+\]|:not\([^)]+\)/g) || []).every((p) => {
      if (p[0] === '#') return n.id === p.slice(1);
      if (p[0] === '.') return n.classList.contains(p.slice(1));
      if (p[0] === ':') return !simple(n, p.slice(5, -1));
      const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(p);
      return m[1] in n.attrs && (m[2] == null || n.attrs[m[1]] === m[2]);
    });
  }
  function match(n, sel) {
    const parts = sel.split(/\s+(?![^[]*\])/);
    if (!simple(n, parts.pop())) return false;
    let p = n.parentElement;
    while (parts.length) { const s = parts.pop(); while (p && !simple(p, s)) p = p.parentElement; if (!p) return false; p = p.parentElement; }
    return true;
  }
  // Báo lỗi khi thẻ đóng không khớp thẻ mở: bắt được lỗi ghép chuỗi HTML.
  function parse(h) {
    const top = new Node('#'), stack = [top];
    const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-z][a-z0-9]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/gi;
    let m, at = 0;
    while ((m = re.exec(h))) {
      if (m.index !== at) throw new Error('HTML hỏng gần: ' + h.slice(at, at + 80));
      at = re.lastIndex;
      const cur = stack[stack.length - 1];
      if (m[5] != null) { const t = new Node(null, dec(m[5])); t.parentElement = cur; cur.kids.push(t); continue; }
      if (!m[2]) continue;
      const tag = m[2].toLowerCase();
      if (m[1]) { if (cur.tag !== tag) throw new Error('Thẻ </' + tag + '> không khớp <' + cur.tag + '> gần: ' + h.slice(Math.max(0, m.index - 80), at)); stack.pop(); continue; }
      if (tag === 'option' && cur.tag === 'option') { stack.pop(); } // <option> không cần thẻ đóng
      const up = stack[stack.length - 1], n = new Node(tag);
      n.parentElement = up;
      (m[3].match(/[^\s=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s]+))?/g) || []).forEach((a) => { const i = a.indexOf('='); n.attrs[(i < 0 ? a : a.slice(0, i)).trim()] = i < 0 ? '' : dec(a.slice(i + 1).trim().replace(/^["']|["']$/g, '')); });
      if ('open' in n.attrs) n.open = true;
      up.kids.push(n);
      if (tag === 'script' || tag === 'style') { const e = h.indexOf('</' + tag, at); at = h.indexOf('>', e) + 1; re.lastIndex = at; continue; }
      if (!m[4] && !VOID.test(tag)) stack.push(n);
    }
    if (at !== h.length) throw new Error('HTML hỏng gần: ' + h.slice(at, at + 80));
    if (stack[stack.length - 1].tag === 'option') stack.pop();
    if (stack.length > 1) throw new Error('Thẻ chưa đóng: ' + stack.slice(1).map((n) => n.tag).slice(0, 6).join(' > '));
    top.kids.forEach((k) => { k.parentElement = null; });
    return top.kids;
  }
  const doc = { ls: {}, hidden: false, activeElement: null, addEventListener(t, f) { (this.ls[t] = this.ls[t] || []).push(f); }, createElement: (t) => new Node(t), getElementById: (id) => doc.root.querySelector('#' + id),
    querySelector: (s) => doc.root.querySelector(s), querySelectorAll: (s) => doc.root.querySelectorAll(s) };
  doc.root = parse(html).find((n) => n.tag === 'html');
  doc.documentElement = doc.root;
  doc.body = doc.root.querySelector('body');
  const mem = {};
  const localStorage = { full: false, getItem: (k) => (k in mem ? mem[k] : null), setItem(k, v) { if (this.full) throw new Error('đầy'); mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  return { document: doc, localStorage: localStorage, mem: mem };
};
