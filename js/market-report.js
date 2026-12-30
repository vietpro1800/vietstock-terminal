// Số liệu báo cáo thị trường: gộp bản tin phiên, nhiệt kế, nhịp thị trường, RS. Hàm thuần, chạy được trong Node.
// Từ 30/12/2026 chỉ công cụ ban_tin (mục bao_cao) của máy chủ MCP dùng; trên web nút này đã thay bằng Báo cáo kỹ thuật VN-Index (js/report-sheet.js).
// build(d) với d = { bul: dữ liệu của VST.bulletin.build, health: VST.marketHealth.build | null, timing: VST.marketTiming.run | null, rs: VST.rsRating.build | null, created } → r | null.
window.VST = window.VST || {};

(function () {
  function build(d) {
    const b = d && d.bul && VST.bulletin.build(d.bul);
    if (!b) return null;
    const r = Object.assign({}, d, { b: b, date: Date.parse(d.bul.date + 'T00:00:00Z') / 1000 });
    r.rsTop = d.rs ? VST.rsRating.pick(d.rs, { view: 'top', min: d.rs.rows.some((x) => x.value > 0) ? 5e9 : 0, max: 8 }) : [];
    r.rsSec = d.rs ? d.rs.sectors.slice(0, 4) : [];
    return r;
  }

  VST.marketReport = { build: build };
})();
