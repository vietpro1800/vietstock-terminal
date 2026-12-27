// Bộ bài 52 lá dùng chung cho Tiến lên và Phỏm (thuần, chạy cả trên trình duyệt lẫn edge function vst-games).
// Mỗi lá là một số 0–51 = bậc × 4 + chất. Bậc theo Tiến lên: 0 = "3" … 10 = "K", 11 = "A", 12 = "2". Chất: 0 bích, 1 chuồn, 2 rô, 3 cơ.
globalThis.VST = globalThis.VST || {};
(function () {
  const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
  const SUITS = ['♠', '♣', '♦', '♥'];
  const SUIT_NAMES = ['bích', 'chuồn', 'rô', 'cơ'];
  const rank = (c) => c >> 2;
  const suit = (c) => c & 3;
  const label = (c) => RANKS[rank(c)] + SUITS[suit(c)];
  const spoken = (c) => RANKS[rank(c)] + ' ' + SUIT_NAMES[suit(c)];
  const isRed = (c) => suit(c) > 1;
  const asc = (list) => list.slice().sort((a, b) => a - b);
  // rng() trả số trong [0, 1); máy chủ truyền bộ sinh số ngẫu nhiên mật mã.
  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  const deck = () => Array.from({ length: 52 }, (_, i) => i);
  // Danh sách lá người chơi gửi lên có hợp lệ không (số nguyên, không trùng, đều nằm trong tay).
  function owns(hand, cards) {
    return Array.isArray(cards) && cards.length > 0 && cards.length <= hand.length &&
      new Set(cards).size === cards.length && cards.every((c) => Number.isInteger(c) && hand.indexOf(c) >= 0);
  }
  const without = (hand, cards) => hand.filter((c) => cards.indexOf(c) < 0);
  // Bộ sinh số cố định cho kiểm thử.
  function seeded(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  globalThis.VST.cards = { RANKS, SUITS, rank, suit, label, spoken, isRed, asc, shuffle, deck, owns, without, seeded };
})();
