// Hiệu ứng nền trang đăng nhập: đường chân trời Trái Đất ban đêm (tự vẽ bằng canvas 2D, không dùng ảnh/video):
// sao lấp lánh, quầng khí quyển xanh, mặt trời mọc ở giữa chân trời, đèn thành phố trên mặt đất (phối cảnh: xa nhỏ, gần to)
// và vài đường giá phát sáng tự vẽ dần trên mặt đất rồi mờ đi, sinh lại đường mới.
// Màu đọc từ biến CSS --hz-* (css/style.css). Ngừng vẽ khi tab ẩn; prefers-reduced-motion → chỉ vẽ 1 khung tĩnh.
// Dùng: new VST.Horizon(canvas, { anchor(w, h) { return { x, y }; } }) — anchor (tùy chọn) đặt mặt trời / đỉnh chân trời
// theo bố cục trang (toạ độ trong canvas); bỏ trống = giữa, 78% chiều cao. resize() vẽ lại khi bố cục đổi (vd. phông vừa nạp).
window.VST = window.VST || {};

(function () {
  const TAU = Math.PI * 2;

  // Số giả ngẫu nhiên có hạt giống để bố cục ổn định giữa các lần đổi kích thước.
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { return (r() + r() + r() - 1.5) / 1.5; }

  class Horizon {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.opts = opts || {};
      this.ctx = canvas.getContext('2d');
      if (!this.ctx) return;
      const css = getComputedStyle(canvas);
      const v = (n, d) => css.getPropertyValue(n).trim() || d;
      this.c = {
        sky: v('--hz-sky', '#000000'), earth: v('--hz-earth', '#06101f'), atmo: v('--hz-atmo', '#4ea2ff'),
        rim: v('--hz-rim', '#bfe0ff'), sun: v('--hz-sun', '#ffd9a0'), city: v('--hz-city', '#ffbe73'),
        lines: [v('--hz-up', '#22d3a6'), v('--hz-violet', '#8b7bff'), v('--hz-down', '#ff4d6a'), v('--hz-up', '#22d3a6')],
      };
      this.still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.lines = [];
      this.t0 = performance.now();
      this._frame = this._frame.bind(this);
      this._resize();
      let timer = 0;
      window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => this._resize(), 120); });
      this.resize = () => this._resize();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this._start(); });
      this._start();
    }

    _start() {
      if (this.raf || !this.ctx) return;
      if (this.still) { this._draw(performance.now(), true); return; }
      this.raf = requestAnimationFrame(this._frame);
    }

    _frame(now) {
      this.raf = 0;
      if (document.hidden) return;
      this._draw(now, false);
      this.raf = requestAnimationFrame(this._frame);
    }

    _resize() {
      const cv = this.canvas;
      const w = cv.clientWidth || window.innerWidth, h = cv.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, w < 600 ? 1.5 : 2);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.w = w; this.h = h;
      // Chân trời: đỉnh cung (chỗ mặt trời mọc) theo anchor, mặc định giữa và ~78% chiều cao; bán kính lớn để cung cong nhẹ.
      const a = this.opts.anchor ? this.opts.anchor(w, h) : null;
      this.hy = a ? Math.min(h * 0.9, Math.max(h * 0.2, a.y)) : h * 0.78;
      this.R = Math.max(w * 1.5, h * 1.3);
      this.cx = a ? a.x : w / 2; this.cy = this.hy + this.R;
      this._seed();
      if (this.still) this._draw(performance.now(), true);
    }

    // Điểm trên mặt đất: u ∈ [-1, 1] ngang, d ∈ [0, 1] từ chân trời ra gần người xem.
    _ground(u, d) {
      const depth = this.h - this.hy;
      const y = this.hy + Math.pow(d, 1.7) * depth * 1.05 + 3;
      const x = this.cx + u * this.w * (0.55 + d * 0.9);
      return [x, Math.max(y, this._arcY(x) + 2)];
    }
    _arcY(x) {
      const dx = x - this.cx;
      return dx * dx >= this.R * this.R ? this.h : this.cy - Math.sqrt(this.R * this.R - dx * dx);
    }

    _seed() {
      const r = rng(20270208);
      const area = this.w * this.h;
      this.stars = [];
      for (let i = 0, n = Math.min(420, Math.round(area / 3200)); i < n; i++) {
        const x = r() * this.w, y = r() * this.hy;
        if (y > this._arcY(x) - 4) continue;
        this.stars.push({ x: x, y: y, s: r() < 0.08 ? 1.3 : 0.4 + r() * 0.6, a: 0.25 + r() * 0.6, f: 0.5 + r() * 2, p: r() * TAU });
      }
      this.cities = [];
      const clusters = this.w < 600 ? 22 : 38;
      for (let k = 0; k < clusters; k++) {
        const cu = (r() * 2 - 1) * 0.95, cd = Math.pow(r(), 0.8), n = 6 + Math.round(r() * 34), spread = 0.03 + r() * 0.06;
        for (let i = 0; i < n; i++) {
          const u = cu + gauss(r) * spread, d = Math.min(1, Math.max(0, cd + gauss(r) * spread * 0.7));
          const pt = this._ground(u, d);
          if (pt[0] < -10 || pt[0] > this.w + 10 || pt[1] > this.h) continue;
          this.cities.push({ x: pt[0], y: pt[1], s: 0.4 + d * 1.4 + r() * 0.5, a: 0.35 + r() * 0.65, f: 0.3 + r() * 1.5, p: r() * TAU });
        }
      }
      this.lineRand = rng(77);
      this.lines = [];
      const count = this.w < 600 ? 3 : 4;
      for (let i = 0; i < count; i++) this.lines.push(this._newLine(i, -i * 2600));
    }

    // Đường giá: bước ngẫu nhiên đặt trên mặt đất, vẽ dần (6 s), giữ 2,5 s, mờ đi 1,5 s rồi sinh lại.
    _newLine(i, offset) {
      const r = this.lineRand;
      const lane = [-0.62, 0.45, -0.15, 0.78][i % 4];
      const u0 = lane + (r() - 0.5) * 0.2, d = 0.25 + r() * 0.6;
      const len = 0.28 + r() * 0.22, n = 46;
      const up = r() < 0.6, pts = [];
      let val = 0;
      for (let j = 0; j <= n; j++) {
        val += (r() - (up ? 0.38 : 0.62)) * 1.0;
        const g = this._ground(u0 + (j / n) * len, d - (j / n) * 0.12);
        pts.push([g[0], g[1] - Math.max(-2, val) * (6 + d * 10) - 6]);
      }
      return { pts: pts, color: up ? this.c.lines[i % 4] : this.c.lines[2], born: performance.now() + (offset || 0), i: i };
    }

    _draw(now, still) {
      const g = this.ctx, w = this.w, h = this.h, t = (now - this.t0) / 1000;
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.fillStyle = this.c.sky;
      g.fillRect(0, 0, w, h);

      // Sao.
      g.fillStyle = '#fff';
      this.stars.forEach((s) => {
        g.globalAlpha = still ? s.a : s.a * (0.6 + 0.4 * Math.sin(t * s.f + s.p));
        g.fillRect(s.x, s.y, s.s, s.s);
      });
      g.globalAlpha = 1;

      // Mặt đất: hình tròn rất lớn, tối dần từ chân trời xuống.
      const body = g.createLinearGradient(0, this.hy, 0, h);
      body.addColorStop(0, this.c.earth);
      body.addColorStop(1, this.c.sky);
      g.beginPath(); g.arc(this.cx, this.cy, this.R, 0, TAU); g.fillStyle = body; g.fill();

      // Quầng khí quyển: dải sáng xanh ôm theo cung chân trời.
      g.globalCompositeOperation = 'lighter';
      const atmo = g.createRadialGradient(this.cx, this.cy, this.R * 0.985, this.cx, this.cy, this.R * 1.07);
      atmo.addColorStop(0, 'transparent');
      atmo.addColorStop(0.2, this._alpha(this.c.atmo, 0.55));
      atmo.addColorStop(0.32, this._alpha(this.c.atmo, 0.22));
      atmo.addColorStop(1, 'transparent');
      g.fillStyle = atmo; g.fillRect(0, 0, w, h);
      g.beginPath(); g.arc(this.cx, this.cy, this.R, Math.PI * 1.05, Math.PI * 1.95);
      g.strokeStyle = this._alpha(this.c.rim, 0.55); g.lineWidth = 1.2; g.stroke();

      // Mặt trời mọc: quầng tròn + vệt ngang, "thở" chậm.
      const pulse = still ? 1 : 0.92 + 0.08 * Math.sin(t * 0.6);
      const sr = Math.min(w, h) * 0.42 * pulse;
      const sun = g.createRadialGradient(this.cx, this.hy, 0, this.cx, this.hy, sr);
      sun.addColorStop(0, this._alpha('#ffffff', 0.95));
      sun.addColorStop(0.06, this._alpha(this.c.sun, 0.75));
      sun.addColorStop(0.3, this._alpha(this.c.sun, 0.16));
      sun.addColorStop(1, 'transparent');
      g.fillStyle = sun; g.fillRect(this.cx - sr, this.hy - sr, sr * 2, sr * 2);
      g.save(); g.translate(this.cx, this.hy); g.scale(1, 0.05);
      const streak = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.45);
      streak.addColorStop(0, this._alpha(this.c.sun, 0.7)); streak.addColorStop(1, 'transparent');
      g.fillStyle = streak; g.fillRect(-w * 0.45, -w * 0.45, w * 0.9, w * 0.9);
      g.restore();

      // Đèn thành phố.
      g.fillStyle = this.c.city;
      this.cities.forEach((c) => {
        g.globalAlpha = still ? c.a : c.a * (0.7 + 0.3 * Math.sin(t * c.f + c.p));
        g.fillRect(c.x, c.y, c.s, c.s);
      });
      g.globalAlpha = 1;

      // Đường giá phát sáng.
      this.lines.forEach((ln, k) => {
        const age = (now - ln.born) / 1000;
        if (age < 0 && !still) return;
        const grow = 6, hold = 2.5, fade = 1.5;
        if (!still && age > grow + hold + fade) { this.lines[k] = this._newLine(ln.i, 400 + this.lineRand() * 1500); return; }
        const p = still ? 1 : Math.min(1, age / grow);
        const alpha = still || age < grow + hold ? 1 : 1 - (age - grow - hold) / fade;
        const last = Math.max(1, Math.floor(p * (ln.pts.length - 1)));
        g.globalAlpha = alpha;
        g.strokeStyle = ln.color; g.lineWidth = 1.4; g.lineJoin = 'round';
        g.shadowColor = ln.color; g.shadowBlur = 10;
        g.beginPath();
        for (let j = 0; j <= last; j++) { const q = ln.pts[j]; if (j) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }
        g.stroke();
        const head = ln.pts[last];
        g.fillStyle = '#fff'; g.beginPath(); g.arc(head[0], head[1], 1.6, 0, TAU); g.fill();
        g.shadowBlur = 0;
      });
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }

    // '#rrggbb' + độ trong → rgba() cho gradient canvas.
    _alpha(hex, a) {
      const m = /^#?([0-9a-f]{6})$/i.exec(hex);
      if (!m) return hex;
      const n = parseInt(m[1], 16);
      return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
    }
  }

  VST.Horizon = Horizon;
})();
