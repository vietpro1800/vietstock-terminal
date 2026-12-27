// Web Worker nghĩ nước cho Cờ vua, Cờ tướng, Cờ vây (nạp cùng số ?v= với trang).
self.VST = {};
const v = self.location.search;
importScripts('duel.js' + v, 'chess.js' + v, 'xiangqi.js' + v, 'go.js' + v, 'go-ai.js' + v, 'search.js' + v, 'duel-book.js' + v, 'duel-bot.js' + v);
self.onmessage = function (e) {
  try { self.postMessage({ id: e.data.id, r: self.VST.duelBot.solve(e.data.q) }); } catch (x) { self.postMessage({ id: e.data.id, err: String(x && x.message || x) }); }
};
