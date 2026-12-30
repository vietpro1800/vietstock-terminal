// Nhạc nền bản tin động: tự tổng hợp bằng Web Audio (không dùng mẫu âm thanh nào), dài đúng bằng phim, tiếng lướt và tiếng trầm khớp mốc chuyển cảnh.
//   VST.motionMusic.render(f, giọng 0 | 1) → Promise<AudioBuffer> (f = phim: duration, marks). Lỗi / không hỗ trợ thì ném lỗi, phim vẫn chạy không tiếng.
window.VST = window.VST || {};

(function () {
  const SR = 44100, hz = (k) => 440 * Math.pow(2, (k - 69) / 12);
  const PROG = [[[57, 60, 64, 71], [53, 57, 60, 67], [48, 55, 64, 67], [55, 59, 62, 69]], [[50, 57, 62, 65], [46, 53, 62, 65], [53, 57, 60, 67], [48, 55, 64, 67]]], BPM = [96, 104];

  function render(f, key) {
    const D = f.duration, O = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new O(2, Math.ceil(D * SR), SR);
    const beat = 60 / BPM[key], bar = 4 * beat, out = c.createGain(), cp = c.createDynamicsCompressor();
    out.gain.setValueAtTime(0, 0); out.gain.linearRampToValueAtTime(0.95, 0.25); out.gain.setValueAtTime(0.95, Math.max(0.3, D - 2.2)); out.gain.linearRampToValueAtTime(0, D);
    cp.threshold.value = -14; cp.ratio.value = 4; cp.attack.value = 0.004; cp.release.value = 0.2; out.connect(cp); cp.connect(c.destination);
    const pan = (v) => { if (!c.createStereoPanner) return out; const p = c.createStereoPanner(); p.pan.value = v; p.connect(out); return p; };
    const noise = c.createBuffer(1, SR * 2, SR), nd = noise.getChannelData(0); let s = 5; for (let i = 0; i < nd.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; nd[i] = s / 0x3fffffff - 1; }
    const wave = (h) => c.createPeriodicWave(new Float32Array(h.length + 1), Float32Array.from([0].concat(h)));
    const PAD = wave([1, 0.5, 0.33, 0.25, 0.2]), PLUCK = wave([1, 0.35]);
    const tone = (freq, at, len, to, w) => { const o = c.createOscillator(); if (w) o.setPeriodicWave(w); o.frequency.setValueAtTime(freq, at); o.connect(to); o.start(at); o.stop(Math.min(D, at + len)); return o; };
    const env = (at, pts, to) => { const g = c.createGain(); g.gain.setValueAtTime(0, at); pts.forEach((p) => g.gain.linearRampToValueAtTime(p[1], at + p[0])); g.connect(to); return g; };
    const low = [-0.7, 0.7].map((v) => { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = 1500; l.Q.value = 0.5; l.connect(pan(v)); return l; });
    // tiếng vọng của hàng nốt nhấn
    const echo = c.createDelay(2), fb = c.createGain(); echo.delayTime.value = beat * 0.75; fb.gain.value = 0.4; echo.connect(fb); fb.connect(echo); echo.connect(pan(0.35));
    const L = pan(-0.5), R = pan(0.5), hat = pan(0.3);
    for (let b = 0; b * bar < D; b++) {
      const ch = PROG[key][b % 4], at = b * bar, len = bar + 0.9;
      const pads = low.map((l) => env(at, [[0.7, 0.05], [bar, 0.05], [len, 0]], l));
      ch.forEach((k) => pads.forEach((g, i) => tone(hz(k) * (i ? 1.0022 : 0.9978), at, len, g, PAD)));
      tone(hz(ch[0] >= 52 ? ch[0] - 24 : ch[0] - 12), at, len, env(at, [[0.7, 0.16], [bar, 0.16], [len, 0]], out));
      if (at < (f.marks[1] || 0) - 0.1) continue;
      [ch[0] + 12, ch[2] + 12, ch[3] + 12, ch[2] + 24, ch[1] + 12, ch[3] + 12, ch[2] + 12, ch[1] + 24].forEach(function (k, q) {
        const t = at + q * beat / 2; if (t > D - 3.2) return;
        const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.075, t + 0.005); g.gain.setTargetAtTime(0, t + 0.005, 0.12); g.connect(q % 2 ? L : R); g.connect(echo); tone(hz(k), t, 0.7, g, PLUCK);
      });
      for (let q = 0; q < 4; q++) {
        const t = at + q * beat; if (t > D - 3.6) break;
        if (q % 2 === 0) { const g = c.createGain(); g.gain.setValueAtTime(0.4, t); g.gain.setTargetAtTime(0, t, 0.09); g.connect(out); const o = tone(114, t, 0.4, g); o.frequency.setTargetAtTime(46, t, 0.031); }
        const n = c.createBufferSource(), h = c.createBiquadFilter(), g = c.createGain(), u = t + beat / 2; n.buffer = noise; h.type = 'highpass'; h.frequency.value = 7000; g.gain.setValueAtTime(0.045, u); g.gain.setTargetAtTime(0, u, 0.014); n.connect(h); h.connect(g); g.connect(hat); n.start(u, (b * 4 + q) % 19 / 10); n.stop(u + 0.09);
      }
    }
    f.marks.forEach(function (m, i) {
      if (i) { // tiếng lướt khi chuyển cảnh
        const at = Math.max(0, m - 0.25), n = c.createBufferSource(), l = c.createBiquadFilter(); n.buffer = noise; l.type = 'bandpass'; l.Q.value = 0.7; l.frequency.setValueAtTime(300, at); l.frequency.exponentialRampToValueAtTime(2400, at + 1.1); n.connect(l); l.connect(env(at, [[0.5, 0.2], [0.75, 0.16], [1.3, 0]], out)); n.start(at); n.stop(at + 1.35);
      }
      const t = m + (i ? 0.75 : 0.1), g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4, t + 0.006); g.gain.setTargetAtTime(0, t + 0.006, 0.31); g.connect(out); const o = tone(70, t, 1.6, g); o.frequency.setTargetAtTime(38, t, 0.11);
    });
    return new Promise(function (yes, no) { c.oncomplete = (e) => yes(e.renderedBuffer); const p = c.startRendering(); if (p && p.catch) p.catch(no); });
  }

  VST.motionMusic = { render: render };
})();
