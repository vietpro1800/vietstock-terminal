#!/usr/bin/env python3
"""Sinh js/universe.js: danh sách cổ phiếu niêm yết/đăng ký giao dịch trên HOSE, HNX, UPCoM kèm phân ngành ICB.

Nguồn: data/symbols.json của dự án mã nguồn mở vnstock-js (dữ liệu Vietcap).
Chạy:  python3 tools/build_universe.py [đường-dẫn-symbols.json]
(không truyền đường dẫn thì tự tải từ GitHub). Chỉ là công cụ cập nhật dữ liệu, web không cần chạy nó.
"""
import datetime
import json
import re
import sys
import urllib.request

SRC_URL = 'https://raw.githubusercontent.com/ttqteo/vnstock-js/master/data/symbols.json'
EXCHANGES = {'HSX': 'hose', 'HOSE': 'hose', 'HNX': 'hnx', 'UPCOM': 'upcom'}
OUT = 'js/universe.js'


def slug(text):
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def main():
    if len(sys.argv) > 1:
        with open(sys.argv[1], encoding='utf-8') as f:
            rows = json.load(f)
    else:
        with urllib.request.urlopen(SRC_URL, timeout=60) as r:
            rows = json.load(r)

    sectors = {}
    for x in rows:
        ex = EXCHANGES.get(x.get('exchange'))
        sym = x.get('symbol', '')
        # Cổ phiếu có mã 3 ký tự; bỏ chứng quyền, ETF, trái phiếu, phái sinh và mã chưa phân ngành.
        if not ex or not re.fullmatch(r'[A-Z0-9]{3}', sym) or not x.get('sector') or not x.get('industry'):
            continue
        sec = sectors.setdefault(x['sector'], {'en': x.get('sectorEn') or x['sector'], 'industries': {}})
        ind = sec['industries'].setdefault(x['industry'], {'hose': [], 'hnx': [], 'upcom': []})
        ind[ex].append(sym)

    total = 0
    lines = []
    for name, sec in sorted(sectors.items(), key=lambda kv: -sum(len(v) for i in kv[1]['industries'].values() for v in i.values())):
        lines.append("    { id: '%s', name: '%s', industries: [" % (slug(sec['en']), name))
        for iname, ind in sorted(sec['industries'].items(), key=lambda kv: -sum(len(v) for v in kv[1].values())):
            parts = ["name: '%s'" % iname]
            for ex in ('hose', 'hnx', 'upcom'):
                if ind[ex]:
                    parts.append("%s: '%s'" % (ex, ' '.join(sorted(ind[ex]))))
                    total += len(ind[ex])
            lines.append('      { ' + ', '.join(parts) + ' },')
        lines.append('    ] },')

    today = datetime.date.today().isoformat()
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(HEADER.format(updated=today, total=total))
        f.write('\n'.join(lines) + '\n')
        f.write(FOOTER)
    print('Đã ghi %s: %d mã, %d ngành.' % (OUT, total, len(sectors)))


HEADER = """// Danh sách cổ phiếu toàn thị trường (HOSE, HNX, UPCoM) theo phân ngành ICB — {total} mã.
// FILE SINH TỰ ĐỘNG bằng `python3 tools/build_universe.py`, cập nhật {updated}. Không sửa tay.
// Mỗi ngành cấp 2 gồm các ngành cấp 3; mã ghi theo sàn, cách nhau bởi dấu cách.
window.VST = window.VST || {{}};

VST.universe = {{
  updated: '{updated}',
  sectors: [
"""

FOOTER = """  ],
};

// Bổ sung tay, giữ nguyên khi sinh lại file: mã mới niêm yết và mã đã đổi sàn mà nguồn gốc chưa cập nhật
// (đối chiếu API stocks VNDirect ngày 25/12/2026 bằng tests/strategy-audit.html?mode=intra&step=fresh). Mã nguồn gốc đã có thì ADD bị bỏ qua.
VST.universe.ADD = {
  'Hàng công nghiệp': { hose: 'AMY' },
  'Truyền thông': { hose: 'DVV' },
  'Bán lẻ': { hose: 'DMX' },
  'Sản xuất thực phẩm': { hose: 'AAN', upcom: 'VUG' },
  'Phân phối thực phẩm & dược phẩm': { upcom: 'HGI' },
  'Dịch vụ tài chính': { hose: 'LPS', upcom: 'KAI' },
  'Ngân hàng': { upcom: 'PCB' },
  'Bất động sản': { upcom: 'DTR' },
  'Vận tải': { upcom: 'GTX ULG VBT' },
  'Hàng cá nhân': { upcom: 'TAH V68' },
  'Xây dựng và Vật liệu': { upcom: 'ANI GDH' },
  'Dược phẩm': { upcom: 'NHD' },
  'Kim loại': { upcom: 'CLI' },
};
VST.universe.MOVED = { DSH: 'hose', HIO: 'hose', GDA: 'hose', BMJ: 'hose', MZG: 'hose', ECO: 'hose', BVB: 'hose', VBB: 'hose', TCD: 'upcom', VNE: 'upcom', VAF: 'upcom' };

// Dựng sẵn: sectors[i].symbols (mọi mã trong ngành), info[mã] = { exchange, sector, industry }, all (mọi mã).
// exchange = sàn hôm nay: 299 mã HNX thành HOSE từ 28/12/2026 (js/exchanges.js, nạp trước file này); sàn vào một ngày khác hỏi VST.exchanges.of.
(function (u) {
  u.info = {};
  u.all = [];
  u.count = { hose: 0, hnx: 0, upcom: 0 };
  u.sectors.forEach(function (s) {
    s.symbols = [];
    s.industries.forEach(function (ind) {
      ['hose', 'hnx', 'upcom'].forEach(function (ex) {
        const add = u.ADD[ind.name] && u.ADD[ind.name][ex];
        ((ind[ex] || '') + (add ? ' ' + add : '')).split(' ').forEach(function (sym) {
          if (!sym || u.info[sym]) return;
          const base = u.MOVED[sym] || ex, now = VST.exchanges ? VST.exchanges.of(sym, base) : base;
          u.info[sym] = { exchange: now, sector: s.name, industry: ind.name };
          s.symbols.push(sym);
          u.all.push(sym);
          u.count[now]++;
        });
      });
    });
  });
})(VST.universe);
"""

if __name__ == '__main__':
    main()
