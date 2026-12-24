// Kiểm thử js/tab-keys.js (phím mũi tên cho hàng tab): node tests/tab-keys.test.js
globalThis.window = globalThis;
require('../js/tab-keys.js');
const K = globalThis.VST.tabKeys;
function eq(a, b, m) { if (a !== b) throw new Error((m || '') + ' mong đợi ' + b + ', nhận ' + a); }
eq(K.next(4, 0, 'ArrowRight'), 1); eq(K.next(4, 3, 'ArrowRight'), 0, 'quay vòng');
eq(K.next(4, 0, 'ArrowLeft'), 3); eq(K.next(4, 2, 'Home'), 0); eq(K.next(4, 1, 'End'), 3);
eq(K.next(4, 1, 'ArrowDown'), -1, 'hàng ngang bỏ qua ↓'); eq(K.next(4, 1, 'ArrowDown', true), 2, 'hàng dọc');
eq(K.next(4, 1, 'a'), -1); eq(K.next(0, 0, 'ArrowRight'), -1);
console.log('✓ tab-keys: 9 đạt');
