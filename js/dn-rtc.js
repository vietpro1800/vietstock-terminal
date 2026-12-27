/* Đế Chế Việt (tên cũ Dựng Nước) — nối thẳng các máy với nhau (WebRTC) để trận đấu không tốn tin của Supabase.
   DN.mesh(relay, o): relay = kênh Supabase (dn-net.js supaBus). Kênh chỉ dùng cho phòng chờ và lúc bắt tay; máy nào chưa nối thẳng được thì tin mới đi qua kênh.
   Sổ đếm tin (DN.ledger): mỗi máy đếm tin mình gửi qua kênh trong tháng, gặp nhau thì trao đổi số lớn nhất, nên biết gần đúng cả nhà đã dùng bao nhiêu mà không cần bảng nào. */
(function (root) {
  'use strict';
  const FREE = 2000000, CAP = 800000, WARN = 640000; // gói miễn phí 2 triệu tin/tháng cho cả web; game chỉ được dùng 40%
  const month = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7);

  function Ledger(uid, st) { this.uid = uid; this.st = st; this.k = 'vst.dn.rt'; this.dirty = 0; this.load(); }
  Ledger.prototype.load = function () { let d = null; try { d = JSON.parse((this.st && this.st.getItem(this.k)) || 'null'); } catch (e) { /* sổ hỏng: đếm lại */ } this.d = d && d.m === month() && d.u ? d : { m: month(), u: {} }; };
  Ledger.prototype.save = function () { this.dirty = 0; try { if (this.st) this.st.setItem(this.k, JSON.stringify(this.d)); } catch (e) { /* bỏ qua */ } };
  Ledger.prototype.add = function (n) { if (this.d.m !== month()) this.d = { m: month(), u: {} }; this.d.u[this.uid] = (this.d.u[this.uid] || 0) + n; this.dirty += n; if (this.dirty > 100) this.save(); };
  Ledger.prototype.merge = function (d) { if (!d || d.m !== month() || !d.u) return; Object.keys(d.u).slice(0, 40).forEach((u) => { const v = Number(d.u[u]); if (v >= 0 && v < 1e9 && u !== this.uid && v > (this.d.u[u] || 0)) this.d.u[u] = v; }); if (d.u[this.uid] > (this.d.u[this.uid] || 0) && d.u[this.uid] < 1e9) this.d.u[this.uid] = d.u[this.uid]; this.save(); };
  Ledger.prototype.total = function () { return this.d.m === month() ? Object.keys(this.d.u).reduce((a, u) => a + this.d.u[u], 0) : 0; };
  Ledger.prototype.state = function () { const t = this.total(); return t >= CAP ? 'full' : t >= WARN ? 'near' : 'ok'; };

  /* o: { RTC: lớp RTCPeerConnection, ledger } */
  function mesh(relay, o) {
    o = o || {}; const RTC = o.RTC === undefined ? root.RTCPeerConnection : o.RTC, led = o.ledger, b = { on: null, relay: relay, sent: 0, direct: 0, led: led }; const P = {}; let me = '', want = [], dead = false;
    const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
    const via = (m) => { b.sent++; if (led) led.add(1 + Math.max(1, want.length)); relay.send(m); }, sig = (to, d) => via({ k: 'sig', f: me, to: to, d: d });
    const up = (c) => !!(P[c] && P[c].dc && P[c].dc.readyState === 'open');
    b.up = up; b.all = () => want.length > 0 && want.every(up); b.me = (c) => { me = c; };
    const drop = (c, wait) => { const p = P[c]; if (!p) return; delete P[c]; try { p.pc.close(); } catch (e) { /* đã đóng */ } if (wait) P[c] = { off: Date.now() + wait }; };
    b.peers = (L) => { want = L.filter((c) => c !== me); Object.keys(P).forEach((c) => { if (want.indexOf(c) < 0) drop(c); }); b.tick(); };
    // Máy có mã nhỏ hơn gọi trước; gọi hỏng thì 20 giây sau gọi lại, quá 4 lần thì thôi, đi qua kênh.
    b.tick = () => { if (!RTC || dead) return; want.forEach((c) => { const p = P[c]; if (p && p.pc) { if (!up(c) && Date.now() - p.at > 15000) { const n = p.n; drop(c, 20000 * n); P[c].n = n; } return; } if (me < c && (!p || (Date.now() > p.off && p.n < 4))) call(c, ((p && p.n) || 0) + 1); }); };
    function make(c, n) { const pc = new RTC(ICE), p = P[c] = { pc: pc, dc: null, at: Date.now(), n: n }; pc.onconnectionstatechange = () => { if (P[c] === p && (pc.connectionState === 'failed' || pc.connectionState === 'closed')) { drop(c, 4000); P[c].n = n; } }; return p; }
    const wire = (c, p, dc) => { p.dc = dc; dc.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } m.f = c; if (P[c] === p && b.on) b.on(m); }; dc.onclose = () => { if (P[c] === p) { drop(c, 3000); P[c].n = 1; } }; };
    const gathered = (pc) => new Promise((ok) => { if (pc.iceGatheringState === 'complete') { ok(); return; } const t = setTimeout(ok, 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); });
    async function call(c, n) { const p = make(c, n); try { wire(c, p, p.pc.createDataChannel('dn', { ordered: true })); await p.pc.setLocalDescription(await p.pc.createOffer()); await gathered(p.pc); if (P[c] === p) sig(c, { t: 'o', s: p.pc.localDescription.sdp }); } catch (e) { drop(c, 30000); P[c].n = n; } }
    async function heard(m) { const c = m.f, d = m.d || {}; if (!RTC || dead) return; try { if (d.t === 'o') { if (P[c] && P[c].pc) drop(c); const p = make(c, 1); p.pc.ondatachannel = (e) => wire(c, p, e.channel); await p.pc.setRemoteDescription({ type: 'offer', sdp: d.s }); await p.pc.setLocalDescription(await p.pc.createAnswer()); await gathered(p.pc); if (P[c] === p) sig(c, { t: 'a', s: p.pc.localDescription.sdp }); } else if (d.t === 'a' && P[c] && P[c].pc) await P[c].pc.setRemoteDescription({ type: 'answer', sdp: d.s }); } catch (e) { drop(c, 20000); if (P[c]) P[c].n = 2; } }
    relay.on = (m) => { if (!m || typeof m !== 'object') return; if (m.k === 'sig') { if (m.to === me) heard(m); return; } if (m.x$ && m.x$.indexOf(me) >= 0) return; if (b.on) b.on(m); };
    const post = (c, s) => { try { P[c].dc.send(s); b.direct++; return true; } catch (e) { return false; } };
    b.send = (m) => { // phòng chờ luôn đi qua kênh để người mới còn nghe thấy
      if (m.k === 'hi' || m.k === 'room' || m.k === 'full' || m.k === 'kick') { via(m); return; } const s = JSON.stringify(m); if (m.to) { if (!(up(m.to) && post(m.to, s))) via(m); return; }
      const got = want.filter((c) => up(c) && post(c, s)); if (got.length < want.length || !want.length) via(got.length ? Object.assign({ x$: got }, m) : m); };
    // Dùng để dò lỗi: trạng thái từng máy và loại đường mạng hai bên có, không kèm địa chỉ.
    const kinds = (d) => ((d && d.sdp) || '').split('\n').reduce((r, l) => { const t = / typ (\w+)/.exec(l); if (t && r.indexOf(t[1]) < 0) r.push(t[1]); return r; }, []).join('+') || '0';
    b.diag = () => want.map((c) => { const p = P[c]; if (!RTC) return 'không có WebRTC'; if (!p) return 'chờ gọi'; if (!p.pc) return 'nghỉ, lần ' + p.n; return p.pc.connectionState + '/' + p.pc.iceConnectionState + ' lần ' + p.n + ' ' + kinds(p.pc.localDescription) + '>' + kinds(p.pc.remoteDescription); }).join('; ');
    b.close = () => { dead = true; if (led) led.save(); setTimeout(() => Object.keys(P).forEach((c) => drop(c)), 400); relay.close(); }; return b;
  }
  const api = { mesh, Ledger, CAP, WARN, FREE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DN = root.DN || {}; Object.assign(root.DN, api);
})(typeof self !== 'undefined' ? self : globalThis);
