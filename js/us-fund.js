// Số liệu công ty Mỹ và lịch sự kiện: phần đọc / tính thuần (VST.usFund, chạy được trong Node) và lấy số liệu (VST.UsFundSource). Vẽ ở js/us-fund-card.js.
// Nguồn api.nasdaq.com (không khóa, trình duyệt không gọi thẳng được) qua hàm trung gian vst-us (?src=nq).
//   fq, fy  kết quả kinh doanh 4 quý / 4 năm (nguồn ghi nghìn USD → đổi ra USD)      sur  4 quý so với dự báo      next  ngày báo cáo kế tiếp (ước tính của Zacks)
//   tgt     giá mục tiêu, số khuyến nghị mua / giữ / bán      div  cổ tức      short  bán khống (chỉ cổ phiếu niêm yết sàn Nasdaq)      ins  lãnh đạo mua bán
//   earn    lịch báo cáo lợi nhuận một ngày      xd  cổ phiếu tới ngày không hưởng quyền      ipo  IPO một tháng
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const DAY = 86400000, HOUR = 3600000;
  const COMPANY = ['fq', 'fy', 'sur', 'next', 'tgt', 'div', 'short', 'ins'];

  // "$1,254" | "($0.11)" | "-$30,000" | "4.6" | "0.85%" → số; "--", "N/A", "" → null.
  function num(x) {
    if (typeof x === 'number') return isFinite(x) ? x : null;
    const s = String(x == null ? '' : x).trim(), neg = /^\(.*\)$/.test(s) || /^\$?-/.test(s), t = s.replace(/[$,%()\s+\-]/g, '');
    if (!/^\d*\.?\d+$/.test(t)) return null;
    return neg ? -Number(t) : Number(t);
  }
  // "7/28/2026" → "2026-07-28"
  function day(x) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(x || '').trim()); return m ? m[3] + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0') : null; }
  const MON = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
  // "Sep 2026" | "Nov/2026" → "2026-09"
  function month(x) { const m = /^([A-Z][a-z]{2})[ \/](\d{4})$/.exec(String(x || '').trim()); return m && MON[m[1]] ? m[2] + '-' + String(MON[m[1]]).padStart(2, '0') : null; }
  const rowsOf = (t) => (t && Array.isArray(t.rows) ? t.rows : []);
  const text = (x) => String(x == null ? '' : x).trim();
  const tick = (x) => text(x).toUpperCase().replace(/[\/^]/g, '.');
  const company = (x) => text(x).replace(/\s+(Common Stock|Class [A-Z] (Common|Ordinary) (Stock|Shares?)|Ordinary Shares?|American Depositary (Shares?|Receipts?).*)$/i, '').slice(0, 80);
  const iso = (t) => new Date(t).toISOString().slice(0, 10);

  // ---------- Kết quả kinh doanh ----------

  const LINES = { rev: ['incomeStatementTable', 'Total Revenue'], gross: ['incomeStatementTable', 'Gross Profit'], op: ['incomeStatementTable', 'Operating Income'], net: ['incomeStatementTable', 'Net Income'],
    cash: ['balanceSheetTable', 'Cash and Cash Equivalents'], sinv: ['balanceSheetTable', 'Short-Term Investments'], sdebt: ['balanceSheetTable', 'Short-Term Debt / Current Portion of Long-Term Debt'], ldebt: ['balanceSheetTable', 'Long-Term Debt'],
    equity: ['balanceSheetTable', 'Total Equity'], ocf: ['cashFlowTable', 'Net Cash Flow-Operating'], capex: ['cashFlowTable', 'Capital Expenditures'] };

  // → { p: [ngày kết kỳ, cũ → mới], rev, gross, op, net … (USD, thiếu → null) } | null.
  function parseFin(d) {
    const h = d && d.incomeStatementTable && d.incomeStatementTable.headers;
    if (!h) return null;
    const cols = ['value5', 'value4', 'value3', 'value2'].filter((c) => day(h[c]));
    if (!cols.length) return null;
    const out = { p: cols.map((c) => day(h[c])) };
    Object.keys(LINES).forEach(function (k) {
      const r = rowsOf(d[LINES[k][0]]).find((x) => text(x.value1) === LINES[k][1]);
      out[k] = cols.map((c) => { const v = r ? num(r[c]) : null; return v == null ? null : v * 1000; });
    });
    return out.rev.some((v) => v != null) || out.net.some((v) => v != null) ? out : null;
  }

  const sum4 = (a) => (a && a.length === 4 && a.every((v) => v != null) ? a[0] + a[1] + a[2] + a[3] : null);
  const div = (a, b) => (a != null && b > 0 ? a / b : null);

  // Chỉ số tính từ số gốc (không lấy số tính sẵn của nguồn): cap = vốn hóa. 4 quý phải liền nhau (cách nhau ~3 tháng), không thì bỏ.
  function metrics(q, y, cap) {
    const run = q && q.p.length === 4 && q.p.every((d, i) => !i || (Date.parse(d) - Date.parse(q.p[i - 1])) / DAY < 110), n = y ? y.p.length - 1 : -1;
    const rev = run ? sum4(q.rev) : null, net = run ? sum4(q.net) : null, eq = q ? q.equity[q.equity.length - 1] : null;
    const g = (k) => (n >= 1 && y[k][n] != null && y[k][n - 1] > 0 ? (y[k][n] / y[k][n - 1] - 1) * 100 : null);
    const last = q ? q.p.length - 1 : -1, debt = last >= 0 && q.ldebt[last] != null ? (q.sdebt[last] || 0) + q.ldebt[last] : null, cash = last >= 0 && q.cash[last] != null ? q.cash[last] + (q.sinv[last] || 0) : null;
    const fcf = n >= 0 && y.ocf[n] != null && y.capex[n] != null ? y.ocf[n] + y.capex[n] : null; // chi đầu tư nguồn ghi số âm
    return { rev: rev, net: net, pe: net > 0 ? div(cap, net) : null, ps: div(cap, rev), pb: div(cap, eq), margin: rev > 0 && net != null ? net / rev * 100 : null, roe: net != null && eq > 0 ? net / eq * 100 : null,
      revG: g('rev'), netG: g('net'), year: n >= 0 ? y.p[n] : null, debt: debt, cash: cash, fcf: fcf, loss: net != null && net <= 0 };
  }

  // ---------- Dự báo của chuyên gia ----------

  // 4 quý gần nhất, mới → cũ: [{ q: 'YYYY-MM', date, eps, fc, pct }]. % tự tính từ hai số, không lấy số làm tròn của nguồn.
  function parseSur(d) {
    return rowsOf(d && d.earningsSurpriseTable).map(function (r) {
      const e = num(r.eps), f = num(r.consensusForecast);
      return { q: month(r.fiscalQtrEnd), date: day(r.dateReported), eps: e, fc: f, pct: e != null && f ? (e - f) / Math.abs(f) * 100 : null };
    }).filter((r) => r.date && r.eps != null);
  }

  // → { date, eps, n } từ câu chữ "Earnings announcement* for KO: Feb 9, 2027" và "based on 8 analysts' forecasts, the consensus EPS forecast for the quarter is $0.6".
  function parseNext(d) {
    const a = /:\s*([A-Z][a-z]{2})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})/.exec(text(d && d.announcement)), t = text(d && d.reportText);
    if (!a || !MON[a[1]]) return null;
    const e = /forecast for the quarter is \(?(-?\$?-?[\d.]*\d)\)?/.exec(t), n = /based on\s+(\d+)\s+analyst/.exec(t);
    return { date: a[3] + '-' + String(MON[a[1]]).padStart(2, '0') + '-' + a[2].padStart(2, '0'), eps: e ? num(/quarter is \(/.test(t) ? '(' + e[1] + ')' : e[1]) : null, n: n ? +n[1] : null };
  }

  // → { low, high, avg, buy, hold, sell, n, hist: [{ m: 'YYYY-MM', buy, hold, sell }] }
  function parseTgt(d) {
    const c = d && d.consensusOverview, low = num(c && c.lowPriceTarget), high = num(c && c.highPriceTarget), avg = num(c && c.priceTarget);
    if (!c || !(avg > 0)) return null;
    const b = num(c.buy) || 0, h = num(c.hold) || 0, s = num(c.sell) || 0;
    const hist = (Array.isArray(d.historicalConsensus) ? d.historicalConsensus : []).map((x) => ({ m: (day(x && x.z && x.z.date) || '').slice(0, 7), buy: num(x && x.z && x.z.buy) || 0, hold: num(x && x.z && x.z.hold) || 0, sell: num(x && x.z && x.z.sell) || 0 })).filter((x) => x.m);
    return { low: low, high: high, avg: avg, buy: b, hold: h, sell: s, n: b + h + s, hist: hist };
  }

  // ---------- Cổ tức, bán khống, lãnh đạo mua bán ----------

  function parseDiv(d, today) {
    const rows = rowsOf(d && d.dividends).map((r) => ({ ex: day(r.exOrEffDate), pay: day(r.paymentDate), amt: num(r.amount), cash: /cash/i.test(text(r.type)) })).filter((r) => r.ex && r.amt > 0 && r.cash);
    if (!rows.length) return null;
    const next = rows.filter((r) => r.ex >= today).pop() || null;
    return { rows: rows, next: next, yield: num(d.yield), annual: num(d.annualizedDividend) };
  }

  // cũ → mới: [{ d, n (cổ phiếu đang bị bán khống), cover (số ngày để mua trả hết) }]
  function parseShort(d) { return rowsOf(d && d.shortInterestTable).map((r) => ({ d: day(r.settlementDate), n: num(r.interest), cover: num(r.daysToCover) })).filter((r) => r.d && r.n > 0).reverse(); }

  // Loại giao dịch. Nguồn đếm cả cổ phiếu thưởng là "mua" nên phải tự phân loại: chỉ mua / bán trên sàn mới tính.
  const KINDS = { buy: 'Mua trên sàn', sell: 'Bán', plan: 'Bán theo lịch đặt sẵn', option: 'Thực hiện quyền mua', grant: 'Được nhận, không mua', give: 'Chuyển đi, không bán', other: 'Khác' };
  function kindOf(t) {
    t = text(t).toLowerCase();
    if (/option/.test(t)) return 'option';
    if (/non open/.test(t)) return /acqui/.test(t) ? 'grant' : 'give';
    if (/automatic sell/.test(t)) return 'plan';
    if (/sell|sale/.test(t)) return 'sell';
    if (/buy|purchase/.test(t)) return 'buy';
    return 'other';
  }
  const REL = { officer: 'Lãnh đạo', director: 'Hội đồng quản trị', 'beneficial owner': 'Cổ đông lớn', other: 'Khác' };
  // → { rows: [{ name, role, date, kind, n, px, usd }], total (số giao dịch nguồn có) }
  function parseIns(d) {
    const t = d && d.transactionTable;
    const rows = rowsOf(t && t.table).map(function (r) {
      const n = num(r.sharesTraded), px = num(r.lastPrice);
      return { name: text(r.insider).toLowerCase().replace(/(^|[\s.\-'])(\S)/g, (m, a, b) => a + b.toUpperCase()), role: REL[text(r.relation).toLowerCase()] || text(r.relation), date: day(r.lastDate), kind: kindOf(r.transactionType), n: n, px: px > 0 ? px : null, usd: n > 0 && px > 0 ? n * px : null };
    }).filter((r) => r.date && r.n > 0);
    return rows.length ? { rows: rows, total: num(t.totalRecords) } : null;
  }
  // Tổng mua / bán trên sàn trong `days` ngày. cut = true khi danh sách tải về chưa phủ hết khoảng đó.
  function insSum(ins, today, days) {
    const from = iso(Date.parse(today) - days * DAY), r = { buy: 0, buyN: 0, sell: 0, sellN: 0, plan: 0, cut: ins.total > ins.rows.length && ins.rows[ins.rows.length - 1].date > from };
    ins.rows.forEach((x) => { if (x.date < from) return; if (x.kind === 'buy') { r.buy += x.usd || 0; r.buyN++; } else if (x.kind === 'sell' || x.kind === 'plan') { r.sell += x.usd || 0; r.sellN++; if (x.kind === 'plan') r.plan += x.usd || 0; } });
    return r;
  }

  // ---------- Lịch sự kiện ----------

  const WHEN = { 'time-pre-market': 'pre', 'time-after-hours': 'post' };
  // Báo cáo lợi nhuận một ngày, vốn hóa lớn trước: [{ sym, name, cap, when: 'pre' | 'post' | null, q, eps, n, last }]
  function parseEarn(d) {
    return rowsOf(d).map((r) => ({ sym: tick(r.symbol), name: company(r.name), cap: num(r.marketCap), when: WHEN[r.time] || null, q: month(r.fiscalQuarterEnding), eps: num(r.epsForecast != null ? r.epsForecast : r.eps), n: num(r.noOfEsts), last: num(r.lastYearEPS) }))
      .filter((r) => r.sym).sort((a, b) => (b.cap || 0) - (a.cap || 0));
  }
  // Ngày không hưởng quyền: [{ sym, name, amt, annual, pay }]; bỏ cổ phiếu ưu đãi (tên có "Preferred").
  function parseXd(d) {
    return rowsOf(d && d.calendar).map((r) => ({ sym: tick(r.symbol), name: text(r.companyName), amt: num(r.dividend_Rate), annual: num(r.indicated_Annual_Dividend) || null, pay: day(r.payment_Date) }))
      .filter((r) => r.sym && r.amt > 0 && !/preferred|depositary shares? each|notes due/i.test(r.name)).map((r) => Object.assign(r, { name: company(r.name) }));
  }
  // → { up: [sắp chào bán], priced: [đã định giá], filed: [mới nộp hồ sơ] }, mỗi dòng { sym, name, ex, px, usd, date, spac }.
  function parseIpo(d) {
    const one = (r) => ({ sym: tick(r.proposedTickerSymbol), name: text(r.companyName), ex: text(r.proposedExchange), px: text(r.proposedSharePrice), usd: num(r.dollarValueOfSharesOffered),
      date: day(r.pricedDate || r.expectedPriceDate || r.filedDate), spac: /acquisition|spac\b|blank check/i.test(text(r.companyName)) });
    const L = (t) => rowsOf(t).map(one).filter((r) => r.name && r.date);
    return { up: L(d && d.upcoming && d.upcoming.upcomingTable).sort((a, b) => (a.date < b.date ? -1 : 1)), priced: L(d && d.priced).sort((a, b) => (a.date < b.date ? 1 : -1)), filed: L(d && d.filed).sort((a, b) => (a.date < b.date ? 1 : -1)) };
  }
  // Năm ngày làm việc của tuần chứa `d` (ngày Mỹ) lệch `off` tuần; cuối tuần → tuần kế tiếp.
  function weekDays(d, off) {
    let t = Date.parse(d + 'T00:00:00Z'); const w = new Date(t).getUTCDay();
    t += (w === 0 ? 1 : w === 6 ? 2 : 1 - w) * DAY + (off || 0) * 7 * DAY;
    return [0, 1, 2, 3, 4].map((i) => iso(t + i * DAY));
  }
  // Ngày hiện tại ở New York.
  function usToday(now) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now)); }

  VST.usFund = { COMPANY: COMPANY, KINDS: KINDS, num: num, day: day, month: month, parseFin: parseFin, metrics: metrics, parseSur: parseSur, parseNext: parseNext, parseTgt: parseTgt, parseDiv: parseDiv, parseShort: parseShort, kindOf: kindOf,
    parseIns: parseIns, insSum: insSum, parseEarn: parseEarn, parseXd: parseXd, parseIpo: parseIpo, weekDays: weekDays, usToday: usToday };

  class UsFundSource {
    constructor(o) { o = o || {}; this.us = o.us || new VST.UsSource(); this.mem = {}; }

    // Một lượt gọi: qs 'k=…&s=…' → { r: { khóa: data }, miss }. Giữ 1 giờ trong trang.
    async _get(qs) {
      const hit = this.mem[qs];
      if (hit && Date.now() - hit.at < HOUR) return hit.p;
      const p = this.us._edge('src=nq&' + qs).then((j) => { if (!j || !j.r) throw new Error('nq'); return j; });
      this.mem[qs] = { at: Date.now(), p: p };
      p.then((j) => { if (j.miss && j.miss.length) this.mem[qs].at = Date.now() - HOUR + 60000; }, () => { if (this.mem[qs] && this.mem[qs].p === p) delete this.mem[qs]; });
      return p.catch(() => { throw new VST.DataError('Chưa tải được số liệu công ty Mỹ từ Nasdaq, sẽ thử lại sau.'); });
    }

    // Mọi số liệu của một mã (AAPL, BRK.B): → { fq, fy, sur, next, tgt, div, short, ins, miss: [loại lấy lỗi], noShort }.
    async company(sym) {
      const s = String(sym).toUpperCase(), j = await this._get('k=' + COMPANY.join(',') + '&s=' + encodeURIComponent(s)), g = (k) => j.r[k + '|' + s], today = usToday(Date.now());
      return { fq: parseFin(g('fq')), fy: parseFin(g('fy')), sur: parseSur(g('sur')), next: parseNext(g('next')), tgt: parseTgt(g('tgt')), div: parseDiv(g('div'), today), short: parseShort(g('short')), ins: parseIns(g('ins')), miss: (j.miss || []).map((k) => k.split('|')[0]), today: today };
    }
    // kind 'earn' | 'xd' → [{ d, rows | null (ngày lấy lỗi) }]
    async days(kind, list) {
      const j = await this._get('k=' + kind + '&d=' + list.join(','));
      return list.map((d) => ({ d: d, rows: j.r[kind + '|' + d] === undefined ? null : (kind === 'earn' ? parseEarn : parseXd)(j.r[kind + '|' + d]) }));
    }
    async ipo(m) { const j = await this._get('k=ipo&m=' + m); return parseIpo(j.r['ipo|' + m]); }
  }
  VST.UsFundSource = UsFundSource;
})(typeof window !== 'undefined' ? window : globalThis);
