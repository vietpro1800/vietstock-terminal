// Mẫu TỰ CHẾ theo đúng dạng vst-us?src=sec trả về (không phải số thật), dùng cho tests/us-fund.test.js và tests/preview-us-fund.html?sample=1.
(function (root) {
  const rev = [], net = [], ocf = [], capex = [], op = [], gross = [], Q = [['01-01', '03-31'], ['01-01', '06-30'], ['01-01', '09-30'], ['01-01', '12-31']];
  // Mỗi năm: quý 1–3 ghi cả số quý lẫn lũy kế, quý 4 chỉ có số cả năm. Doanh thu quý = 10, 11, 12, 13 tỷ × hệ số năm.
  [[2023, 1], [2024, 1.1], [2025, 1.2], [2026, 1.3]].forEach(function (y) {
    let s = 0;
    Q.forEach(function (d, i) {
      if (y[0] === 2026 && i === 3) return;
      const v = Math.round((10 + i) * y[1] * 1e9), a = y[0] + '-' + d[0], b = y[0] + '-' + d[1], put = (l, k) => { l.push([a, b, Math.round(s * k)]); if (i > 0 && i < 3) l.push([y[0] + '-' + ['01-01', '04-01', '07-01'][i], b, Math.round(v * k)]); };
      s += v; put(rev, 1); put(gross, 0.6); put(op, 0.3); put(net, y[0] === 2024 ? 0.18 : 0.2);
      ocf.push([a, b, Math.round(s * 0.25)]); capex.push([a, b, Math.round(s * 0.05)]);
    });
  });
  const S = {
    'fin|KO': { s: 'KO', name: 'MAU TU CHE CO', cik: '1', filed: '2026-10-28', form: '10-Q', shares: ['2026-10-26', 4300000000],
      f: { rev: rev, gross: gross, op: op, net: net, eps: [], ocf: ocf, capex: capex, cash: [[null, '2025-12-31', 9e9], [null, '2026-09-30', 1e10]], sinv: [[null, '2026-09-30', 2e9]], debt: [[null, '2026-09-30', 3.5e10]], equity: [[null, '2026-09-30', 3e10]], dil: [['2026-07-01', '2026-09-30', 4320000000]] } },
    'ins|KO': { s: 'KO', from: '2026-02-19', total: 60, read: 40, rows: [
      ['DOE JANE Q', 'EVP & CFO', 'o', '2026-12-09', 'S', 1000, 70, 'D', true], ['DOE JANE Q', 'EVP & CFO', 'o', '2026-12-09', 'S', 3000, 71, 'D', true], ['DOE JANE Q', 'EVP & CFO', 'o', '2026-12-09', 'M', 4000, 50, 'A', true],
      ["O'NEIL SAM", '', 'd', '2026-11-05', 'P', 500, 69.5, 'A', false], ['QUY A', '', 't', '2026-10-20', 'S', 900, 68, 'D', false], ['QUY B', '', 't', '2026-10-20', 'S', 900, 68, 'D', false], ['LEE ANN', 'SVP', 'o', '2026-02-19', 'F', 200, 61, 'D', false], ['LEE ANN', 'SVP', 'o', '2026-02-19', 'A', 5000, null, 'A', false]] },
  };
  if (typeof module !== 'undefined') module.exports = S; else root.US_FUND_SAMPLE = S;
})(typeof window !== 'undefined' ? window : globalThis);
