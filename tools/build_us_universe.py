#!/usr/bin/env python3
"""Sinh js/us-universe.js: danh sách mã chứng khoán Mỹ cho mục Chứng khoán Mỹ (cổ phiếu S&P 500, Nasdaq 100,
một số cổ phiếu / ADR phổ biến, ETF chính, chỉ số).

Nguồn: danh sách S&P 500 của dự án mở datasets/s-and-p-500-companies (GitHub, cột Symbol, Security, GICS Sector).
Chạy:  python3 tools/build_us_universe.py [đường-dẫn-constituents.csv]
(không truyền đường dẫn thì tự tải từ GitHub). Chỉ là công cụ cập nhật dữ liệu, web không cần chạy nó.

Mã nội bộ (symbol) chỉ gồm chữ cái và số như mọi mã khác của web. Mã Mỹ trùng mã chứng khoán VN (js/universe.js),
mã 1 chữ cái (T, F, C…) hoặc có dấu chấm (BRK.B) đổi thành mã nội bộ khác (CATUS, TUS, BRKB); mã thật ghi ở cột ticker
và là thứ hiện cho người dùng. Mã Yahoo Finance = ticker, dấu chấm đổi thành gạch ngang (BRK-B).
"""
import csv
import datetime
import io
import json
import re
import sys
import urllib.request

SRC_URL = 'https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv'

SECTORS = [
    # id, tên GICS, tên tiếng Việt, ETF ngành (SPDR)
    ('tech', 'Information Technology', 'Công nghệ thông tin', 'XLK'),
    ('comm', 'Communication Services', 'Dịch vụ truyền thông', 'XLC'),
    ('disc', 'Consumer Discretionary', 'Tiêu dùng không thiết yếu', 'XLY'),
    ('staples', 'Consumer Staples', 'Tiêu dùng thiết yếu', 'XLP'),
    ('health', 'Health Care', 'Y tế', 'XLV'),
    ('fin', 'Financials', 'Tài chính', 'XLF'),
    ('ind', 'Industrials', 'Công nghiệp', 'XLI'),
    ('energy', 'Energy', 'Năng lượng', 'XLE'),
    ('mat', 'Materials', 'Nguyên vật liệu', 'XLB'),
    ('util', 'Utilities', 'Tiện ích', 'XLU'),
    ('re', 'Real Estate', 'Bất động sản', 'XLRE'),
]
GICS = {s[1]: s[0] for s in SECTORS}

# Nasdaq 100 (thành phần cuối 2025, gần đúng; chỉ để làm rổ lọc / backtest).
NDX = set('''AAPL MSFT NVDA AMZN GOOGL GOOG META AVGO TSLA COST NFLX PLTR AMD ASML CSCO AZN TMUS LIN PEP ISRG INTU SHOP AMGN
BKNG TXN QCOM ADBE MU AMAT PDD GILD LRCX APP ARM ADP PANW KLAC CMCSA ADI CRWD MELI HON SBUX VRTX INTC DASH CEG MAR CDNS
SNPS ORLY CTAS MDLZ ABNB REGN FTNT PYPL MRVL MNST CSX ADSK WDAY AEP TRI ROP AXON NXPI PCAR FAST IDXX DDOG MSTR TTWO ZS
PAYX CPRT ROST KDP EXC BKR XEL FANG CCEP EA VRSK GEHC CHTR CTSH KHC ODFL TEAM CSGP DXCM LULU ON CDW BIIB GFS TTD WBD MDB'''.split())

