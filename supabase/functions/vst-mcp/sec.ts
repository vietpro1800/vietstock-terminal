// Hồ sơ SEC của công ty Mỹ cho máy chủ MCP: cùng cách đọc với vst-us (vst-us/us.ts), không chép lại phép đọc nào.
// VST.mcpSec(liên hệ) → (kind 'fin' | 'ins', mã) → đúng dạng vst-us?src=sec trả cho web; null khi chưa khai liên hệ.
import { form4List, parseFacts, parseForm4, parseTickers, secSymbol } from '../vst-us/us.ts';

const GAP = 145, MAX = 40_000_000; // SEC cho tối đa 10 lượt mỗi giây
let next = 0, table: { at: number; p: Promise<Map<string, string>> } | null = null;
const ago = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10);

(globalThis as any).VST.mcpSec = (contact: string) => {
  contact = contact.trim();
  const get = async (url: string): Promise<string> => {
    const now = Date.now(), at = Math.max(now, next);
    next = at + GAP;
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
    const r = await fetch(url, { headers: { 'User-Agent': 'Stock dashboard ' + contact, Accept: 'application/json, application/xml, text/xml' }, signal: AbortSignal.timeout(25_000) });
    if (!r.ok) { await r.body?.cancel(); throw new Error('sec_' + r.status); }
    const t = await r.text();
    if (t.length > MAX) throw new Error('too_large');
    return t;
  };
  return async (kind: string, symbol: string): Promise<unknown> => {
    const s = secSymbol(symbol || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) || !s || (kind !== 'fin' && kind !== 'ins')) return null;
    if (!table || Date.now() - table.at > 24 * 3600_000) {
      const mine = { at: Date.now(), p: get('https://www.sec.gov/files/company_tickers.json').then((t) => parseTickers(JSON.parse(t))) };
      table = mine;
      mine.p.catch(() => { if (table === mine) table = null; });
    }
    const cik = (await table.p).get(s);
    if (!cik) return { s, none: true };
    if (kind === 'fin') {
      const f = parseFacts(JSON.parse(await get('https://data.sec.gov/api/xbrl/companyfacts/CIK' + cik + '.json')), ago(6 * 366));
      return f ? { s, ...f } : { s, none: true };
    }
    const { list, total } = form4List(JSON.parse(await get('https://data.sec.gov/submissions/CIK' + cik + '.json')), ago(365), 30);
    let bad = 0;
    const deals = await Promise.all(list.map((x) => get(x.url).then((t) => parseForm4(t, cik)).catch(() => { bad++; return []; })));
    if (list.length && bad > list.length / 2) throw new Error('form4');
    const rows = deals.flat().sort((a, b) => (a[3] < b[3] ? 1 : a[3] > b[3] ? -1 : 0));
    return { s, rows, from: list.length ? list[list.length - 1].date : null, total, read: list.length - bad };
  };
};
