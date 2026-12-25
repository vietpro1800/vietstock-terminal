// Thẻ "Bản tin thị trường" (Tổng quan thị trường): bản tin tự sinh từ số liệu (js/bulletin.js), 3 kiểu trình bày (Đầy đủ / Đoạn văn / Gạch đầu dòng),
// nút Sao chép (chữ thuần, dán thẳng vào Word, Zalo…) và Tải ảnh (js/bulletin-image.js, PNG 1080px). Kiểu đã chọn lưu `vst.overview.bul.v1` = { mode, period }.
// period: 'day' (phiên) | 'week' (tuần gần nhất) | 'prev' (tuần trước) — bản tin tuần: js/bulletin-week.js, số liệu lấy từ o.collectWeek(offset).
//   'morning' (trước phiên): js/bulletin-morning.js, o.collectMorning() → dữ liệu | null (đang tải, tải xong thì gọi update()) | { error }.
// new VST.BulletinCard({ body, note, collect: () => dữ liệu cho VST.bulletin.build | null, notify(chữ) }); .update() gọi mỗi khi số liệu đổi.
window.VST = window.VST || {};

(function () {
  const PREF_KEY = 'vst.overview.bul.v1';
  const MODES = [['full', 'Đầy đủ'], ['para', 'Đoạn văn'], ['list', 'Gạch đầu dòng']];
  const PERIODS = [['morning', 'Trước phiên'], ['day', 'Phiên'], ['week', 'Tuần này'], ['prev', 'Tuần trước']];
  const MIN_MS = 5000;
  const esc = (s) => (VST.escapeHtml ? VST.escapeHtml(s) : String(s));

  class BulletinCard {
    constructor(o) {
      this.o = o;
      let p = {};
      try { p = JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { /* bỏ qua */ }
      this.mode = MODES.some((m) => m[0] === p.mode) ? p.mode : 'full';
      this.periods = PERIODS.filter((m) => m[0] === 'day' || (m[0] === 'morning' ? o.collectMorning : o.collectWeek && VST.bulletinWeek));
      this.period = this.periods.some((m) => m[0] === p.period) ? p.period : 'day';
      this.b = null;
      this.key = '';
      this.at = 0;
      this.timer = null;
      this.own = ''; // tiêu đề riêng cho ảnh (giữ nguyên chữ người dùng gõ), chỉ trong lần mở trang này
      o.body.addEventListener('input', (e) => { if (e.target.classList && e.target.classList.contains('bul-own')) this.own = e.target.value; });
      o.body.addEventListener('click', (e) => {
        const m = e.target.closest('button[data-m], button[data-p]');
        if (m) {
          if (m.dataset.m) this.mode = m.dataset.m; else this.period = m.dataset.p;
          try { localStorage.setItem(PREF_KEY, JSON.stringify({ mode: this.mode, period: this.period })); } catch (err) { /* bỏ qua */ }
          this.key = '';
          if (m.dataset.p) this.refresh(true); else this.render();
          const again = this.o.body.querySelector('button[data-' + (m.dataset.m ? 'm' : 'p') + '="' + (m.dataset.m || m.dataset.p) + '"]');
          if (again) again.focus();
          return;
        }
        const a = e.target.closest('button[data-act]');
        if (!a || !this.b) return;
        if (a.dataset.act === 'copy') this.copy(a);
        if (a.dataset.act === 'image') this.image(a);
      });
    }

    // Gộp lần vẽ lại, không vẽ khi người dùng đang bôi đen chữ trong thẻ.
    update() {
      if (this.timer) return;
      const wait = Math.max(0, MIN_MS - (Date.now() - this.at));
      this.timer = setTimeout(() => { this.timer = null; this.refresh(); }, this.at ? wait : 0);
    }

    refresh(now) {
      const sel = typeof getSelection === 'function' ? getSelection() : null;
      if (!now && sel && !sel.isCollapsed && sel.anchorNode && this.o.body.contains(sel.anchorNode)) { this.update(); return; }
      if (!now && document.activeElement && document.activeElement.classList.contains('bul-own')) { this.update(); return; } // đang gõ tiêu đề riêng
      this.at = Date.now();
      const day = this.period === 'day', morning = this.period === 'morning';
      const d = day ? this.o.collect() : morning ? this.o.collectMorning() : this.o.collectWeek(this.period === 'prev' ? 1 : 0);
      const b = d && !d.error ? (day ? VST.bulletin : morning ? VST.bulletinMorning : VST.bulletinWeek).build(d) : null;
      if (!b) {
        if (!day) { this.d = this.b = null; this.key = ''; this.o.body.innerHTML = this.ctrl(false) + (morning && d ? '<p class="state-msg is-error">' + esc(d.error || 'Chưa lấy được số liệu quốc tế. Thử lại sau ít phút.') + '</p>' : '<p class="state-msg is-loading">' + (morning ? 'Đang tải số liệu quốc tế đêm qua…' : 'Đang gom số liệu cả tuần…') + '</p>'); }
        return;
      }
      this.d = d;
      this.b = b;
      this.render();
    }

    render() {
      const b = this.b;
      if (!b) return;
      const key = this.mode + JSON.stringify(b);
      if (key === this.key) return;
      this.key = key;
      if (this.o.note) this.o.note.textContent = (b.morning ? 'Cho phiên ' : b.week ? (b.done ? 'Cả tuần, đến ' : 'Tạm tính đến ') : b.live ? 'Tạm tính trong phiên ' : 'Phiên ') + b.date.slice(8, 10) + '/' + b.date.slice(5, 7);
      let html;
      if (this.mode === 'full') {
        html = '<p class="bul-lead">' + esc(b.headline) + '.</p><div class="bul-blocks">' + b.blocks.map((x) =>
          '<section><h3>' + esc(x.head) + '</h3><p>' + esc(x.text) + '</p></section>').join('') + '</div>';
      } else {
        const lines = VST.bulletin.toText(b, this.mode).split('\n').slice(1);
        const items = lines.filter((l) => l.startsWith('- '));
        html = items.length ? '<p class="bul-lead">' + esc(lines[0]) + '</p><ul class="bul-list">' + items.map((l) => {
          const i = l.indexOf(': ');
          return '<li><b>' + esc(l.slice(2, i)) + ':</b> ' + esc(l.slice(i + 2)) + '</li>';
        }).join('') + '</ul>' : lines.filter(Boolean).map((l) => '<p class="bul-p">' + esc(l) + '</p>').join('');
      }
      this.o.body.innerHTML = this.ctrl(true) +
        '<h3 class="bul-title">' + esc(b.title) + '</h3>' + html +
        '<p class="ov-foot dim">Tự sinh từ số liệu trên trang theo quy tắc cố định, mục nào thiếu số liệu thì bỏ qua.' + (b.live ? (b.morning ? ' Phiên Mỹ đang diễn ra nên số còn thay đổi.' : ' Phiên đang diễn ra nên số còn thay đổi.') : '') + (b.week ? ' Tỷ trọng chỉ để tham khảo.' : '') + '</p>';
    }

    ctrl(ready) {
      const seg = (list, k, cur, label) => '<div class="ov-seg" role="group" aria-label="' + label + '">' + list.map((m) =>
        '<button type="button" data-' + k + '="' + m[0] + '" class="' + (m[0] === cur ? 'active' : '') + '" aria-pressed="' + (m[0] === cur) + '">' + m[1] + '</button>').join('') + '</div>';
      return '<div class="bul-ctrl"><div class="bul-segs">' + (this.periods.length > 1 ? seg(this.periods, 'p', this.period, 'Khoảng thời gian') : '') + seg(MODES, 'm', this.mode, 'Kiểu trình bày') + '</div>' +
        (ready ? '<span class="bul-acts"><button type="button" class="btn btn-sm" data-act="copy">Sao chép</button>' +
        (VST.bulletinImage && this.period !== 'morning' ? '<input class="input bul-own" maxlength="160" placeholder="Tiêu đề riêng cho ảnh (để trống: câu tự viết)" aria-label="Tiêu đề riêng cho ảnh, giữ nguyên chữ bạn gõ" value="' + esc(this.own) + '">' +
          '<button type="button" class="btn btn-sm" data-act="image">Tải ảnh</button>' : '') + '</span>' : '') + '</div>';
    }

    async copy(btn) {
      const text = VST.bulletin.toText(this.b, this.mode);
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
        // Trình duyệt chặn clipboard (iframe, http): dùng ô chữ tạm.
        const t = document.createElement('textarea');
        t.value = text;
        t.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(t);
        t.select();
        try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
        t.remove();
      }
      flash(btn, ok ? 'Đã sao chép' : 'Không sao chép được');
    }

    async image(btn) {
      btn.disabled = true;
      try {
        const own = this.own.trim();
        const blob = await VST.bulletinImage.render(this.d, own ? Object.assign({}, this.b, { own: own }) : this.b);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'ban-tin-' + (this.b.week ? 'tuan-' : '') + this.b.date + '.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        flash(btn, 'Đã tạo ảnh');
      } catch (e) {
        flash(btn, 'Không tạo được ảnh');
      } finally { btn.disabled = false; }
    }
  }

  function flash(btn, text) {
    const old = btn.dataset.label || btn.textContent;
    btn.dataset.label = old;
    btn.textContent = text;
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { btn.textContent = old; }, 1800);
  }

  VST.BulletinCard = BulletinCard;
})();