# Cổ phiếu / ADR phổ biến ngoài S&P 500: ticker, tên, ngành.
EXTRA = [
    ('ASML', 'ASML Holding (ADR)', 'tech'), ('TSM', 'Taiwan Semiconductor (ADR)', 'tech'), ('ARM', 'Arm Holdings (ADR)', 'tech'),
    ('SHOP', 'Shopify', 'tech'), ('TEAM', 'Atlassian', 'tech'), ('MSTR', 'Strategy (MicroStrategy)', 'tech'),
    ('SNOW', 'Snowflake', 'tech'), ('NET', 'Cloudflare', 'tech'), ('MDB', 'MongoDB', 'tech'), ('ZS', 'Zscaler', 'tech'),
    ('GFS', 'GlobalFoundries', 'tech'), ('SAP', 'SAP (ADR)', 'tech'), ('SONY', 'Sony Group (ADR)', 'tech'),
    ('U', 'Unity Software', 'tech'), ('RBLX', 'Roblox', 'comm'), ('SPOT', 'Spotify', 'comm'), ('BIDU', 'Baidu (ADR)', 'comm'),
    ('SE', 'Sea Limited (ADR)', 'comm'), ('PDD', 'PDD Holdings (ADR)', 'disc'), ('MELI', 'MercadoLibre', 'disc'),
    ('BABA', 'Alibaba (ADR)', 'disc'), ('JD', 'JD.com (ADR)', 'disc'), ('NIO', 'NIO (ADR)', 'disc'), ('RIVN', 'Rivian', 'disc'),
    ('LCID', 'Lucid Group', 'disc'), ('TM', 'Toyota Motor (ADR)', 'disc'), ('GRAB', 'Grab Holdings', 'ind'),
    ('AZN', 'AstraZeneca (ADR)', 'health'), ('NVO', 'Novo Nordisk (ADR)', 'health'), ('CCEP', 'Coca-Cola Europacific', 'staples'),
    ('SOFI', 'SoFi Technologies', 'fin'), ('MARA', 'MARA Holdings', 'fin'), ('RIOT', 'Riot Platforms', 'fin'),
    ('ROKU', 'Roku', 'comm'), ('ZM', 'Zoom Communications', 'tech'), ('CRWV', 'CoreWeave', 'tech'), ('RDDT', 'Reddit', 'comm'),
]

# ETF: ticker, tên.
ETFS = [
    ('SPY', 'SPDR S&P 500 ETF'), ('VOO', 'Vanguard S&P 500 ETF'), ('QQQ', 'Invesco QQQ (Nasdaq 100)'), ('DIA', 'SPDR Dow Jones ETF'),
    ('IWM', 'iShares Russell 2000 ETF'), ('VTI', 'Vanguard Total Stock Market ETF'), ('RSP', 'Invesco S&P 500 Equal Weight ETF'),
    ('XLK', 'Công nghệ thông tin (SPDR)'), ('XLC', 'Dịch vụ truyền thông (SPDR)'), ('XLY', 'Tiêu dùng không thiết yếu (SPDR)'),
    ('XLP', 'Tiêu dùng thiết yếu (SPDR)'), ('XLV', 'Y tế (SPDR)'), ('XLF', 'Tài chính (SPDR)'), ('XLI', 'Công nghiệp (SPDR)'),
    ('XLE', 'Năng lượng (SPDR)'), ('XLB', 'Nguyên vật liệu (SPDR)'), ('XLU', 'Tiện ích (SPDR)'), ('XLRE', 'Bất động sản (SPDR)'),
    ('SMH', 'VanEck Bán dẫn ETF'), ('SOXX', 'iShares Bán dẫn ETF'), ('ARKK', 'ARK Innovation ETF'), ('KWEB', 'KraneShares Internet Trung Quốc'),
    ('GLD', 'SPDR Vàng'), ('SLV', 'iShares Bạc'), ('USO', 'United States Oil Fund'), ('TLT', 'iShares Trái phiếu Mỹ 20+ năm'),
    ('IEF', 'iShares Trái phiếu Mỹ 7–10 năm'), ('HYG', 'iShares Trái phiếu lợi suất cao'), ('LQD', 'iShares Trái phiếu doanh nghiệp'),
    ('EEM', 'iShares Thị trường mới nổi'), ('EFA', 'iShares Thị trường phát triển ngoài Mỹ'), ('FXI', 'iShares Trung Quốc lớn'),
    ('VNM', 'VanEck Vietnam ETF'), ('TQQQ', 'ProShares Nasdaq 100 x3'), ('SQQQ', 'ProShares Nasdaq 100 x3 ngược'),
    ('SOXL', 'Direxion Bán dẫn x3'), ('BITO', 'ProShares Bitcoin Futures ETF'), ('IBIT', 'iShares Bitcoin Trust'),
]

# Chỉ số: mã nội bộ, mã Yahoo, tên.
INDICES = [
    ('SPX', '^GSPC', 'S&P 500'), ('NASDAQ', '^IXIC', 'Nasdaq Composite'), ('NDXUS', '^NDX', 'Nasdaq 100'),
    ('DJI', '^DJI', 'Dow Jones Industrial Average'), ('RUT', '^RUT', 'Russell 2000'), ('VIXUS', '^VIX', 'Chỉ số sợ hãi VIX'),
    ('SOX', '^SOX', 'PHLX Bán dẫn'),
]


