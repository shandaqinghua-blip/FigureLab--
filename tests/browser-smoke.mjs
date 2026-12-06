// Run with Node 22+ and a local Chromium browser. BROWSER_PATH overrides discovery.
// The temporary browser profile keeps the user's drawings and downloads untouched.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { checkPublicationFiles } from './export-archive.mjs';
import { createAgentServer } from '../agent-server.mjs';
import { createProvider } from '../agent-providers.mjs';

const project = fileURLToPath(new URL('../index.html', import.meta.url));
const browser = process.env.BROWSER_PATH || [
  path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft/Edge/Application/msedge.exe'),
  path.join(process.env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'
].find(existsSync);
assert(browser, 'Set BROWSER_PATH to the local Edge, Chrome or Chromium executable');

async function until(check, description, timeout = 15000) {
  const end = Date.now() + timeout;
  do {
    const result = await check();
    if (result) return result;
    await delay(80);
  } while (Date.now() < end);
  throw new Error('Timed out: ' + description);
}

// Chromium's local debugging protocol lets the test send real mouse events and
// read the files the browser downloads, using only Node's built-in WebSocket.
async function connect(url, exceptions) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let next = 0;
  const replies = new Map();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') {
      const info = message.params.exceptionDetails;
      exceptions.push(info.exception?.description || info.text);
    }
    if (replies.has(message.id)) {
      replies.get(message.id)(message);
      replies.delete(message.id);
    }
  });
  function call(method, params = {}, sessionId) {
    const id = ++next;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { replies.delete(id); reject(Error('Timed out: ' + method)); }, 20000);
      replies.set(id, result => {
        clearTimeout(timeout);
        if (result.error) reject(Error(method + ': ' + result.error.message));
        else resolve(result.result);
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  return { call, close: () => socket.close() };
}

async function listenLocal(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

async function closeLocal(server) {
  const stopped = once(server, 'close');
  server.close();
  server.closeAllConnections();
  await stopped;
}

function mockModel(requests) {
  return createServer(async (req, res) => {
    let text = '';
    for await (const piece of req) text += piece;
    const request = {
      location: req.url,
      authenticated: req.headers.authorization === 'Bearer figurelab-fixture',
      body: JSON.parse(text),
      canceled: false
    };
    requests.push(request);
    const message = JSON.parse(request.body.input.at(-1).content).message;
    if (message === '模拟请求停止') {
      res.on('close', () => { request.canceled = !res.writableEnded; });
      return;
    }
    if (message === '模拟认证错误') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'internal-service-detail' } }));
      return;
    }
    const plan = {
      reply: '示例模型已生成双框示意图。<img src="agent-untrusted">',
      operations: [
        { type: 'rect', name: 'Agent 输入框', x: 120, y: 365, w: 180, h: 85, rx: 12 },
        { type: 'text', name: 'Agent 文字标签', x: 135, y: 390, w: 150, h: 29,
          text: 'Sample collection', fontSize: 21, align: 'center' }
      ]
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ output: [{ content: [{ type: 'output_text', text: JSON.stringify(plan) }] }] }));
  });
}

const scratch = await mkdtemp(path.join(tmpdir(), 'figurelab-smoke-'));
const downloads = path.join(scratch, 'downloads');
const profile = path.join(scratch, 'profile');
await mkdir(downloads);
const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run',
  '--disable-background-networking', '--remote-debugging-port=0', '--user-data-dir=' + profile,
  'about:blank'], { windowsHide: true, stdio: 'ignore' });
