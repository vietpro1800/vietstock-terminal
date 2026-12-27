// Hàm tính chỉ báo kỹ thuật. Đầu vào là mảng số, đầu ra là mảng cùng độ dài (null khi chưa đủ dữ liệu).
window.VST = window.VST || {};

VST.indicators = (function () {
  function sma(values, period) {
    const out = new Array(values.length).fill(null);
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= period) sum -= values[i - period];
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }

  function ema(values, period) {
    const out = new Array(values.length).fill(null);
    const k = 2 / (period + 1);
    let prev = null;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (v == null) continue;
      if (prev == null) {
        // Khởi tạo bằng SMA của `period` giá trị hợp lệ đầu tiên.
        sum += v;
        count++;
        if (count === period) { prev = sum / period; out[i] = prev; }
      } else {
        prev = v * k + prev * (1 - k);
        out[i] = prev;
      }
    }
    return out;
  }

  function bollinger(values, period, mult) {
    period = period || 20;
    mult = mult || 2;
    const mid = sma(values, period);
    const upper = new Array(values.length).fill(null);
    const lower = new Array(values.length).fill(null);
    for (let i = period - 1; i < values.length; i++) {
      let s = 0;
      for (let j = i - period + 1; j <= i; j++) s += (values[j] - mid[i]) ** 2;
      const sd = Math.sqrt(s / period);
      upper[i] = mid[i] + mult * sd;
      lower[i] = mid[i] - mult * sd;
    }
    return { mid: mid, upper: upper, lower: lower };
  }

  // RSI theo cách làm mượt Wilder.
  function rsi(values, period) {
    period = period || 14;
    const out = new Array(values.length).fill(null);
    if (values.length <= period) return out;
    let gain = 0, loss = 0;
    for (let i = 1; i <= period; i++) {
      const d = values[i] - values[i - 1];
      if (d >= 0) gain += d; else loss -= d;
    }
    gain /= period;
    loss /= period;
    out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    for (let i = period + 1; i < values.length; i++) {
      const d = values[i] - values[i - 1];
      gain = (gain * (period - 1) + Math.max(d, 0)) / period;
      loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
    return out;
  }

  function macd(values, fast, slow, signal) {
    fast = fast || 12; slow = slow || 26; signal = signal || 9;
    const ef = ema(values, fast);
    const es = ema(values, slow);
    const line = values.map(function (_, i) { return ef[i] != null && es[i] != null ? ef[i] - es[i] : null; });
    const sig = ema(line, signal);
    const hist = line.map(function (v, i) { return v != null && sig[i] != null ? v - sig[i] : null; });
    return { macd: line, signal: sig, hist: hist };
  }

  // Các chỉ báo dưới đây nhận 3 mảng giá cao / thấp / đóng cửa cùng độ dài.

  function trueRange(high, low, close, i) {
    if (i === 0) return high[0] - low[0];
    return Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
  }

  // ATR (Average True Range) làm mượt Wilder; giá trị đầu tiên ở chỉ số `period`.
  function atr(high, low, close, period) {
    period = period || 14;
    const n = close.length;
    const out = new Array(n).fill(null);
    if (n <= period) return out;
    let sum = 0;
    for (let i = 1; i <= period; i++) sum += trueRange(high, low, close, i);
    let prev = sum / period;
    out[period] = prev;
    for (let i = period + 1; i < n; i++) {
      prev = (prev * (period - 1) + trueRange(high, low, close, i)) / period;
      out[i] = prev;
    }
    return out;
  }

  // Supertrend: dải ATR quanh (cao + thấp) / 2. dir = 1 (xu hướng tăng, đường nằm dưới giá) hoặc -1 (giảm).
  function supertrend(high, low, close, period, mult) {
    period = period || 10;
    mult = mult || 3;
    const n = close.length;
    const a = atr(high, low, close, period);
    const line = new Array(n).fill(null);
    const dir = new Array(n).fill(null);
    let up = null, dn = null, d = 1;
    for (let i = 0; i < n; i++) {
      if (a[i] == null) continue;
      const mid = (high[i] + low[i]) / 2;
      const bu = mid + mult * a[i];
      const bl = mid - mult * a[i];
      // Dải trên chỉ được hạ xuống, dải dưới chỉ được nâng lên (trừ khi giá đã phá qua ở phiên trước).
      const nu = up == null || bu < up || close[i - 1] > up ? bu : up;
      const nl = dn == null || bl > dn || close[i - 1] < dn ? bl : dn;
      if (up == null) d = close[i] >= mid ? 1 : -1;
      else if (d === 1 && close[i] < nl) d = -1;
      else if (d === -1 && close[i] > nu) d = 1;
      up = nu;
      dn = nl;
      dir[i] = d;
      line[i] = d === 1 ? nl : nu;
    }
    return { line: line, dir: dir };
  }

  // DMI (+DI, −DI) và ADX theo Wilder. +DI/−DI có từ chỉ số `period`, ADX từ chỉ số 2·period − 1.
  function dmi(high, low, close, period) {
    period = period || 14;
    const n = close.length;
    const plus = new Array(n).fill(null);
    const minus = new Array(n).fill(null);
    const adx = new Array(n).fill(null);
    if (n <= period) return { plus: plus, minus: minus, adx: adx };
    let tr = 0, pdm = 0, mdm = 0, dxSum = 0, adxPrev = null;
    for (let i = 1; i < n; i++) {
      const upMove = high[i] - high[i - 1];
      const downMove = low[i - 1] - low[i];
      const p = upMove > downMove && upMove > 0 ? upMove : 0;
      const m = downMove > upMove && downMove > 0 ? downMove : 0;
      const t = trueRange(high, low, close, i);
      if (i <= period) {
        tr += t; pdm += p; mdm += m;
        if (i < period) continue;
      } else {
        tr = tr - tr / period + t;
        pdm = pdm - pdm / period + p;
        mdm = mdm - mdm / period + m;
      }
      const pdi = tr > 0 ? (100 * pdm) / tr : 0;
      const mdi = tr > 0 ? (100 * mdm) / tr : 0;
      plus[i] = pdi;
      minus[i] = mdi;
      const dx = pdi + mdi > 0 ? (100 * Math.abs(pdi - mdi)) / (pdi + mdi) : 0;
      if (adxPrev == null) {
        dxSum += dx;
        if (i === 2 * period - 1) { adxPrev = dxSum / period; adx[i] = adxPrev; }
      } else {
        adxPrev = (adxPrev * (period - 1) + dx) / period;
        adx[i] = adxPrev;
      }
    }
    return { plus: plus, minus: minus, adx: adx };
  }

  // ---------- Bổ sung cho bộ 50 chiến lược (js/backtest.js) ----------

  function nulls(n) { return new Array(n).fill(null); }

  // Cao nhất / thấp nhất của `period` giá trị gần nhất (tính cả phiên i).
  // Chuỗi toàn số thì dùng hàng đợi đơn điệu (mỗi phiên vào ra một lần, nhanh khi chu kỳ dài); có ô trống thì quét thẳng như cũ.
  function windowExt(values, period, sign) {
    const n = values.length, out = nulls(n), q = new Int32Array(n);
    let h = 0, t = 0;
    for (let i = 0; i < n; i++) {
      while (t > h && sign * values[q[t - 1]] <= sign * values[i]) t--;
      q[t++] = i;
      if (q[h] <= i - period) h++;
      if (i >= period - 1) out[i] = values[q[h]];
    }
    return out;
  }
  function allNum(values) { for (let i = 0; i < values.length; i++) if (typeof values[i] !== 'number' || !isFinite(values[i])) return false; return true; }
  function highest(values, period) {
    if (period >= 1 && period === Math.floor(period) && allNum(values)) return windowExt(values, period, 1);
    const out = nulls(values.length);
    for (let i = period - 1; i < values.length; i++) {
      let m = -Infinity;
      for (let j = i - period + 1; j <= i; j++) if (values[j] > m) m = values[j];
      out[i] = m;
    }
    return out;
  }
  function lowest(values, period) {
    if (period >= 1 && period === Math.floor(period) && allNum(values)) return windowExt(values, period, -1);
    const out = nulls(values.length);
    for (let i = period - 1; i < values.length; i++) {
      let m = Infinity;
      for (let j = i - period + 1; j <= i; j++) if (values[j] < m) m = values[j];
      out[i] = m;
    }
    return out;
  }

  // Trung bình có trọng số tuyến tính (bỏ qua null ở đầu mảng).
  function wma(values, period) {
    const out = nulls(values.length);
    const den = (period * (period + 1)) / 2;
    for (let i = period - 1; i < values.length; i++) {
      let s = 0, ok = true;
      for (let k = 0; k < period; k++) {
        const v = values[i - period + 1 + k];
        if (v == null) { ok = false; break; }
        s += v * (k + 1);
      }
      if (ok) out[i] = s / den;
    }
    return out;
  }

  // Hull MA: WMA(2·WMA(n/2) − WMA(n), √n).
  function hma(values, period) {
    const half = wma(values, Math.max(1, Math.floor(period / 2)));
    const full = wma(values, period);
    const diff = values.map(function (_, i) { return half[i] != null && full[i] != null ? 2 * half[i] - full[i] : null; });
    return wma(diff, Math.max(1, Math.round(Math.sqrt(period))));
  }

  // KAMA (Kaufman): hệ số làm mượt theo tỷ lệ hiệu quả của `period` phiên.
  function kama(values, period, fast, slow) {
    fast = fast || 2; slow = slow || 30;
    const out = nulls(values.length);
    if (values.length <= period) return out;
    const fsc = 2 / (fast + 1), ssc = 2 / (slow + 1);
    let prev = values[period];
    out[period] = prev;
    for (let i = period + 1; i < values.length; i++) {
      const change = Math.abs(values[i] - values[i - period]);
      let vol = 0;
      for (let j = i - period + 1; j <= i; j++) vol += Math.abs(values[j] - values[j - 1]);
      const er = vol > 0 ? change / vol : 0;
      const sc = Math.pow(er * (fsc - ssc) + ssc, 2);
      prev = prev + sc * (values[i] - prev);
      out[i] = prev;
    }
    return out;
  }

  // Stochastic: %K = vị trí giá đóng cửa trong biên cao–thấp `period` phiên (làm mượt `smooth`), %D = SMA(%K, d).
  function stochastic(high, low, close, period, d, smooth) {
    smooth = smooth || 1;
    const hh = highest(high, period), ll = lowest(low, period);
    const raw = close.map(function (c, i) {
      if (hh[i] == null) return null;
      return hh[i] > ll[i] ? (100 * (c - ll[i])) / (hh[i] - ll[i]) : 50;
    });
    const k = smooth > 1 ? smaSkip(raw, smooth) : raw;
    return { k: k, d: smaSkip(k, d || 3) };
  }

  // SMA bỏ qua null ở đầu mảng.
  function smaSkip(values, period) {
    const out = nulls(values.length);
    let start = values.findIndex(function (v) { return v != null; });
    if (start < 0) return out;
    const tail = sma(values.slice(start), period);
    for (let i = 0; i < tail.length; i++) out[start + i] = tail[i];
    return out;
  }

  // Stochastic RSI: Stochastic áp lên RSI.
  function stochRsi(values, rsiPeriod, period, k, d) {
    const r = rsi(values, rsiPeriod);
    const hh = nulls(r.length), ll = nulls(r.length);
    for (let i = 0; i < r.length; i++) {
      if (i < period - 1) continue;
      let h = -Infinity, l = Infinity, ok = true;
      for (let j = i - period + 1; j <= i; j++) {
        if (r[j] == null) { ok = false; break; }
        h = Math.max(h, r[j]); l = Math.min(l, r[j]);
      }
      if (ok) { hh[i] = h; ll[i] = l; }
    }
    const raw = r.map(function (v, i) { return hh[i] == null ? null : hh[i] > ll[i] ? (100 * (v - ll[i])) / (hh[i] - ll[i]) : 50; });
    const kk = smaSkip(raw, k || 3);
    return { k: kk, d: smaSkip(kk, d || 3) };
  }

  // Williams %R: −100 (đáy biên) … 0 (đỉnh biên).
  function williamsR(high, low, close, period) {
    const hh = highest(high, period), ll = lowest(low, period);
    return close.map(function (c, i) {
      if (hh[i] == null) return null;
      return hh[i] > ll[i] ? (-100 * (hh[i] - c)) / (hh[i] - ll[i]) : -50;
    });
  }

  // CCI = (giá điển hình − SMA) / (0,015 × độ lệch tuyệt đối trung bình).
  function cci(high, low, close, period) {
    const tp = close.map(function (c, i) { return (high[i] + low[i] + c) / 3; });
    const m = sma(tp, period);
    return tp.map(function (v, i) {
      if (m[i] == null) return null;
      let dev = 0;
      for (let j = i - period + 1; j <= i; j++) dev += Math.abs(tp[j] - m[i]);
      dev /= period;
      return dev > 0 ? (v - m[i]) / (0.015 * dev) : 0;
    });
  }

  // Tốc độ thay đổi (%) so với `period` phiên trước.
  function roc(values, period) {
    return values.map(function (v, i) {
      const p = values[i - period];
      return i >= period && v != null && p != null && p !== 0 ? (100 * (v - p)) / p : null;
    });
  }

  // TRIX: % thay đổi 1 phiên của EMA ba lần; signal = EMA(TRIX).
  function trix(values, period, signal) {
    const e3 = ema(ema(ema(values, period), period), period);
    const line = roc(e3, 1);
    return { trix: line, signal: ema(line, signal || 9) };
  }

  // Aroon: số phiên kể từ đỉnh/đáy gần nhất trong `period` phiên, quy về 0–100.
  function aroon(high, low, period) {
    const n = high.length, up = nulls(n), down = nulls(n);
    for (let i = period; i < n; i++) {
      let hi = i, lo = i;
      for (let j = i - period; j <= i; j++) {
        if (high[j] >= high[hi]) hi = j;
        if (low[j] <= low[lo]) lo = j;
      }
      up[i] = (100 * (period - (i - hi))) / period;
      down[i] = (100 * (period - (i - lo))) / period;
    }
    return { up: up, down: down };
  }

  // Vortex: VI+ / VI− trên `period` phiên.
  function vortex(high, low, close, period) {
    const n = close.length, plus = nulls(n), minus = nulls(n);
    for (let i = period; i < n; i++) {
      let vp = 0, vm = 0, tr = 0;
      for (let j = i - period + 1; j <= i; j++) {
        vp += Math.abs(high[j] - low[j - 1]);
        vm += Math.abs(low[j] - high[j - 1]);
        tr += trueRange(high, low, close, j);
      }
      if (tr > 0) { plus[i] = vp / tr; minus[i] = vm / tr; }
    }
    return { plus: plus, minus: minus };
  }

  // Parabolic SAR (Wilder). dir = 1 tăng (SAR dưới giá), −1 giảm.
  function psar(high, low, step, max) {
    step = step || 0.02; max = max || 0.2;
    const n = high.length, sar = nulls(n), dir = nulls(n);
    if (n < 2) return { sar: sar, dir: dir };
    let d = high[1] >= high[0] ? 1 : -1;
    let s = d === 1 ? low[0] : high[0];
    let ep = d === 1 ? high[1] : low[1];
    let af = step;
    for (let i = 1; i < n; i++) {
      if (i > 1) {
        s = s + af * (ep - s);
        if (d === 1) s = Math.min(s, low[i - 1], low[i - 2]);
        else s = Math.max(s, high[i - 1], high[i - 2]);
      }
      if (d === 1 && low[i] < s) { d = -1; s = ep; ep = low[i]; af = step; }
      else if (d === -1 && high[i] > s) { d = 1; s = ep; ep = high[i]; af = step; }
      else if (d === 1 && high[i] > ep) { ep = high[i]; af = Math.min(max, af + step); }
      else if (d === -1 && low[i] < ep) { ep = low[i]; af = Math.min(max, af + step); }
      sar[i] = s;
      dir[i] = d;
    }
    return { sar: sar, dir: dir };
  }

  // Ichimoku. spanA/spanB đã dời tới trước `shift` phiên: giá trị tại i là mây đang nằm dưới/trên giá phiên i.
  function ichimoku(high, low, tenkanN, kijunN, spanBN, shift) {
    const mid = function (p) {
      const hh = highest(high, p), ll = lowest(low, p);
      return hh.map(function (h, i) { return h == null ? null : (h + ll[i]) / 2; });
    };
    const tenkan = mid(tenkanN), kijun = mid(kijunN), b = mid(spanBN);
    const n = high.length, spanA = nulls(n), spanB = nulls(n);
    for (let i = shift; i < n; i++) {
      const j = i - shift;
      if (tenkan[j] != null && kijun[j] != null) spanA[i] = (tenkan[j] + kijun[j]) / 2;
      spanB[i] = b[j];
    }
    return { tenkan: tenkan, kijun: kijun, spanA: spanA, spanB: spanB };
  }

  // Kênh Keltner: EMA giá đóng cửa ± mult × ATR.
  function keltner(high, low, close, period, mult, atrPeriod) {
    const mid = ema(close, period);
    const a = atr(high, low, close, atrPeriod || period);
    return {
      mid: mid,
      upper: mid.map(function (m, i) { return m != null && a[i] != null ? m + mult * a[i] : null; }),
      lower: mid.map(function (m, i) { return m != null && a[i] != null ? m - mult * a[i] : null; }),
    };
  }

  // OBV: cộng khối lượng phiên tăng, trừ phiên giảm.
  function obv(close, volume) {
    const out = new Array(close.length).fill(0);
    for (let i = 1; i < close.length; i++) {
      out[i] = out[i - 1] + (close[i] > close[i - 1] ? volume[i] : close[i] < close[i - 1] ? -volume[i] : 0);
    }
    return out;
  }

  // MFI: RSI có trọng số khối lượng theo giá điển hình.
  function mfi(high, low, close, volume, period) {
    const n = close.length, out = nulls(n);
    const tp = close.map(function (c, i) { return (high[i] + low[i] + c) / 3; });
    for (let i = period; i < n; i++) {
      let pos = 0, neg = 0;
      for (let j = i - period + 1; j <= i; j++) {
        const f = tp[j] * volume[j];
        if (tp[j] > tp[j - 1]) pos += f; else if (tp[j] < tp[j - 1]) neg += f;
      }
      out[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
    }
    return out;
  }

  // Hệ số dòng tiền mỗi phiên (−1…1): vị trí giá đóng cửa trong biên cao–thấp.
  function mfMultiplier(h, l, c) { return h > l ? ((c - l) - (h - c)) / (h - l) : 0; }

  // Chaikin Money Flow trên `period` phiên.
  function cmf(high, low, close, volume, period) {
    const n = close.length, out = nulls(n);
    for (let i = period - 1; i < n; i++) {
      let mf = 0, v = 0;
      for (let j = i - period + 1; j <= i; j++) { mf += mfMultiplier(high[j], low[j], close[j]) * volume[j]; v += volume[j]; }
      out[i] = v > 0 ? mf / v : 0;
    }
    return out;
  }

  // Đường tích lũy/phân phối (A/D line).
  function adl(high, low, close, volume) {
    const out = new Array(close.length).fill(0);
    for (let i = 0; i < close.length; i++) {
      out[i] = (i ? out[i - 1] : 0) + mfMultiplier(high[i], low[i], close[i]) * volume[i];
    }
    return out;
  }

  // VWAP trượt `period` phiên theo giá điển hình.
  function vwap(high, low, close, volume, period) {
    const n = close.length, out = nulls(n);
    for (let i = period - 1; i < n; i++) {
      let pv = 0, v = 0;
      for (let j = i - period + 1; j <= i; j++) { pv += ((high[j] + low[j] + close[j]) / 3) * volume[j]; v += volume[j]; }
      out[i] = v > 0 ? pv / v : close[i];
    }
    return out;
  }

  // Ultimate Oscillator (Williams), 3 chu kỳ a < b < c, trọng số 4:2:1.
  function ultimate(high, low, close, a, b, c) {
    const n = close.length, out = nulls(n);
    const bp = nulls(n), tr = nulls(n);
    for (let i = 1; i < n; i++) {
      const tl = Math.min(low[i], close[i - 1]);
      bp[i] = close[i] - tl;
      tr[i] = Math.max(high[i], close[i - 1]) - tl;
    }
    const avg = function (i, p) {
      let sb = 0, st = 0;
      for (let j = i - p + 1; j <= i; j++) { sb += bp[j]; st += tr[j]; }
      return st > 0 ? sb / st : 0;
    };
    for (let i = c; i < n; i++) out[i] = (100 * (4 * avg(i, a) + 2 * avg(i, b) + avg(i, c))) / 7;
    return out;
  }

  // Độ dốc hồi quy tuyến tính `period` phiên, quy ra % giá trung bình mỗi phiên.
  function linregSlope(values, period) {
    const n = values.length, out = nulls(n);
    const mx = (period - 1) / 2;
    let sxx = 0;
    for (let k = 0; k < period; k++) sxx += (k - mx) * (k - mx);
    for (let i = period - 1; i < n; i++) {
      let my = 0;
      for (let k = 0; k < period; k++) my += values[i - period + 1 + k];
      my /= period;
      let sxy = 0;
      for (let k = 0; k < period; k++) sxy += (k - mx) * (values[i - period + 1 + k] - my);
      out[i] = my !== 0 ? (100 * (sxy / sxx)) / my : 0;
    }
    return out;
  }

  // Nến Heikin-Ashi (mở/đóng cửa).
  function heikinAshi(open, high, low, close) {
    const n = close.length, o = nulls(n), c = nulls(n);
    for (let i = 0; i < n; i++) {
      c[i] = (open[i] + high[i] + low[i] + close[i]) / 4;
      o[i] = i ? (o[i - 1] + c[i - 1]) / 2 : (open[0] + close[0]) / 2;
    }
    return { open: o, close: c };
  }

  // Độ lệch chuẩn lợi suất ngày trong `period` phiên.
  function volatility(values, period) {
    const n = values.length, out = nulls(n);
    for (let i = period; i < n; i++) {
      let s = 0, s2 = 0;
      for (let j = i - period + 1; j <= i; j++) {
        const r = values[j - 1] ? values[j] / values[j - 1] - 1 : 0;
        s += r; s2 += r * r;
      }
      const m = s / period;
      out[i] = Math.sqrt(Math.max(0, s2 / period - m * m));
    }
    return out;
  }

  return {
    sma: sma, ema: ema, bollinger: bollinger, rsi: rsi, macd: macd, atr: atr, supertrend: supertrend, dmi: dmi,
    highest: highest, lowest: lowest, wma: wma, hma: hma, kama: kama, stochastic: stochastic, stochRsi: stochRsi,
    williamsR: williamsR, cci: cci, roc: roc, trix: trix, aroon: aroon, vortex: vortex, psar: psar, ichimoku: ichimoku,
    keltner: keltner, obv: obv, mfi: mfi, cmf: cmf, adl: adl, vwap: vwap, ultimate: ultimate, linregSlope: linregSlope,
    heikinAshi: heikinAshi, volatility: volatility, smaSkip: smaSkip,
  };
})();
