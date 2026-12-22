// Trang xem thử AI Art (tests/aiart.html): vẽ biểu đồ thật bằng ChartView, không đăng nhập; xem ghi chú trong aiart.html.
(function () {
  const qs = new URLSearchParams(location.search);
  // ?w=390: xem ở bề ngang điện thoại (khung con, vì cửa sổ trình duyệt không thu hẹp được tới đó).
  if (+qs.get('w') >= 280) {
    const f = document.createElement('iframe'), w = Math.min(2000, +qs.get('w'));
    qs.delete('w');
    f.src = location.pathname + '?' + qs;
    f.style.cssText = 'border:0;display:block;width:' + w + 'px;height:' + (innerHeight - 4) + 'px';
    document.body.replaceChildren(f);
    return;
  }
  const st = document.getElementById('st'), out = document.getElementById('eval');
  const clean = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  const E = window.AIART_EVAL;
  // Bản trước nâng cấp (23/12/2026) để so sánh: đúng một phiên bản cố định của chính kho mã này.
  const OLD = 'https://cdn.jsdelivr.net/gh/vietpro1800/vietstock-terminal@f5f1e1b8f6e34aa048e181df8796940dbc2f6761/js/chart-auto.js';
  const vn = new VST.VndirectSource(), world = VST.WorldSource ? new VST.WorldSource() : null;
  const toKc = (b) => b.map((x) => ({ timestamp: x.time * 1000, open: x.open, high: x.high, low: x.low, close: x.close, volume: x.volume }));
  const isWorld = (s) => !!(VST.assets && VST.assets.world(s));
  const src = (s) => (isWorld(s) && world ? world : vn);
  if (/^(light|dark)$/.test(qs.get('theme') || '') && VST.theme) {
    // Đổi giao diện chỉ cho trang này; theme.js đọc lại lựa chọn đã lưu lúc DOMContentLoaded nên trả lại sau mốc đó.
    const old = localStorage.getItem('vst.theme');
    VST.theme.set(qs.get('theme'));
    addEventListener('load', () => { if (old == null) localStorage.removeItem('vst.theme'); else localStorage.setItem('vst.theme', old); });
  }

  // Hai nhóm mã không trùng nhau: chỉnh thuật toán theo nhóm a, kiểm lại ở nhóm b.
  const SETS = {
    a: 'HPG,FPT,VCB,SSI,MWG,VNM,DIG,GAS,TCB,VIC,PVD,HSG,DGC,REE,KBC,NLG,VND,STB,PNJ,DPM,GEX,VCI,CTD,BSR,HAG,PC1,ANV,SHS,IDC,CEO',
    b: 'MBB,ACB,BID,CTG,VPB,HDB,VHM,VRE,NVL,PDR,DXG,HCM,VIX,DCM,PVS,PVT,NKG,VHC,GMD,POW,HVN,VJC,SAB,MSN,BCM,FRT,DGW,TCH,HDG,MBS',
    // Nhóm c chỉ dùng để kiểm chứng lần cuối, không dùng khi chỉnh.
    c: 'TPB,VIB,LPB,SHB,EIB,MSB,OCB,FTS,CTS,BSI,AGR,ORS,KDH,HDC,SZC,LCG,HHV,FCN,VCG,CII,NT2,BWE,PLX,PHR,DPR,GVR,SBT,PAN,ASM,VGC',
  };

  async function evalPage() {
    document.getElementById('cell').hidden = true;
    out.hidden = false;
    const say = (t) => { out.textContent += t + '\n'; };
    const syms = (qs.get('symbols') || SETS[qs.get('set')] || SETS.a).split(',').map(clean).filter(Boolean).slice(0, 160);
    const to = Math.floor(Date.now() / 1000) - (Math.min(12, +qs.get('skip') || 0)) * 365 * 86400, from = to - (Math.min(10, +qs.get('years') || 5)) * 365 * 86400;
    const series = [];
    if (qs.get('sim')) for (let k = 1; k <= Math.min(60, +qs.get('sim')); k++) series.push({ symbol: 'SIM' + k, bars: E.sim(900, k) });
    else {
      const got = {}, queue = syms.slice();
      await Promise.all([0, 1, 2, 3, 4].map(async () => {
        for (let s; (s = queue.shift());) {
          try { got[s] = toKc(await src(s).getHistoryRange(s, from, to)); } catch (e) { say(s + ': ' + e.message); }
          st.textContent = 'Đã tải ' + Object.keys(got).length + '/' + syms.length;
        }
      }));
      syms.forEach((s) => { if (got[s]) series.push({ symbol: s, bars: got[s] }); });
    }
    say('Bản ' + (VST.chartAuto.REV || 'cũ') + ' · Số mã: ' + series.length + ', tổng nến: ' + series.reduce((a, x) => a + x.bars.length, 0));
    const tune = {};
    (qs.get('tune') || '').split(',').forEach((t) => { const p = t.split(':'); if (/^[a-zA-Z]+$/.test(p[0]) && isFinite(p[1])) tune[p[0]] = +p[1]; });
    series.forEach((x) => { const u = VST.universe && VST.universe.info[x.symbol]; x.limit = u ? { hose: 0.07, hnx: 0.1, upcom: 0.15 }[u.exchange] : 0; });
    const CK = VST.chartAutoCheck;
    const run = async (name, A) => {
      const rows = {};
      let t = 0;
      for (let k = 0; k < series.length; k++) {
        const q = CK.runner(A, series[k].bars, { limit: series[k].limit, tune: tune, rows: rows, bands: qs.get('bands') !== '0', detail: qs.get('detail') !== '0', step: +qs.get('step') || 5 }), t0 = performance.now();
        while (!q.next(200)) await new Promise((r) => setTimeout(r, 0));
        t += performance.now() - t0;
        st.textContent = name + ' ' + (k + 1) + '/' + series.length;
      }
      // ?main=1: chỉ in dòng gộp của từng mục, dạng [số lần, % đúng, % mốc, z] để chép vào MEASURED của js/chart-auto-check.js.
      const main = Object.keys(rows).filter((k) => k.indexOf(' · ') < 0 || qs.get('main') === '2').sort().map((k) => { const v = CK.verdict(rows[k]); return k + ': [' + [v.n, (v.p * 100).toFixed(1), (v.base * 100).toFixed(1), v.z.toFixed(1)].join(', ') + ']'; });
      say('\n== ' + name + ' == ' + Math.round(t / series.length) + ' ms/mã\n' + (qs.get('main') ? main.join('\n') : CK.text(rows)));
    };
    if (qs.get('old') !== '0') {
      try {
        const code = await (await fetch(OLD)).text(), w = {}, V = { indicators: VST.indicators };
        new Function('window', 'VST', 'module', code)(w, V, undefined);
        await run('Bản trước', V.chartAuto);
      } catch (e) { say('Không tải được bản trước: ' + e.message); }
    }
    await run('Bản hiện tại', VST.chartAuto);
    st.textContent = 'XONG';
  }

  async function chartPage() {
    const tfKey = /^(1|5|15|30|60|D|W|M)$/.test(qs.get('tf') || '') ? qs.get('tf') : 'D';
    const tf = VST.config.timeframes[tfKey], sym = clean(qs.get('symbol'));
    let bars;
    if (sym) bars = await src(sym).getHistory(sym, tf);
    else bars = E.sim(+qs.get('n') || 600, +qs.get('demo') || 1).map((b) => Object.assign({ time: b.timestamp / 1000 }, b));
    const el = document.getElementById('cell');
    const view = new VST.ChartView({ main: el.querySelector('.fa-chart-main'), legend: el.querySelector('.fa-legend'), tools: document.getElementById('tools'), autoBtn: document.getElementById('auto-btn') }, { valueMarks: true, isActive: () => true });
    if (view.setIndicators) view.setIndicators({ vol: true });
    view.setPrecision(2);
    view.setData(sym || 'DEMO', bars, tf, false);
    view.setVisibleDays(+qs.get('days') || 250);
    const on = (qs.get('on') || '').split(',').filter(Boolean);
    const t0 = performance.now();
    view.setAutoDraw(on.length ? on : VST.chartAuto.KEYS);
    st.textContent = (sym || 'Giả lập') + ' · ' + bars.length + ' nến · vẽ ' + Math.round(performance.now() - t0) + ' ms · bản ' + (VST.chartAuto.REV || 'cũ');
    document.getElementById('auto-btn').addEventListener('click', (e) => view.openAutoPanel(e.currentTarget));
    if (qs.get('panel')) view.openAutoPanel(document.getElementById('auto-btn'));
    window.view = view;
  }
  (qs.get('eval') ? evalPage() : chartPage()).catch((e) => { st.textContent = 'Lỗi: ' + e.message; console.error(e); });
})();