const closed = new Promise(resolve => child.once('close', resolve));
const exceptions = [];
let cdp;
try {
  const portFile = path.join(profile, 'DevToolsActivePort');
  await until(() => existsSync(portFile), 'start Chromium', 25000);
  const [port, endpoint] = (await readFile(portFile, 'utf8')).trim().split(/\r?\n/);
  cdp = await connect('ws://127.0.0.1:' + port + endpoint, exceptions);
  const { targetInfos } = await cdp.call('Target.getTargets');
  const { sessionId } = await cdp.call('Target.attachToTarget', {
    targetId: targetInfos.find(target => target.type === 'page').targetId, flatten: true
  });
  const send = (method, params) => cdp.call(method, params, sessionId);
  await send('Runtime.enable');
  await send('Page.enable');
  await cdp.call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  async function evaluate(fn, ...args) {
    const expression = '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')';
    const answer = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (answer.exceptionDetails) throw Error(answer.exceptionDetails.exception?.description || answer.exceptionDetails.text);
    return answer.result.value;
  }
  const resize = (width, height) => send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false
  });
  const count = selector => evaluate(s => document.querySelectorAll(s).length, selector);
  const value = selector => evaluate(s => document.querySelector(s).value, selector);
  const text = selector => evaluate(s => document.querySelector(s).textContent, selector);
  async function click(selector, caption) {
    const point = await evaluate((s, title) => {
      const el = [...document.querySelectorAll(s)].find(n => n.getClientRects().length &&
        (title == null || n.textContent.trim() === title));
      if (!el) throw Error('Missing visible element: ' + s + ' ' + (title || ''));
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (!el.contains(document.elementFromPoint(x, y))) throw Error('Obscured: ' + s + ' ' + (title || ''));
      return { x, y };
    }, selector, caption);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }
  const action = id => click('[data-action="' + id + '"]');
  const button = name => click('#dialog button', name);
  const fill = (selector, val) => evaluate((s, v) => {
    const n = document.querySelector(s);
    n.value = v;
    n.dispatchEvent(new Event('input', { bubbles: true }));
    n.dispatchEvent(new Event('change', { bubbles: true }));
  }, selector, val);
  async function upload(selector, file) {
    const { root } = await send('DOM.getDocument');
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
    await send('DOM.setFileInputFiles', { nodeId, files: [file] });
  }
  async function downloaded(ext, trigger) {
    const old = new Set(await readdir(downloads));
    await trigger();
    const name = await until(async () => (await readdir(downloads)).find(f => !old.has(f) && f.endsWith(ext)), 'download ' + ext);
    return path.join(downloads, name);
  }

  await resize(1440, 900);
  await send('Page.navigate', { url: pathToFileURL(project).href });
  await until(() => count('#artboard [data-object]'), 'open example');
  console.log(await evaluate(checkPublicationFiles));
  const initialObjects = Number(await text('#object-count')), initialLayers = Number(await text('#layer-count'));
  assert(initialObjects > 5 && initialLayers > 1);
  await action('proof');
  assert(await evaluate(() => document.querySelector('#workspace').classList.contains('grayscale')));
  await action('proof');
  await action('dock');
  assert(await evaluate(() => document.querySelector('#inspector').hidden));
  await action('dock');
  assert(!(await evaluate(() => document.querySelector('#inspector').hidden)));
  await click('[data-tool="rect"]');
  await until(() => evaluate(() => document.querySelector('#workspace').dataset.tool === 'rect'), 'activate rectangle tool');
  // Dock changes resize the artboard. Wait for the frame to settle before
  // computing pointer coordinates that Chromium will use for hit testing.
  await evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const start = await evaluate(() => {
    const artboard = document.querySelector('#artboard');
    const r = artboard.getBoundingClientRect();
    const x = r.x + r.width * .15, y = r.y + r.height * .2;
    if (!artboard.contains(document.elementFromPoint(x, y))) throw Error('Rectangle start is obscured');
    return { x, y };
  });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...start, button: 'left', clickCount: 1 });
  const finish = { x: start.x + 40, y: start.y + 25 };
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...finish, buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...finish, button: 'left', clickCount: 1 });
  await until(() => text('#object-count').then(n => Number(n) === initialObjects + 1), 'finish rectangle');
  assert.equal(Number(await text('#object-count')), initialObjects + 1);
  await action('undo');
  assert.equal(Number(await text('#object-count')), initialObjects);
  await action('redo');
  assert.equal(Number(await text('#object-count')), initialObjects + 1);
  console.log('PASS pointer drawing, undo and redo');

  await click('#layer-tab');
  await action('add-layer');
  await fill('#dialog input', 'QA');
  await button('确定');
  assert.equal(Number(await text('#layer-count')), initialLayers + 1);
  await click('.fl-layer.active [title="隐藏图层"]');
  await click('.fl-layer.active [title="显示图层"]');
  await click('.fl-layer.active [title="锁定图层"]');
  await click('.fl-layer.active [title="解锁图层"]');
  await fill('#layer-search', '光源支座');
  assert.equal(await count('.object-entry'), 1);
  await click('.object-entry');
  assert.match(await text('#object-panel'), /光源支座/);
  await click('#layer-tab');
  await fill('#layer-search', 'QA');
  await click('.fl-layer-name', 'QA');
  await click('#prop-tab');
  console.log('PASS grayscale proof, dock, layer operations and object search');

  const source = 'Time (s),Signal (V)\n0,0.25\n0,0.75\n1,1.0\n1,2.0\n2,0.5';
  await action('chart');
  await fill('.fl-csv', 'x,y\n0,\n1,1');
  assert(await evaluate(() => document.querySelector('#dialog-footer .primary').disabled));
  await fill('.fl-csv', source);
  assert(!(await evaluate(() => document.querySelector('#dialog-footer .primary').disabled)));
  const modeSelector = '#dialog-body select:has(option[value="sem"])';
  await fill(modeSelector, 'points');
  assert.equal(await count('.fl-preview [data-part="observations"]'), 1);
  assert.equal(await count('.fl-preview [data-part="error-bars"]'), 0);
  await fill(modeSelector, 'sd');
  assert.match(await text('.fl-preview'), /Mean ± SD/);
  const errorPath = await evaluate(() => document.querySelector('.fl-preview [data-part="error-bars"]').getAttribute('d'));
  assert.equal(errorPath.match(/M/g).length, 6, 'two repeated X groups, three strokes per error bar');
  await click('.fl-group-stats summary');
  await until(() => count('.fl-group-table tbody tr'), 'show grouped statistics');
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.fl-group-table tbody tr')].map(tr => tr.cells[1].textContent)), ['2', '2', '1']);
  assert.match(await text('.fl-group-table'), /一次观测/);
  await fill(modeSelector, 'sem');
  const meanAndError = await text('.fl-group-table tbody tr:first-child td:nth-child(3)');
  const [mean, sem] = meanAndError.split(' ± ').map(Number);
  assert.equal(mean, .5);
  assert(Math.abs(sem - .25) < 1e-12);
  await button('插入图表');
  assert.equal(Number(await text('#object-count')), initialObjects + 2);
  const saved = await downloaded('.json', () => action('save'));
  const savedDoc = JSON.parse(await readFile(saved, 'utf8')).document;
  assert.equal(savedDoc.objects.at(-1).csv, source);
  assert.equal(savedDoc.objects.at(-1).plotMode, 'sem');
  console.log('PASS scatter, SD, SEM, singleton treatment, sample sizes and raw observations');

  await action('preflight');
  await fill('#dialog-body input', '30');
  assert(await count('.fl-issue button'));
  await click('.fl-issue button');
  assert(await evaluate(() => !document.querySelector('#dialog').open));
  await fill('#project-name', 'Temporary draft');
  await upload('#open-input', saved);
  await until(() => evaluate(() => document.querySelector('#dialog').open), 'confirm replacing draft');
  await button('继续');
  await until(() => value('#project-name').then(v => v === savedDoc.title), 'reopen project');
  assert.equal(Number(await text('#object-count')), savedDoc.objects.length);
  assert.equal(Number(await text('#layer-count')), savedDoc.layers.length);
  await until(() => text('#save-state').then(s => s.includes('暂存')), 'write draft');
  await send('Page.reload');
  await until(() => text('#save-state').then(s => s?.includes('恢复')).catch(() => false), 'restore draft after reload');
  console.log('PASS preflight results, object location, project open and draft restore');

  await action('export');
  const svg = await readFile(await downloaded('.svg', () => button('导出文件')), 'utf8');
  assert.match(svg, /width="180mm"/);
  assert.doesNotMatch(svg, /data-ui=|data-object=|Time \(s\),Signal \(V\)/);
  const scopeSelector = '#dialog-body select:has(option[value="project"])';
  await action('export');
  await fill(scopeSelector, 'charts');
  const chartsFile = await downloaded('.svg', () => button('导出文件'));
  const chartsXML = await readFile(chartsFile, 'utf8');
  const sharedChart = await evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'image/svg+xml');
    return JSON.parse(doc.getElementById('figurelab-source-data').textContent).charts.at(-1);
  }, chartsXML);
  assert.equal(sharedChart.csv, source);
  assert.equal(sharedChart.plotMode, 'sem');
  await action('chart');
  await upload('#dialog-body input[type="file"]', chartsFile);
  const importedChart = '#dialog-body select:not(:has(option[value="sem"]))';
  await until(() => count(importedChart), 'read chart archive');
  await fill(importedChart, String(savedDoc.objects.filter(o => o.type === 'chart').length - 1));
  assert.equal(await value('.fl-csv'), source);
  assert.equal(await value(modeSelector), 'sem');
  await button('取消');
  await action('export');
  await fill(scopeSelector, 'project');
  const projectSVG = await downloaded('.svg', () => button('导出文件'));
  await action('export');
  await fill('#dialog-body select', 'png');
  const png = await readFile(await downloaded('.png', () => button('导出文件')));
  assert.equal(png.readUInt32BE(16), Math.round(savedDoc.widthMM / 25.4 * 300));
  assert.equal(png.readUInt32BE(20), Math.round(savedDoc.widthMM / 25.4 * 300 * savedDoc.height / savedDoc.width));
  const density = png.indexOf('pHYs');
  assert(density > 0);
  assert.equal(png.readUInt32BE(density + 4), Math.round(300 / .0254));
  assert.equal(png.readUInt32BE(density + 8), Math.round(300 / .0254));
  assert.equal(png[density + 12], 1);
  await click('[data-menu="file"]');
  await action('replicates');
  await until(() => text('#artboard').then(s => s.includes('Mean ± SD')), 'load repeat-measurement example');
  assert.notEqual(await value('#project-name'), savedDoc.title);
  await upload('#open-input', projectSVG);
  await until(() => value('#project-name').then(v => v === savedDoc.title), 'reopen editable SVG');
  assert.equal(Number(await text('#object-count')), savedDoc.objects.length);
  await click('#layer-tab');
  await fill('#layer-search', '数据图表');
  await click('.object-entry:not([disabled])');
  await click('#object-panel button', '编辑源数据');
  assert.equal(await value('.fl-csv'), source);
  assert.equal(await value(modeSelector), 'sem');
  await button('取消');
  console.log('PASS SVG privacy, chart-data and full-project round trips, repeat example and PNG density');

  await resize(390, 844);
  await action('chart');
  assert(await evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    document.querySelector('#dialog').getBoundingClientRect().width <= innerWidth));
  await button('取消');
  await click('#layer-tab');
  await click('#prop-tab');
  console.log('PASS 390px responsive dialogs and tabs');

  const ghost = '#artboard [data-ui="agent-preview"]';
  const agentCount = () => text('#object-count').then(Number);
  const agentLayers = () => text('#layer-count').then(Number);
  const layout = () => evaluate(() => ['.tool-rail', '#workspace', '#inspector'].map(selector => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
    return [x, y, width, height];
  }));
  const isVisible = selector => evaluate(s => document.querySelector(s).getClientRects().length > 0, selector);
  async function capture(name) {
    if (!process.env.FIGURELAB_AGENT_SCREENSHOTS) return;
    const directory = path.resolve(process.env.FIGURELAB_AGENT_SCREENSHOTS);
    await mkdir(directory, { recursive: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(path.join(directory, name + '.png'), Buffer.from(data, 'base64'));
  }
  await resize(1440, 900);
  await evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  assert.deepEqual(await evaluate(() => {
    const templates = [...FigureChartTemplates, ...FigureMethodTemplates, ...FigureLayoutTemplates];
    const editor = new Editor(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    return [
      new Set(templates.map(item => item.id)).size,
      new Set(templates.map(item => item.category)).size,
      templates.filter(template => editor.previewShapes(template.build(), template.width, template.height).childElementCount > 0).length
    ];
  }), [50, 7, 50]);
  const beforeTemplateObjects = await agentCount(), beforeTemplateLayers = await agentLayers();
  await action('templates');
  assert.equal(await count('.template-card'), 50);
  await until(() => count('.template-thumbnail svg'), 'render actual template thumbnails');
  await capture('templates-desktop-gallery');
  await click('#template-filters button', '比较与分布');
  assert.equal(await count('.template-card'), 7);
  await fill('#template-search', 'not-a-template');
  assert.equal(await count('.template-card'), 0);
  assert(await isVisible('#template-empty'));
  assert(await evaluate(() => document.querySelector('#template-insert').disabled));
  await fill('#template-search', 'grouped bar');
  assert.match(await text('#template-preview-title'), /分组柱状图/);
  await click('#template-insert');
  assert(await agentCount() > beforeTemplateObjects);
  assert.equal(await agentLayers(), beforeTemplateLayers + 1);
  await click('.object-entry', '数据图表分组柱状图');
  await click('#object-panel button', '编辑源数据');
  assert.equal(await value('#dialog-body select:has(option[value="bars"])'), 'bars');
  await button('取消');
  await action('undo');
  assert.equal(await agentCount(), beforeTemplateObjects);
  assert.equal(await agentLayers(), beforeTemplateLayers);
  await action('templates');
  await click('#template-filters button', '论文排版');
  await fill('#template-search', '显微图与局部放大');
  await click('#template-open');
  await button('继续');
  assert.equal(await value('#project-name'), '显微图与局部放大');
  await click('#layer-tab');
  await fill('#layer-search', '图片');
  await click('.object-entry:not([disabled])');
  const photo = path.join(scratch, 'specimen.png');
  const encoded = await evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 10; canvas.height = 5;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#c8285a'; ctx.fillRect(0, 0, 10, 5);
    return canvas.toDataURL().split(',')[1];
  });
  await writeFile(photo, Buffer.from(encoded, 'base64'));
  await click('#object-panel button', '替换图片');
  await upload('#image-input', photo);
  await until(() => count('#artboard image'), 'decode and embed local image');
  const photoProject = await downloaded('.json', () => action('save'));
  const photoDocument = JSON.parse(await readFile(photoProject, 'utf8')).document;
  const photoObject = photoDocument.objects.find(object => object.type === 'image' && object.data);
  assert.equal(photoObject.pixelWidth, 10);
  assert.match(photoObject.data, /^data:image\/png;base64,/);
  await action('export');
  await fill('#dialog-body select', 'png');
  const photoPNG = await readFile(await downloaded('.png', () => button('导出文件')));
  const actualPixel = await evaluate(async (bytes, ux, uy) => {
    const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + bytes)).blob());
    const target = document.createElement('canvas');
    target.width = image.width; target.height = image.height;
    const ctx = target.getContext('2d');
    ctx.drawImage(image, 0, 0);
    return [...ctx.getImageData(Math.round(ux * image.width), Math.round(uy * image.height), 1, 1).data];
  }, photoPNG.toString('base64'), (photoObject.x + photoObject.w / 2) / photoDocument.width,
    (photoObject.y + photoObject.h / 2) / photoDocument.height);
  assert.deepEqual(actualPixel, [200, 40, 90, 255]);
  await upload('#open-input', photoProject);
  await until(() => text('#toast').then(content => content.includes('已打开本地工程')), 'reopen picture project');
  assert.equal(await count('#artboard image'), 1);
  await resize(390, 844);
  await action('templates');
  await fill('#template-category', '科研信息图');
  await fill('#template-search', '');
  assert.equal(await count('.template-card'), 7);
  assert(await evaluate(() => document.querySelector('#template-gallery').getBoundingClientRect().width <= innerWidth));
  await capture('templates-mobile-gallery');
  await click('#template-close');
  await resize(1440, 900);
  await send('Page.navigate', { url: pathToFileURL(project).href });
  await until(() => count('#artboard [data-object]'), 'return to drawing app');
  console.log('PASS 50 native template previews, gallery search and filters, data-bound insertion and undo, local image round-trip and PNG pixels');
  const beforeChat = await layout(), offlineObjects = await agentCount(), offlineLayers = await agentLayers();
  await click('#agent-tab');
  assert.deepEqual(await layout(), beforeChat);
  assert.match(await text('#agent-provider'), /离线/);
  assert(await evaluate(() => document.querySelector('#agent-send').disabled));
  await click('#agent-example');
  assert.equal(await count(ghost), 1);
  assert.equal(await agentCount(), offlineObjects);
  assert.equal(await agentLayers(), offlineLayers);
  await capture('agent-desktop-preview');
  await click('#prop-tab');
  assert.equal(await count(ghost), 0);
  await click('#agent-tab');
  assert.equal(await count(ghost), 1);
  await click('#agent-apply');
  assert(await agentCount() > offlineObjects);
  assert.equal(await agentLayers(), offlineLayers + 1);
  assert.equal(await count(ghost), 0);
  await action('undo');
  assert.equal(await agentCount(), offlineObjects);
  assert.equal(await agentLayers(), offlineLayers);
  await click('#agent-example');
  await click('#agent-discard');
  assert.equal(await count(ghost), 0);
  assert.equal(await agentCount(), offlineObjects);
  console.log('PASS offline Agent tab, preserved layout, discard, batch apply and one-step undo');

  const requests = [];
  const model = mockModel(requests);
  const modelURL = await listenLocal(model);
  const provider = await createProvider({
    FIGURELAB_AGENT_PROVIDER: 'openai', OPENAI_BASE_URL: modelURL + '/v1',
    OPENAI_API_KEY: 'figurelab-fixture', FIGURELAB_AGENT_MODEL: 'figurelab-fixture-model'
  });
  const server = createAgentServer(provider);
  const agentURL = await listenLocal(server);
  try {
    await send('Page.navigate', { url: agentURL });
    await until(() => evaluate(origin => location.origin === origin &&
      !!document.querySelector('#artboard [data-object]'), agentURL), 'open local Agent server');
    const originalObjects = await agentCount();
    await click('#agent-tab');
    await until(() => evaluate(() => document.querySelector('#agent-indicator').dataset.state === 'ready'), 'check model status');
    assert.match(await text('#agent-provider'), /模型 API/);
    await fill('#agent-input', '先绘制样品准备');
    await click('#agent-send');
    await until(() => count(ghost), 'receive first model proposal');
    assert.equal(await agentCount(), originalObjects);
    assert.equal(await count('#agent-messages img'), 0);
    assert.match(await text('#agent-messages'), /<img src="agent-untrusted">/);
    assert.equal(requests[0].location, '/v1/responses');
    assert.equal(requests[0].authenticated, true);
    assert.equal(requests[0].body.model, 'figurelab-fixture-model');
    assert.equal(requests[0].body.store, false);
    assert.deepEqual(JSON.parse(requests[0].body.input[0].content).canvas.objects, []);
    assert.equal(requests[0].body.input.length, 1);
    await click('#agent-context');
    await fill('#agent-input', '继续补充图版布局');
    await click('#agent-send');
    await until(() => count('#agent-messages [data-role="assistant"]').then(n => n === 2), 'receive next model proposal');
    const { input } = requests[1].body;
    assert.equal(input.length, 3);
    assert.deepEqual(input.map(turn => turn.role), ['user', 'assistant', 'user']);
    assert.equal(input[0].content, '先绘制样品准备');
    assert.match(input[1].content, /前次提案图元/);
    const secondContext = JSON.parse(input[2].content).canvas;
    assert.equal(secondContext.objects.length, Math.min(50, originalObjects));
    for (const object of secondContext.objects) {
      assert.deepEqual(Object.keys(object).sort(), ['h', 'rotation', 'type', 'w', 'x', 'y']);
    }
    assert.doesNotMatch(JSON.stringify(secondContext), /Wavelength|Absorbance|csv|紫外/);
    await click('#agent-apply');
    assert.equal(await agentCount(), originalObjects + 2);
    await action('undo');
    assert.equal(await agentCount(), originalObjects);
    assert.equal(await count(ghost), 0);

    await resize(390, 844);
    await fill('#agent-input', '模拟认证错误');
    await click('#agent-send');
    await until(() => text('#agent-messages').then(value => value.includes('模型 API 拒绝了认证')), 'surface a model authentication failure');
    assert.doesNotMatch(await text('#agent-messages'), /internal-service-detail|figurelab-fixture/);
    assert.equal(await value('#agent-input'), '模拟认证错误');
    assert(await evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      document.querySelector('#workspace').getBoundingClientRect().height > 0 &&
      document.querySelector('#agent-form').getBoundingClientRect().bottom <= innerHeight));
    await capture('agent-mobile-conversation');
    await fill('#agent-input', '模拟请求停止');
    await click('#agent-send');
    await until(() => requests.length === 4, 'start a cancelable model request');
    assert(await isVisible('#agent-stop'));
    await click('#agent-stop');
    await until(() => requests[3].canceled, 'abort model request');
    assert.match(await text('#agent-messages'), /请求已停止/);
    assert.equal(await count(ghost), 0);
    assert.deepEqual(exceptions, []);
    console.log('PASS HTTP Agent status, OpenAI-compatible requests, optional geometry, multi-turn history, 401, cancel and 390px layout');
  } finally {
    await closeLocal(server);
    await closeLocal(model);
  }
} finally {
  if (cdp) {
    await cdp.call('Browser.close').catch(() => {});
    cdp.close();
  } else child.kill();
  await Promise.race([closed, delay(1500)]);
  if (child.exitCode == null && !child.killed) child.kill();
  await rm(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
