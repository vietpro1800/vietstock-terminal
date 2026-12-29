/* ThảoChi Stock – nhóm ngành tăng bao nhiêu sau từng đáy lớn của VN-Index, tính sẵn bằng giá thật từ khi niêm yết của ~720 mã (tests/bottoms-export.html, cùng cách tính với tab Đáy thị trường của Phòng phân tích).
   Máy chủ không tải nổi ngần ấy giá trong một lượt gọi. Chạy lại trang đó và chép vào đây khi VN-Index có đáy mới được xác nhận. Mỗi dòng: VN-Index tăng %, rồi từng ngành tăng % xếp từ cao xuống. */
(function () {
  const VST = window.VST = window.VST || {}, M = VST.mcp;
  const NAME = { TC: 'Dịch vụ tài chính', DL: 'Du lịch và Giải trí', OT: 'Ô tô và phụ tùng', BD: 'Bất động sản', YT: 'Y tế', TN: 'Tài nguyên Cơ bản', TT: 'Truyền thông', DK: 'Dầu khí', BL: 'Bán lẻ', CN: 'Công nghệ Thông tin', GD: 'Hàng cá nhân & Gia dụng', DN: 'Điện, nước & xăng dầu khí đốt', XD: 'Xây dựng và Vật liệu', HC: 'Hóa chất', TP: 'Thực phẩm và đồ uống', BH: 'Bảo hiểm', NH: 'Ngân hàng', CO: 'Hàng & Dịch vụ Công nghiệp', VT: 'Viễn thông' };
  const LOWS = [
    { peak: '2014-03-24', low: '2014-05-13', est: 1,
      20: '10.6 TC24.5 DL14.1 OT12.9 BD11.4 YT10.8 TN10 TT9.6 DK9.3 BL9.2 CN9.2 GD9.2 DN9.1 XD9.1 HC8.6 TP7.9 BH7.6 NH6.9 CO4.2',
      60: '18.9 DK64.4 TC39.1 BL24 DL23.7 OT22.9 XD20.8 TP20.2 CN19.9 DN19.3 YT19 TN17.8 BH17.1 GD17.1 BD17 CO14.2 TT13.9 HC11 NH9.7',
      120: '17.9 DK102.1 TC63.3 OT46.3 DL43 GD41 XD36.4 TP36.3 DN35.1 BL34.4 CN33.6 BD32.4 YT30.2 CO26.9 TT26.2 BH25.9 TN25.6 HC24.1 NH5.9' },
    { peak: '2014-09-03', low: '2014-12-17', est: 1,
      20: '10.7 DK16.3 NH11.1 XD6.8 YT6.5 BL5.4 TP4.9 CN4.8 TN4.6 DN4.5 DL3.8 HC3.6 OT3.4 TC2.8 GD2 CO1.4 BH1.3 TT1.1 BD1',
      60: '10.4 OT23.5 TT14.8 CN13.7 XD13.2 NH13.2 YT7.8 BH7.6 CO6.8 GD6.6 BL5.7 DN5.2 TP4.9 DL1.7 HC1 BD1 TN0 DK-0.3 TC-3.5',
      120: '16.4 OT62.2 CN32.4 NH30.9 TN18.3 XD16.1 DK15.7 GD15.6 BH15.4 TT13.2 CO10.8 DN9.1 DL7.5 YT5.2 TP3.7 BD3 HC1 TC-1.2 BL-1.7' },
    { peak: '2015-07-14', low: '2015-08-24', est: 1,
      20: '9 DK15 OT13.5 TN12 NH9.3 BD8.1 DL7.6 GD7.6 BH6 XD5.7 CN5.3 HC5.3 DN5 TC4.8 TP3.6 YT3.3 CO2.5 BL1.5 TT-2.3',
      60: '13.8 OT39.9 BH23.1 TN21.9 GD20.8 DL16.7 XD16.5 TP13.3 BD12.3 CO12.1 DK12.1 CN10.5 DN9.9 HC8 NH7 TC5.3 BL5.2 YT4.1 TT-8.4',
      120: '5.1 GD28.3 OT26.1 DL23.4 TN22.1 XD18.1 BD18 TP14.4 HC12.6 CO12 BH11.6 CN10.2 DN7.8 YT7.5 TT5.6 TC0.2 BL-3.1 NH-4.6 DK-20.6' },
    { peak: '2018-04-09', low: '2019-01-03',
      20: '3.7 NH6 DK5.2 TP5 DN3.8 BD3.8 GD3.3 TC2.9 HC2.9 CN2.4 CO2 DL1.5 OT1.2 TN0.8 XD0.4 YT0.2 BH-0.2 TT-2.3 BL-3.9',
      60: '12.4 DK20.7 TC15.3 DN14.6 GD14.1 YT13.9 BD13.9 BH11.6 NH11 HC9.6 OT8.9 TP8.7 TN8.6 CO7.2 CN6.9 XD6.8 DL2.8 BL-1.1 TT-8.2',
      120: '9.4 BD18.5 DN16.9 DK16.3 GD13.8 CN13.2 CO10.8 HC8.6 TC7.6 YT7.5 XD7 TP6.8 TN6.6 NH4.7 BH4.6 DL3.3 BL1.2 OT0.9 TT-11.7' },
    { peak: '2019-11-06', low: '2020-03-24', big: '2018-04-09',
      20: '16.6 BH18.7 DL18.2 DK17.8 HC17.2 GD15.6 BL13.6 YT13.2 TP12.2 BD11.9 VT11 CO9.3 XD8.5 CN7.9 DN7.6 OT7.1 TC5.5 TN5.1 NH5 TT2',
      60: '31.8 TT41.2 DK35.2 TP34.1 BD31.3 HC31.2 DL31 GD29.3 CO26.2 YT26.2 OT26 BL25.7 XD24.6 BH24.5 CN22 NH21.4 TN21.1 VT19.9 TC17.9 DN12.2',
      120: '35.7 BL53.1 HC51.4 XD49.9 TP46 BD45.3 CO43.7 GD38.3 DK37.4 TN35.2 TC34.9 YT32.3 OT32 BH32 VT31.6 CN31 NH26.9 TT26.2 DN19.4 DL17.5' },
    { peak: '2022-01-06', low: '2022-11-15', big: '2022-01-06',
      20: '14.9 TC47.3 DK31.1 BD30.1 XD30 TN25.5 HC25.4 DL25 OT24.7 NH23.4 GD21 CO19.4 BH18.8 TP18 YT16.7 BL14.2 DN13.7 TT12.8 CN12.7 VT10.3',
      60: '14.9 TN41.1 DK40.6 TC40.1 XD31 OT30.8 BH26.5 NH26.3 HC24.3 BD23.3 DL21.9 TP21.4 GD21.2 CO20.9 CN20.4 VT18.3 DN17 BL16.5 YT16.4 TT9.5',
      120: '16.9 TC81.3 TN48.9 DK46.8 BD45.9 OT45.6 XD40.8 YT33.2 NH32.1 GD30.7 TP30.6 HC30.4 CN29.7 CO27.2 BH26.7 VT23.9 DN23.3 DL22.6 TT21.4 BL14.3' },
    { peak: '2023-09-06', low: '2023-10-31',
      20: '6.5 TC22.4 BD10.9 BH9.7 XD8.2 HC8.2 DK7.7 TP7.7 TN7.6 CN7.4 OT6.2 CO5.8 VT5.4 NH4.1 DN3.8 DL2.9 YT2.5 BL2.3 GD1.7 TT-2.3',
      60: '14.1 TC32.5 HC16 NH15.8 TN13.8 XD13.2 TP12.8 BD12.7 CO11.4 DK10 OT9.4 VT9 DL8.5 CN8.4 DN8 BL6.9 YT6.4 BH5.8 GD5.3 TT-2.5',
      120: '17.2 VT46.1 TC35.5 HC23 TN19.1 OT17.8 NH17 DK16.6 BL16 CO15.6 YT15.3 XD15.3 TP15.1 BD13.2 DL12.9 GD12.4 CN10 DN9.8 BH6.3 TT-0.1' },
    { peak: '2025-03-17', low: '2025-04-09',
      20: '17.3 DK18.6 TC17.5 BL17.5 BD17.31 VT17.31 TP16 HC15.9 CO15.4 NH15 OT13.2 XD12.7 DL12.7 GD11.6 YT11.2 DN10.3 CN10.2 BH9.8 TT8.7 TN7.2',
      60: '28.1 BD31.7 NH31.6 DK31.2 BL27.8 TP26.4 TC26.3 TT26.2 HC25.7 OT21.8 VT21.6 GD20.3 CO20.2 XD19.7 CN18.3 BH16.5 DL15.1 YT12.2 DN11.6 TN11.4',
      120: '52.2 TC63.4 NH59.8 BD54.3 XD42.5 DK36.3 BL35.5 TP34.9 GD32.8 CN30.2 HC29.8 CO29.4 OT28.1 TT28.1 BH27.7 DL26.3 TN24.1 YT21.3 VT18.2 DN15.1' },
    { peak: '2026-01-13', low: '2026-03-23',
      20: '15.5 NH9.9 BD8.8 TC8.8 BL8.5 OT6.3 TP5.8 CN5.6 VT5.3 XD4.8 DL4.1 CO3.8 GD3.6 TN3.5 HC2.7 YT1.5 DK1.1 DN0.8 BH0.8 TT-0.9',
      60: '15 NH14 BD11.2 TC11 DL6.3 TP4.6 CO3.4 CN2.7 BL2.7 XD1.1 BH0.5 VT-0.1 GD-0.4 TT-0.6 HC-0.9 DN-1.4 OT-1.5 YT-1.5 TN-1.7 DK-2.2',
      120: '13.8 NH10 BL5.9 DN-0.2 CO-0.8 TP-1.2 BH-1.9 HC-3 DK-3.3 TC-3.4 BD-4.8 TN-5.4 OT-6.5 XD-8 DL-8.1 GD-8.1 CN-9 YT-11.6 TT-11.6 VT-12.1' },
  ];
  // Độ lặp lại của thứ tự ngành giữa các đáy (tương quan hạng trung bình), do trang tính sẵn in ra.
  const AGREE = { 15: { 20: 0.17, 60: 0.01, 120: 0.09 }, 20: { 20: 0.08, 60: -0.11, 120: 0.29 } };
  const r1 = function (v) { return Math.round(v * 10) / 10; };
  const median = function (a) { const s = a.slice().sort(function (x, y) { return x - y; }), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
  const read = function (t) { const p = t.split(' '); return { ref: +p[0], rows: p.slice(1).map(function (x) { return { id: x.slice(0, 2), v: +x.slice(2) }; }) }; };
  function build(q) {
    const used = LOWS.filter(function (l) { return q === 15 || l.big; }), gop = {}, each = used.map(function (l) {
      const sau = {};
      [20, 60, 120].forEach(function (n) { const d = read(l[n]); sau['T+' + n] = { vnindex_pct: d.ref, nganh_tang_pct: d.rows.reduce(function (o, r) { o[NAME[r.id]] = r1(r.v); return o; }, {}) }; });
      return { dinh: q === 20 ? l.big : l.peak, day: l.low, vnindex_uoc_tinh: !!l.est, sau: sau };
    });
    [20, 60, 120].forEach(function (n) {
      const by = {}, ds = used.map(function (l) { return read(l[n]); });
      ds.forEach(function (d) { d.rows.forEach(function (r, k) { const o = by[r.id] = by[r.id] || { v: [], ex: [], first: 0, beat: 0 }; o.v.push(r.v); o.ex.push(r.v - d.ref); if (k + 1 <= d.rows.length / 3) o.first++; if (r.v > d.ref) o.beat++; }); });
      gop['T+' + n] = { so_day: used.length, vnindex_trung_vi_pct: r1(median(ds.map(function (d) { return d.ref; }))), do_lap_lai: AGREE[q][n],
        nganh: Object.keys(by).map(function (id) { const o = by[id]; return { nganh: NAME[id], tang_trung_vi_pct: r1(median(o.v)), hon_vnindex_trung_vi: r1(median(o.ex)), so_lan_dan_dau: o.first, so_lan_hon_vnindex: o.beat, so_day: o.v.length }; }).sort(function (a, b) { return b.hon_vnindex_trung_vi - a.hon_vnindex_trung_vi; }) };
    });
    return { gop_cac_day: gop, tung_day: each };
  }
  M.bottoms = { at: '2026-12-28', sets: { 20: build(20), 15: build(15) },
    note: 'Chia tiền đều cho mọi mã của ngành (đủ thanh khoản) tại ngày VN-Index tạo đáy rồi giữ T+20, T+60, T+120 phiên. Dẫn đầu là nằm trong một phần ba ngành tăng mạnh nhất. Độ lặp lại gần 0 nghĩa là thứ tự ngành mỗi lần một khác, không dùng để đoán lần sau. VN-Index trước 24/8/2017 là chỉ số ước tính từ giá từng mã.' };
})();