def vn_symbols(path='js/universe.js'):
    text = open(path, encoding='utf-8').read()
    out = set()
    for m in re.finditer(r"(?:hose|hnx|upcom): '([^']*)'", text):
        out.update(m.group(1).split())
    for s in ('VNINDEX', 'VN30', 'HNX', 'HNX30', 'UPCOM'):
        out.add(s)
    return out


def main():
    if len(sys.argv) > 1:
        raw = open(sys.argv[1], encoding='utf-8').read()
    else:
        raw = urllib.request.urlopen(SRC_URL, timeout=60).read().decode('utf-8')
    vn = vn_symbols()
    taken = set(vn)
    rows = []

    def internal(ticker):
        s = ticker.replace('.', '').replace('-', '')
        if s in taken or len(s) < 2 or not re.fullmatch(r'[A-Z0-9]+', s):
            s2 = s + 'US'
            if s2 in taken or len(s2) < 3:
                s2 = s + 'USA'
            s = s2
        if s in taken:
            raise SystemExit('Trùng mã nội bộ: ' + ticker)
        taken.add(s)
        return s

    sp = {}
    for r in csv.DictReader(io.StringIO(raw)):
        t = r['Symbol'].strip().upper()
        sec = GICS.get(r['GICS Sector'].strip())
        if not t or not sec:
            continue
        sp[t] = (r['Security'].strip(), sec)
    if len(sp) < 490:
        raise SystemExit('Danh sách S&P 500 quá ngắn: %d mã' % len(sp))

    for t in sorted(sp):
        name, sec = sp[t]
        flags = 1 | (2 if t in NDX else 0)
        rows.append([internal(t), t, name, sec, flags])
    for t, name, sec in EXTRA:
        if t in sp:
            continue
        rows.append([internal(t), t, name, sec, 2 if t in NDX else 0])
    etfs = []
    for t, name in ETFS:
        etfs.append([internal(t), t, name])
    idx = []
    for s, y, name in INDICES:
        if s in taken:
            raise SystemExit('Trùng mã chỉ số: ' + s)
        taken.add(s)
        idx.append([s, y, name])

    def enc(v):
        return json.dumps(v, ensure_ascii=False)

    today = datetime.date.today().isoformat()
    lines = []
    lines.append('// Danh sách mã chứng khoán Mỹ (mục Chứng khoán Mỹ, ô tìm mã Đồ thị kỹ thuật): %d cổ phiếu, %d ETF, %d chỉ số.' % (len(rows), len(etfs), len(idx)))
    lines.append('// FILE SINH TỰ ĐỘNG bằng `python3 tools/build_us_universe.py`, cập nhật %s. Không sửa tay.' % today)
    lines.append('// stocks: [mã nội bộ, mã thật (ticker), tên, ngành GICS, cờ (1 = S&P 500, 2 = Nasdaq 100)];')
    lines.append('// etfs: [mã nội bộ, ticker, tên]; indices: [mã nội bộ, mã Yahoo, tên]. Mã nội bộ khác ticker khi ticker trùng mã VN,')
    lines.append('// chỉ có 1 chữ cái hoặc có dấu chấm (CATUS = CAT, TUS = T, BRKB = BRK.B).')
    lines.append('(function (root) {')
    lines.append("  const VST = root.VST = root.VST || {};")
    lines.append('  VST.usUniverse = {')
    lines.append("    updated: '%s'," % today)
    lines.append('    sectors: [')
    for sid, _, vi, etf in SECTORS:
        lines.append("      { id: '%s', name: '%s', etf: '%s' }," % (sid, vi, etf))
    lines.append('    ],')
    lines.append('    stocks: [')
    for r in rows:
        lines.append('      [' + ', '.join(enc(v) for v in r) + '],')
    lines.append('    ],')
    lines.append('    etfs: [')
    for r in etfs:
        lines.append('      [' + ', '.join(enc(v) for v in r) + '],')
    lines.append('    ],')
    lines.append('    indices: [')
    for r in idx:
        lines.append('      [' + ', '.join(enc(v) for v in r) + '],')
    lines.append('    ],')
    lines.append('  };')
    lines.append('})(typeof window !== \'undefined\' ? window : globalThis);')
    open('js/us-universe.js', 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    print('js/us-universe.js: %d cổ phiếu, %d ETF, %d chỉ số' % (len(rows), len(etfs), len(idx)))
    renamed = [r for r in rows + etfs if r[0] != r[1]]
    print('Đổi mã nội bộ:', ' '.join('%s=%s' % (r[0], r[1]) for r in renamed))


if __name__ == '__main__':
    main()
