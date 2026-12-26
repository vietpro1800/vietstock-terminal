// Chạy trang macro.html thật (js/macro-page.js, js/macro-vn-page.js) trong mini-dom với kho macro_store giả: node tests/macro-page.test.js
// Kiểm: bản lưu hiện trước khi có mạng, chỉ khối đổi bị vẽ lại, tin mới có nhãn, số đổi có chấm, kho còn chạy thì không gọi từng nguồn.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), eq = assert.strictEqual;
const D = require('./mini-dom')(fs.readFileSync(path.join(root, 'macro.html'), 'utf8').replace(/^<!DOCTYPE html>\s*/i, '').replace(/\s*$/, ''));
const G = globalThis, $ = D.document.getElementById, wait = (ms) => new Promise((r) => setTimeout(r, ms >= 40 ? ms * 5 : ms || 0)); // chờ dài gấp 5 vì bộ test chạy 8 bài một lúc, máy bận thì 60 ms chưa đủ
G.window = G; G.document = D.document; G.localStorage = D.localStorage; G.location = { hash: '', search: '', origin: 'http://x' };
G.addEventListener = () => {}; G.removeEventListener = () => {};
const timers = []; G.setInterval = (f, ms) => { timers.push({ f: f, ms: ms }); return 0; };
const net = []; G.fetch = async (u) => { net.push(String(u)); throw new TypeError('mất mạng'); };
['config', 'reader', 'macro', 'macro-vn', 'commodity', 'data', 'macro-vn-page', 'commodity-page'].forEach((f) => require(path.join(root, 'js', f + '.js')));
VST.escapeHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
VST.config.macro.commodities = true;
let goldCalls = 0;
VST.BinanceSource = function () { this.getHistory = async () => { goldCalls++; return [{ time: 1, close: 4000 }, { time: 2, close: 4010 }]; }; };

const sample = require('./macro-sample.js')(VST);
const store = sample.store, news = sample.news, set = sample.set;
let vnRows = sample.vn, rpc = [], up = true;
VST.auth = {
  guard: () => ({ then: (f) => { f({ profile: { role: 'admin' } }); } }), mountUserBar: () => {},
  client: {
    auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) },
    rpc: async (name, a) => {
      rpc.push(name);
      await wait(20);
      return up ? { data: sample.rpc(name, a, vnRows), error: null } : { data: null, error: { message: 'mất mạng' } };
    },
  },
};
const open = () => { timers.length = 0; delete require.cache[require.resolve('../js/macro-page.js')]; require('../js/macro-page.js'); };
const poll = async () => { timers.find((t) => t.ms === VST.config.macro.pullMs).f(); await wait(60); };

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error('✗ ' + name + '\n  ' + (e.stack || e.message)); } }
const ok = (el, s) => assert(el.textContent.includes(s), 'thiếu "' + s + '" trong: ' + el.textContent.slice(0, 400));

