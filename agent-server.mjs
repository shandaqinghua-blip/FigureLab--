import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AgentPlan from './agent-plan.js';
import { createProvider } from './agent-providers.mjs';

const home = new URL('./', import.meta.url);
const publicFiles = new Set([
  'index.html', 'style.css', 'extra.css', 'agent.css',
  'engine.js', 'science.js', 'demo.js', 'export-archive.js',
  'dialogs.js', 'app.js', 'agent-plan.js', 'agent-chat.js', 'template-library.js', 'template-library.css',
  'templates-charts.js', 'templates-methods.js', 'templates-layouts.js', 'local-image.js'
]);
const mime = new Map([['.html', 'text/html'], ['.js', 'text/javascript'], ['.css', 'text/css']]);
const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const maxBody = 128 * 1024;
const geometryTypes = new Set(['rect', 'ellipse', 'line', 'arrow', 'path', 'text', 'chart', 'image']);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(res, status, data) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
}

async function parseRequest(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    throw new HttpError(415, '绘图请求需要 JSON。');
  }
  if (Number(req.headers['content-length']) > maxBody) throw new HttpError(413, '绘图请求过大。');
  const body = await new Promise((resolve, reject) => {
    let length = 0;
    const chunks = [];
    req.on('data', chunk => {
      length += chunk.length;
      if (length <= maxBody) chunks.push(chunk);
      else reject(new HttpError(413, '绘图请求过大。'));
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
  let raw;
  try { raw = JSON.parse(body); }
  catch { throw new HttpError(400, '读取绘图请求失败，请重试。'); }
  if (!raw || typeof raw.message !== 'string' || !raw.message.trim() || raw.message.length > 4000) {
    throw new HttpError(400, '请输入 1 至 4000 字符的绘图描述。');
  }
  const history = raw.history ?? [];
  if (!Array.isArray(history) || history.length > 8 || history.some(turn =>
    !turn || !['user', 'assistant'].includes(turn.role) || typeof turn.content !== 'string' || turn.content.length > 6000)) {
    throw new HttpError(400, '绘图对话历史格式无效或过长。');
  }
  const context = raw.context;
  if (!context || !['width', 'height'].every(key => Number.isFinite(context[key]) && context[key] >= 1 && context[key] <= 100000)) {
    throw new HttpError(400, '画布尺寸无效。');
  }
  const geometry = context.objects ?? [];
  if (!Array.isArray(geometry) || geometry.length > 50) throw new HttpError(400, '画布摘要最多可包含 50 个对象。');
  const objects = [];
  for (const item of geometry) {
    const keys = ['x', 'y', 'w', 'h', 'rotation'];
    if (!item || !geometryTypes.has(item.type) || !keys.every(key => Number.isFinite(item[key]) && Math.abs(item[key]) <= 1e6) ||
        item.w < 0 || item.h < 0) throw new HttpError(400, '画布摘要中存在无效图形。');
    // 即使页面误传完整工程对象，后端也只会转发这些几何量。
    const object = {type: item.type, x: item.x, y: item.y, w: item.w, h: item.h, rotation: item.rotation};
    if (item.selected === true) object.selected = true;
    objects.push(object);
  }
  const canvas = {width: context.width, height: context.height, objects};
  if (Number.isFinite(context.widthMM) && context.widthMM >= 0.1 && context.widthMM <= 10000) canvas.widthMM = context.widthMM;
  return {message: raw.message.trim(), history: history.map(({role, content}) => ({role, content})), context: canvas};
}

export function createAgentServer(provider, {timeout = 120000} = {}) {
  let busy = false;
  const server = createServer({requestTimeout: 15000, headersTimeout: 10000}, async (req, res) => {
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const {port} = server.address();
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (port === 80) hosts.push('127.0.0.1', 'localhost');
    const host = req.headers.host?.toLowerCase();
    if (!hosts.includes(host)) { json(res, 403, {error: '只接受本机 FigureLab 页面。'}); return; }
    try {
      const url = new URL(req.url, 'http://' + host);
      if (url.pathname === '/api/agent/status' && req.method === 'GET') {
        const status = provider.getStatus ? await provider.getStatus() : provider.status;
        if (!res.destroyed) json(res, 200, status);
        return;
      }
      if (url.pathname === '/api/agent' && req.method === 'POST') {
        // 在浏览器端只允许同源提交，其他本机网页不能借此触发模型调用。
        if (req.headers.origin !== 'http://' + host ||
            (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
          throw new HttpError(403, '请直接在本机 FigureLab 页面中发送对话。');
        }
        if (!provider.status.available) throw new HttpError(503, provider.status.message);
        if (busy) throw new HttpError(409, '已有绘图请求正在处理，请稍后再试。');
        const body = await parseRequest(req);
        if (busy) throw new HttpError(409, '已有绘图请求正在处理，请稍后再试。');
        if (res.destroyed) return;
        busy = true;
        const closed = new AbortController();
        const timer = AbortSignal.timeout(timeout);
        const signal = AbortSignal.any([closed.signal, timer]);
        res.once('close', () => closed.abort());
        try {
          const result = await provider.generate(body, signal);
          signal.throwIfAborted();
          json(res, 200, AgentPlan.validate(result, body.context));
        } catch (error) {
          if (closed.signal.aborted) return;
          if (timer.aborted) throw new HttpError(504, '绘图请求超时。请缩小范围后重试。');
          throw new HttpError(502, error.message || '模型没有生成可用的绘图方案。');
        } finally {
          busy = false;
        }
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) { json(res, 405, {error: '该地址不支持此请求方式。'}); return; }
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!publicFiles.has(file)) { json(res, 404, {error: '未找到该文件。'}); return; }
      const content = await readFile(new URL(file, home));
      res.writeHead(200, {'Content-Type': mime.get(path.extname(file)) + '; charset=utf-8', 'Cache-Control': 'no-cache'});
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch (error) {
      if (res.destroyed || res.writableEnded) return;
      if (error instanceof HttpError) json(res, error.status, {error: error.message});
      else if (error.code === 'ENOENT') json(res, 404, {error: '未找到该文件。'});
      else json(res, 500, {error: '工作台服务处理请求失败。'});
    }
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.FIGURELAB_PORT || 4284);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('FIGURELAB_PORT 必须是 1 至 65535 的端口。');
    process.exitCode = 1;
  } else {
    const provider = await createProvider();
    const server = createAgentServer(provider);
    server.once('error', error => {
      console.error(error.code === 'EADDRINUSE' ? '此端口已使用，请修改 FIGURELAB_PORT。' : '无法启动 FigureLab 工作台服务。');
      process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () => {
      const address = 'http://127.0.0.1:' + port + '/';
      console.log('FigureLab  ' + address);
      console.log(provider.status.message);
      if (process.platform === 'win32' && process.argv.includes('--open')) {
        // 监听成功后再交给系统打开网址，避免浏览器抢在服务启动前访问。
        const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', address], {
          windowsHide: true, stdio: 'ignore'
        });
        const manualOpen = () => console.warn('请在浏览器中打开 ' + address);
        browser.once('error', manualOpen);
        browser.once('exit', code => { if (code !== 0) manualOpen(); });
        browser.unref();
      }
    });
  }
}
