// Gom số liệu toàn thị trường cho báo cáo chỉ số (js/index-report.js). Mọi lệnh gọi mạng đi qua các lớp ở js/data.js, dùng chung kho đã tải ở Tổng quan.
//   VST.indexReportData.load(mã chỉ số, onStage(câu)) → market | null. Khối nào lỗi hoặc quá hạn thì bỏ khối đó, ghi tên vào miss; phần tải dở vẫn chạy tiếp và lưu lại cho lần mở sau.
// Lần đầu trên một máy phải tải giá ~330 phiên của mọi mã (như thẻ Mã trên đường MA ở Tổng quan), các lần sau chỉ thêm phiên mới.
window.VST = window.VST || {};

(function () {
  const FILES = [['overview', 'overview'], ['flow', 'flow'], ['impact', 'impact'], ['sector-flow', 'sectorFlow'], ['ma-breadth', 'maBreadth'], ['breadth-adv', 'breadthAdv'], ['market-timing', 'marketTiming'], ['market-health', 'marketHealth'],
    ['fear-greed', 'fearGreed'], ['pe-bands', 'peBands'], ['index-report', 'indexReport']];
  const WAIT = 25000, WAIT_STORE = 90000, YEARS = 10.2;
  let src = null, need = null;
  const memo = {}; // mã chỉ số → { at, p }: mở lại báo cáo trong 10 phút không tính lại

  function version() { const s = document.querySelector('script[src*="index-report-data.js"]'), m = s && /\?.*$/.exec(s.src); return m ? m[0] : ''; }
  function script(file, name) {
    if (VST[name]) return Promise.resolve();
    return new Promise(function (ok, no) {
      const s = document.createElement('script');
      s.src = 'js/' + file + '.js' + version();
      s.onload = () => (VST[name] ? ok() : no(new Error('Không nạp được phần lập báo cáo chỉ số.')));
      s.onerror = () => no(new Error('Không nạp được phần lập báo cáo chỉ số. Kiểm tra mạng rồi thử lại.'));
      document.head.appendChild(s);
    });
  }
  // Các file chỉ cần khi mở báo cáo chỉ số nên nạp lúc đó.
  function ready() {
    if (!need) need = Promise.all(FILES.map((f) => script(f[0], f[1]))).catch((e) => { need = null; throw e; });
    return need;
  }
  function sources() {
    if (!src) {
      const snap = new VST.MarketSnapshotSource();
      src = { bars: new VST.VndirectSource(), snap: snap, store: new VST.MaBreadthSource({ snap: snap }), flow: new VST.SectorFlowSource({ snap: snap }), fund: new VST.FundamentalSource(), foreign: new VST.ForeignSource(), val: new VST.ValuationHistorySource() };
    }
    return src;
  }

  async function gather(code, say) {
    const S = sources(), ov = VST.overview, now = Date.now(), today = VST.ForeignSource.vnToday(now), to = Math.floor(now / 1000), miss = [];
    const soft = (id, job, ms) => Promise.race([job(), new Promise((_, no) => setTimeout(() => no(new Error('quá hạn')), ms || WAIT))]).catch(() => { miss.push(id); return null; });
    const all = await S.bars.getHistoryRange('VNINDEX', to - Math.round(YEARS * 365.25 * 86400), to);
    const index = all.filter((b) => { const d = ov.dateKey(b.time); return d < today.date || today.closed; }); // chỉ phiên đã chốt
    if (index.length < 60) throw new Error('Chưa có nến VN-Index.');
    const days = index.slice(-VST.indexReport.FLOW_DAYS).map((b) => ov.dateKey(b.time)), day = days[days.length - 1];
    // Giá cả sàn của phiên cuối; nguồn chưa có số thì lùi một phiên.
    const snapOf = async () => { for (const d of [day, days[days.length - 2]]) { const x = await S.snap.getDay(d); if (Object.keys(x.rows).length >= 100) return { date: d, rows: x.rows }; } throw new Error('trống'); };
    const u = VST.universe, syms = u.all.filter((s) => u.info[s]).map((s) => ({ symbol: s, exchange: u.info[s].exchange }));
    say('Đang tải độ rộng, dòng tiền và định giá thị trường…');
    const r = await Promise.all([
      soft('snap', snapOf),
      soft('shares', async () => { const a = await S.fund.getAllRatios(), o = {}; Object.keys(a || {}).forEach((k) => { if (a[k].shares > 0) o[k] = a[k].shares; }); if (!Object.keys(o).length) throw new Error('trống'); return o; }),
      soft('store', () => S.store.load(syms, { onProgress: (n, t) => { if (t > 60) say('Lần đầu cần tải giá các mã để tính độ rộng: ' + n + '/' + t + '. Lần sau sẽ nhanh.'); } }), WAIT_STORE),
      soft('days', () => S.flow.load(days)),
      soft('ftop', async () => { for (const d of [day, days[days.length - 2]]) { const by = await S.foreign.getDaySymbols(d); if (Object.keys(by).length) return { date: d, by: by }; } throw new Error('trống'); }),
      code === 'VNINDEX' ? soft('val', async () => { const v = await S.val.get('VNINDEX'); if (!v.daily) throw new Error('trống'); return v.daily; }) : null,
    ]);
    if (code !== 'VNINDEX') { const i = miss.indexOf('shares'); if (i >= 0) miss.splice(i, 1); } // chỉ VN-Index tính điểm kéo đè
    return VST.indexReport.build({ code: code, day: day, index: index, snap: r[0], shares: r[1], store: r[2], days: r[3], ftop: r[4], val: r[5], miss: miss });
  }

  function load(code, onStage) {
    const say = onStage || function () {}, hit = memo[code];
    if (hit && Date.now() - hit.at < 600000) return hit.p;
    const p = ready().then(() => gather(code, say)).then(function (m) { if (m.miss.length) delete memo[code]; return m; });
    memo[code] = { at: Date.now(), p: p };
    p.catch(() => { delete memo[code]; });
    return p;
  }

  VST.indexReportData = { load: load, ready: ready, FILES: FILES };
})();
