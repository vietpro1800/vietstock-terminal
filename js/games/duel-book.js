// Các nước khai cuộc quen thuộc để máy mức Khó vào trận đa dạng, không phải lần nào cũng một kiểu. Mỗi dòng một biến, nước cách nhau bằng dấu cách.
globalThis.VST = globalThis.VST || {};
(function () {
  const V = globalThis.VST;
  const CV = ['e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3', 'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6 b1c3 f8b4', 'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4 d2d4 d6d5',
    'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6', 'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 d7d6', 'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 a7a6', 'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 c1g5 f8e7', 'e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3 b8c6 g1f3 d8b6',
    'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5 e4g3 f5g6', 'e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 g1f3 e7e6', 'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4 g8f6', 'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3 e8g8', 'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4 a2a4 c8f5', 'd2d4 d7d5 c2c4 d5c4 g1f3 g8f6 e2e3 e7e6 f1c4 c7c5',
    'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8', 'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8 f1d3 d7d5', 'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3 c8b7 f1g2 f8e7', 'd2d4 d7d5 g1f3 g8f6 c1f4 e7e6 e2e3 c7c5 c2c3 b8c6', 'c2c4 e7e5 b1c3 g8f6 g1f3 b8c6 g2g3 d7d5', 'g1f3 d7d5 g2g3 g8f6 f1g2 e7e6 e1g1 f8e7'];
  const CT = ['h2e2 h9g7 h0g2 i9h9 i0h0 b9c7 c3c4 g6g5 h0h6 h7i7 h6g6 i7i8', 'h2e2 h9g7 h0g2 i9h9 i0h0 b9c7 g3g4 c6c5', 'h2e2 b9c7 h0g2 h9g7 i0h0 i9h9 c3c4 g6g5', 'h2e2 h7e7 h0g2 h9g7 i0h0 i9i8 h0h6 i8d8', 'h2e2 b7e7 h0g2 b9c7 i0h0 h9g7', 'h2e2 b9c7 h0g2 h7f7 i0h0 h9g7', 'b2e2 b9c7 b0c2 a9b9 a0b0 h9g7',
    'g0e2 h7e7 h0g2 h9g7 i0h0', 'g0e2 g6g5 h0g2 h9g7', 'c0e2 b7e7 b0c2 b9c7 a0b0', 'c3c4 g6g5 b0c2 h9g7 h2e2', 'c3c4 b7c7 h2e2 c9e7 b0c2', 'g3g4 c6c5 h0g2 b9c7', 'b0c2 g6g5 c3c4 h9g7', 'h0g2 g6g5 g3g4 g5g4', 'h2d2 h9g7 h0g2 i9h9 i0i1'];
  const chess = (s) => { const f = (i) => (s.charCodeAt(i + 1) - 49) * 16 + s.charCodeAt(i) - 97; return f(0) | f(2) << 7; };
  const xiang = (s) => { const f = (i) => (+s[i + 1] + 3) * 16 + s.charCodeAt(i) - 97 + 3; return f(0) | f(2) << 8; };
  const BOOK = { cv: CV.map((l) => l.split(' ').map(chess)), ct: CT.map((l) => l.split(' ').map(xiang)) };
  // Nước cờ vua trong sách không ghi loại (nhập thành, tốt đi hai ô): so theo ô đi, ô đến với danh sách nước hợp lệ.
  function pick(game, moves, legal, rng) {
    const cut = game === 'cv' ? 16383 : 65535;
    const L = (BOOK[game] || []).filter((l) => l.length > moves.length && moves.every((m, i) => (m & cut) === l[i]));
    if (!L.length) return 0;
    const m = L[Math.floor(rng() * L.length)][moves.length];
    return legal.find((x) => (x & cut) === m) || 0;
  }
  V.duelBook = { pick, BOOK };
})();
