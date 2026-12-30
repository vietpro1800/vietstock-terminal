// Xuất bản tin động ra tệp MP4 ngay trên máy người xem: vẽ từng khung (30 khung mỗi giây) rồi mã hóa bằng WebCodecs, đóng gói bằng js/motion-mp4.js. Không gửi gì lên máy chủ. Máy chậm thì lâu hơn chứ không giật, không mất khung.
//   VST.motionExport.support(wide) → Promise<{ ok, audio, why }>; audio = false: trình duyệt không mã hóa được AAC (Firefox, Linux, Safari cũ hơn 26) nên tệp không có tiếng.
//   VST.motionExport.run({ film, wide, canvas(w, h), music: () => Promise<AudioBuffer>, progress(0..1), signal: { stop } }) → Promise<{ blob, w, h, audio }>; người xem hủy thì ném lỗi có cancel = true.
window.VST = window.VST || {};

(function () {
  const FPS = 30, GAIN = 0.8, AAC = 'mp4a.40.2', SIZES = [1080, 720], CODECS = { 1080: ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640033', 'avc1.4d0033', 'avc1.42e033'], 720: ['avc1.64001f', 'avc1.4d001f', 'avc1.42e01f', 'avc1.42001f'] };
  const inApp = () => !!(VST.http && VST.http.inApp && VST.http.inApp());
  const annexb = /firefox/i.test(navigator.userAgent); // Firefox ghi sai phần mô tả H.264 kiểu MP4, lấy luồng thô rồi tự dựng
  const err = (m, o) => Object.assign(new Error(m), o || {});
  // Nhường máy cho giao diện mà không bị trình duyệt bóp nhịp hẹn giờ.
  const tick = () => new Promise(function (ok) { const c = new MessageChannel(); c.port1.onmessage = function () { c.port1.close(); ok(); }; c.port2.postMessage(0); });
  const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));

  // Các cấu hình máy này nhận, tốt nhất trước.
  async function configs(wide) {
    const l = [];
    for (const s of SIZES) for (const codec of CODECS[s]) {
      const long = s * 16 / 9, c = { codec: codec, width: wide ? long : s, height: wide ? s : long, bitrate: s === 1080 ? 8e6 : 4e6, framerate: FPS, avc: { format: annexb ? 'annexb' : 'avc' } };
      try { const r = await window.VideoEncoder.isConfigSupported(c); if (r && r.supported) l.push(c); } catch (e) { /* trình duyệt không biết cấu hình này */ }
    }
    return l;
  }
  const aac = (rate) => ({ codec: AAC, sampleRate: rate, numberOfChannels: 2, bitrate: 160000 });
  async function canSound() { try { return !!(window.AudioEncoder && window.AudioData && (await window.AudioEncoder.isConfigSupported(aac(44100))).supported); } catch (e) { return false; } }
  async function support(wide) {
    if (inApp()) return { ok: false, audio: false, why: 'App Android chưa lưu được tệp. Mở web bằng Chrome trên điện thoại rồi xuất ở đó.' };
    if (!window.VideoEncoder || !window.VideoFrame || !(await configs(wide)).length) return { ok: false, audio: false, why: 'Trình duyệt này không tạo được tệp MP4. Mở web bằng Chrome, Edge hoặc Safari bản mới rồi thử lại.' };
    return { ok: true, audio: await canSound(), why: '' };
  }

  async function video(o, cfg, prog) {
    const cv = o.canvas(cfg.width, cfg.height), x = cv.getContext('2d', { alpha: false }), n = Math.round(o.film.duration * FPS), chunks = []; let bad = null, desc = null, color = null;
    const enc = new window.VideoEncoder({
      output: function (c, meta) { const d = new Uint8Array(c.byteLength); c.copyTo(d); chunks.push({ data: d, ts: c.timestamp, key: c.type === 'key' }); const k = meta && meta.decoderConfig; if (k) { if (k.description && !desc) desc = new Uint8Array(k.description.buffer ? k.description.buffer.slice(k.description.byteOffset, k.description.byteOffset + k.description.byteLength) : k.description.slice(0)); if (k.colorSpace) color = k.colorSpace; } },
      error: function (e) { bad = e || new Error('mã hóa'); },
    });
    try {
      enc.configure(cfg);
      let last = performance.now();
      for (let i = 0; i < n; i++) {
        if (o.signal.stop) throw err('Đã hủy', { cancel: true });
        o.film.draw(x, i / FPS, { wide: cfg.width > cfg.height, pad: 0 });
        const f = new window.VideoFrame(cv, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
        enc.encode(f, { keyFrame: i % (2 * FPS) === 0 }); f.close();
        const t0 = performance.now(), got = chunks.length; // chờ bộ mã hóa theo kịp để không đầy bộ nhớ; đứng im 20 giây thì coi như hỏng
        while (!bad && enc.encodeQueueSize > 6) { await nap(4); if (o.signal.stop) throw err('Đã hủy', { cancel: true }); if (chunks.length === got && performance.now() - t0 > 20000) throw new Error('Bộ mã hóa đứng im'); }
        if (bad) throw bad;
        if (performance.now() - last > 24) { prog((i + 1) / n); await tick(); last = performance.now(); }
      }
      await Promise.race([enc.flush(), nap(30000).then(() => { throw new Error('Bộ mã hóa đứng im'); })]);
      if (bad) throw bad;
    } finally { try { if (enc.state !== 'closed') enc.close(); } catch (e) { /* đã đóng */ } cv.width = cv.height = 1; }
    if (chunks.length < n * 0.98) throw new Error('Thiếu khung hình');
    let r = { chunks: chunks, avcC: desc };
    if (!desc || VST.motionMp4.isAnnexB(chunks[0].data)) r = VST.motionMp4.fromAnnexB(chunks);
    if (!r) throw new Error('Thiếu mô tả hình');
    return { w: cfg.width, h: cfg.height, fps: FPS, avcC: r.avcC, color: color, chunks: r.chunks };
  }

  async function sound(o) {
    const b = await o.music(), n = b.length, chs = [0, 1].map((k) => b.getChannelData(Math.min(k, b.numberOfChannels - 1))), chunks = [], B = 8192; let bad = null, asc = null;
    const enc = new window.AudioEncoder({ output: function (c, meta) { const d = new Uint8Array(c.byteLength); c.copyTo(d); chunks.push({ data: d }); const k = meta && meta.decoderConfig && meta.decoderConfig.description; if (k && !asc) asc = new Uint8Array(k.buffer ? k.buffer.slice(k.byteOffset, k.byteOffset + k.byteLength) : k.slice(0)); }, error: function (e) { bad = e || new Error('mã hóa tiếng'); } });
    try {
      enc.configure(aac(b.sampleRate));
      for (let i = 0; i < n && !bad; i += B) {
        if (o.signal.stop) throw err('Đã hủy', { cancel: true });
        const m = Math.min(B, n - i), d = new Float32Array(m * 2); chs.forEach((c, k) => { for (let j = 0; j < m; j++) d[k * m + j] = c[i + j] * GAIN; });
        const a = new window.AudioData({ format: 'f32-planar', sampleRate: b.sampleRate, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / b.sampleRate), data: d }); enc.encode(a); a.close();
        if (enc.encodeQueueSize > 12) await nap(4);
      }
      if (!bad) await Promise.race([enc.flush(), nap(20000).then(() => { throw new Error('Bộ mã hóa tiếng đứng im'); })]);
      if (bad) throw bad;
    } finally { try { if (enc.state !== 'closed') enc.close(); } catch (e) { /* đã đóng */ } }
    if (chunks.length * 1024 < n * 0.95) throw new Error('Thiếu tiếng');
    return { rate: b.sampleRate, channels: 2, asc: asc && asc.length < 100 ? asc : null, chunks: chunks };
  }

  async function run(o) {
    let audio = null; // tiếng hỏng thì vẫn xuất hình, báo rõ là không có tiếng
    if (await canSound()) try { audio = await sound(o); } catch (e) { if (e.cancel) throw e; console.warn('xuất tiếng', e); }
    const all = await configs(o.wide), big = all.filter((c) => Math.min(c.width, c.height) === SIZES[0]), l = [big[0], big.length > 1 ? big[big.length - 1] : null, all.find((c) => big.indexOf(c) < 0)].filter(Boolean); let v = null, why = null;
    for (const c of l) { // máy nhận cấu hình nhưng chạy hỏng thì thử cấu hình nhẹ hơn, tối đa 3 lần
      try { v = await video(o, c, o.progress); break; } catch (e) { if (e.cancel) throw e; why = e; console.warn('xuất hình', c.codec, c.width, e); if (document.hidden) break; }
    }
    if (!v) throw err('Không tạo được tệp MP4' + (document.hidden ? ' vì trang bị ẩn giữa chừng. Giữ màn hình mở rồi thử lại.' : '. Đóng bớt ứng dụng khác rồi thử lại, hoặc xuất trên máy tính.'), { cause: why });
    const parts = VST.motionMp4.mux({ video: v, audio: audio });
    return { blob: new Blob(parts, { type: 'video/mp4' }), w: v.w, h: v.h, audio: !!audio, frames: v.chunks.length };
  }

  VST.motionExport = { support: support, run: run, FPS: FPS };
})();
