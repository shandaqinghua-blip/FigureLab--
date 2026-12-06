/* 科研图版的文件边界：渲染结果与可选的源数据分别写入，导入时只读取结构化数据。 */
(() => {
  'use strict';
  const svgNS = 'http://www.w3.org/2000/svg';
  const chartID = 'figurelab-source-data';
  const projectID = 'figurelab-project';
  const maxFileBytes = 24 * 1024 * 1024;

  function visibleCharts(doc) {
    const layers = new Set(doc.layers.filter(layer => layer.visible !== false).map(layer => layer.id));
    return doc.objects.filter(obj => obj.type === 'chart' && layers.has(obj.layer) && obj.visible !== false && obj.opacity !== 0);
  }

  function svgBlob(editor, scope) {
    let metadata;
    if (scope === 'charts') {
      // 用白名单限制共享内容，图层批注及其他对象属性只保存在完整工程中。
      const charts = visibleCharts(editor.doc).map(({ name, csv, xLabel, yLabel, colors, sourceName, plotMode }) =>
        ({ name, csv, xLabel, yLabel, colors, sourceName, plotMode }));
      metadata = { id: chartID, data: { format: 'FigureLabChartData', version: 1, charts } };
    } else if (scope === 'project') {
      metadata = { id: projectID, data: { format: 'FigureLab', version: 1, document: editor.doc } };
    }
    const blob = new Blob([editor.exportSVG({ metadata })], { type: 'image/svg+xml;charset=utf-8' });
    // 接收端以同一上限读取。避免交付一个本软件无法重新打开的复现文件。
    if (metadata && blob.size > maxFileBytes) throw Error('附带数据的 SVG 超过回读上限 24 MiB，请精简工程或分别保存图版和工程文件。');
    return blob;
  }

  function readArchive(text) {
    if (/<!DOCTYPE\b/i.test(text)) throw Error('仅支持不含 DTD 声明的 FigureLab SVG 文件。');
    const xml = new DOMParser().parseFromString(text, 'image/svg+xml');
    const root = xml.documentElement;
    if (root.localName !== 'svg' || root.namespaceURI !== svgNS || xml.getElementsByTagName('parsererror').length) {
      throw Error('SVG 文档格式无效。');
    }
    // 仅识别根节点直属的纯文本 metadata，外部 SVG 中的图形和脚本均不会进入工作台。
    const entries = [...root.children].filter(node => node.localName === 'metadata' && node.namespaceURI === svgNS &&
      [chartID, projectID].includes(node.getAttribute('id')));
    if (entries.length !== 1 || entries[0].children.length) {
      throw Error('未找到唯一有效的 FigureLab 源数据，请选择导出时已附带源数据或完整工程的 SVG。');
    }
    let data;
    try { data = JSON.parse(entries[0].textContent); }
    catch { throw Error('SVG 中的 FigureLab 数据损坏，无法解析。'); }
    if (!data || data.version !== 1) throw Error('SVG 中的 FigureLab 数据版本不受支持。');
    if (entries[0].id === projectID && data.format === 'FigureLab' &&
        Array.isArray(data.document?.layers) && Array.isArray(data.document?.objects)) return data;
    if (entries[0].id === chartID && data.format === 'FigureLabChartData' && Array.isArray(data.charts)) return data;
    throw Error('SVG 中的 FigureLab 数据结构无效。');
  }

  function readProjectSVG(text) {
    const archive = readArchive(text);
    if (archive.format !== 'FigureLab') throw Error('此 SVG 只附带图表数据。请在“数据绘图”中读取，或选择附带完整工程的 SVG。');
    // 与普通 JSON 工程走同一个 editor.load 校验入口，保持格式兼容。
    return archive.document;
  }

  function readChartsSVG(text) {
    const archive = readArchive(text);
    const charts = archive.format === 'FigureLab' ? visibleCharts(archive.document) : archive.charts;
    if (!charts.length || charts.length > 10000) throw Error('SVG 中没有可读取的可见图表，或图表数量超过上限。');
    if (charts.some(chart => !chart || typeof chart.csv !== 'string')) throw Error('SVG 中的图表记录无效。');
    return charts;
  }

  function rasterDimensions(doc, dpi) {
    const exactWidth = doc.widthMM / 25.4 * dpi;
    return [Math.max(1, Math.round(exactWidth)), Math.max(1, Math.round(exactWidth * doc.height / doc.width))];
  }

  // PNG 以每米像素数记录物理密度。替换浏览器的默认值，并重新计算块校验和，
  // 使排版软件按毫米还原图片，在 150 / 300 / 600 DPI 下保持同一成图宽度。
  async function pngDensity(blob, dpi) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const chunk = new Uint8Array(21), view = new DataView(chunk.buffer);
    view.setUint32(0, 9);
    chunk.set([112, 72, 89, 115], 4); // pHYs
    const ppm = Math.round(dpi / 0.0254);
    view.setUint32(8, ppm);
    view.setUint32(12, ppm);
    chunk[16] = 1; // 密度单位为米
    let crc = 0xffffffff;
    for (const byte of chunk.subarray(4, 17)) {
      crc ^= byte;
      for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    view.setUint32(17, (crc ^ 0xffffffff) >>> 0);
    const data = new DataView(bytes.buffer), parts = [bytes.subarray(0, 8)];
    for (let pos = 8; pos < bytes.length;) {
      const end = pos + 12 + data.getUint32(pos);
      const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
      if (type !== 'pHYs') parts.push(bytes.subarray(pos, end));
      if (type === 'IHDR') parts.push(chunk);
      pos = end;
    }
    return new Blob(parts, { type: 'image/png' });
  }

  async function pngBlob(editor, dpi) {
    const [width, height] = rasterDimensions(editor.doc, dpi);
    if (width * height > 48000000 || Math.max(width, height) > 16384) {
      throw Error('输出超过 4800 万像素或单边 16384 像素。请降低 DPI 或成图宽度。');
    }
    const svg = editor.exportSVG({ pixelSize: [width, height] });
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error('浏览器无法创建位图画布，请降低输出分辨率。');
      // SVG 已包含工程背景色，保留该颜色及可能存在的透明背景。
      ctx.drawImage(image, 0, 0, width, height);
      const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!png) throw Error('PNG 编码失败，请降低输出分辨率。');
      return await pngDensity(png, dpi);
    } finally { URL.revokeObjectURL(url); }
  }

  window.FigureArchive = { visibleCharts, svgBlob, readProjectSVG, readChartsSVG, rasterDimensions, pngBlob };
})();
