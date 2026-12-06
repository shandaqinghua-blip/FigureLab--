(() => {
  'use strict';
  const ns = 'http://www.w3.org/2000/svg';
  const palette = ['#138878', '#7668BE', '#C87C35', '#42779D', '#C65372', '#70884B', '#775E54', '#435063'];
  const dashPatterns = ['', '8 4', '2 4', '10 4 2 4', '5 3', '12 4', '2 3 7 3', '6 3 2 3'];
  const defaultCSV = 'Wavelength,10 µM,20 µM,30 µM\n420,0.04,0.08,0.12\n450,0.10,0.20,0.30\n480,0.21,0.42,0.63\n510,0.32,0.64,0.96\n540,0.25,0.50,0.75\n570,0.11,0.22,0.33\n600,0.04,0.08,0.12';
  const plotModes = ['line', 'points', 'sd', 'sem', 'bars', 'stack', 'area'];
  const htmlColor = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
  const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

  function node(tag, attrs, content) {
    const el = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value !== undefined && value !== '') el.setAttribute(key, String(value));
    }
    if (content !== undefined) el.textContent = content;
    return el;
  }

  function exactDecimal(raw) {
    const [mantissa, exp = '0'] = raw.toLowerCase().split('e');
    const [whole, fraction = ''] = mantissa.replace(/^[+-]/, '').split('.');
    const digits = (whole + fraction).replace(/^0+/, '');
    if (!digits) return '0';
    const significant = digits.replace(/0+$/, '');
    const exponent = Number(exp) - fraction.length + digits.length - significant.length;
    return (mantissa.startsWith('-') ? '-' : '') + significant + 'e' + exponent;
  }

  // Parse quoted fields before converting numbers. No spreadsheet expressions are executed.
  function parseCSV(source) {
    if (typeof source !== 'string' || !source.trim()) throw Error('请粘贴带表头的 CSV 或制表符分隔数据。');
    if (source.length > 2_000_000) throw Error('数据文本超过 200 万字符，请缩小数据集。');
    const input = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    const header = input.split('\n', 1)[0].replace(/"(?:[^"]|"")*"/g, '');
    const delimiter = header.includes('\t') ? '\t' : ',';
    const records = [];
    let row = [], field = '', quoted = false, closed = false;
    function finishField() {
      row.push(field.trim());
      field = '';
      closed = false;
    }
    for (let i = 0; i <= input.length; i++) {
      const c = i === input.length ? '\n' : input[i];
      if (quoted) {
        if (c === '"') {
          if (input[i + 1] === '"') { field += '"'; i++; }
          else { quoted = false; closed = true; }
        } else field += c;
      } else if (c === delimiter || c === '\n') {
        finishField();
        if (c === '\n') {
          if (row.some(value => value !== '') || row.length > 1) records.push(row);
          row = [];
          if (records.length > 10001) throw Error('单个图表最多支持 10,000 行数据。');
        }
      } else if (c === '"' && !field.trim() && !closed) {
        field = '';
        quoted = true;
      } else {
        if (c === '"' || (closed && c.trim())) throw Error('引号位置错误，请检查数据文本。');
        field += c;
      }
    }
    if (quoted) throw Error('数据文本中有未闭合的引号。');
    const headers = records.shift() || [];
    if (headers.length < 2 || headers.length > 9) throw Error('需要一列 X 和 1 至 8 列 Y，以逗号或制表符分隔。');
    if (headers.some(v => !v || v.length > 120) || new Set(headers).size !== headers.length) {
      throw Error('列名必须非空、唯一，且长度不超过 120 个字符。');
    }
    if (records.length < 2) throw Error('表头之后至少需要两行数值。');
    const seen = headers.map(() => new Map());
    const rows = records.map((record, index) => {
      if (record.length !== headers.length) throw Error('第 ' + (index + 2) + ' 行列数与表头不符。');
      return record.map((value, col) => {
        const n = Number(value);
        const underflow = n === 0 && /[1-9]/.test(value.split(/[eE]/, 1)[0]);
        if (!numeric.test(value) || !Number.isFinite(n) || underflow || Math.abs(n) > 1e100 || (n !== 0 && Math.abs(n) < 1e-100)) {
          throw Error('第 ' + (index + 2) + ' 行「' + headers[col] + '」需要有限十进制数（绝对值为 0 或 10⁻¹⁰⁰ 至 10¹⁰⁰）。');
        }
        const previous = seen[col].get(n);
        if (previous === undefined) seen[col].set(n, value);
        else if (previous !== value && exactDecimal(previous) !== exactDecimal(value)) {
          throw Error('第 ' + (index + 2) + ' 行「' + headers[col] + '」与另一数值的差异小于双精度分辨率。请用原始数据减去共同基准后再导入。');
        }
        return n;
      });
    });
    return { headers, rows };
  }

  function validateChart(obj) {
    if (obj.plotMode != null && !plotModes.includes(obj.plotMode)) throw Error('无法识别图表的绘制方式。');
    for (const key of ['xLabel', 'yLabel']) {
      if (obj[key] != null && (typeof obj[key] !== 'string' || obj[key].length > 200)) throw Error('坐标轴标签最多 200 个字符。');
    }
    if (obj.colors != null && (!Array.isArray(obj.colors) || obj.colors.length > 8 || !obj.colors.every(c => typeof c === 'string' && htmlColor.test(c)))) {
      throw Error('数据系列颜色请使用十六进制颜色值。');
    }
    const data = parseCSV(obj.csv);
    if (['bars', 'stack', 'area'].includes(obj.plotMode)) {
      const positions = new Set(data.rows.map(row => row[0]));
      if (positions.size !== data.rows.length) throw Error('柱状图和面积图要求每个 X 只有一行，请先汇总重复观测。');
      if (obj.plotMode === 'area' && data.headers.length !== 2) throw Error('面积图需要一列 X 和一列 Y。');
      if (obj.plotMode === 'stack' && data.rows.some(row => row.slice(1).some(value => value < 0))) {
        throw Error('堆叠柱状图需要非负的 Y 值。');
      }
    }
    return data;
  }

  function scale(lo, hi, target) {
    if (lo === hi) {
      const pad = Math.abs(lo) * 0.05 || 1;
      lo -= pad; hi += pad;
    }
    const ideal = (hi - lo) / target;
    const decade = Math.pow(10, Math.floor(Math.log10(ideal)));
    const step = ([1, 2, 2.5, 5, 10].find(v => v >= ideal / decade - 1e-12) || 10) * decade;
    const first = Math.floor(lo / step + 1e-10) * step;
    const last = Math.ceil(hi / step - 1e-10) * step;
    const ticks = [];
    for (let i = 0; i <= Math.min(12, Math.round((last - first) / step)); i++) {
      const raw = first + step * i;
      ticks.push(Math.abs(raw) < step * 1e-9 ? 0 : raw);
    }
    return { lo: Math.min(first, lo), hi: Math.max(last, hi), ticks, step };
  }
  function formatTick(value, step) {
    if (value !== 0 && (Math.abs(value) >= 1e5 || Math.abs(value) < 0.001)) {
      return Number(value.toPrecision(15)).toExponential().replace('e+', 'e');
    }
    const decimals = Math.min(15, Math.max(0, -Math.floor(Math.log10(step)) + 1));
    return String(Number(value.toFixed(decimals)));
  }
  // Subtract a large common offset before generating tick marks. This keeps
  // nearby measurements distinguishable, even around a large timestamp.
  function displayAxis(lo, hi, target, axis, origin = 0) {
    const magnitude = Math.max(Math.abs(lo), Math.abs(hi));
    const span = hi - lo;
    const offset = !origin && span > 0 && magnitude / span > 1e4 ? lo : 0;
    const size = offset ? span : magnitude;
    const exponent = size > 0 && (size >= 1e5 || size < 0.001) ? Math.floor(Math.log10(size)) : 0;
    const divisor = 10 ** exponent;
    const project = v => (v - offset) / divisor;
    const limits = scale(project(lo), project(hi), target);
    const base = origin || offset;
    const note = base || exponent ? axis + ' = ' + (base ? String(base) + ' + ' : '') + 'tick' + (exponent ? ' × 1e' + exponent : '') : '';
    return { ...limits, project, note };
  }

  // 补偿求和会把大数相加时舍入掉的小量积起来。这样正负观测相消时，
  // 例如 1e20、1、-1e20 这一组，中间的 1 仍然能贡献到均值中。
  function compensatedSum(rows, read) {
    let sum = 0, correction = 0;
    for (const row of rows) {
      const term = read(row);
      const next = sum + term;
      correction += Math.abs(sum) >= Math.abs(term) ? (sum - next) + term : (term - next) + sum;
      sum = next;
    }
    return sum + correction;
  }

  function groupStats(rows, column, origin) {
    let lo = Infinity, hi = -Infinity;
    for (const row of rows) {
      const value = row[column] - origin;
      lo = Math.min(lo, value);
      hi = Math.max(hi, value);
    }
    // 同一批近似读数先减共同基准，再在小尺度内算方差。若先把均值加回
    // 很大的基准，均值有可能被舍入到某一个读数，导致误差线长短失真。
    const center = hi === lo || Math.max(Math.abs(hi), Math.abs(lo)) / (hi - lo) > 1e4 ? lo : 0;
    const delta = row => (row[column] - origin) - center;
    const meanDelta = compensatedSum(rows, delta) / rows.length;
    const plotY = center + meanDelta;
    const mean = origin + plotY;
    if (rows.length === 1) return { mean, plotY, sd: null, sem: null };
    const squares = compensatedSum(rows, row => (delta(row) - meanDelta) ** 2);
    const sd = Math.sqrt(squares / (rows.length - 1));
    return { mean, plotY, sd, sem: sd / Math.sqrt(rows.length) };
  }

  // 只对明确选择汇总的图表按 X 分组。折线保留原始行序，散点保留每一行。
  function prepareChart(obj) {
    const { rows, headers } = validateChart(obj);
    const mode = obj.plotMode ?? 'line';
    const aggregated = mode === 'sd' || mode === 'sem';
    const bars = mode === 'bars' || mode === 'stack';
    const filled = bars || mode === 'area';
    if (filled) rows.sort((a, b) => a[0] - b[0]);
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const row of rows) {
      xmin = Math.min(xmin, row[0]); xmax = Math.max(xmax, row[0]);
      for (let i = 1; i < row.length; i++) {
        ymin = Math.min(ymin, row[i]); ymax = Math.max(ymax, row[i]);
      }
    }
    if (filled) {
      // 柱高和填充面积以零为基线，避免截断基线导致视觉比值与实际数值不符。
      ymin = Math.min(ymin, 0);
      ymax = Math.max(ymax, 0);
    }
    if (mode === 'stack') {
      // 同一 X 的分量相加后决定最高柱，而不是用单个分量的最大值。
      for (const row of rows) ymax = Math.max(ymax, row.slice(1).reduce((sum, value) => sum + value, 0));
    }
    const groups = [], notes = [];
    let origin = 0, singletons = 0;
    if (aggregated) {
      const span = ymax - ymin;
      if (span > 0 && Math.max(Math.abs(ymin), Math.abs(ymax)) / span > 1e4) origin = ymin;
      const buckets = new Map();
      for (const row of rows) {
        if (!buckets.has(row[0])) buckets.set(row[0], []);
        buckets.get(row[0]).push(row);
      }
      ymin = Infinity; ymax = -Infinity;
      let minN = Infinity, maxN = 0;
      for (const [x, samples] of buckets) {
        const n = samples.length;
        minN = Math.min(minN, n); maxN = Math.max(maxN, n);
        if (n === 1) singletons++;
        const values = headers.slice(1).map((_, i) => groupStats(samples, i + 1, origin));
        for (const value of values) {
          const error = value[mode] ?? 0;
          ymin = Math.min(ymin, value.plotY - error);
          ymax = Math.max(ymax, value.plotY + error);
        }
        groups.push({ x, n, values });
      }
      groups.sort((a, b) => a.x - b.x);
      notes.push('Mean ± ' + mode.toUpperCase() + '  ·  n = ' + (minN === maxN ? minN : minN + '–' + maxN) + ' per X');
      if (minN !== maxN && groups.length <= 6) notes.push('n (X ascending): ' + groups.map(group => group.n).join(', '));
      if (singletons) notes.push('n = 1: marker only');
    } else if (mode === 'points') {
      notes.push('Raw observations  ·  N = ' + rows.length + ' per series');
    }
    const xs = displayAxis(xmin, xmax, 6, 'X');
    if (bars) {
      // 大坐标减去半个柱宽可能被浮点数舍入成原值。在已移除大基准的
      // 绘图区坐标里留边距，第一根和最后一根柱才能完整显示。
      const centers = rows.map(row => xs.project(row[0]));
      let spacing = Infinity;
      for (let i = 1; i < centers.length; i++) spacing = Math.min(spacing, centers[i] - centers[i - 1]);
      xs.lo = Math.min(xs.lo, centers[0] - spacing / 2);
      xs.hi = Math.max(xs.hi, centers.at(-1) + spacing / 2);
    }
    const ys = displayAxis(ymin, ymax, 4, 'Y', origin);
    notes.push(...[xs.note, ys.note].filter(Boolean));
    return { rows, headers, mode, groups, singletons, yOrigin: origin, xs, ys, notes };
  }
  function chartLayout(obj, series, noteCount) {
    const fs = Math.max(5, Math.min(100, Number(obj.fontSize) || 15));
    const minHeight = fs * (7 + 1.65 * Math.ceil(series / 2) + noteCount * 1.32);
    const factor = Math.min(1, Math.max(0, obj.w) / (fs * 30), Math.max(0, obj.h) / minHeight);
    return { fs, factor, w: obj.w / (factor || 1), h: obj.h / (factor || 1) };
  }
  function abbreviate(value, max) {
    const chars = Array.from(value);
    return chars.length <= max ? value : chars.slice(0, Math.max(1, max - 1)).join('') + '…';
  }
  // 一个系列的点共用一条 SVG 路径，数千次观测也不需要数千个 DOM 节点。
  // 不同系列配不同点形，灰度打印时也能从图例对照。
  function markerSymbol(size, series) {
    const r = Number(size.toFixed(2)), d = 2 * r;
    const shapes = [
      'm-' + r + ',0a' + r + ',' + r + ' 0 1,0 ' + d + ',0a' + r + ',' + r + ' 0 1,0 -' + d + ',0z',
      'm-' + r + ',-' + r + 'h' + d + 'v' + d + 'h-' + d + 'z',
      'm0,-' + r + 'l' + r + ',' + d + 'h-' + d + 'z',
      'm0,-' + r + 'l' + r + ',' + r + 'l-' + r + ',' + r + 'l-' + r + ',-' + r + 'z',
      'm-' + r + ',-' + r + 'h' + d + 'l-' + r + ',' + d + 'z',
      'm-' + r + ',0h' + d + 'm-' + r + ',-' + r + 'v' + d,
      'm-' + r + ',-' + r + 'l' + d + ',' + d + 'm0,-' + d + 'l-' + d + ',' + d,
      'm-' + r + ',-' + r + 'l' + d + ',' + r + 'l-' + d + ',' + r + 'z'
    ];
    return shapes[series];
  }
  function renderChart(obj, prepared) {
    const { rows, headers, xs, ys, notes, mode, groups } = prepared || prepareChart(obj);
    const { w, h, factor, fs } = chartLayout(obj, headers.length - 1, notes.length);
    const root = node('g', { transform: 'scale(' + factor + ')', 'font-family': 'Arial, sans-serif' });
    function draw(tag, attrs, content) {
      const el = node(tag, attrs, content);
      root.appendChild(el);
      return el;
    }
    const ink = '#314751', muted = '#526774';
    const yTicks = ys.ticks.map(t => formatTick(t, ys.step));
    const left = fs * (2.3 + Math.min(10, Math.max(...yTicks.map(t => t.length))) * 0.61);
    const right = w - fs * 2.1;
    const bottom = h - fs * 2.95;
    const n = headers.length - 1;
    const cols = Math.max(1, Math.min(n, Math.floor((right - left) / (fs * 8))));
    const legendHeight = Math.ceil(n / cols) * 1.65 * fs;
    const top = legendHeight + fs * (0.65 + notes.length * 1.32);
    const plotTop = Math.min(top, bottom - fs * 1.8);
    const isBar = mode === 'bars' || mode === 'stack';
    const X = v => left + (v - xs.lo) / (xs.hi - xs.lo) * (right - left);
    const Y = v => bottom - (v - ys.lo) / (ys.hi - ys.lo) * (bottom - plotTop);
    const label = (x, y, text, attrs = {}) => draw('text', { x, y, fill: muted, 'font-size': fs, ...attrs }, text);
    notes.forEach((note, i) => label(0, legendHeight + fs * (0.75 + i * 1.32), note));
    for (let i = 0; i < ys.ticks.length; i++) {
      const y = Y(ys.ticks[i]);
      draw('line', { x1: left, y1: y, x2: right, y2: y, stroke: '#DDE7E7', 'stroke-width': 1, 'stroke-dasharray': '3 5' });
      label(left - fs * 0.6, y + fs * 0.31, yTicks[i], { 'text-anchor': 'end' });
    }
    draw('path', { d: 'M' + left + ' ' + plotTop + 'V' + bottom + 'H' + right, fill: 'none', stroke: '#617780', 'stroke-width': 1.45 });
    for (const value of xs.ticks) {
      const x = X(value);
      draw('line', { x1: x, y1: bottom, x2: x, y2: bottom + 4, stroke: '#617780', 'stroke-width': 1.25 });
      label(x, bottom + fs * 1.35, formatTick(value, xs.step), { 'text-anchor': 'middle' });
    }
    const xTitle = obj.xLabel || headers[0], yTitle = obj.yLabel || '';
    label((left + right) / 2, h - 2, abbreviate(xTitle, Math.floor((right - left) / fs / 0.72)), { fill: ink, 'text-anchor': 'middle' }).appendChild(node('title', {}, xTitle));
    label(0, 0, abbreviate(yTitle, Math.floor((bottom - plotTop) / fs / 0.55)), {
      fill: ink, 'text-anchor': 'middle', transform: 'translate(' + fs + ' ' + ((plotTop + bottom) / 2) + ') rotate(-90)'
    }).appendChild(node('title', {}, yTitle));

    let barBand = 0;
    if (isBar) {
      const centers = rows.map(row => X(xs.project(row[0])));
      let spacing = Infinity;
      for (let i = 1; i < centers.length; i++) spacing = Math.min(spacing, centers[i] - centers[i-1]);
      barBand = Math.max(.001, spacing * .8);
    }
    const barBase = isBar ? Array(rows.length).fill(0) : [];
    const slot = Math.min((right - left) / cols, fs * Math.max(7, Math.min(18, Math.max(...headers.slice(1).map(v => v.length)) * 0.66 + 3.1)));
    for (let series = 0; series < n; series++) {
      const color = obj.colors?.[series] || palette[series];
      const strokeWidth = Number.isFinite(obj.strokeWidth) ? Math.max(0.05, obj.strokeWidth) : 2.8;
      const style = { stroke: color, 'stroke-width': strokeWidth, 'stroke-dasharray': dashPatterns[series], 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' };
      const lx = right - cols * slot + (series % cols) * slot;
      const ly = fs * (0.72 + Math.floor(series / cols) * 1.65);
      const barKey = () => draw('rect', {x:lx, y:ly-fs*.38, width:fs*1.55, height:fs*.7, fill:color, opacity:.86});
      if (isBar) {
        const span = mode === 'stack' ? barBand : barBand / n;
        const width = span * (mode === 'stack' ? 1 : .86);
        const d = rows.map((row, i) => {
          const center = X(xs.project(row[0]));
          const start = mode === 'stack' ? barBase[i] : 0;
          const end = start + row[series + 1];
          barBase[i] = end;
          const x = center - barBand/2 + (mode === 'stack' ? 0 : span*series + (span-width)/2);
          const base = Y(ys.project(start));
          const tip = Y(ys.project(end));
          return 'M'+x.toFixed(3)+','+base.toFixed(3)+'V'+tip.toFixed(3)+'h'+width.toFixed(3)+'V'+base.toFixed(3)+'Z';
        }).join(' ');
        draw('path', {d, fill:color, opacity:.86, 'data-part':'bars'}).appendChild(node('title', {}, headers[series + 1]));
        barKey();
      } else if (mode === 'line' || mode === 'area') {
        const coordinates = rows.map(row => {
          return X(xs.project(row[0])).toFixed(3)+','+Y(ys.project(row[series+1])).toFixed(3);
        });
        const d = 'M' + coordinates.join('L');
        if (mode === 'area') {
          const baseline = Y(ys.project(0)).toFixed(3);
          const lastX = X(xs.project(rows.at(-1)[0])).toFixed(3);
          const firstX = X(xs.project(rows[0][0])).toFixed(3);
          draw('path', {d:d+'L'+lastX+','+baseline+'H'+firstX+'Z',fill:color,opacity:.24,'data-part':'area'});
        }
        draw('path', { d, ...style }).appendChild(node('title', {}, headers[series + 1]));
        if (mode === 'area') barKey();
        else draw('line', { x1: lx, x2: lx + fs * 1.65, y1: ly, y2: ly, ...style });
      } else {
        const radius = fs * 0.24;
        const symbol = markerSymbol(radius, series);
        const markerPath = (x, y) => 'M' + x.toFixed(3) + ',' + y.toFixed(3) + symbol;
        const markers = [], bars = [];
        const markerStyle = { stroke: color, fill: '#fff', 'stroke-width': strokeWidth, 'stroke-linejoin': 'round' };
        if (mode === 'points') {
          for (const row of rows) markers.push(markerPath(X(xs.project(row[0])), Y(ys.project(row[series + 1]))));
        } else {
          for (const group of groups) {
            const cx = X(xs.project(group.x));
            const value = group.values[series];
            markers.push(markerPath(cx, Y(ys.project(value.plotY))));
            const error = value[mode];
            // n=1 无法估计样本方差；留空避免把“未知”画成误差恰好等于零。
            if (error === null) continue;
            const top = Y(ys.project(value.plotY + error)).toFixed(3);
            const bottom = Y(ys.project(value.plotY - error)).toFixed(3);
            const cap = radius * 1.6;
            bars.push('M' + cx.toFixed(3) + ',' + top + 'V' + bottom
              + 'M' + (cx - cap).toFixed(3) + ',' + top + 'h' + (2 * cap).toFixed(3)
              + 'M' + (cx - cap).toFixed(3) + ',' + bottom + 'h' + (2 * cap).toFixed(3));
          }
        }
        if (bars.length) draw('path', { d: bars.join(' '), fill: 'none', stroke: color, 'stroke-width': strokeWidth, 'data-part': 'error-bars' });
        draw('path', { d: markers.join(' '), ...markerStyle, 'data-part': 'observations' }).appendChild(node('title', {}, headers[series + 1]));
        draw('path', { d: markerPath(lx + fs * 0.8, ly), ...markerStyle });
      }
      label(lx + fs * 2.1, ly + fs * 0.33, abbreviate(headers[series + 1], Math.floor((slot / fs - 2.25) / 0.65)), { fill: ink }).appendChild(node('title', {}, headers[series + 1]));
    }
    return root;
  }

  let textContext;
  function outOfBounds(obj, doc) {
    let x = 0, y = 0, w = obj.w, h = obj.h;
    if (obj.type === 'text' && typeof document.createElement === 'function') {
      textContext ||= document.createElement('canvas').getContext('2d');
      if (textContext) {
        const fs = obj.fontSize || 16;
        textContext.font = (obj.fontWeight || 'normal') + ' ' + fs + 'px ' + (obj.fontFamily || 'Arial');
        textContext.textAlign = obj.align === 'center' ? 'center' : obj.align === 'right' ? 'right' : 'left';
        const anchor = (obj.align === 'center' ? w / 2 : obj.align === 'right' ? w : 0) + (obj.textDx || 0);
        let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
        String(obj.text ?? '').split(/\r?\n/).forEach((line, i) => {
          if (!line.trim()) return;
          // 把 SVG 的基线补偿也加进测量，才能判断旋转后的字形会不会裁切。
          const m = textContext.measureText(line), baseline = fs * (0.82 + i * 1.25) + (obj.textDy || 0);
          l = Math.min(l, anchor - m.actualBoundingBoxLeft); r = Math.max(r, anchor + m.actualBoundingBoxRight);
          t = Math.min(t, baseline - m.actualBoundingBoxAscent); b = Math.max(b, baseline + m.actualBoundingBoxDescent);
        });
        if (Number.isFinite(l + r + t + b)) { x = l; y = t; w = r - l; h = b - t; }
      }
    }
    const a = (obj.rotation || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const dx = x + w / 2 - obj.w / 2, dy = y + h / 2 - obj.h / 2;
    const cx = obj.x + obj.w / 2 + c * dx - s * dy, cy = obj.y + obj.h / 2 + s * dx + c * dy;
    const halfStroke = !['chart','text'].includes(obj.type) && obj.stroke && obj.stroke !== 'none' ? (obj.strokeWidth || 0) / 2 : 0;
    const ex = (Math.abs(c) * w + Math.abs(s) * h) / 2 + halfStroke;
    const ey = (Math.abs(s) * w + Math.abs(c) * h) / 2 + halfStroke;
    return cx - ex < -0.01 || cy - ey < -0.01 || cx + ex > doc.width + 0.01 || cy + ey > doc.height + 0.01;
  }

  function preflight(doc, options = {}) {
    const minFont = Number(options.minFontPt) || 6;
    const minLine = Number(options.minLinePt) || 0.25;
    const pt = doc.widthMM * 72 / 25.4 / doc.width;
    const issues = [];
    if (!Number.isFinite(pt) || pt <= 0) return [{ id: null, code: 'size', severity: 'error', message: '成图宽度无效', detail: '请设置大于零的画布和成图宽度。' }];
    const visible = new Set(doc.layers.filter(l => l.visible !== false).map(l => l.id));
    for (const obj of doc.objects.filter(o => visible.has(o.layer) && o.opacity !== 0 && o.visible !== false)) {
      const name = obj.name || obj.text?.slice(0, 18) || obj.type;
      const add = (code, message, detail, severity = 'warning') => issues.push({ id: obj.id, code, severity, message, detail: name + ' · ' + detail });
      const isChart = obj.type === 'chart';
      let fs = Number(obj.fontSize) || 16, factor = 1;
      if (isChart) {
        try {
          const data = prepareChart(obj);
          ({ fs, factor } = chartLayout(obj, data.headers.length - 1, data.notes.length));
          if (data.singletons) add('replicates', '存在仅一次观测的 X 组', data.singletons + ' 个 X 组只显示均值点，无法估计 SD 或 SEM。请核对重复数。');
        } catch (e) { add('data', '图表数据无效', e.message, 'error'); }
      }
      if ((isChart || obj.type === 'text') && fs * pt * factor < minFont) {
        add('font', '最终字号偏小', (fs * pt * factor).toFixed(2) + ' pt，参考下限 ' + minFont + ' pt。');
      }
      const lineWidth = isChart ? Math.max(.05, Math.min(obj.strokeWidth ?? 2.8, 1)) : obj.strokeWidth ?? 1;
      if ((isChart || (obj.stroke && obj.stroke !== 'none' && obj.type !== 'text')) && lineWidth > 0 && lineWidth * pt * factor < minLine) {
        add('stroke', '最终线宽偏细', (lineWidth * pt * factor).toFixed(2) + ' pt，参考下限 ' + minLine + ' pt。');
      }
      if (outOfBounds(obj, doc)) {
        add('bounds', '对象超出画布', obj.type === 'text' ? '按当前字体测量的文字超出画布，导出可能裁切。' : '对象外框在画布之外，导出可能裁切。');
      }
      if (isChart) {
        if (!obj.xLabel?.trim() || !obj.yLabel?.trim()) add('axis', '坐标轴说明不完整', '请补充轴名，物理量请附单位。');
      }
    }
    return issues;
  }
  window.Science = { parseCSV, validateChart, prepareChart, renderChart, preflight, defaultCSV };
})();
