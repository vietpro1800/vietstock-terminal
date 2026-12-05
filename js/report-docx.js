// Xuất báo cáo (js/tech-report.js) ra file Word .docx bằng thư viện docx (nạp khi cần, VST.config.powerrank.report.docxUrl).
// Cách làm: đọc báo cáo đang hiển thị trên trang (DOM đã dựng), chuyển từng khối sang đối tượng Word:
//   - chữ: cỡ, đậm, nghiêng, màu, in hoa, căn lề, khoảng cách lấy từ kiểu tính toán (getComputedStyle) của trình duyệt;
//     cỡ chữ quy về cỡ khi in (phông gốc báo cáo khi in = 9pt) để file Word giống bản PDF;
//   - bảng HTML → bảng Word (độ rộng cột theo tỷ lệ trên màn hình, kẻ viền và nền ô như báo cáo);
//   - khối 2 cột (.rp-cols), 3 thẻ kịch bản (.rp-scns), dải tiêu đề, ô mã → bảng không viền làm khung bố cục;
//   - biểu đồ (SVG + nhãn HTML) → ảnh PNG vẽ lại trên canvas (không gọi mạng, không cần thư viện chụp ảnh);
//   - đầu trang "MÃ | BÁO CÁO…" + ngày (từ trang 2) và chân trang "Tên | ĐƠN VỊ" + "Trang N" là header/footer thật của Word;
//   - mỗi .rp-page bắt đầu trang mới.
// Dải tiêu đề dùng nền chuyển màu trong bản in; Word không tô chuyển màu cho ô bảng nên ô trái lấy màu đầu, ô phải màu cuối.
(function () {
  const VST = (window.VST = window.VST || {});

  const PAGE_W = 12240, PAGE_H = 15840;                       // Letter, đơn vị twip (1/20 pt)
  const MARGIN = { top: 936, bottom: 900, left: 792, right: 720, header: 400, footer: 380 };
  const MARGIN_FIRST_TOP = 648;                                // trang 1 không có đầu trang: lề trên 0,45 in như bản in
  const CONTENT_W = PAGE_W - MARGIN.left - MARGIN.right;       // 10728 twip = 7,45 in
  const PRINT_BASE_PX = 12;                                    // phông gốc .rp-paper khi in (9pt)

  function rgbHex(css) {
    const m = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/.exec(css || '');
    if (!m || (m[4] != null && +m[4] === 0)) return null;
    return [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function gradientStops(bgImage) {
    if (!/linear-gradient/.test(bgImage || '')) return null;
    const cols = (bgImage.match(/rgba?\([^)]*\)/g) || []).map(rgbHex).filter(Boolean);
    return cols.length ? cols : null;
  }
  const isHidden = (cs) => cs.display === 'none' || cs.visibility === 'hidden';
  const SKIP = /(^|\s)(rp-runhead|rp-foot)(\s|$)/;

  function makeConverter(D, root, opts) {
    const k = PRINT_BASE_PX / (parseFloat(getComputedStyle(root).fontSize) || 13); // px màn hình → px khi in
    const pt2 = (px) => Math.max(2, Math.round(px * k * 0.75 * 2));                // cỡ chữ Word: nửa point
    const tw = (px) => Math.round(px * k * 15);                                    // khoảng cách: twip
    const images = opts.images;                                                    // Map phần tử → ảnh PNG đã vẽ
    const font = opts.font;

    // ---------- chữ ----------
    function runStyle(cs, extra) {
      const o = {
        font: font, size: pt2(parseFloat(cs.fontSize)), bold: (parseInt(cs.fontWeight, 10) || 400) >= 600,
        italics: cs.fontStyle === 'italic', color: rgbHex(cs.color) || '000000',
      };
      if (cs.textTransform === 'uppercase') o.allCaps = true;
      if (cs.verticalAlign === 'super') o.superScript = true;
      if (cs.verticalAlign === 'sub') o.subScript = true;
      return Object.assign(o, extra || {});
    }
    function inlineRuns(el, out) {
      el.childNodes.forEach(function (n) {
        if (n.nodeType === 3) {
          const t = n.nodeValue.replace(/\s+/g, ' ');
          if (t) out.push({ text: t, style: runStyle(getComputedStyle(n.parentElement)) });
        } else if (n.nodeType === 1) {
          const cs = getComputedStyle(n);
          if (isHidden(cs)) return;
          if (n.tagName === 'BR') out.push({ br: true });
          else if (images.has(n)) out.push({ image: images.get(n) });
          else if (!n.textContent.trim() && /^inline-block/.test(cs.display) && swatch(cs)) out.push(swatch(cs));
          else inlineRuns(n, out);
        }
      });
      return out;
    }
    // Ô ký hiệu chú giải (phần tử rỗng chỉ có đường kẻ trên, vd. .rp-h-leg i) → nét gạch cùng màu: liền "──", đứt "- -".
    function swatch(cs) {
      const w = parseFloat(cs.borderTopWidth) || 0, c = rgbHex(cs.borderTopColor);
      if (!w || !c || cs.borderTopStyle === 'none') return null;
      const st = runStyle(cs, { color: c, bold: true });
      return { text: (cs.borderTopStyle === 'dashed' ? '- - ' : '── '), style: st };
    }
    function toRuns(parts) {
      // bỏ khoảng trắng đầu/cuối đoạn, gộp khoảng trắng kép giữa các mảnh
      const txt = parts.filter((p) => p.text != null);
      if (txt.length) { txt[0].text = txt[0].text.replace(/^\s+/, ''); txt[txt.length - 1].text = txt[txt.length - 1].text.replace(/\s+$/, ''); }
      for (let i = 1; i < txt.length; i++) if (/\s$/.test(txt[i - 1].text) && /^\s/.test(txt[i].text)) txt[i].text = txt[i].text.slice(1);
      return parts.filter((p) => p.br || p.image || p.text).map(function (p) {
        if (p.br) return new D.TextRun({ text: '', break: 1 });
        if (p.image) return imageRun(p.image);
        return new D.TextRun(Object.assign({ text: p.text }, p.style));
      });
    }
    function imageRun(img, maxTw) {
      let w = img.wTw, h = img.hTw;
      if (maxTw && w > maxTw) { h = h * maxTw / w; w = maxTw; }
      return new D.ImageRun({ type: 'png', data: img.data, transformation: { width: Math.round(w / 15), height: Math.round(h / 15) } });
    }
    function alignOf(cs) {
      const centered = (cs.display === 'grid' || cs.display === 'flex') &&
        (cs.justifyItems === 'center' || cs.justifyContent === 'center' || cs.placeItems === 'center' || cs.alignItems === 'center' && cs.flexDirection === 'column');
      if (centered || cs.textAlign === 'center') return D.AlignmentType.CENTER;
      if (cs.textAlign === 'right' || cs.textAlign === 'end') return D.AlignmentType.RIGHT;
      if (cs.textAlign === 'justify') return D.AlignmentType.JUSTIFIED;
      return D.AlignmentType.LEFT;
    }
    function border(cs, side) {
      const w = parseFloat(cs['border' + side + 'Width']) || 0, c = rgbHex(cs['border' + side + 'Color']);
      if (!w || !c || cs['border' + side + 'Style'] === 'none') return null;
      return { style: cs['border' + side + 'Style'] === 'dashed' ? D.BorderStyle.DASHED : D.BorderStyle.SINGLE, size: Math.max(2, Math.round(w * k * 0.75 * 8)), color: c, space: 1 };
    }
    function paragraph(el, extra, prefix) {
      const cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize) || 13, lh = parseFloat(cs.lineHeight);
      const o = {
        children: (prefix || []).concat(toRuns(inlineRuns(el, []))), alignment: alignOf(cs),
        spacing: { before: tw(parseFloat(cs.marginTop) || 0), after: tw(parseFloat(cs.marginBottom) || 0) + tw(parseFloat(cs.paddingBottom) || 0) },
      };
      // Giãn dòng đúng chiều cao dòng của trình duyệt (cố định), trừ đoạn có ảnh.
      if (lh > 0 && !el.querySelector('img, svg')) o.spacing.line = Math.round(lh * k * 15), o.spacing.lineRule = D.LineRuleType.EXACT;
      else if (lh > 0) o.spacing.line = Math.round(lh / fs * 240), o.spacing.lineRule = D.LineRuleType.AUTO;
      const bb = border(cs, 'Bottom'), bt = border(cs, 'Top');
      if (bb || bt) o.border = Object.assign({}, bb ? { bottom: bb } : {}, bt ? { top: bt } : {});
      const bg = rgbHex(cs.backgroundColor);
      if (bg) o.shading = { type: D.ShadingType.CLEAR, fill: bg, color: 'auto' };
      const pl = parseFloat(cs.paddingLeft) || 0;
      if (pl > 0 && !bg) o.indent = { left: tw(pl) };
      if (!o.children.length) o.children = [new D.TextRun({ text: '', size: 2 })];
      return new D.Paragraph(Object.assign(o, extra || {}));
    }
    function bulletItem(li) {
      const before = getComputedStyle(li, '::before');
      const mark = (before.content || '').replace(/^["']|["']$/g, '');
      const ind = tw(parseFloat(getComputedStyle(li).paddingLeft) || 20);
      const pre = mark && mark !== 'none' && mark !== 'normal' ? [new D.TextRun(Object.assign({ children: [mark, new D.Tab()] }, runStyle(before)))] : [];
      return paragraph(li, { indent: { left: ind, hanging: ind } }, pre);
    }

    // ---------- khối ----------
    const isBlockDisplay = (d) => !/^inline/.test(d) && d !== 'contents' && d !== 'none';
    function isLeaf(el) {
      for (const c of el.children) {
        const cs = getComputedStyle(c);
        if (isHidden(cs)) continue;
        if (images.has(c) && c.tagName !== 'IMG') return false;
        if (isBlockDisplay(cs.display) || c.tagName === 'TABLE' || c.tagName === 'UL') return false;
      }
      return true;
    }
    // T = số twip ứng với 1px trong vùng đang chuyển (vùng hẹp trên điện thoại vẫn ra đúng độ rộng cột khi in).
    function blocks(el, T) {
      const out = [];
      let inline = [];
      const flush = function () {
        if (!inline.length) return;
        const parts = [];
        inline.forEach(function (n) { if (n.nodeType === 3) parts.push({ text: n.nodeValue.replace(/\s+/g, ' '), style: runStyle(getComputedStyle(el)) }); else inlineRuns({ childNodes: [n] }, parts); });
        const runs = toRuns(parts);
        if (runs.length) out.push(new D.Paragraph({ children: runs, alignment: alignOf(getComputedStyle(el)) }));
        inline = [];
      };
      el.childNodes.forEach(function (n) {
        if (n.nodeType === 3) { if (n.nodeValue.trim()) inline.push(n); return; }
        if (n.nodeType !== 1) return;
        const cs = getComputedStyle(n);
        if (isHidden(cs) || SKIP.test(n.className && n.className.baseVal == null ? n.className : '')) return;
        if (!isBlockDisplay(cs.display) && !images.has(n) && n.tagName !== 'TABLE') { inline.push(n); return; }
        flush();
        block(n, cs, T).forEach((b) => out.push(b));
      });
      flush();
      return out;
    }
    function block(el, cs, T) {
      if (images.has(el)) {
        return [new D.Paragraph({ children: [imageRun(images.get(el), T * el.getBoundingClientRect().width)], alignment: D.AlignmentType.CENTER,
          spacing: { before: tw(parseFloat(cs.marginTop) || 0), after: tw(parseFloat(cs.marginBottom) || 0) + 40 } })];
      }
      const tag = el.tagName, cls = el.classList;
      if (tag === 'TABLE') return [table(el, T), spacer(cs)];
      if (tag === 'UL' || tag === 'OL') return Array.from(el.children).filter((li) => !isHidden(getComputedStyle(li))).map(bulletItem);
      if (tag === 'HR') return [new D.Paragraph({ children: [], border: { bottom: border(cs, 'Top') || border(cs, 'Bottom') || { style: D.BorderStyle.SINGLE, size: 4, color: 'D9D9D9', space: 1 } }, spacing: { before: tw(parseFloat(cs.marginTop) || 6), after: tw(parseFloat(cs.marginBottom) || 6) } })];
      // Bố cục nhiều cột: tỷ lệ cột theo bản in (màn hẹp hiển thị 1 cột nhưng file Word giữ 2–3 cột như PDF).
      if (cls.contains('rp-cols')) return [layout(el, Array.from(el.children), T, cls.contains('rp-cols-eq') ? null : [1.2, 1], 400), spacer(cs)];
      if (cls.contains('rp-scns')) return [layout(el, Array.from(el.children), T, null, 160), spacer(cs)];
      if (isRow(el, cs)) return [layout(el, visibleChildren(el), T, 'rect', 0), spacer(cs)];
      if (isLeaf(el)) return [paragraph(el)];
      return blocks(el, T);
    }
    // Khối xếp ngang (flex hàng, hoặc grid chỉ một hàng) có từ 2 phần tử con → khung bảng 1 hàng.
    function isRow(el, cs) {
      const kids = visibleChildren(el);
      if (kids.length < 2) return false;
      if (cs.display === 'flex' || cs.display === 'inline-flex') return !/column/.test(cs.flexDirection);
      if (cs.display === 'grid') { const r = rowsOf(el); return r.length === 1 && r[0].length > 1; }
      return false;
    }
    const visibleChildren = (el) => Array.from(el.children).filter((c) => !isHidden(getComputedStyle(c)));
    function rowsOf(el) {
      const rows = [];
      visibleChildren(el).forEach(function (c) {
        const top = Math.round(c.getBoundingClientRect().top);
        const r = rows.find((x) => Math.abs(x.top - top) < 3);
        if (r) r.items.push(c); else rows.push({ top: top, items: [c] });
      });
      return rows.map((r) => r.items);
    }
    function spacer(cs) {
      const after = tw(parseFloat(cs.marginBottom) || 0);
      return new D.Paragraph({ children: [new D.TextRun({ text: '', size: 2 })], spacing: { before: 0, after: after, line: 120, lineRule: D.LineRuleType.EXACT } });
    }
    const NONE = { style: D.BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };

    // Khung bố cục: 1 hàng, mỗi phần tử con 1 ô. ratios: mảng tỷ lệ, null = đều nhau, 'rect' = theo độ rộng trên màn hình.
    function layout(el, kids, T, ratios, gapTw) {
      const rect = el.getBoundingClientRect(), totalTw = Math.min(CONTENT_W, Math.round(rect.width * T));
      const cs = getComputedStyle(el), grad = gradientStops(cs.backgroundImage), bg = rgbHex(cs.backgroundColor);
      let ws;
      if (ratios === 'rect') { const sum = kids.reduce((s, c) => s + c.getBoundingClientRect().width, 0) || 1; ws = kids.map((c) => c.getBoundingClientRect().width / sum); }
      else { const r = ratios || kids.map(() => 1); const sum = r.reduce((a, b) => a + b, 0); ws = r.map((x) => x / sum); }
      const avail = totalTw - gapTw * (kids.length - 1);
      const cells = kids.map(function (c, i) {
        const ccs = getComputedStyle(c), wTw = Math.round(avail * ws[i]) + (i < kids.length - 1 ? gapTw : 0);
        const inner = Math.round(avail * ws[i]);
        const fill = rgbHex(ccs.backgroundColor) || (grad ? (i === 0 ? grad[0] : grad[grad.length - 1]) : bg);
        const pad = (s) => tw(parseFloat(ccs['padding' + s]) || 0);
        const bTop = border(ccs, 'Top'), bLeft = border(ccs, 'Left');
        const childT = inner / Math.max(1, c.getBoundingClientRect().width - (parseFloat(ccs.paddingLeft) || 0) - (parseFloat(ccs.paddingRight) || 0));
        let content = images.has(c) ? block(c, ccs, childT) : isRow(c, ccs) ? [layout(c, visibleChildren(c), childT, 'rect', 0)]
          : isLeaf(c) ? [paragraph(c, { spacing: { before: 0, after: 0 }, indent: undefined })] : blocks(c, childT);
        if (!content.length) content = [new D.Paragraph({ children: [] })];
        return new D.TableCell({
          width: { size: wTw, type: D.WidthType.DXA }, children: content, verticalAlign: ratios === 'rect' ? D.VerticalAlign.CENTER : D.VerticalAlign.TOP,
          // khung có nền (dải tiêu đề): cộng thêm phần đệm của khung vào ô
          margins: { top: pad('Top') + (fill && !rgbHex(ccs.backgroundColor) ? tw(parseFloat(cs.paddingTop) || 0) : 0),
            bottom: pad('Bottom') + (fill && !rgbHex(ccs.backgroundColor) ? tw(parseFloat(cs.paddingBottom) || 0) : 0),
            left: pad('Left') + (fill && i === 0 ? tw(parseFloat(cs.paddingLeft) || 0) : 0),
            right: pad('Right') + (i < kids.length - 1 ? gapTw : fill ? tw(parseFloat(cs.paddingRight) || 0) : 0) },
          shading: fill ? { type: D.ShadingType.CLEAR, fill: fill, color: 'auto' } : undefined,
          borders: { top: bTop || NONE, bottom: NONE, left: bLeft || NONE, right: NONE },
        });
      });
      return new D.Table({ rows: [new D.TableRow({ children: cells })], width: { size: totalTw, type: D.WidthType.DXA },
        columnWidths: cells.map((c, i) => Math.round(avail * ws[i]) + (i < kids.length - 1 ? gapTw : 0)), borders: NO_BORDERS, layout: D.TableLayoutType.FIXED });
    }

    // Bảng số liệu: độ rộng cột theo màn hình, viền/nền/căn lề từng ô theo kiểu tính toán.
    function table(el, T) {
      const rows = Array.from(el.rows).filter((r) => !isHidden(getComputedStyle(r)));
      if (!rows.length) return new D.Paragraph({ children: [] });
      const totalTw = Math.min(CONTENT_W, Math.round(el.getBoundingClientRect().width * T));
      const ref = rows.reduce((a, r) => (r.cells.length > a.cells.length ? r : a), rows[0]);
      const sum = Array.from(ref.cells).reduce((s, c) => s + c.getBoundingClientRect().width, 0) || 1;
      const colW = Array.from(ref.cells).map((c) => Math.round(totalTw * c.getBoundingClientRect().width / sum));
      const trs = rows.map(function (r) {
        const rcs = getComputedStyle(r);
        let col = 0;
        const cells = Array.from(r.cells).map(function (c) {
          const ccs = getComputedStyle(c), span = c.colSpan || 1;
          const w = colW.slice(col, col + span).reduce((a, b) => a + b, 0);
          col += span;
          const fill = rgbHex(ccs.backgroundColor) || rgbHex(rcs.backgroundColor);
          const pad = (s) => tw(parseFloat(ccs['padding' + s]) || 0);
          const content = isLeaf(c) ? [paragraph(c, { spacing: { before: 0, after: 0 }, border: undefined, shading: undefined, indent: undefined })]
            : blocks(c, w / Math.max(1, c.getBoundingClientRect().width));
          return new D.TableCell({
            width: { size: w, type: D.WidthType.DXA }, columnSpan: span > 1 ? span : undefined, children: content.length ? content : [new D.Paragraph({ children: [] })],
            verticalAlign: D.VerticalAlign.CENTER, margins: { top: pad('Top'), bottom: pad('Bottom'), left: pad('Left'), right: pad('Right') },
            shading: fill ? { type: D.ShadingType.CLEAR, fill: fill, color: 'auto' } : undefined,
            borders: { top: border(ccs, 'Top') || border(rcs, 'Top') || NONE, bottom: border(ccs, 'Bottom') || border(rcs, 'Bottom') || NONE,
              left: border(ccs, 'Left') || NONE, right: border(ccs, 'Right') || NONE },
          });
        });
        return new D.TableRow({ children: cells, cantSplit: true, tableHeader: r.parentElement && r.parentElement.tagName === 'THEAD' });
      });
      return new D.Table({ rows: trs, width: { size: totalTw, type: D.WidthType.DXA }, columnWidths: colW, borders: NO_BORDERS, layout: D.TableLayoutType.FIXED });
    }

    return { blocks: blocks, runStyle: runStyle, rgbHex: rgbHex };
  }

  // ---------- ảnh: vẽ lại SVG + chữ HTML lên canvas ----------
  const SVG_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
    'opacity', 'font-size', 'font-family', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'vector-effect', 'display', 'visibility'];
  function svgImage(svg, w, h) {
    const clone = svg.cloneNode(true);
    const src = [svg].concat(Array.from(svg.querySelectorAll('*'))), dst = [clone].concat(Array.from(clone.querySelectorAll('*')));
    src.forEach(function (s, i) {
      const cs = getComputedStyle(s);
      dst[i].setAttribute('style', SVG_PROPS.map((p) => p + ':' + cs.getPropertyValue(p)).join(';'));
    });
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', w);
    clone.setAttribute('height', h);
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Không vẽ được biểu đồ sang ảnh.'));
      img.src = url;
    });
  }
  async function rasterize(el, T) {
    const R = el.getBoundingClientRect();
    const scale = Math.max(2, Math.min(4, 1600 / Math.max(1, R.width)));
    const cv = document.createElement('canvas');
    cv.width = Math.round(R.width * scale); cv.height = Math.round(R.height * scale);
    const ctx = cv.getContext('2d');
    ctx.scale(scale, scale);
    if (el.tagName === 'IMG') {
      ctx.drawImage(el, 0, 0, R.width, R.height);
    } else {
      const bg0 = rgbHex(getComputedStyle(el).backgroundColor);
      ctx.fillStyle = '#' + (bg0 || 'FFFFFF');
      ctx.fillRect(0, 0, R.width, R.height);
      const walk = async function (node) {
        if (node.nodeType === 3) {
          const t = node.nodeValue.replace(/\s+/g, ' ');
          if (!t.trim()) return;
          const range = document.createRange();
          range.selectNodeContents(node);
          const rr = range.getClientRects()[0];
          if (!rr) return;
          const cs = getComputedStyle(node.parentElement);
          ctx.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
          ctx.fillStyle = cs.color;
          ctx.textBaseline = 'middle';
          ctx.fillText(t.trim(), rr.left - R.left + (/^\s/.test(t) ? ctx.measureText(' ').width : 0), rr.top - R.top + rr.height / 2);
          return;
        }
        if (node.nodeType !== 1) return;
        const cs = getComputedStyle(node);
        if (isHidden(cs)) return;
        const r = node.getBoundingClientRect();
        if (node !== el) {
          const bg = rgbHex(cs.backgroundColor);
          if (bg) { ctx.fillStyle = cs.backgroundColor; ctx.fillRect(r.left - R.left, r.top - R.top, r.width, r.height); }
        }
        if (node.tagName.toLowerCase() === 'svg') {
          const img = await svgImage(node, r.width, r.height);
          ctx.drawImage(img, r.left - R.left, r.top - R.top, r.width, r.height);
          return;
        }
        if (node.tagName === 'IMG' && node.complete) { ctx.drawImage(node, r.left - R.left, r.top - R.top, r.width, r.height); return; }
        for (const c of node.childNodes) await walk(c);
      };
      await walk(el);
    }
    const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
    const data = new Uint8Array(await blob.arrayBuffer());
    return { data: data, wTw: Math.round(R.width * T), hTw: Math.round(R.height * T) };
  }

  // Đầu trang / chân trang lấy chữ từ .rp-runhead / .rp-foot của báo cáo.
  function headerFooter(D, root, font) {
    const rh = root.querySelector('.rp-runhead'), ft = root.querySelector('.rp-foot');
    const navy = '1D4289', green = '00B74F';
    const tab = [{ type: D.TabStopType.RIGHT, position: CONTENT_W }];
    const left = rh ? (rh.querySelector('span') || rh).getAttribute('aria-label') || '' : '';
    const date = rh && rh.querySelector('em') ? rh.querySelector('em').textContent.trim() : '';
    const header = new D.Header({ children: [new D.Paragraph({ tabStops: tab, border: { bottom: { style: D.BorderStyle.SINGLE, size: 8, color: green, space: 2 } },
      children: [new D.TextRun({ text: left, bold: true, color: navy, size: 28, font: font }), new D.TextRun({ children: [new D.Tab(), date], bold: true, color: navy, size: 22, font: font })] })] });
    const fl = ft ? ((ft.querySelector('span') || ft).getAttribute('aria-label') || '') : '';
    const parts = fl.split('|');
    const footer = new D.Footer({ children: [new D.Paragraph({ tabStops: tab, border: { top: { style: D.BorderStyle.SINGLE, size: 4, color: green, space: 2 } },
      children: [new D.TextRun({ text: (parts[0] || '').trim() + ' ', bold: true, color: navy, size: 18, font: font }),
        new D.TextRun({ text: parts.length > 1 ? '| ' + parts.slice(1).join('|').trim() : '', color: green, size: 18, font: font }),
        new D.TextRun({ children: [new D.Tab(), 'Trang ', D.PageNumber.CURRENT], bold: true, color: navy, size: 18, font: font })] })] });
    const blank = new D.Header({ children: [new D.Paragraph({ children: [] })] });
    return { header: header, footer: footer, blank: blank };
  }

  // Dựng bản sao báo cáo ngoài màn hình với đúng kiểu khi in: chép các luật CSS trong @media print có ".rp-"
  // (cỡ chữ pt, lưới 2–3 cột, khổ Letter) sang một <style> tạm chỉ áp cho khung chứa bản sao.
  // Nhờ vậy cỡ chữ, độ rộng cột, chiều cao đồ thị trong file Word khớp bản PDF, kể cả khi đang xem trên điện thoại.
  function printClone(article) {
    const HOST = 'rp-docx-host', rules = [];
    const scope = (sel) => sel.split(',').map((x) => '.' + HOST + ' ' + x.trim().replace(/^html(\.[\w-]+)*\s*/, '')).join(', ');
    const collect = function (list, inPrint) {
      Array.from(list || []).forEach(function (r) {
        if (r.media) { collect(r.cssRules, inPrint || Array.from(r.media).indexOf('print') >= 0); return; }
        if (inPrint && r.selectorText && /\.rp-/.test(r.selectorText) && r.style) rules.push(scope(r.selectorText) + ' { ' + r.style.cssText + ' }');
      });
    };
    Array.from(document.styleSheets).forEach(function (sh) { try { collect(sh.cssRules, false); } catch (e) { /* stylesheet khác nguồn (phông chữ) */ } });
    const style = document.createElement('style');
    style.textContent = '.' + HOST + ' { position: fixed; left: -20000px; top: 0; width: 8.5in; pointer-events: none; }\n' + rules.join('\n');
    const host = document.createElement('div');
    host.className = HOST;
    host.setAttribute('aria-hidden', 'true');
    host.appendChild(article.cloneNode(true));
    document.head.appendChild(style);
    document.body.appendChild(host);
    return { el: host.firstChild, remove: function () { host.remove(); style.remove(); } };
  }

  // build(article, { lib, font }) → Promise<Blob .docx>. article = phần tử .rp-paper đang hiển thị.
  async function build(article, opts) {
    const pc = printClone(article);
    try { return await buildFrom(pc.el, opts); } finally { pc.remove(); }
  }
  async function buildFrom(article, opts) {
    const o = opts || {};
    const D = o.lib || window.docx;
    if (!D || !D.Document) throw new Error('Thư viện tạo file Word chưa sẵn sàng.');
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const pages = Array.from(article.querySelectorAll('.rp-page'));
    if (!pages.length) throw new Error('Chưa có báo cáo để xuất.');
    // twip / px theo độ rộng vùng nội dung trang trên màn hình.
    const pcs = getComputedStyle(pages[0]);
    const contentPx = pages[0].getBoundingClientRect().width - (parseFloat(pcs.paddingLeft) || 0) - (parseFloat(pcs.paddingRight) || 0);
    const T = CONTENT_W / Math.max(1, contentPx);
    // Vẽ trước các biểu đồ / ảnh (bất đồng bộ), phần chuyển đổi chữ/bảng chạy đồng bộ sau đó.
    const images = new Map();
    const targets = Array.from(article.querySelectorAll('.rp-chart, svg, img')).filter(function (n) {
      if (n.closest('.rp-runhead, .rp-foot')) return false;
      if (n.tagName.toLowerCase() === 'svg' && n.closest('.rp-chart')) return false;
      return !isHidden(getComputedStyle(n)) && n.getBoundingClientRect().width > 0;
    });
    for (const n of targets) {
      const img = await rasterize(n, T);
      // Đồ thị trang 1 giãn cao cho bằng cột phải khi in; Word dàn bảng thưa hơn trình duyệt nên thu 15% cho khỏi tràn trang.
      if (n.closest('.rp-fill')) img.hTw = Math.round(img.hTw * 0.85);
      images.set(n, img);
    }
    const font = o.font || 'Arial';
    const cv = makeConverter(D, article, { images: images, font: font });
    // Trang 1 (không có đầu trang) là một section riêng với lề trên hẹp; các trang sau một section có đầu trang.
    const first = cv.blocks(pages[0], T), rest = [];
    pages.slice(1).forEach(function (pg, i) {
      if (i > 0) rest.push(new D.Paragraph({ pageBreakBefore: true, children: [new D.TextRun({ text: '', size: 2 })], spacing: { before: 0, after: 0, line: 120, lineRule: D.LineRuleType.EXACT } }));
      cv.blocks(pg, T).forEach((b) => rest.push(b));
    });
    const hf = headerFooter(D, article, font);
    const page = (m) => ({ page: { size: { width: PAGE_W, height: PAGE_H }, margin: m, pageNumbers: undefined } });
    const sections = [{ properties: page(Object.assign({}, MARGIN, { top: MARGIN_FIRST_TOP })), headers: { default: hf.blank }, footers: { default: hf.footer }, children: first }];
    if (rest.length) sections.push({ properties: page(MARGIN), headers: { default: hf.header }, footers: { default: hf.footer }, children: rest });
    const doc = new D.Document({
      creator: o.creator || '', title: o.title || '',
      styles: { default: { document: { run: { font: font, size: 18 }, paragraph: { spacing: { before: 0, after: 0 } } } } },
      sections: sections,
    });
    return D.Packer.toBlob(doc);
  }

  VST.reportDocx = { build: build, printClone: printClone, _: { rgbHex: rgbHex, gradientStops: gradientStops } };
})();
