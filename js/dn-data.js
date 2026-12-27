/* Đế Chế Việt (tên cũ Dựng Nước) — luật chơi: đời, công trình, quân, công nghệ, dân tộc. Mọi con số là của game này (tự cân bằng bằng máy đấu máy).
   Không có DOM, chạy được trong Node. Thời gian tính bằng giây, đổi ra nhịp (10 nhịp / giây) ở dn-sim.js. */
(function (root) {
  'use strict';
  const RES = ['f', 'w', 's', 'g'];
  const RES_NAMES = { f: 'Lương thực', w: 'Gỗ', s: 'Đá', g: 'Vàng' };
  const AGES = [null,
    { n: 'Thời Đá Cũ', short: 'Đá Cũ' },
    { n: 'Thời Đá Mới', short: 'Đá Mới' },
    { n: 'Thời Đồ Đồng', short: 'Đồ Đồng' },
    { n: 'Thời Đồ Sắt', short: 'Đồ Sắt' }];

  // Địa hình. land: người đi được; water: thuyền đi được; build: xây được.
  const TERR = [
    { id: 'grass', n: 'Cỏ', land: 1, build: 1 },
    { id: 'dry', n: 'Đất khô', land: 1, build: 1 },
    { id: 'sand', n: 'Bãi cát', land: 1, build: 1 },
    { id: 'forest', n: 'Nền rừng', land: 1, build: 1 },
    { id: 'shallow', n: 'Nước cạn', land: 1 },
    { id: 'water', n: 'Nước', water: 1 },
    { id: 'deep', n: 'Nước sâu', water: 1 },
  ];

  /* Quân. Mỗi dòng (line) có 1–3 cấp; nâng cấp bằng công nghệ đổi cả quân đang có.
     cls: nhóm nhận hiệu ứng; atk + at ('m' chém, 'p' tên, 's' đá); rl giây mỗi đòn; rg tầm (ô); ar [giáp chém, giáp tên]; sp ô/giây; r bán kính (phần nghìn ô). */
  const U = {
    vil: { cls: ['vil'], from: 'tc', age: 1, cost: { f: 50 }, tt: 19, los: 5, r: 260, key: 'Q', lv: [{ n: 'Dân', hp: 28, atk: 3, at: 'm', rl: 1.5, ar: [0, 0], sp: 1.12 }],
      d: 'Khai thác, xây nhà, sửa nhà. Đánh được thú, đánh quân thì yếu.' },
    club: { cls: ['inf', 'mil'], from: 'barracks', age: 1, cost: { f: 48 }, tt: 24, los: 5, r: 280, key: 'Q', lv: [
      { n: 'Lính Chùy', hp: 42, atk: 3, at: 'm', rl: 1.4, ar: [0, 0], sp: 1.15 },
      { n: 'Lính Rìu', hp: 54, atk: 6, at: 'm', rl: 1.4, ar: [0, 0], sp: 1.15 }], d: 'Bộ binh rẻ, có từ đầu trận.' },
    sling: { cls: ['foot', 'arch', 'mil'], from: 'barracks', age: 2, cost: { f: 38, s: 12 }, tt: 23, los: 6, r: 260, key: 'W', lv: [
      { n: 'Lính Ném Đá', hp: 28, atk: 2, at: 'p', rl: 1.4, rg: 4.5, ar: [0, 2], sp: 1.15, bn: { arch: 3, tower: 5 } }], d: 'Khắc cung thủ và chòi canh.' },
    sword: { cls: ['inf', 'mil'], from: 'barracks', age: 3, cost: { f: 36, g: 16 }, tt: 25, los: 5, r: 280, key: 'E', lv: [
      { n: 'Kiếm Ngắn', hp: 62, atk: 8, at: 'm', rl: 1.4, ar: [1, 0], sp: 1.15 },
      { n: 'Kiếm Bản Rộng', hp: 72, atk: 10, at: 'm', rl: 1.4, ar: [1, 0], sp: 1.15 },
      { n: 'Trường Kiếm', hp: 86, atk: 12, at: 'm', rl: 1.4, ar: [2, 1], sp: 1.15 },
      { n: 'Cấm Vệ', hp: 150, atk: 15, at: 'm', rl: 1.4, ar: [2, 1], sp: 1.15 }], d: 'Bộ binh chủ lực, hợp phá nhà.' },
    bow: { cls: ['foot', 'arch', 'mil'], from: 'archery', age: 2, cost: { f: 40, w: 22 }, tt: 28, los: 7, r: 260, key: 'Q', lv: [
      { n: 'Cung Thủ', hp: 36, atk: 3, at: 'p', rl: 1.4, rg: 5, ar: [0, 0], sp: 1.15 },
      { n: 'Cung Trường', hp: 42, atk: 4, at: 'p', rl: 1.4, rg: 6, ar: [0, 0], sp: 1.15 },
      { n: 'Cung Sừng', hp: 48, atk: 5, at: 'p', rl: 1.4, rg: 7, ar: [0, 0], sp: 1.15 }], d: 'Đánh xa, sợ kỵ binh áp sát.' },
    carch: { cls: ['char', 'arch', 'mil'], from: 'archery', age: 3, need: 'wheel', cost: { f: 42, w: 66 }, tt: 38, los: 8, r: 420, key: 'W', lv: [
      { n: 'Xa Tiễn', hp: 72, atk: 4, at: 'p', rl: 1.4, rg: 7, ar: [0, 0], sp: 1.85, conv: 40 }], d: 'Xe ngựa bắn cung, nhanh, khó bị chiêu hàng.' },
    harch: { cls: ['cav', 'arch', 'mil'], from: 'archery', age: 4, cost: { f: 52, g: 64 }, tt: 38, los: 8, r: 380, key: 'E', lv: [
      { n: 'Kỵ Cung', hp: 62, atk: 7, at: 'p', rl: 1.5, rg: 7, ar: [0, 1], sp: 2.0 },
      { n: 'Kỵ Cung Nặng', hp: 88, atk: 8, at: 'p', rl: 1.5, rg: 7, ar: [1, 2], sp: 2.0 }], d: 'Cung thủ cưỡi ngựa, cơ động nhất.' },
    earch: { cls: ['eleph', 'arch', 'mil'], from: 'archery', age: 4, cost: { f: 170, g: 58 }, tt: 48, los: 8, r: 520, key: 'R', lv: [
      { n: 'Tượng Cung', hp: 560, atk: 5, at: 'p', rl: 1.4, rg: 7, ar: [0, 0], sp: 0.9 }], d: 'Voi chở cung thủ, trâu bò nhưng chậm.' },
    scout: { cls: ['cav', 'mil'], from: 'stable', age: 2, cost: { f: 88 }, tt: 28, los: 9, r: 380, key: 'Q', lv: [
      { n: 'Trinh Kỵ', hp: 62, atk: 3, at: 'm', rl: 1.4, ar: [0, 0], sp: 2.0 }], d: 'Dò đường, bắt dân lẻ.' },
    cav: { cls: ['cav', 'mil'], from: 'stable', age: 3, cost: { f: 68, g: 78 }, tt: 38, los: 7, r: 380, key: 'W', lv: [
      { n: 'Kỵ Binh', hp: 145, atk: 8, at: 'm', rl: 1.4, ar: [0, 0], sp: 1.95, bn: { foot: 4, inf: 2 } },
      { n: 'Trọng Kỵ', hp: 155, atk: 10, at: 'm', rl: 1.4, ar: [1, 1], sp: 1.95, bn: { foot: 4, inf: 2 } },
      { n: 'Thiết Kỵ', hp: 185, atk: 13, at: 'm', rl: 1.4, ar: [3, 1], sp: 1.95, bn: { foot: 4, inf: 2 } }], d: 'Nhanh và khỏe, khắc bộ binh, cung thủ.' },
    chariot: { cls: ['char', 'mil'], from: 'stable', age: 3, need: 'wheel', cost: { f: 38, w: 62 }, tt: 38, los: 7, r: 420, key: 'E', lv: [
      { n: 'Chiến Xa', hp: 102, atk: 7, at: 'm', rl: 1.4, ar: [0, 0], sp: 1.9, conv: 40, bn: { priest: 12 } },
      { n: 'Xa Lưỡi Hái', hp: 122, atk: 9, at: 'm', rl: 1.4, ar: [1, 1], sp: 1.9, conv: 40, bn: { priest: 12 }, splash: 700 }], d: 'Không tốn vàng, khắc thầy tế.' },
    eleph: { cls: ['eleph', 'mil'], from: 'stable', age: 4, cost: { f: 165, g: 42 }, tt: 48, los: 5, r: 520, key: 'R', lv: [
      { n: 'Voi Chiến', hp: 580, atk: 15, at: 'm', rl: 1.6, ar: [0, 0], sp: 0.9, splash: 800, bn: { bld: 6 } },
      { n: 'Voi Bọc Giáp', hp: 600, atk: 18, at: 'm', rl: 1.6, ar: [2, 2], sp: 0.95, splash: 800, bn: { bld: 14 } }], d: 'Giẫm cả đám quân, phá nhà tốt. Chậm, sợ thầy tế.' },
    phal: { cls: ['inf', 'spear', 'mil'], from: 'academy', age: 3, cost: { f: 62, g: 42 }, tt: 34, los: 5, r: 290, key: 'Q', lv: [
      { n: 'Giáo Binh', hp: 115, atk: 15, at: 'm', rl: 1.5, ar: [4, 0], sp: 0.88, bn: { cav: 5, eleph: 8 } },
      { n: 'Giáo Trận', hp: 125, atk: 18, at: 'm', rl: 1.5, ar: [6, 1], sp: 0.88, bn: { cav: 6, eleph: 10 } },
      { n: 'Giáp Trận', hp: 158, atk: 26, at: 'm', rl: 1.5, ar: [7, 1], sp: 0.92, bn: { cav: 7, eleph: 12 } }], d: 'Bộ binh nặng, chậm, đánh gần mạnh nhất. Sợ cung và máy bắn đá.' },
    stone: { cls: ['siege', 'mil'], from: 'siege', age: 3, cost: { w: 172, g: 76 }, tt: 56, los: 9, r: 460, key: 'Q', lv: [
      { n: 'Máy Ném Đá', hp: 72, atk: 45, at: 's', rl: 5, rg: 9.5, min: 2, ar: [0, 3], sp: 0.8, splash: 900, bn: { bld: 30 } },
      { n: 'Máy Bắn Đá', hp: 76, atk: 55, at: 's', rl: 5, rg: 11.5, min: 2, ar: [0, 3], sp: 0.8, splash: 1200, bn: { bld: 40 } },
      { n: 'Máy Bắn Đá Lớn', hp: 150, atk: 58, at: 's', rl: 4.6, rg: 12.5, min: 2, ar: [0, 4], sp: 0.8, splash: 1500, bn: { bld: 50 } }], d: 'Phá thành, bắn vỡ cả đám quân. Đá rơi trúng quân mình cũng đau.' },
    balls: { cls: ['siege', 'mil'], from: 'siege', age: 4, cost: { w: 96, g: 76 }, tt: 48, los: 9, r: 420, key: 'W', lv: [
      { n: 'Nỏ Máy', hp: 56, atk: 36, at: 'p', rl: 3, rg: 9, min: 1, ar: [0, 1], sp: 0.85, bn: { bld: 14 } },
      { n: 'Nỏ Liên Hoàn', hp: 80, atk: 38, at: 'p', rl: 1.6, rg: 10, min: 1, ar: [0, 1], sp: 0.85, bn: { bld: 14 } }], d: 'Tên lớn xuyên giáp, bắn từng quân rất đau.' },
    priest: { cls: ['priest', 'mil'], from: 'temple', age: 3, cost: { g: 118 }, tt: 48, los: 11, r: 260, key: 'Q', lv: [
      { n: 'Thầy Tế', hp: 26, atk: 0, at: 'm', rl: 1, rg: 10, ar: [0, 0], sp: 0.85 }], d: 'Khấn để chiêu hàng quân địch, chữa thương quân mình.' },
    fish: { cls: ['ship', 'fishb'], from: 'dock', age: 1, cost: { w: 48 }, tt: 34, los: 6, r: 430, key: 'Q', water: 1, lv: [
      { n: 'Thuyền Câu', hp: 48, atk: 0, at: 'm', rl: 1, ar: [0, 0], sp: 1.5 },
      { n: 'Thuyền Lưới', hp: 76, atk: 0, at: 'm', rl: 1, ar: [0, 1], sp: 1.75 }], d: 'Đánh cá mang về bến.' },
    trade: { cls: ['ship'], from: 'dock', age: 2, cost: { w: 95 }, tt: 38, los: 6, r: 460, key: 'W', water: 1, lv: [
      { n: 'Thuyền Buôn', hp: 130, atk: 0, at: 'm', rl: 1, ar: [0, 1], sp: 1.8 }], d: 'Chở hàng sang bến người khác đổi lấy vàng, càng xa càng nhiều.' },
    trans: { cls: ['ship'], from: 'dock', age: 2, cost: { w: 145 }, tt: 48, los: 6, r: 520, key: 'E', water: 1, cap: 10, lv: [
      { n: 'Thuyền Chở Quân', hp: 160, atk: 0, at: 'm', rl: 1, ar: [0, 2], sp: 1.7 }], d: 'Chở 10 người qua nước.' },
    war: { cls: ['ship', 'warship', 'mil'], from: 'dock', age: 2, cost: { w: 132 }, tt: 48, los: 8, r: 520, key: 'R', water: 1, lv: [
      { n: 'Thuyền Tuần', hp: 125, atk: 5, at: 'p', rl: 1.5, rg: 5.5, ar: [0, 0], sp: 1.8 },
      { n: 'Chiến Thuyền', hp: 165, atk: 8, at: 'p', rl: 1.5, rg: 6.5, ar: [0, 1], sp: 1.8 },
      { n: 'Lâu Thuyền', hp: 205, atk: 13, at: 'p', rl: 1.8, rg: 7.5, ar: [0, 1], sp: 1.85 }], d: 'Thuyền bắn tên.' },
    fire: { cls: ['ship', 'warship', 'mil'], from: 'dock', age: 3, cost: { w: 118, g: 36 }, tt: 48, los: 6, r: 480, key: 'T', water: 1, lv: [
      { n: 'Thuyền Lửa', hp: 200, atk: 22, at: 'm', rl: 1.6, rg: 1.6, ar: [0, 2], sp: 1.9, bn: { ship: 8 } }], d: 'Áp sát đốt thuyền địch.' },
    cship: { cls: ['ship', 'warship', 'mil', 'siegeship'], from: 'dock', age: 4, need: 'warship3', cost: { w: 138, g: 76 }, tt: 62, los: 10, r: 560, key: 'Y', water: 1, lv: [
      { n: 'Thuyền Bắn Đá', hp: 125, atk: 40, at: 's', rl: 5, rg: 10, min: 2, ar: [0, 1], sp: 1.5, splash: 1000, bn: { bld: 34 } }], d: 'Bắn đá từ biển vào bờ.' },
    // Thú (không chủ). food: thịt sau khi hạ.
    deer: { cls: ['animal'], wild: 1, los: 3, r: 260, food: 140, flee: 1, lv: [{ n: 'Nai', hp: 9, atk: 0, at: 'm', rl: 1, ar: [0, 0], sp: 1.5 }] },
    buff: { cls: ['animal'], wild: 1, los: 3, r: 380, food: 260, angry: 1, lv: [{ n: 'Trâu Rừng', hp: 34, atk: 5, at: 'm', rl: 1.6, ar: [0, 0], sp: 1.1 }] },
    welep: { cls: ['animal', 'eleph'], wild: 1, los: 3, r: 520, food: 320, angry: 1, lv: [{ n: 'Voi Rừng', hp: 48, atk: 9, at: 'm', rl: 1.6, ar: [0, 0], sp: 0.95 }] },
    tiger: { cls: ['animal'], wild: 1, los: 4, r: 300, food: 90, hunt: 1, angry: 1, lv: [{ n: 'Cọp', hp: 22, atk: 3, at: 'm', rl: 1.5, ar: [0, 0], sp: 1.6 }] },
    croc: { cls: ['animal'], wild: 1, los: 3, r: 320, food: 100, hunt: 1, angry: 1, lv: [{ n: 'Cá Sấu', hp: 24, atk: 4, at: 'm', rl: 1.6, ar: [1, 0], sp: 0.9 }] },
    // Di vật: của ai đứng cạnh thì theo người đó, đi rất chậm.
    relic: { cls: ['relic'], wild: 1, relic: 1, los: 3, r: 260, lv: [{ n: 'Di Vật', hp: 1000, atk: 0, at: 'm', rl: 1, ar: [99, 99], sp: 0.8 }] },
  };

  /* Công trình. sz cạnh (ô); drop: nhận tài nguyên; need: công trình phải có trước (đã xong); walk: đi lên được. */
  const B = {
    tc: { n: 'Nhà Chính', sz: 3, age: 1, cost: { w: 200 }, hp: 600, bt: 62, los: 8, drop: 'fwsg', pop: 5, need: ['gov'], key: 'T', cls: ['bld'], d: 'Đẻ dân, lên đời, nhận mọi tài nguyên. Từ Đồ Đồng có Đình Làng thì xây thêm được.' },
    house: { n: 'Nhà Sàn', sz: 2, age: 1, cost: { w: 30 }, hp: 75, bt: 20, los: 3, pop: 5, key: 'Q', cls: ['bld'], d: 'Thêm chỗ ở cho 5 người.' },
    granary: { n: 'Kho Thóc', sz: 2, age: 1, cost: { w: 115 }, hp: 300, bt: 30, los: 4, drop: 'f', key: 'E', cls: ['bld'], d: 'Nhận quả và lúa. Nghiên cứu tường, chòi canh.' },
    storage: { n: 'Kho Vật Liệu', sz: 2, age: 1, cost: { w: 115 }, hp: 300, bt: 30, los: 4, drop: 'fwsg', key: 'W', cls: ['bld'], d: 'Nhận gỗ, đá, vàng, thịt, cá. Rèn vũ khí, giáp.' },
    barracks: { n: 'Trại Lính', sz: 3, age: 1, cost: { w: 120 }, hp: 350, bt: 30, los: 5, key: 'R', cls: ['bld'], d: 'Luyện bộ binh.' },
    dock: { n: 'Bến Thuyền', sz: 3, age: 1, cost: { w: 95 }, hp: 350, bt: 40, los: 6, drop: 'f', shore: 1, key: 'D', cls: ['bld'], d: 'Đóng thuyền, nhận cá. Phải sát bờ nước.' },
    farm: { n: 'Ruộng Lúa', sz: 3, age: 2, cost: { w: 70 }, hp: 50, bt: 20, los: 2, walk: 1, need: ['market'], food: 260, key: 'F', cls: ['bld', 'farm'], d: 'Một dân một ruộng, hết lúa thì gieo lại.' },
    market: { n: 'Chợ', sz: 3, age: 2, cost: { w: 145 }, hp: 350, bt: 40, los: 5, need: ['granary'], key: 'A', cls: ['bld'], d: 'Mở ruộng, bánh xe, công cụ khai thác, đổi hàng, cống nạp.' },
    archery: { n: 'Trường Bắn', sz: 3, age: 2, cost: { w: 145 }, hp: 350, bt: 40, los: 5, need: ['barracks'], key: 'S', cls: ['bld'], d: 'Luyện cung thủ.' },
    stable: { n: 'Chuồng Ngựa', sz: 3, age: 2, cost: { w: 145 }, hp: 350, bt: 40, los: 5, need: ['barracks'], key: 'G', cls: ['bld'], d: 'Luyện kỵ binh, chiến xa, voi.' },
    tower: { n: 'Chòi Canh', sz: 1, age: 2, cost: { s: 140 }, hp: 125, bt: 60, los: 9, tech: 'watch', key: 'C', cls: ['bld', 'tower'], atk: 3, at: 'p', rl: 1.5, rg: 6, d: 'Tự bắn tên vào địch lại gần.' },
    wall: { n: 'Tường', sz: 1, age: 2, cost: { s: 5 }, hp: 200, bt: 7, los: 1, tech: 'wall1', key: 'V', cls: ['bld', 'wall'], d: 'Kéo một đường để xây cả dãy.' },
    gate: { n: 'Cổng Thành', sz: 1, age: 2, cost: { s: 25 }, hp: 260, bt: 15, los: 3, tech: 'wall1', key: 'B', cls: ['bld', 'wall'], gate: 1, d: 'Quân mình và đồng minh đi qua được, địch thì không.' },
    gov: { n: 'Đình Làng', sz: 3, age: 3, cost: { w: 170 }, hp: 350, bt: 60, los: 7, need: ['market'], key: 'H', cls: ['bld'], d: 'Phép nước: kiến trúc, quý tộc, hậu cần… Cho xây thêm Nhà Chính.' },
    temple: { n: 'Đền Thờ', sz: 3, age: 3, cost: { w: 190 }, hp: 350, bt: 60, los: 6, need: ['market'], key: 'J', cls: ['bld'], d: 'Gọi thầy tế.' },
    academy: { n: 'Võ Đường', sz: 3, age: 3, cost: { w: 190 }, hp: 350, bt: 60, los: 5, need: ['stable'], key: 'K', cls: ['bld'], d: 'Luyện giáo binh hạng nặng.' },
    siege: { n: 'Xưởng Khí Giới', sz: 3, age: 3, cost: { w: 190 }, hp: 350, bt: 60, los: 5, need: ['archery'], key: 'L', cls: ['bld'], d: 'Đóng máy ném đá, nỏ máy.' },
    wonder: { n: 'Kỳ Quan', sz: 5, age: 4, cost: { w: 950, s: 950, g: 950 }, hp: 520, bt: 1000, los: 8, key: 'O', cls: ['bld'], d: 'Đứng vững đủ thời gian đếm ngược là thắng.' },
    ruin: { n: 'Phế Tích', sz: 2, age: 9, cost: {}, hp: 1000, bt: 1, los: 5, neutral: 1, cls: ['ruin'], d: 'Của ai đứng cạnh thì thuộc về người đó. Giữ hết phế tích đủ lâu là thắng.' },
  };

  /* Công nghệ. at: nơi nghiên cứu; e: hiệu ứng.
     ['+', nhóm|dòng quân, chỉ số, số] cộng; ['%', nhóm, chỉ số, phần trăm] nhân; ['lv', dòng, cấp] nâng cấp quân; ['p', khóa, số] cộng vào biến của người chơi. */
  const T = {
    age2: { n: 'Lên Thời Đá Mới', at: 'tc', age: 1, cost: { f: 480 }, t: 115, key: 'A', d: 'Cần 2 loại công trình Đá Cũ (kho thóc, kho vật liệu, trại lính, bến thuyền).' },
    age3: { n: 'Lên Thời Đồ Đồng', at: 'tc', age: 2, cost: { f: 780 }, t: 135, key: 'A', d: 'Cần 2 loại công trình Đá Mới (chợ, trường bắn, chuồng ngựa).' },
    age4: { n: 'Lên Thời Đồ Sắt', at: 'tc', age: 3, cost: { f: 950, g: 750 }, t: 135, key: 'A', d: 'Cần 2 loại công trình Đồ Đồng (đình làng, đền thờ, võ đường, xưởng khí giới).' },
    // Nâng cấp quân
    club2: { n: 'Rìu Đá', at: 'barracks', age: 2, cost: { f: 95 }, t: 40, e: [['lv', 'club', 2]], d: 'Lính Chùy thành Lính Rìu.' },
    sword2: { n: 'Kiếm Bản Rộng', at: 'barracks', age: 3, cost: { f: 140, g: 55 }, t: 60, e: [['lv', 'sword', 2]], d: 'Kiếm Ngắn thành Kiếm Bản Rộng.' },
    sword3: { n: 'Trường Kiếm', at: 'barracks', age: 4, req: ['sword2'], cost: { f: 240, g: 95 }, t: 80, e: [['lv', 'sword', 3]], d: 'Lên Trường Kiếm.' },
    sword4: { n: 'Cấm Vệ', at: 'barracks', age: 4, req: ['sword3', 'shield3'], cost: { f: 1300, g: 620 }, t: 140, e: [['lv', 'sword', 4]], d: 'Bộ binh kiếm mạnh nhất.' },
    bow2: { n: 'Cung Trường', at: 'archery', age: 3, cost: { f: 135, w: 80 }, t: 50, e: [['lv', 'bow', 2]], d: 'Cung Thủ thành Cung Trường.' },
    bow3: { n: 'Cung Sừng', at: 'archery', age: 3, req: ['bow2'], cost: { f: 175, w: 100 }, t: 90, e: [['lv', 'bow', 3]], d: 'Lên Cung Sừng, tầm xa hơn.' },
    harch2: { n: 'Kỵ Cung Nặng', at: 'archery', age: 4, req: ['chain'], cost: { f: 1500, g: 850 }, t: 140, e: [['lv', 'harch', 2]], d: 'Kỵ cung mặc giáp.' },
    cav2: { n: 'Trọng Kỵ', at: 'stable', age: 4, cost: { f: 340, g: 125 }, t: 85, e: [['lv', 'cav', 2]], d: 'Kỵ Binh thành Trọng Kỵ.' },
    cav3: { n: 'Thiết Kỵ', at: 'stable', age: 4, req: ['cav2', 'metal'], cost: { f: 1700, g: 820 }, t: 145, e: [['lv', 'cav', 3]], d: 'Kỵ binh mạnh nhất.' },
    chariot2: { n: 'Lưỡi Hái', at: 'stable', age: 4, req: ['noble'], cost: { w: 1150, g: 760 }, t: 140, e: [['lv', 'chariot', 2]], d: 'Chiến xa chém lan ra quanh.' },
    eleph2: { n: 'Voi Bọc Giáp', at: 'stable', age: 4, req: ['chain'], cost: { f: 950, g: 1150 }, t: 140, e: [['lv', 'eleph', 2]], d: 'Voi chịu tên tốt, phá nhà nhanh.' },
    phal2: { n: 'Giáo Trận', at: 'academy', age: 4, cost: { f: 290, g: 95 }, t: 85, e: [['lv', 'phal', 2]], d: 'Giáo Binh thành Giáo Trận.' },
    phal3: { n: 'Giáp Trận', at: 'academy', age: 4, req: ['phal2', 'noble'], cost: { f: 1700, g: 720 }, t: 145, e: [['lv', 'phal', 3]], d: 'Giáo binh mạnh nhất.' },
    stone2: { n: 'Máy Bắn Đá', at: 'siege', age: 4, cost: { f: 290, w: 240 }, t: 95, e: [['lv', 'stone', 2]], d: 'Bắn xa hơn, đá lan rộng hơn.' },
    stone3: { n: 'Máy Bắn Đá Lớn', at: 'siege', age: 4, req: ['stone2', 'siegecraft'], cost: { f: 1700, w: 860 }, t: 145, e: [['lv', 'stone', 3]], d: 'Phá thành nhanh nhất.' },
    balls2: { n: 'Nỏ Liên Hoàn', at: 'siege', age: 4, req: ['trades'], cost: { f: 1400, w: 960 }, t: 145, e: [['lv', 'balls', 2]], d: 'Bắn nhanh gần gấp đôi.' },
    // Kho Thóc
    watch: { n: 'Chòi Canh', at: 'granary', age: 2, cost: { f: 48 }, t: 12, d: 'Cho xây chòi canh.' },
    tower2: { n: 'Tháp Canh', at: 'granary', age: 3, req: ['watch'], cost: { f: 115, s: 48 }, t: 30, e: [['+', 'tower', 'hp', 60], ['+', 'tower', 'atk', 1], ['+', 'tower', 'rg', 1000], ['p', 'twr', 1]], d: 'Chòi cứng hơn, bắn xa hơn.' },
    tower3: { n: 'Tháp Đá', at: 'granary', age: 4, req: ['tower2'], cost: { f: 290, s: 95 }, t: 75, e: [['+', 'tower', 'hp', 60], ['+', 'tower', 'atk', 2], ['+', 'tower', 'rg', 1000], ['p', 'twr', 1]], d: 'Tháp mạnh hơn nữa.' },
    tower4: { n: 'Tháp Nỏ', at: 'granary', age: 4, req: ['tower3', 'aim'], cost: { f: 1700, s: 720 }, t: 145, e: [['+', 'tower', 'atk', 14], ['%', 'tower', 'rl', 160], ['p', 'twr', 1]], d: 'Tháp bắn tên nỏ máy.' },
    wall1: { n: 'Tường Đá', at: 'granary', age: 2, cost: { f: 48 }, t: 12, d: 'Cho xây tường và cổng.' },
    wall2: { n: 'Tường Gạch', at: 'granary', age: 3, req: ['wall1'], cost: { f: 170, s: 95 }, t: 60, e: [['+', 'wall', 'hp', 100], ['p', 'wal', 1]], d: 'Tường cứng hơn.' },
    wall3: { n: 'Thành Lũy', at: 'granary', age: 4, req: ['wall2'], cost: { f: 290, s: 170 }, t: 75, e: [['+', 'wall', 'hp', 120], ['p', 'wal', 1]], d: 'Tường cứng nhất.' },
    // Kho Vật Liệu
    tools: { n: 'Mài Đá', at: 'storage', age: 2, cost: { f: 95 }, t: 40, e: [['+', 'melee', 'atk', 2]], d: 'Quân đánh gần +2 công.' },
    bronze: { n: 'Rèn Đồng', at: 'storage', age: 3, req: ['tools'], cost: { f: 190, g: 115 }, t: 60, e: [['+', 'melee', 'atk', 2]], d: 'Quân đánh gần +2 công.' },
    metal: { n: 'Rèn Sắt', at: 'storage', age: 4, req: ['bronze'], cost: { f: 290, g: 175 }, t: 75, e: [['+', 'melee', 'atk', 3]], d: 'Quân đánh gần +3 công.' },
    leatherI: { n: 'Giáp Da Bộ Binh', at: 'storage', age: 2, cost: { f: 72 }, t: 30, e: [['+', 'inf', 'ar0', 2]], d: 'Bộ binh +2 giáp chém.' },
    scaleI: { n: 'Giáp Vảy Bộ Binh', at: 'storage', age: 3, req: ['leatherI'], cost: { f: 95, g: 48 }, t: 50, e: [['+', 'inf', 'ar0', 2]], d: 'Bộ binh +2 giáp chém.' },
    chain: { n: 'Giáp Sắt Bộ Binh', at: 'storage', age: 4, req: ['scaleI'], cost: { f: 145, g: 95 }, t: 75, e: [['+', 'inf', 'ar0', 2]], d: 'Bộ binh +2 giáp chém.' },
    leatherA: { n: 'Giáp Da Cung Thủ', at: 'storage', age: 2, cost: { f: 95 }, t: 30, e: [['+', 'arch', 'ar0', 2]], d: 'Quân bắn cung +2 giáp chém.' },
    scaleA: { n: 'Giáp Vảy Cung Thủ', at: 'storage', age: 3, req: ['leatherA'], cost: { f: 120, g: 48 }, t: 50, e: [['+', 'arch', 'ar0', 2]], d: 'Quân bắn cung +2 giáp chém.' },
    leatherC: { n: 'Giáp Da Kỵ Binh', at: 'storage', age: 2, cost: { f: 120 }, t: 30, e: [['+', 'mount', 'ar0', 2]], d: 'Kỵ binh, chiến xa, voi +2 giáp chém.' },
    scaleC: { n: 'Giáp Vảy Kỵ Binh', at: 'storage', age: 3, req: ['leatherC'], cost: { f: 145, g: 48 }, t: 50, e: [['+', 'mount', 'ar0', 2]], d: 'Kỵ binh, chiến xa, voi +2 giáp chém.' },
    chainC: { n: 'Giáp Sắt Kỵ Binh', at: 'storage', age: 4, req: ['scaleC'], cost: { f: 170, g: 95 }, t: 75, e: [['+', 'mount', 'ar0', 2]], d: 'Kỵ binh, chiến xa, voi +2 giáp chém.' },
    shield1: { n: 'Khiên Gỗ', at: 'storage', age: 3, cost: { f: 145, g: 95 }, t: 50, e: [['+', 'inf', 'ar1', 1]], d: 'Bộ binh +1 giáp tên.' },
    shield2: { n: 'Khiên Đồng', at: 'storage', age: 4, req: ['shield1'], cost: { f: 190, g: 170 }, t: 75, e: [['+', 'inf', 'ar1', 1]], d: 'Bộ binh +1 giáp tên.' },
    shield3: { n: 'Khiên Sắt', at: 'storage', age: 4, req: ['shield2'], cost: { f: 240, g: 340 }, t: 100, e: [['+', 'inf', 'ar1', 1]], d: 'Bộ binh +1 giáp tên.' },
    // Chợ
    axe: { n: 'Đẽo Gỗ', at: 'market', age: 2, cost: { f: 115, w: 70 }, t: 50, e: [['p', 'g_w', 20], ['p', 'c_w', 2], ['+', 'archery', 'rg', 1000]], d: 'Chặt gỗ nhanh 20%, mang thêm 2. Cung bắn xa thêm 1 ô.' },
    saw: { n: 'Nghề Mộc', at: 'market', age: 3, req: ['axe'], cost: { f: 165, w: 140 }, t: 65, e: [['p', 'g_w', 20], ['p', 'c_w', 2], ['+', 'archery', 'rg', 1000]], d: 'Chặt gỗ nhanh thêm 20%. Cung bắn xa thêm 1 ô.' },
    trades: { n: 'Trăm Nghề', at: 'market', age: 4, req: ['saw'], cost: { f: 230, w: 190 }, t: 85, e: [['p', 'g_w', 20], ['p', 'c_w', 2], ['+', 'archery', 'rg', 1000]], d: 'Chặt gỗ nhanh thêm 20%. Cung bắn xa thêm 1 ô.' },
    quarry: { n: 'Đục Đá', at: 'market', age: 2, cost: { f: 95, s: 48 }, t: 30, e: [['p', 'g_s', 35], ['p', 'c_s', 3], ['+', 'sling', 'atk', 1], ['+', 'sling', 'rg', 1000]], d: 'Đào đá nhanh 35%. Lính ném đá +1 công, +1 tầm.' },
    siegecraft: { n: 'Công Thành', at: 'market', age: 4, req: ['quarry'], cost: { f: 185, s: 95 }, t: 60, e: [['p', 'g_s', 35], ['p', 'c_s', 3], ['p', 'vilsiege', 1], ['+', 'sling', 'atk', 1], ['+', 'sling', 'rg', 1000]], d: 'Đào đá nhanh thêm 35%. Dân phá được tường, chòi nhanh.' },
    gold1: { n: 'Đãi Vàng', at: 'market', age: 2, cost: { f: 115, w: 95 }, t: 50, e: [['p', 'g_g', 30], ['p', 'c_g', 3]], d: 'Đào vàng nhanh 30%, mang thêm 3.' },
    coin: { n: 'Đúc Tiền', at: 'market', age: 4, req: ['gold1'], cost: { f: 190, g: 95 }, t: 60, e: [['p', 'g_g', 25], ['p', 'freetrib', 1]], d: 'Đào vàng nhanh thêm 25%, cống nạp không mất phí.' },
    farm1: { n: 'Giống Lúa', at: 'market', age: 2, cost: { f: 190, w: 48 }, t: 30, e: [['p', 'farmf', 75]], d: 'Mỗi ruộng thêm 75 lúa.' },
    farm2: { n: 'Dẫn Nước', at: 'market', age: 3, req: ['farm1'], cost: { f: 240, w: 95 }, t: 60, e: [['p', 'farmf', 80], ['p', 'g_farm', 10]], d: 'Ruộng thêm 80 lúa, gặt nhanh 10%.' },
    farm3: { n: 'Cày Trâu', at: 'market', age: 4, req: ['farm2'], cost: { f: 290, w: 120 }, t: 75, e: [['p', 'farmf', 80], ['p', 'g_farm', 15]], d: 'Ruộng thêm 80 lúa, gặt nhanh thêm 15%.' },
    wheel: { n: 'Bánh Xe', at: 'market', age: 3, cost: { f: 170, w: 72 }, t: 70, e: [['%', 'vil', 'sp', 130]], d: 'Dân đi nhanh hơn 30%. Mở chiến xa.' },
    // Bến Thuyền
    fish2: { n: 'Thuyền Lưới', at: 'dock', age: 3, cost: { f: 48, w: 95 }, t: 30, e: [['lv', 'fish', 2], ['p', 'g_fish', 40]], d: 'Đánh cá nhanh và chở nhiều hơn.' },
    warship2: { n: 'Chiến Thuyền', at: 'dock', age: 3, cost: { f: 145, w: 72 }, t: 75, e: [['lv', 'war', 2]], d: 'Thuyền Tuần thành Chiến Thuyền.' },
    warship3: { n: 'Lâu Thuyền', at: 'dock', age: 4, req: ['warship2'], cost: { f: 240, w: 190 }, t: 100, e: [['lv', 'war', 3]], d: 'Chiến thuyền mạnh nhất.' },
    // Đình Làng
    writing: { n: 'Chữ Viết', at: 'gov', age: 3, cost: { f: 190, g: 72 }, t: 60, e: [['p', 'sharev', 1]], d: 'Nhìn chung tầm nhìn với đồng minh.' },
    arch: { n: 'Kiến Trúc', at: 'gov', age: 3, cost: { f: 145, w: 165 }, t: 50, e: [['%', 'bld', 'hp', 120], ['p', 'g_build', 33]], d: 'Nhà bền hơn 20%, xây nhanh 33%.' },
    noble: { n: 'Quý Tộc', at: 'gov', age: 3, cost: { f: 170, g: 115 }, t: 70, e: [['%', 'mount', 'hp', 115]], d: 'Kỵ binh, chiến xa, voi thêm 15% máu.' },
    logis: { n: 'Hậu Cần', at: 'gov', age: 3, cost: { f: 175, g: 95 }, t: 60, e: [['p', 'halfpop', 1]], d: 'Quân Trại Lính chỉ tính nửa chỗ ở.' },
    ballis: { n: 'Bắn Đón', at: 'gov', age: 4, req: ['logis'], cost: { f: 190, g: 48 }, t: 60, e: [['p', 'lead', 1]], d: 'Tên và đá bắn đón đường địch đang chạy.' },
    aim: { n: 'Cơ Khí', at: 'gov', age: 4, req: ['ballis'], cost: { f: 240, w: 95 }, t: 75, e: [['+', 'siege', 'rg', 2000], ['+', 'siegeship', 'rg', 2000]], d: 'Máy bắn đá, nỏ máy xa thêm 2 ô.' },
    alch: { n: 'Dầu Lửa', at: 'gov', age: 4, req: ['ballis'], cost: { f: 240, g: 190 }, t: 75, e: [['+', 'missile', 'atk', 1], ['+', 'siege', 'atk', 4], ['p', 'firearrow', 1]], d: 'Mọi quân bắn xa +1 công, máy bắn +4.' },
    aristo: { n: 'Võ Quan', at: 'gov', age: 4, req: ['noble'], cost: { f: 170, g: 145 }, t: 60, e: [['%', 'spear', 'sp', 125]], d: 'Giáo binh đi nhanh hơn 25%.' },
    // Đền Thờ
    faith: { n: 'Chiêm Tinh', at: 'temple', age: 3, cost: { g: 145 }, t: 50, e: [['p', 'convp', 30]], d: 'Chiêu hàng hiệu quả hơn 30%.' },
    mystic: { n: 'Thiền Định', at: 'temple', age: 3, cost: { g: 115 }, t: 50, e: [['%', 'priest', 'hp', 200]], d: 'Thầy tế gấp đôi máu.' },
    poly: { n: 'Thần Linh', at: 'temple', age: 3, cost: { g: 115 }, t: 50, e: [['%', 'priest', 'sp', 140]], d: 'Thầy tế đi nhanh hơn 40%.' },
    medic: { n: 'Y Thuật', at: 'temple', age: 4, cost: { g: 145 }, t: 50, e: [['p', 'healp', 200]], d: 'Chữa thương nhanh gấp ba.' },
    after: { n: 'Cõi Sau', at: 'temple', age: 4, cost: { g: 265 }, t: 70, e: [['+', 'priest', 'rg', 3000]], d: 'Khấn xa thêm 3 ô.' },
    mono: { n: 'Độc Thần', at: 'temple', age: 4, cost: { g: 340 }, t: 85, e: [['p', 'convb', 1]], d: 'Chiêu hàng được cả công trình và thầy tế địch.' },
    fanat: { n: 'Lòng Thành', at: 'temple', age: 4, cost: { g: 145 }, t: 60, e: [['p', 'faithr', 50]], d: 'Hồi sức khấn nhanh hơn 50%.' },
    martyr: { n: 'Hiến Thân', at: 'temple', age: 4, cost: { g: 560 }, t: 85, e: [['p', 'martyr', 1]], d: 'Thầy tế hy sinh để chiêu hàng ngay lập tức.' },
    jihad: { n: 'Hịch Dân Quân', at: 'temple', age: 4, cost: { g: 110 }, t: 60, e: [['+', 'vil', 'hp', 40], ['+', 'vil', 'atk', 7], ['%', 'vil', 'sp', 110], ['p', 'g_all', -30]], d: 'Dân đánh giặc khỏe hẳn lên nhưng khai thác chậm 30%.' },
  };

  // Số công trình đời hiện tại cần có để lên đời.
  const AGE_NEED = { age2: ['granary', 'storage', 'barracks', 'dock'], age3: ['market', 'archery', 'stable'], age4: ['gov', 'temple', 'academy', 'siege'] };

  /* Dân tộc: e như công nghệ; no: công nghệ / quân không có. */
  const C = {
    vanlang: { n: 'Văn Lang', e: [['p', 'g_farm', 20], ['p', 'hpop', 1]], no: ['cav3', 'harch', 'stone3', 'alch'], d: ['Gặt lúa nhanh 20%', 'Mỗi nhà ở được 6 người'] },
    aulac: { n: 'Âu Lạc', e: [['+', 'foot', 'atk', 1], ['%', 'wall', 'hp', 140], ['%', 'balls', 'cost', 75]], no: ['eleph', 'cav3', 'phal3', 'coin'], d: ['Cung thủ, lính ném đá +1 công', 'Tường cứng hơn 40%', 'Nỏ máy rẻ hơn 25%'] },
    champa: { n: 'Chăm Pa', e: [['%', 'eleph', 'cost', 80], ['%', 'ship', 'hp', 115]], no: ['sword4', 'chariot', 'cav3', 'balls2'], d: ['Voi rẻ hơn 20%', 'Thuyền thêm 15% máu'] },
    phunam: { n: 'Phù Nam', e: [['%', 'ship', 'cost', 80], ['p', 'g_fish', 25]], no: ['stone3', 'phal3', 'cav3', 'tower4'], d: ['Đóng thuyền rẻ hơn 20%', 'Đánh cá nhanh 25%'] },
    thuong: { n: 'Nhà Thương', e: [['%', 'vil', 'cost', 76], ['%', 'wall', 'hp', 150]], no: ['eleph', 'earch', 'balls', 'warship3'], d: ['Dân rẻ hơn (38 lương thực)', 'Tường cứng hơn 50%'] },
    aicap: { n: 'Ai Cập', e: [['p', 'g_g', 20], ['%', 'char', 'hp', 125], ['+', 'priest', 'rg', 2000]], no: ['cav', 'sword3', 'coin', 'alch'], d: ['Đào vàng nhanh 20%', 'Chiến xa thêm 25% máu', 'Thầy tế khấn xa thêm 2 ô'] },
    hylap: { n: 'Hy Lạp', e: [['%', 'spear', 'sp', 125], ['%', 'warship', 'sp', 120]], no: ['harch', 'earch', 'martyr', 'sword4'], d: ['Giáo binh đi nhanh hơn 25%', 'Thuyền chiến nhanh hơn 20%'] },
    batu: { n: 'Ba Tư', e: [['p', 'g_hunt', 30], ['%', 'eleph', 'sp', 135], ['p', 'g_farm', 15], ['%', 'cav', 'hp', 112]], no: ['phal2', 'farm3', 'bow3', 'stone3'], d: ['Săn thú nhanh 30%, gặt lúa nhanh 15%', 'Voi đi nhanh hơn 35%, kỵ binh thêm 12% máu'] },
    assyria: { n: 'Assyria', e: [['%', 'arch', 'rl', 78], ['%', 'vil', 'sp', 110]], no: ['eleph', 'phal2', 'mono', 'wall3'], d: ['Quân bắn cung bắn nhanh hơn 28%', 'Dân đi nhanh hơn 10%'] },
    babylon: { n: 'Babylon', e: [['p', 'g_s', 30], ['%', 'tower', 'hp', 180], ['%', 'wall', 'hp', 160], ['p', 'faithr', 30]], no: ['eleph', 'cav3', 'balls', 'warship3'], d: ['Đào đá nhanh 30%', 'Chòi canh, tường rất cứng', 'Thầy tế hồi sức nhanh 30%'] },
    roma: { n: 'La Mã', e: [['%', 'bld', 'cost', 80], ['%', 'sword', 'rl', 75], ['%', 'vil', 'cost', 90]], no: ['harch', 'earch', 'chariot2', 'bow3'], d: ['Công trình rẻ hơn 20%, dân rẻ hơn 10%', 'Quân kiếm đánh nhanh hơn 33%'] },
    hung: { n: 'Hung Nô', e: [['%', 'cav', 'cost', 80], ['+', 'cav', 'los', 2], ['p', 'g_hunt', 25]], no: ['phal', 'eleph', 'warship3', 'wall3'], d: ['Kỵ binh rẻ hơn 20% và nhìn xa hơn', 'Săn thú nhanh 25%'] },
  };

  // Tài nguyên trên bản đồ: amt lượng; block chặn đường; who: 'v' dân, 'b' thuyền.
  const R = {
    tree: { n: 'Cây', res: 'w', amt: 60, block: 1, who: 'v' },
    berry: { n: 'Bụi Quả', res: 'f', amt: 150, block: 1, who: 'v' },
    stone: { n: 'Mỏ Đá', res: 's', amt: 260, block: 1, who: 'v' },
    gold: { n: 'Mỏ Vàng', res: 'g', amt: 400, block: 1, who: 'v' },
    sfish: { n: 'Cá Ven Bờ', res: 'f', amt: 240, block: 0, who: 'vb', water: 1 },
    dfish: { n: 'Đàn Cá', res: 'f', amt: 320, block: 0, who: 'b', water: 1 },
    meat: { n: 'Thịt Thú', res: 'f', amt: 0, block: 0, who: 'v' },
  };
  // Tốc độ khai thác (phần nghìn đơn vị mỗi nhịp, 10 nhịp/giây) và sức mang.
  const GATHER = { tree: 46, berry: 46, stone: 40, gold: 40, sfish: 56, dfish: 62, meat: 60, farm: 42 };
  const CARRY = { f: 10, w: 10, s: 10, g: 10, fish: 15 };

  const COLORS = [
    { n: 'Rừng', c: '#8a8a7a' }, { n: 'Xanh dương', c: '#2f6fe0' }, { n: 'Đỏ', c: '#d8352a' }, { n: 'Vàng', c: '#e8b820' }, { n: 'Xanh lá', c: '#2fa84f' },
    { n: 'Tím', c: '#9a4fd0' }, { n: 'Cam', c: '#ee7d1a' }, { n: 'Ngọc', c: '#19b3ad' }, { n: 'Trắng', c: '#d8d8d8' }];

  const api = { RES, RES_NAMES, AGES, TERR, U, B, T, C, R, GATHER, CARRY, AGE_NEED, COLORS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DN = root.DN || {}; root.DN.data = api;
})(typeof self !== 'undefined' ? self : globalThis);
