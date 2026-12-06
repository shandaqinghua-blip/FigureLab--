// Executed inside the browser by browser-smoke.mjs so this covers the actual SVG
// serializer, image decoder and Canvas PNG encoder on the user's platform.
export async function checkPublicationFiles() {
  const check = (condition, message) => { if (!condition) throw Error(message); };
  async function rejects(fn, pattern) {
    try { await fn(); } catch (error) { check(pattern.test(error.message), error.message); return; }
    throw Error('Expected a failure matching ' + pattern);
  }
  const art = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const editor = new Editor(art);
  const csv = 'Time (s),Raw & signal\n0,1.00000\n0,3.00000\n2,4.00000';
  const plot = { id: 'chart', name: 'Signal <A>', layer: 'published', type: 'chart', plotMode: 'sd',
    xLabel: 'Time', yLabel: 'Intensity', csv, sourceName: 'run-17.tsv', x: 30, y: 20, w: 150, h: 60 };
  editor.load({ title: 'Run <17> & calibration', widthMM: 25.4, width: 200, height: 100, background: 'none',
    layers: [{ id: 'published', name: 'Plots' }, { id: 'drafts', name: 'PRIVATE_LAYER', visible: false }],
    objects: [plot, { ...plot, id: 'hidden', layer: 'drafts', sourceName: 'PRIVATE_SOURCE' },
      { id: 'transparent', type: 'text', layer: 'published', text: 'PRIVATE_NOTE', opacity: 0 }] });

  const clean = await FigureArchive.svgBlob(editor, 'none').text();
  check(!/figurelab-source-data|figurelab-project|PRIVATE_|run-17\.tsv|1\.00000/.test(clean), 'Source or hidden object in publishing SVG');
  await rejects(() => FigureArchive.readProjectSVG(clean), /FigureLab 源数据/);
  const sourceOnly = await FigureArchive.svgBlob(editor, 'charts').text();
  const [reread, ...extra] = FigureArchive.readChartsSVG(sourceOnly);
  check(!sourceOnly.includes('PRIVATE_') && !extra.length && reread.csv === csv &&
    reread.plotMode === 'sd' && reread.sourceName === plot.sourceName, 'Chart-only data did not round-trip');
  await rejects(() => FigureArchive.readProjectSVG(sourceOnly), /只附带图表数据/);
  const full = await FigureArchive.svgBlob(editor, 'project').text();
  const restored = new Editor(document.createElementNS(art.namespaceURI, 'svg'));
  restored.load(FigureArchive.readProjectSVG(full));
  check(JSON.stringify(restored.doc) === JSON.stringify(editor.doc), 'Full project differs after SVG round-trip');
  check(FigureArchive.readChartsSVG(full).length === 1, 'Chart picker included hidden plots');
  await rejects(() => FigureArchive.readProjectSVG('<!DOCTYPE svg><svg/>'), /DTD/);
  await rejects(() => FigureArchive.readProjectSVG('<svg>'), /格式无效/);
  await rejects(() => FigureArchive.readProjectSVG(full.replace('"version":1', '"version":999')), /版本/);

  for (const dpi of [150, 300, 600]) {
    const blob = await FigureArchive.pngBlob(editor, dpi);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer), chunkTypes = [];
    for (let p = 8; p < bytes.length; p += view.getUint32(p) + 12) {
      const type = String.fromCharCode(...bytes.slice(p + 4, p + 8));
      chunkTypes.push(type);
      if (type === 'IHDR') check(view.getUint32(p + 8) === dpi && view.getUint32(p + 12) === dpi / 2, 'Wrong PNG dimensions at ' + dpi);
      if (type === 'pHYs') check(view.getUint32(p + 8) === Math.round(dpi / .0254) &&
        view.getUint32(p + 12) === Math.round(dpi / .0254) && bytes[p + 16] === 1, 'Wrong PNG density at ' + dpi);
    }
    check(chunkTypes.filter(t => t === 'pHYs').length === 1 && chunkTypes.indexOf('pHYs') < chunkTypes.indexOf('IDAT'),
      'PNG must contain a single density chunk before the image');
    const image = await createImageBitmap(blob);
    const sample = document.createElement('canvas').getContext('2d');
    sample.drawImage(image, 0, 0);
    check(sample.getImageData(0, 0, 1, 1).data[3] === 0, 'Transparent PNG acquired a background');
    image.close();
  }
  editor.setDocument({ widthMM: 1000 });
  await rejects(() => FigureArchive.pngBlob(editor, 600), /16384/);
  return 'PASS hidden-data privacy, archive reload and metadata validation, transparent 150/300/600 DPI PNGs';
}
