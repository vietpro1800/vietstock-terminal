// Sàn niêm yết theo ngày: 299 cổ phiếu HNX chuyển sang HOSE. Hàm thuần (không DOM, không mạng), chạy cả trong Node.
// Phiên cuối trên HNX 23/12/2026, nghỉ giao dịch 24 và 25/12, giao dịch trên HOSE từ thứ Hai 28/12/2026. HNX-Index, HNX30 ngừng tính
// (giá trị cuối 23/12). Từ 28/12 các mã này theo biên độ ±7%, bước giá và giờ khớp lệnh HOSE; trước đó là HNX ±10%.
// Nguyên tắc: sàn của một mã phụ thuộc NGÀY đang xét, nên số liệu quá khứ (trần / sàn, backtest, độ rộng) giữ đúng sàn cũ,
// và cùng một bản web đúng cả trước lẫn sau ngày chuyển. Nhãn sàn nguồn dữ liệu ghi sớm / muộn vài ngày cũng không ảnh hưởng.
// Nạp ngay sau config.js, trước universe.js và data.js.
window.VST = window.VST || {};

(function (VST) {
  'use strict';

  const DAY = '2026-12-28';                        // phiên đầu trên HOSE
  const LAST_DAY = '2026-12-23';                   // phiên cuối trên HNX (cũng là giá trị cuối của HNX-Index, HNX30)
  const HALT = ['2026-12-24', '2026-12-25'];       // phiên các mã này nghỉ, sàn khác vẫn giao dịch
  const CUT = Date.UTC(2026, 11, 28) / 1000;       // nến ngày ghi 0 giờ UTC của ngày VN; nến phút từ 9:00 VN (2:00 UTC) cũng ≥ mốc này
  const LAST = Date.UTC(2026, 11, 23) / 1000;
  const VN = 7 * 3600;
  const BANDS = { hose: 0.07, hnx: 0.10, upcom: 0.15 };
  const STOPPED = { HNX: 1, HNX30: 1 };
  const TO_UPCOM = { AAV: 1, DDG: 1, SDA: 1 };      // rời HNX sang UPCoM trong năm 2026 (file cũ có thể còn ghi HNX)
  const NAMES = { hose: 'HOSE', hnx: 'HNX', upcom: 'UPCoM' };

  const LIST = (
    'ADC ALT AMC AME AMV API APS ARM ATS BAB BAX BBS BCC BCF BED BKC BNA BPC BTS BTW BVS BXH C69 CAG CAN CAP CAR CCR CDN CEO ' +
    'CET CIA CJC CKV CLH CLM CMC CMS CPC CSC CST CTB CTP CTT CX8 D11 DAD DAE DC2 DHP DHT DIH DL1 DNC DNP DP3 DS3 DST DTD DTG ' +
    'DTK DVM DXP EBS ECI EID EVS FID GDW GIC GKM GLT GMA GMX HAD HAT HBS HCC HCT HDA HEV HGM HHC HJS HKT HLC HLD HMH HMR HOM ' +
    'HTC HUT HVT ICG IDC IDJ IDV INC INN IPA ITQ IVS KDM KHS KKC KMT KSD KSF KST KSV KTS L14 L18 L40 LAS LBE LCD LDP LHC LIG ' +
    'MAC MAS MBG MBS MCC MCF MCO MDC MED MEL MIC MKV MST MVB NAG NAP NBC NBP NBW NDN NDX NET NFC NHC NRC NSH NST NTH NTP NVB ' +
    'OCH ONE PBP PCE PCH PCT PDB PEN PGN PGS PGT PHN PIA PIC PJC PLC PMB PMC PMP PMS POT PPE PPP PPS PPT PPY PRC PRE PSC PSD ' +
    'PSE PSI PSW PTD PTI PTS PTX PV2 PVB PVC PVG PVI PVS QHD QST QTC RCL S55 S99 SAF SCG SCI SD5 SD9 SDC SDG SDN SDU SEB SED ' +
    'SFN SGC SGD SGH SHE SHN SHS SJ1 SJE SLS SMN SMT SPC SRA SSM STC STP SVN SZB TA9 TD6 TDT TET TFC THB THD THS THT TIG TJC ' +
    'TKU TMB TMC TMX TNG TOT TPP TSB TTC TTH TTL TTT TV3 TV4 TVC TVD TXM UNI V12 V21 VBC VC1 VC2 VC3 VC6 VC7 VC9 VCC VCM VCS ' +
    'VDL VE1 VE3 VE4 VFS VGP VGS VHE VHL VIF VIG VIT VLA VMC VMS VNC VNF VNR VNT VSA VSM VTC VTH VTJ VTV VTZ WCS WSS X20'
  ).split(' ');
  const SET = {};
  LIST.forEach(function (s) { SET[s] = 1; });

  const up = function (s) { return String(s || '').toUpperCase(); };
  const has = function (sym) { return SET[up(sym)] === 1; };
  const lower = function (ex) {
    const e = String(ex || '').toLowerCase();
    return e === 'hsx' ? 'hose' : e;
  };

  // Ngày VN 'YYYY-MM-DD' của một mốc mili giây (mặc định bây giờ).
  function today(ms) { return new Date((ms == null ? Date.now() : ms) + VN * 1000).toISOString().slice(0, 10); }
  // Ngày của một nến (giây): nến ngày ghi 0 giờ UTC, nến phút ghi giờ thật.
  function dayOf(time) { return new Date((time % 86400 === 0 ? time : time + VN) * 1000).toISOString().slice(0, 10); }
  // Nhận 'YYYY-MM-DD', giây (nến) hoặc bỏ trống (hôm nay).
  function toDay(at) { return at == null ? today() : typeof at === 'number' ? dayOf(at) : at; }

  // Đã sang ngày 28/12 chưa.
  function switched(at) { return toDay(at) >= DAY; }

  // Sàn của mã vào một ngày. base = nhãn sàn nguồn dữ liệu ghi (có thể đổi sớm / muộn hơn 28/12).
  // Từ 28/12 không còn cổ phiếu niêm yết trên HNX: mã ngoài danh sách mà nguồn còn ghi HNX cũng coi là HOSE.
  function of(sym, base, at) {
    const b = lower(base);
    const after = switched(at);
    if (has(sym)) return after ? 'hose' : 'hnx';
    return b === 'hnx' && after ? (TO_UPCOM[up(sym)] ? 'upcom' : 'hose') : b;
  }

  // Sàn của phiên giao dịch gần nhất sắp tới (cuối tuần 26–27/12 và ngày nghỉ 24–25/12 → đã là HOSE).
  // Dùng cho câu hỏi "phiên tới trần / sàn bao nhiêu". at = ngày của phiên cuối đã có giá.
  function next(sym, base, at) {
    if (has(sym)) return toDay(at) >= LAST_DAY ? 'hose' : 'hnx';
    return of(sym, base, at);
  }

  // Biên độ theo thời gian: số cố định, hoặc { cut, before, after } cho mã chuyển sàn. bandAt(spec, giây) → số.
  function band(sym, base) {
    if (has(sym)) return { cut: CUT, before: BANDS.hnx, after: BANDS.hose };
    return BANDS[lower(base)] || 0;
  }
  function bandAt(spec, time) {
    if (spec && typeof spec === 'object') return time >= spec.cut ? spec.after : spec.before;
    return spec || 0;
  }

  // Sàn theo thời gian, cùng dạng: chuỗi hoặc { cut, before, after }.
  function spec(sym, base) {
    if (has(sym)) return { cut: CUT, before: 'hnx', after: 'hose' };
    return lower(base);
  }

  // Mã đang nghỉ giao dịch để chuyển sàn vào ngày đó (không phải mất thanh khoản, không phải đứng giá).
  function halted(sym, at) { return has(sym) && HALT.indexOf(toDay(at)) >= 0; }
  // Từ sau phiên 23/12 tới trước phiên đầu trên HOSE (gồm cuối tuần): chưa có phiên mới nào để so.
  function waiting(sym, at) { const d = toDay(at); return has(sym) && d > LAST_DAY && d < DAY; }

  // Chỉ số còn đang chạy: HNX-Index, HNX30 dừng ở giá trị 23/12 (vẫn xem được lịch sử ở Đồ thị kỹ thuật).
  function liveIndex(sym, at) { return !(STOPPED[up(sym)] && toDay(at) > LAST_DAY); }
  // Tên hiện cho chỉ số đã ngừng.
  function indexNote(sym, at) { return liveIndex(sym, at) ? '' : 'ngừng tính sau phiên 23/12/2026'; }

  // Các sàn cổ phiếu còn giao dịch vào ngày đó: [['hose', 'HOSE'], …].
  function list(at) {
    return (switched(at) ? ['hose', 'upcom'] : ['hose', 'hnx', 'upcom']).map(function (e) { return [e, NAMES[e]]; });
  }
  // Lựa chọn sàn đã lưu từ trước ('hnx' sau ngày chuyển → 'hose').
  function clean(ex, at) { return ex === 'hnx' && switched(at) ? 'hose' : ex; }

  // Câu ghi chú cho một mã; '' khi không cần (mã khác, hoặc đã chuyển quá 30 ngày).
  function note(sym, at) {
    const d = toDay(at);
    if (!has(sym) || d < '2026-12-22' || d > '2027-01-27') return '';
    if (d <= LAST_DAY) return 'Giao dịch trên HOSE từ 28/12 (nghỉ 24 và 25/12)';
    if (d < DAY) return 'Nghỉ giao dịch 24 và 25/12 để chuyển sàn, giao dịch trên HOSE từ 28/12';
    return 'Chuyển từ HNX sang HOSE từ 28/12/2026';
  }

  // Bỏ nến không có thật: ngày nghỉ chuyển sàn (nguồn có thể chép lại giá cũ, KL 0) và HNX-Index / HNX30 sau phiên cuối.
  function cleanBars(sym, bars) {
    const s = up(sym);
    if (!bars || !bars.length || bars[bars.length - 1].time < LAST + 86400) return bars;
    if (STOPPED[s]) return bars.filter(function (b) { return b.time < LAST + 86400; });
    if (!has(s)) return bars;
    return bars.filter(function (b) { return b.volume > 0 || HALT.indexOf(dayOf(b.time)) < 0; });
  }

  // Kho giá đóng cửa { dates, syms: { mã: { ex, c } } } → bản dùng để xếp hạng / so giá: phiên nghỉ chuyển sàn giữ giá 23/12 thay vì trống
  // (không thì mã chuyển sàn bị loại khỏi mọi phép tính cần đủ N phiên), ex = sàn vào phiên cuối của kho. Không sửa kho gốc.
  function fillStore(store) {
    const D = store && store.dates ? store.dates.length : 0;
    if (!D || store.dates[D - 1] <= LAST_DAY) return store;
    const at = HALT.map(function (d) { return store.dates.indexOf(d); }).filter(function (i) { return i > 0; });
    const syms = Object.assign({}, store.syms), ex = switched(store.dates[D - 1]) ? 'hose' : 'hnx';
    LIST.forEach(function (s) {
      const o = syms[s];
      if (!o || !o.c) return;
      const c = o.c.slice();
      at.forEach(function (i) { if (!(c[i] > 0) && c[i - 1] > 0) c[i] = c[i - 1]; });
      syms[s] = Object.assign({}, o, { ex: ex, c: c });
    });
    return Object.assign({}, store, { syms: syms });
  }

  // Danh sách chỉ số, rổ, phạm vi trong VST.config theo ngày: chỉ số đã ngừng không hiện như đang chạy, mục HNX / HNX30 bỏ từ 28/12
  // (lựa chọn đã lưu trỏ vào mục bị bỏ thì trang về mục mặc định). priceboard.allIndices giữ đủ để nhận ra đâu là chỉ số, đâu là cổ phiếu.
  function applyConfig(cfg, at) {
    if (!cfg) return cfg;
    const live = function (l) { return l.filter(function (x) { return liveIndex(x.symbol, at); }); };
    const pb = cfg.priceboard;
    if (pb && pb.indices) {
      pb.allIndices = (pb.allIndices || pb.indices).slice();
      pb.indices = live(pb.allIndices);
      if (switched(at)) pb.groups = pb.groups.filter(function (g) { return g.id !== 'HNX30'; });
    }
    if (cfg.temple && cfg.temple.indices) cfg.temple.indices = live(cfg.temple.indices);
    if (switched(at)) {
      ['signals', 'heatmap', 'flow'].forEach(function (k) {
        const c = cfg[k];
        if (c && c.scopes) c.scopes = c.scopes.filter(function (s) { return s.id !== 'hnx' && s.id !== 'hnx30'; });
      });
    }
    return cfg;
  }
  applyConfig(VST.config);

  VST.exchanges = {
    DAY: DAY, LAST_DAY: LAST_DAY, HALT: HALT, CUT: CUT, BANDS: BANDS, NAMES: NAMES, LIST: LIST,
    has: has, today: today, dayOf: dayOf, switched: switched, of: of, next: next, band: band, bandAt: bandAt, spec: spec,
    at: function (s, time) { return s && typeof s === 'object' ? (time >= s.cut ? s.after : s.before) : s; },
    halted: halted, waiting: waiting, liveIndex: liveIndex, indexNote: indexNote, list: list, clean: clean, note: note, cleanBars: cleanBars, fillStore: fillStore, applyConfig: applyConfig,
  };
})(window.VST);
