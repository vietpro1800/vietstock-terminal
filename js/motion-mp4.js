// Đóng gói MP4 (H.264 + AAC) cho nút Xuất file của bản tin động. Thuần, không mạng, không DOM: nhận các khung đã mã hóa, trả các mảnh nối lại thành một tệp .mp4 (phần mục lục đứng trước để mở được ngay khi tải lên mạng).
//   VST.motionMp4.mux({ video: { w, h, fps, avcC, color, chunks: [{ data: Uint8Array, ts (micro giây, giờ hiện), key }] }, audio: null | { rate, channels, asc, chunks: [{ data }] } }) → [Uint8Array, …]
//   chunks của hình theo thứ tự bộ mã hóa trả ra (thứ tự giải mã); data dạng AVCC (độ dài 4 byte trước mỗi khối). Bộ mã hóa trả dạng Annex B thì đổi trước bằng fromAnnexB(). Mỗi khung AAC = 1024 mẫu.
(function (root) {
  const VST = root.VST = root.VST || {};
  const VT = 90000, cat = function (l) { const n = l.reduce((a, b) => a + b.length, 0), o = new Uint8Array(n); let k = 0; l.forEach((b) => { o.set(b, k); k += b.length; }); return o; };
  const u8 = (...v) => Uint8Array.from(v), u16 = (v) => u8(v >> 8 & 255, v & 255), u32 = (v) => u8(v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255), str = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0)), zero = (n) => new Uint8Array(n);
  const box = (t, ...b) => { const d = cat(b); return cat([u32(d.length + 8), str(t), d]); }, full = (t, v, f, ...b) => box(t, u32((v << 24 | f) >>> 0), ...b);
  const list = (n, fn) => { const o = new Uint8Array(n * 4), d = new DataView(o.buffer); for (let i = 0; i < n; i++) d.setUint32(i * 4, fn(i) >>> 0); return o; };
  const MATRIX = cat([u32(0x10000), zero(12), u32(0x10000), zero(12), u32(0x40000000)]);

  // Annex B (mã mở đầu 00 00 01) → các khối NAL.
  function nals(d) {
    const l = []; let s = -1;
    for (let i = 0; i + 2 < d.length; i++) if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 1) { if (s >= 0) l.push([s, d[i - 1] === 0 ? i - 1 : i]); s = i + 3; i += 2; }
    if (s >= 0) l.push([s, d.length]);
    return l.map((r) => { let e = r[1]; while (e > r[0] && d[e - 1] === 0) e--; return d.subarray(r[0], e); }).filter((n) => n.length);
  }
  const isAnnexB = (d) => d[0] === 0 && d[1] === 0 && (d[2] === 1 || (d[2] === 0 && d[3] === 1));
  // Đổi mọi khung sang AVCC, dựng avcC từ SPS, PPS trong luồng.
  function fromAnnexB(chunks) {
    let sps = null, pps = null;
    const out = chunks.map(function (c) { const keep = []; nals(c.data).forEach(function (n) { const t = n[0] & 31; if (t === 7) sps = sps || n; else if (t === 8) pps = pps || n; else if (t !== 9) keep.push(u32(n.length), n); }); return { data: cat(keep), ts: c.ts, key: c.key }; });
    if (!sps || !pps) return null;
    const hi = [100, 110, 122, 144].includes(sps[1]) ? u8(0xfd, 0xf8, 0xf8, 0) : zero(0); // High: 4:2:0, 8 bit
    return { chunks: out, avcC: cat([u8(1, sps[1], sps[2], sps[3], 0xff, 0xe1), u16(sps.length), sps, u8(1), u16(pps.length), pps, hi]) };
  }
  // Mô tả AAC-LC khi bộ mã hóa không cho sẵn.
  const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000];
  const ascOf = (rate, ch) => u16(2 << 11 | RATES.indexOf(rate) << 7 | ch << 3);

  const COLOR = { primaries: { bt709: 1, bt470bg: 5, smpte170m: 6 }, transfer: { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, matrix: { bt709: 1, bt470bg: 5, smpte170m: 6 } };
  function colr(c) {
    if (!c) return zero(0);
    const p = COLOR.primaries[c.primaries], t = COLOR.transfer[c.transfer], m = COLOR.matrix[c.matrix];
    return p && t && m ? box('colr', str('nclx'), u16(p), u16(t), u16(m), u8(c.fullRange ? 128 : 0)) : zero(0);
  }
  const desc = (tag, d) => cat([u8(tag, 0x80, 0x80, 0x80, d.length), d]);
  const rle = function (v) { const r = []; v.forEach((x) => { const e = r[r.length - 1]; if (e && e[1] === x) e[0]++; else r.push([1, x]); }); return cat([u32(r.length)].concat(r.map((e) => cat([u32(e[0]), u32(e[1])])))); };

  function mux(o) {
    const V = o.video, n = V.chunks.length, step = VT / V.fps; if (!n) throw new Error('Không có khung hình nào.');
    // giờ giải mã đều nhau theo thứ tự khung; khung hiện lệch thứ tự (khung B) thì ghi độ lệch rồi dời cả luồng về 0 bằng danh sách cắt
    const t0 = V.chunks.reduce((a, c) => Math.min(a, c.ts), Infinity), pts = V.chunks.map((c) => Math.round((c.ts - t0) * V.fps / 1e6) * step), off = pts.map((p, i) => p - i * step), sh = Math.max(0, -off.reduce((a, b) => Math.min(a, b), 0));
    const secs = n / V.fps, dur = Math.round(secs * 1000), A = o.audio && o.audio.chunks.length ? o.audio : null, an = A ? Math.min(A.chunks.length, Math.ceil(secs * A.rate / 1024)) : 0;
    const tracks = [{ s: V.chunks.map((c) => c.data), per: V.fps }]; if (A) tracks.push({ s: A.chunks.slice(0, an).map((c) => c.data), per: A.rate / 1024 });
    // xếp xen kẽ từng giây hình, tiếng
    const data = []; let pos = 0;
    tracks.forEach((t) => { t.at = 0; t.off = []; t.cnt = []; });
    for (let s = 1; tracks.some((t) => t.at < t.s.length); s++) tracks.forEach(function (t) { const e = Math.min(t.s.length, Math.round(s * t.per)); if (e <= t.at) return; t.off.push(pos); t.cnt.push(e - t.at); for (; t.at < e; t.at++) { data.push(t.s[t.at]); pos += t.s[t.at].length; } });
    const stbl = function (t, entry, stts, extra, base) {
      const sc = []; t.cnt.forEach((c, i) => { if (!sc.length || sc[sc.length - 1][1] !== c) sc.push([i + 1, c]); });
      return box('stbl', full('stsd', 0, 0, u32(1), entry), full('stts', 0, 0, stts), ...extra, full('stsc', 0, 0, u32(sc.length), ...sc.map((r) => cat([u32(r[0]), u32(r[1]), u32(1)]))), full('stsz', 0, 0, u32(0), u32(t.s.length), list(t.s.length, (i) => t.s[i].length)), full('stco', 0, 0, u32(t.off.length), list(t.off.length, (i) => t.off[i] + base)));
    };
    const trak = (id, w, h, vol, edts, scale, len, kind, name, head, st) => box('trak', full('tkhd', 0, 3, zero(8), u32(id), u32(0), u32(dur), zero(8), u16(0), u16(vol ? 1 : 0), u16(vol), u16(0), MATRIX, u32(w * 65536), u32(h * 65536)), edts,
      box('mdia', full('mdhd', 0, 0, zero(8), u32(scale), u32(len), u16(0x55c4), u16(0)), full('hdlr', 0, 0, u32(0), str(kind), zero(12), str(name + '\0')), box('minf', head, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), st)));
    const moov = function (base) {
      const avc1 = box('avc1', zero(6), u16(1), zero(16), u16(V.w), u16(V.h), u32(0x480000), u32(0x480000), u32(0), u16(1), zero(32), u16(24), u16(0xffff), box('avcC', V.avcC), colr(V.color));
      const keys = []; V.chunks.forEach((c, i) => { if (c.key) keys.push(i + 1); });
      const ex = [full('stss', 0, 0, u32(keys.length), list(keys.length, (i) => keys[i]))]; if (off.some((v) => v)) ex.push(full('ctts', 0, 0, rle(off.map((v) => v + sh))));
      const vt = trak(1, V.w, V.h, 0, sh ? box('edts', full('elst', 0, 0, u32(1), u32(dur), u32(sh), u32(0x10000))) : zero(0), VT, n * step, 'vide', 'Video', full('vmhd', 0, 1, zero(8)), stbl(tracks[0], avc1, cat([u32(1), u32(n), u32(step)]), ex, base));
      let at = zero(0);
      if (A) {
        const asc = A.asc || ascOf(A.rate, A.channels), big = Math.max.apply(null, A.chunks.map((c) => c.data.length)), rate = Math.round(tracks[1].s.reduce((a, b) => a + b.length, 0) * 8 / secs);
        const es = full('esds', 0, 0, desc(3, cat([u16(2), u8(0), desc(4, cat([u8(0x40, 0x15), u8(big >> 16 & 255, big >> 8 & 255, big & 255), u32(rate), u32(rate), desc(5, asc)])), desc(6, u8(2))])));
        at = trak(2, 0, 0, 0x100, zero(0), A.rate, an * 1024, 'soun', 'Audio', full('smhd', 0, 0, zero(4)), stbl(tracks[1], box('mp4a', zero(6), u16(1), zero(8), u16(A.channels), u16(16), zero(4), u32(A.rate * 65536), es), cat([u32(1), u32(an), u32(1024)]), [], base));
      }
      return box('moov', full('mvhd', 0, 0, zero(8), u32(1000), u32(dur), u32(0x10000), u16(0x100), zero(10), MATRIX, zero(24), u32(3)), vt, at);
    };
    const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41')), size = moov(0).length, base = ftyp.length + size + 8;
    return [ftyp, moov(base), u32(pos + 8), str('mdat')].concat(data);
  }

  VST.motionMp4 = { mux: mux, fromAnnexB: fromAnnexB, isAnnexB: isAnnexB, ascOf: ascOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.motionMp4;
})(typeof window === 'undefined' ? globalThis : window);
