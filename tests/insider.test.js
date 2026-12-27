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
console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
if (fail) process.exit(1);
