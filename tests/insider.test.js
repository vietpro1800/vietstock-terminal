// Kiểm thử bộ đọc công bố lãnh đạo, cổ đông lớn mua bán (js/insider.js): node tests/insider.test.js
// Bản ghi mẫu chép từ công bố thật ngày 23–25/12/2026 (API finfo VNDirect).
const path = require('path');
require(path.join(__dirname, '..', 'js', 'insider.js'));
const I = globalThis.VST.insider;
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + e.message); } }
function eq(a, b, m) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m || '') + ' mong đợi ' + y + ', nhận ' + x); }
const rec = (type, title, html, x) => Object.assign({ newsId: '1', newsType: type, newsTitle: title, newsDate: '2026-12-25', newsTime: '14:53:00', newsSource: 'UPCOM', tagCodes: title.slice(0, 3), newsUrl: 'https://hnx.vn/a.html', newsContent: '<div class="news-content">' + html + '</div>' }, x || {});
const REG = 'investor_trans_register', DONE = 'investor_transaction';

test('HNX đăng ký bán: đủ số, tỷ lệ, ngày', () => {
  const o = I.parse(rec(REG, 'FRM: Nguyễn Thị Hoa - Trưởng Ban kiểm soát - đăng ký bán 530.000 CP', '- Tên cá nhân thực hiện giao dịch: Nguyễn Thị Hoa <br/>- Chức vụ hiện nay tại TCNY: Trưởng Ban kiểm soát<br/>- Mã chứng khoán: FRM<br/>- Số lượng cổ phiếu nắm giữ trước khi thực hiện giao dịch: 530.000 CP (tỷ lệ 4,53%) <br/>- Số lượng cổ phiếu đăng ký bán: 530.000 CP<br/>- Mục đích thực hiện giao dịch: Giảm tỷ lê sở hữu <br/>- Phương thức giao dịch: Thoả thuận<br/>- Ngày dự kiến bắt đầu giao dịch: 29/12/2026<br/>- Ngày dự kiến kết thúc giao dịch: 20/01/2027.'));
  eq([o.s, o.k, o.side, o.reg, o.a, o.ap, o.f, o.z, o.who, o.role, o.kind, !!o.need], ['FRM', 'reg', 'sell', 530000, 530000, 4.53, '2026-12-29', '2027-01-20', 'Nguyễn Thị Hoa', 'Trưởng Ban kiểm soát', 'in', false]);
});
test('HNX đã bán hết: còn 0 cổ phiếu', () => {
  const o = I.parse(rec(DONE, 'BMF: Lê Minh Khuê - Ủy viên HĐQT - đã bán 48.600 CP', '- Tên cá nhân thực hiện giao dịch: Lê Minh Khuê<br/>- Chức vụ hiện nay tại TCNY: Ủy viên HĐQT<br/>- Số lượng cổ phiếu nắm giữ trước khi thực hiện giao dịch: 48.600 CP (tỷ lệ 0,31%)<br/>- Số lượng cổ phiếu đăng ký bán: 48.600 CP<br/>- Số lượng cổ phiếu đã bán: 48.600 CP <br/>- Số lượng cổ phiếu nắm giữ sau khi thực hiện giao dịch: 0 CP (tỷ lệ 0%)<br/>- Ngày bắt đầu giao dịch: 23/12/2026<br/>- Ngày kết thúc giao dịch: 23/12/2026.'));
  eq([o.k, o.side, o.reg, o.did, o.a, o.b, o.bp, o.odd], ['done', 'sell', 48600, 48600, 48600, 0, 0, undefined]);
});
test('tổ chức liên quan: không lấy nhầm số của người liên quan', () => {
  const o = I.parse(rec(REG, 'DVN: CTCP SAM HOLDINGS - người có liên quan đến Ủy viên Hội đồng quản trị - đăng ký bán 11.385.100 CP', '- Tên tổ chức thực hiện giao dich: CTCP SAM HOLDINGS<br/>\r\n- Số lượng cổ phiếu nắm giữ trước khi thực hiện giao dịch: 11.385.100 CP (tỷ lệ 4,8%)<br/>\r\n- Tên của người có liên quan tại TCNY: Hoàng Lê Sơn<br/>\r\n- Chức vụ hiện nay của NCLQ tại tổ chức niêm yết: Ủy viên HĐQT<br/>\r\n- Chức vụ hiện nay của NCLQ tại tổ chức thực hiện giao dịch: Ủy viên HĐQT<br/>\r\n- Số lượng cổ phiếu NCLQ đang nắm giữ: 0 CP (tỷ lệ 0%)<br/>\r\n- Số lượng cổ phiếu đăng ký bán: 11.385.100 CP<br/>'));
  eq([o.who, o.org, o.kind, o.via, o.viaRole, o.a, o.reg, o.side], ['CTCP SAM HOLDINGS', 1, 'rel', 'Hoàng Lê Sơn', 'Ủy viên HĐQT', 11385100, 11385100, 'sell']);
});
test('HOSE: chỉ có tên và loại, không đoán số', () => {
  const h = (t, title, c) => I.parse(rec(t, title, '', { newsSource: 'HOSE', newsContent: '<p>' + c + '</p>' }));
  let o = h(DONE, 'HPG: Báo cáo kết quả giao dịch cổ phiếu của Người nội bộ Đặng Ngọc Khánh', 'Đặng Ngọc Khánh báo cáo kết quả giao dịch cổ phiếu của Người nội bộ Công ty Cổ phần Tập đoàn Hòa Phát như sau:');
  eq([o.who, o.k, o.kind, o.side, o.need, o.reg, o.did], ['Đặng Ngọc Khánh', 'done', 'in', null, 1, undefined, undefined]);
  o = h(DONE, 'DXS: Báo cáo về ngày không còn là cổ đông lớn CTCP New Co Investment', 'CTCP New Co Investment báo cáo về ngày không còn là cổ đông lớn Công ty Cổ phần Dịch vụ Bất động sản Đất Xanh như sau:');
  eq([o.who, o.k, o.turn, o.kind, o.org], ['CTCP New Co Investment', 'own', 'out', 'big', 1]);
  o = h(REG, 'DHC: Thông báo giao dịch cổ phiếu của người nội bộ Lê Bá Phương, Nguyễn Quốc Bình', 'Lê Bá Phương, Nguyễn Quốc Bình thông báo giao dịch cổ phiếu của người nội bộ Công ty Cổ phần Đông Hải Bến Tre như sau:');
  eq([o.who, o.k], ['Lê Bá Phương, Nguyễn Quốc Bình', 'reg']);
  o = h(DONE, 'HAX: Báo cáo kết quả giao dịch mua lại cổ phiếu', 'Công ty Cổ phần Dịch vụ Ô tô Hàng Xanh công bố Báo cáo kết quả giao dịch mua lại cổ phiếu như sau:');
  eq([o.kind, o.side, o.need], ['co', 'buy', 1]);
  o = h(DONE, 'E1VFVN30: Báo cáo kết quả giao dịch chứng chỉ quỹ của tổ chức có liên quan đến người nội bộ CTCP Chứng khoán Thành phố Hồ Chí Minh', 'CTCP Chứng khoán Thành phố Hồ Chí Minh báo cáo kết quả giao dịch chứng chỉ quỹ');
  eq([o.s, o.kind], ['E1VFVN30', 'fund']);
});
test('đăng ký nhưng không giao dịch được: hướng theo đăng ký, đã làm 0', () => {
  const o = I.parse(rec(DONE, 'ABC: Trần A - Giám đốc - đã bán 0 CP', '- Tên cá nhân thực hiện giao dịch: Trần A<br/>- Số lượng cổ phiếu nắm giữ trước khi thực hiện giao dịch: 550.000 CP<br/>- Số lượng cổ phiếu đăng ký bán: 100.000 CP<br/>- Số lượng cổ phiếu đã bán: 0 CP<br/>- Số lượng cổ phiếu nắm giữ sau khi thực hiện giao dịch: 550.000 CP'));
  eq([o.side, o.reg, o.did, o.odd, o.need], ['sell', 100000, 0, undefined, undefined]);
});
test('trước ± đã giao dịch lệch sau thì ghi cờ, không tự sửa', () => {
  const o = I.parse(rec(DONE, 'ABC: Trần A - Giám đốc - đã mua 10.000 CP', '- Số lượng cổ phiếu nắm giữ trước khi thực hiện giao dịch: 5.000 CP<br/>- Số lượng cổ phiếu đã mua: 10.000 CP<br/>- Số lượng cổ phiếu nắm giữ sau khi thực hiện giao dịch: 25.000 CP'));
  eq([o.who, o.did, o.b, o.odd], ['Trần A', 10000, 25000, 1]);
});
test('đọc số kiểu Việt Nam', () => { eq(I.qty('1.234.567 CP (tỷ lệ 12,5%)'), [1234567, 12.5]); eq(I.qty('800 CP'), [800, null]); eq(I.qty('0 CP (tỷ lệ 0%)'), [0, 0]); eq(I.qty('không'), [null, null]); });
test('cổ đông: giữ dòng mới nhất, ưu tiên chức vụ', () => {
  const l = I.parseHolders([{ shareholderName: 'Phan A', roleType: 'Nhóm cổ đông lớn', numberOfShares: 10, ownershipPct: 1, effectiveDate: '2025-06-26' }, { shareholderName: 'Phan A', roleType: 'Vợ của Chủ tịch HĐQT', numberOfShares: 10, ownershipPct: 1, effectiveDate: '2025-06-26' }, { shareholderName: 'Lê B', roleType: 'Cổ đông lớn', numberOfShares: 99, ownershipPct: 9, effectiveDate: '2024-01-01' }, { shareholderName: 'Lê B', roleType: 'Cổ đông lớn', numberOfShares: 50, ownershipPct: 5, effectiveDate: '2026-01-01' }]);
  eq(l.map((h) => [h.n, h.r, h.q]), [['Lê B', 'Cổ đông lớn', 50], ['Phan A', 'Vợ của Chủ tịch HĐQT', 10]]);
  eq(I.holderOf(l, 'LÊ  B').q, 50); eq(I.nameKey('Công ty Cổ phần SAM') === I.nameKey('CTCP SAM'), true);
});
test('cộng: bỏ ESOP, mua lại, bản thiếu số đếm riêng', () => {
  const z = I.sum([{ d: '2026-12-20', k: 'reg', side: 'buy', reg: 100, kind: 'in' }, { d: '2026-12-20', k: 'done', side: 'sell', did: 40, kind: 'rel' }, { d: '2026-12-20', k: 'own', side: 'buy', did: 7, kind: 'big' }, { d: '2026-12-20', k: 'reg', side: 'buy', reg: 5, issue: 1, kind: 'in' }, { d: '2026-12-20', k: 'done', need: 1, kind: 'in' }, { d: '2026-01-01', k: 'reg', side: 'buy', reg: 900, kind: 'in' }], '2026-12-01');
  eq([z.regBuy, z.nRegBuy, z.sell, z.nSell, z.buy, z.need, z.n], [100, 1, 40, 1, 7, 1, 4]);
});
test('tiêu đề không có nội dung: vẫn lấy đúng tên, không lấy chữ chung chung', () => {
  const n = (t) => I.parse(rec(DONE, t, '.')).who;
  eq(n('GGG: Báo cáo về ngày trở thành cổ đông lớn - Nguyễn Hà Đức'), 'Nguyễn Hà Đức');
  eq(n('HAM: Báo cáo kết quả giao dịch quyền mua cổ phiếu -Nguyễn Chiến Mạnh, Nguyễn Thị Liên'), 'Nguyễn Chiến Mạnh, Nguyễn Thị Liên');
  eq(n('PRC: Bất thường khác: Báo cáo kết quả giao dịch cổ phiếu của người nội bộ - Trần Quang Tuấn'), 'Trần Quang Tuấn');
  eq(n('PRC: Thông báo giao dịch cổ phiếu của người nội bộ - - Nguyễn Tất Long'), 'Nguyễn Tất Long');
  eq(n('GLT: Thông báo kết quả giao dịch cổ phiếu ESOP của người nội bộ và người có liên quan'), '');
  eq(n('NVB: Thông báo giao dịch cổ phiếu của người nội bộ và người có liên quan của người nội bộ'), '');
  eq(n('LMC: Báo cáo về ngày trở thành cổ đông lớn của Công ty TNHH MTV Quản lý Quỹ Ngân hàng TMCP Công thương Việt Nam'), 'Công ty TNHH MTV Quản lý Quỹ Ngân hàng TMCP Công thương Việt Nam');
  eq(n('POM: Báo cáo kết quả giao dịch cổ phiếu của Công ty TNHH Thương mại và Sản xuất Thép Việt - Người có liên quan đến Chủ tịch Hội đồng quản trị'), 'Công ty TNHH Thương mại và Sản xuất Thép Việt');
  const o = I.parse(rec(DONE, 'VTD: Đính chính Báo cáo kết quả giao dịch cổ phiếu của Ông Trần Văn Tuấn, Chủ tịch Hội đồng quản trị', '.'));
  eq([o.who, o.role, o.fix], ['Trần Văn Tuấn', 'Chủ tịch Hội đồng quản trị', 1]);
  eq(n('LMC: Báo cáo kết quả giao dịch cổ phiếu của ông Nguyễn Phúc Lợi – Chủ tịch Hội đồng quản trị'), 'Nguyễn Phúc Lợi');
  eq(n('GGG: Báo cáo về thay đổi sở hữu của CĐL - Trần Bích Hậu'), 'Trần Bích Hậu');
  const q = I.parse(rec(DONE, 'CCR: Báo cáo kết quả giao dịch bán cổ phiếu quỹ', '.')); eq([q.kind, q.side], ['co', 'sell']);
});
test('các mục dính liền một dòng vẫn tách được', () => {
  const o = I.parse(rec(DONE, 'C69: Đào Đức Chính không còn là cổ đông lớn', '- Tên cá nhân thực hiện giao dịch: Đào Đức Chính- Mã chứng khoán: C69<br/>- Số lượng cổ phiếu nắm giữ trước khi thực hiện giao dịch: 3.104.600 CP (tỷ lệ 5,02%)- Số lượng cổ phiếu nắm giữ sau khi thực hiện giao dịch: 3.061.900 CP (tỷ lệ 4,95%)'));
  eq([o.who, o.turn, o.side, o.did, o.bp], ['Đào Đức Chính', 'out', 'sell', 42700, 4.95]);
});
test('đang nắm: quy đổi theo lần chia cổ phiếu, lấy số mới trong công bố, bỏ cổ đông lớn cũ', () => {
  const l = I.mergeHolders([{ n: 'Trần Đình Long', r: 'Chủ tịch HĐQT', q: 1.65e9, p: 19.5429, d: '2024-05-23' }, { n: 'VOF', r: 'Cổ đông lớn', q: 2e8, p: 2.59, d: '2022-06-17' }, { n: 'Lê B', r: 'Phó TGĐ', q: 100, p: 1, d: '2026-06-01' }],
    [{ d: '2026-12-10', z: '2026-12-09', t: '', id: '9', who: 'Lê B', b: 40, bp: 0.4 }, { d: '2026-12-01', t: '', id: '8', who: 'Quỹ C', org: 1, b: 500, bp: 6 }], [{ type: 'STOCKDIV', effectiveDate: '2025-06-26', ratio: 20 }, { type: 'STOCKDIV', effectiveDate: '2026-05-25', ratio: 10 }, { type: 'KINDDIV', effectiveDate: '2024-05-23', ratio: 10 }], '2026-12-27');
  eq(l.map((h) => [h.n, h.q, h.p == null ? null : +h.p.toFixed(1), h.est || 0, h.src || 0]), [['Trần Đình Long', 2178000000, 25.8, 1, 0], ['Quỹ C', 500, 6, 0, 1], ['Lê B', 40, 0.4, 0, 1]]);
});
test('đợt đăng ký đang ở đâu', () => { const o = { k: 'reg', f: '2026-12-29', z: '2027-01-20' }; eq([I.phase(o, '2026-12-27'), I.phase(o, '2027-01-05'), I.phase(o, '2027-01-21'), I.phase({ k: 'done', z: '2026-01-01' }, '2026-12-27')], ['wait', 'on', 'end', '']); });
// ---- Số của HOSE từ bảng Vietcap (dòng mẫu chép từ nguồn 29/12/2026) ----
const H = (title, x) => I.parse(rec(DONE, title, 'Tệp đính kèm', Object.assign({ newsSource: 'HOSE', tagCodes: title.slice(0, 3) }, x)));
const IQ = (x) => Object.assign({ publicDate: '2026-12-24T00:00:00', startDate: '2026-11-25T00:00:00', endDate: '2026-12-22T00:00:00', actionTypeCode: 'S', tradeStatusVi: 'Đã thực hiện xong', shareRegister: 108468, shareAcquire: -108468, shareBeforeTrade: 4465468, shareAfterTrade: 4357000, ownershipAfterTrade: 0.0015, traderNameVi: 'Nguyễn Tuấn Cường' }, x);
test('HOSE: điền số đúng người, đúng loại, đúng ngày; không sửa danh sách cũ', () => {
  const o = H('SSB: Báo cáo kết quả giao dịch cổ phiếu của Người nội bộ Nguyễn Tuấn Cường'); eq([o.need, o.x], [1, 'HOSE']); eq(I.lacking([o, o]), ['SSB']);
  const l = I.fill([o], { SSB: [IQ()] }); eq([l[0].side, l[0].reg, l[0].did, l[0].a, l[0].b, l[0].bp, l[0].need, l[0].src, l[0].odd], ['sell', 108468, 108468, 4465468, 4357000, 0.15, undefined, 'iq', undefined]); eq(o.need, 1);
  [{ publicDate: '2026-12-10T00:00:00' }, { traderNameVi: 'Nguyễn Tuấn' }, { traderNameVi: 'Nguyễn Tuấn Cường Em' }, { tradeStatusVi: 'Đăng ký' }].forEach((x) => eq(I.fill([o], { SSB: [IQ(x)] })[0].need, 1, JSON.stringify(x)));
  eq(I.fill([o], {})[0].need, 1); eq(I.fill([o], { SSB: [] })[0].need, 1);
});
test('HOSE: số 0 của nguồn là thiếu, trừ khi trước bằng sau', () => {
  eq(I.iqRow(IQ({ shareAcquire: 0, shareAfterTrade: 0 })), null); eq(I.iqRow(IQ({ shareAcquire: 0, shareBeforeTrade: 0, shareAfterTrade: 0 })), null);
  eq(I.iqRow(IQ({ shareAcquire: 0, shareAfterTrade: 4465468 })).did, 0); eq(I.iqRow(IQ({ actionTypeCode: '' })), null); eq(I.iqRow(null), null);
  const r = I.iqRow(IQ({ shareAfterTrade: 0, ownershipAfterTrade: 0 })); eq([r.did, r.a, r.b], [108468, 4465468, undefined]);
});
test('HOSE: công bố nhiều người thì tách từng người, người chưa có số vẫn để thiếu', () => {
  const o = H('ABC: Báo cáo kết quả giao dịch cổ phiếu của người nội bộ - Lê Văn An, Trần Thị Bình'); eq(o.who, 'Lê Văn An, Trần Thị Bình');
  const l = I.fill([o], { ABC: [IQ({ traderNameVi: 'Lê Văn An' })] }); eq(l.map((x) => [x.who, x.did, x.need]), [['Lê Văn An', 108468, undefined], ['Trần Thị Bình', undefined, 1]]);
});
test('HOSE: hai công bố gần ngày của một người không dùng chung một dòng; vừa mua vừa bán thì đủ hai dòng', () => {
  const o = H('ABC: Báo cáo kết quả giao dịch cổ phiếu của người nội bộ - Lê Văn An'), p = Object.assign({}, o, { id: '2', d: '2026-12-23' }), r = IQ({ traderNameVi: 'Lê Văn An', publicDate: '2026-12-25' });
  eq(I.fill([o, p], { ABC: [r] }).map((x) => [x.d, x.did]), [['2026-12-25', 108468], ['2026-12-23', undefined]]);
  const buy = Object.assign({}, r, { actionTypeCode: 'B', shareAcquire: 500, shareBeforeTrade: 100, shareAfterTrade: 600 });
  eq(I.fill([o], { ABC: [r, r, buy] }).map((x) => [x.side, x.did]), [['sell', 108468], ['buy', 500]]);
  eq(I.fill([o, Object.assign({}, o, { id: '3' })], { ABC: [r, buy] }).map((x) => x.need), [1, 1]);
});
test('HOSE: tổ chức viết khác dạng vẫn khớp, vợ chồng ghi rõ của ai', () => {
  const o = H('NVL: Báo cáo kết quả giao dịch cổ phiếu của Công ty Cổ phần Diamond Properties - Người có liên quan');
  eq(I.fill([o], { NVL: [IQ({ traderNameVi: '', traderOrganNameVi: 'CTCP Diamond Properties' })] })[0].did, 108468);
  const m = Object.assign({}, o, { who: 'Công ty TNHH MTV Quản lý Quỹ Ngân hàng TMCP Á Châu' }); eq(I.fill([m], { NVL: [IQ({ traderNameVi: '', traderOrganNameVi: 'Công ty TNHH Một thành viên Quản lý Quỹ Ngân hàng Thương mại Cổ phần Á Châu' })] })[0].did, 108468);
  const r = I.iqRow(IQ({ roleNameVi: 'Vợ Ngô Hà Bắc', relativeNameVi: 'Ngô Hà Bắc' })); eq([r.rel, r.via], ['Vợ', 'Ngô Hà Bắc']);
});
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