(async function () {
  await test('máy mới: một lượt hỏi kho là đủ mọi khối, không gọi nguồn nào ngoài giá vàng', async () => {
    open();
    await wait(80);
    eq(rpc.filter((x) => x === 'macro_pull').length, 1); eq(net.length, 0, net.join('\n')); eq(goldCalls, 1);
    ok($('mc-quotes'), '26.300'); ok($('mc-quotes'), '4.010'); ok($('mc-cal-list'), 'CPI'); ok($('mc-news-list'), 'Fed giữ nguyên'); ok($('mc-tb'), '3,50%'); ok($('mc-tb'), '2,5%');
    eq(D.document.querySelectorAll('.mc-newtag').length, 0, 'lần đầu không gắn nhãn Mới'); eq(D.document.querySelectorAll('.mc-upd').length, 0);
    ['mc-cal-at', 'mc-news-at', 'mc-tb-at'].forEach((id) => ok($(id), 'cập nhật '));
    ok($('status-text'), 'Cập nhật');
  });
  await test('có tin mới và số mới: chỉ khối đó đổi, có nhãn Mới và chấm kèm số cũ', async () => {
    const cal = $('mc-cal-list').firstChild, tb = $('mc-tb').firstChild;
    const k = Object.keys(store).find((x) => /^rss/.test(x));
    set(k, news(['ECB nâng lãi suất bất ngờ', 'Fed giữ nguyên lãi suất ' + k.length]));
    set('vcb?', store['vcb?'].b.replace('26,300', '26,350'));
    await poll();
    ok($('mc-quotes'), '26.350');
    const up = D.document.querySelectorAll('#mc-quotes .mc-upd'); eq(up.length, 1); ok({ textContent: up[0].getAttribute('title') }, 'trước đó 26.300');
    const tag = D.document.querySelectorAll('.mc-newtag'); assert(tag.length >= 1); ok(tag[0].closest('a'), 'ECB nâng');
    eq($('mc-cal-list').firstChild, cal, 'lịch không bị vẽ lại'); eq($('mc-tb').firstChild, tb, 'bảng không bị vẽ lại'); eq(net.length, 0);
  });
  await test('mở lại khi mất mạng: mọi khối hiện ngay trước khi có mạng, không báo lỗi trống', async () => {
    await wait(250);
    ['mc-quotes', 'mc-cal-list', 'mc-news-list', 'mc-tb', 'mc-vn-grid', 'mc-vnf-fx'].forEach((id) => { $(id).innerHTML = ''; });
    delete G.__vstMacroStore; delete G.__vstMacroCache; up = false; net.length = 0; $('mc-view').ls = {};
    open();
    await wait(5);
    eq(net.length, 0); ok($('mc-quotes'), '26.350'); ok($('mc-quotes'), '4.010'); ok($('mc-cal-list'), 'CPI'); ok($('mc-news-list'), 'ECB nâng'); ok($('mc-tb'), '3,50%');
    await wait(150);
    ok($('mc-tb'), '3,50%'); ok($('mc-news-list'), 'ECB nâng');
    up = true;
  });
  await test('khối Việt Nam: một lượt gọi, mở lại có ngay, tháng mới tự vào', async () => {
    rpc = [];
    const b = D.document.querySelector('#mc-view [data-view="vn"]');
    b.click();
    await wait(80);
    ok($('vn-tiles'), '3,25%'); ok($('vn-line'), 'tháng 11/2026'); eq(rpc.filter((x) => x === 'vn_macro_pack').length, 1);
    assert(JSON.parse(D.mem['vst.macro.vn.v1']).s['cpi.total.yoy']['2026-11'] === 3.25);
    assert(!net.some((u) => /vnlist/.test(u)), 'lịch của máy chủ đã lo, trang không tự nạp file');
    vnRows = { at: '2027-01-06T00:00:00Z', s: { 'cpi.total.yoy': { '2026-12': 3.4 } } };
    set('vn?', '{"files":2}');
    await poll(); await wait(40);
    ok($('vn-line'), 'Vừa có số mới. Số liệu đến tháng 12/2026'); ok($('vn-tiles'), '3,40%');
  });
  await test('khối Hàng hóa: số từ kho, ghi rõ kỳ và đơn vị; chọn hàng đổi khung chi tiết; tháng mới tự vào', async () => {
    net.length = 0;
    D.document.querySelector('#mc-view [data-view="cmd"]').click();
    await wait(120);
    const C = VST.commodity, row = (id) => D.document.querySelector('#cmd-body tr[data-cmd="' + id + '"]');
    eq(D.document.querySelectorAll('#cmd-body tr[data-cmd]').length, C.ITEMS.length);
    ok(row('urea'), 'USD/tấn'); ok(row('urea'), 'Bình quân T'); ok(row('brent'), 'Ngày '); ok(row('gulf'), '69,67'); ok(row('gold'), '4.010');
    ok($('cmd-line'), 'So với một tháng trước'); ok($('cmd-d-title'), 'Dầu Brent'); ok($('cmd-missing'), 'Drewry WCI'); ok(row('bdi'), 'Xem biểu đồ'); eq(!!D.document.querySelector('iframe.cmd-frame'), false, 'khung nhúng chỉ tạo khi bấm'); eq(net.length, 0, net.join('\n'));
    row('urea').click();
    ok($('cmd-d-title'), 'Phân urê'); ok($('cmd-info'), 'World Bank'); ok($('cmd-info'), 'DPM'); eq(JSON.parse(D.mem['vst.macro.cmd.v1']).sel, 'urea');
    row('bdi').click(); // màn rộng: khung TradingView trong khung chi tiết, bảng làm mới không tạo lại
    const fr = D.document.querySelector('#cmd-chart iframe'); eq(!!fr && /^data:text\/html.*INDEX%3ABDI/.test(fr.getAttribute('src')), true, 'thiếu khung BDI'); ok($('cmd-info'), 'TradingView');
    row('urea').click(); eq(!!D.document.querySelector('#cmd-chart iframe'), false, 'đổi hàng phải bỏ khung');
    const j = JSON.parse(store['usda?'].b), d = new Date(j[59].date); d.setUTCMonth(d.getUTCMonth() + 1);
    set('usda?', JSON.stringify(j.concat({ date: d.toISOString(), gulf_to_japan: '88.5', pnw_to_japan: '40' })));
    await poll(); await wait(60);
    ok(row('gulf'), '88,50'); ok($('cmd-d-title'), 'Phân urê');
    D.document.querySelector('#cmd-groups [data-g="ship"]').click();
    eq(D.document.querySelectorAll('#cmd-body tr[data-cmd]').length, 4);
  });
  console.log(pass + '/' + (pass + fail) + ' bài kiểm tra đạt.');
  process.exit(fail ? 1 : 0);
})();
