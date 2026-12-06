import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const apiDefault = 'https://api.openai.com/v1';
const outputLimit = 512 * 1024;
const toolFeatures = ['shell_tool', 'unified_exec', 'code_mode_host', 'multi_agent', 'multi_agent_v2',
  'browser_use', 'browser_use_external', 'in_app_browser', 'view_image', 'image_generation',
  'apps', 'plugins', 'hooks', 'request_permissions_tool', 'memory_tool', 'memories'];
const stringField = { type: ['string', 'null'] };
const numberField = { type: ['number', 'null'] };
const boolField = { type: ['boolean', 'null'] };
const shapeFields = {
  type: { type: 'string', enum: ['rect', 'ellipse', 'line', 'arrow', 'path', 'text'] },
  x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' },
  name: stringField, rotation: numberField, fill: stringField, stroke: stringField,
  strokeWidth: numberField, opacity: numberField, rx: numberField,
  dash: boolField, flipX: boolField, flipY: boolField, closed: boolField,
  points: { type: ['array', 'null'], items: { type: 'array', items: { type: 'number' } } },
  text: stringField, fontSize: numberField,
  fontWeight: { type: ['string', 'null'], enum: ['normal', 'bold', null] },
  align: { type: ['string', 'null'], enum: ['left', 'center', 'right', null] }
};
// Responses API 的严格模式要求所有属性必填，可选属性用 null。服务器与画布仍会复核结果。
export const planSchema = {
  type: 'object', additionalProperties: false, required: ['reply', 'operations'],
  properties: {
    reply: { type: 'string' },
    operations: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: Object.keys(shapeFields), properties: shapeFields
    } }
  }
};

const instructions = `你是 FigureLab 科研矢量绘图助手。只根据给出的文字与画布摘要提出可编辑方案。
输出单个 JSON 对象，reply 用用户的语言简要说明，operations 是图形对象数组，最多 80 项。
只建议新增对象。无法完成或仅需解释时，operations 返回空数组。不要编造科研结果、数据、比例尺、条件或引用。
使用 rect、ellipse、line、arrow、path、text。所有类型必须有 type、x、y、w、h，单位是画布单位，原点在左上。
对象绘制范围在画布内，留合适边距。若用户提供几何摘要，尽量避免与现有对象重叠。数组靠后的图形覆盖前面的。
线和箭头的起点默认在边界框左上、端点在右下，flipX、flipY 可分别反向；水平线和垂直线可用 0 高度或 0 宽度。
path 的 points 用相对于边界框左上角的 [x,y] 数组，closed 表示闭合；不用写 SVG path 字符串。
fill 和 stroke 只使用 #RGB、#RRGGBB 或 none。文字需给 text、fontSize，fontWeight 只用 normal 或 bold，align 只用 left、center 或 right。
其他可选属性为 name、rotation、fill、stroke、strokeWidth、opacity、rx、dash、flipX、flipY、points、closed、text、fontSize、fontWeight、align。
只在 JSON 中用上述字段，未使用的可选字段返回 null。禁止脚本、SVG/XML、命令、URL 或外部资源。
仅根据给定对话和上下文作答，无需调用文件、网络、浏览器、代码执行或其他工具。`;

function messages(request) {
  return [...request.history, {
    role: 'user', content: JSON.stringify({ message: request.message, canvas: request.context })
  }];
}

function parsePlan(output) {
  if (typeof output !== 'string' || !output.trim() || Buffer.byteLength(output) > outputLimit) {
    throw Error('模型没有返回完整的绘图方案。请缩小要求后重试。');
  }
  // 部分兼容端点会在 JSON 外加代码围栏。接受围栏，但整段内容仍必须是 JSON。
  const clean = output.trim().replace(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i, '$1');
  try { return JSON.parse(clean); }
  catch { throw Error('模型返回的方案不是有效 JSON。请重试或换一个支持结构化输出的模型。'); }
}

async function readUpstream(response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error('模型 API 返回了空响应。');
  let length = 0;
  const buffers = [];
  for (;;) {
    const {value, done} = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > outputLimit) {
      await reader.cancel();
      throw Error('模型 API 响应过大。请缩小绘图范围后重试。');
    }
    buffers.push(value);
  }
  try { return JSON.parse(Buffer.concat(buffers, length).toString('utf8')); }
  catch { throw Error('模型 API 返回了无效 JSON。请检查地址和接口类型。'); }
}

async function generateAPI(config, request, signal) {
  const context = messages(request);
  const isChat = config.api === 'chat';
  const chatLength = new URL(config.base).hostname === 'api.openai.com' ? 'max_completion_tokens' : 'max_tokens';
  const json = isChat
    ? {model: config.model, [chatLength]: 16000, messages: [{role: 'system', content: instructions}, ...context], response_format: {type: 'json_object'}}
    : {model: config.model, instructions, input: context, store: false, max_output_tokens: 16000,
       text: {format: {type: 'json_schema', name: 'figurelab_plan', strict: true, schema: planSchema}}};
  const headers = {'Content-Type': 'application/json'};
  if (config.key) headers.Authorization = 'Bearer ' + config.key;
  let response;
  try {
    response = await fetch(config.base + (isChat ? '/chat/completions' : '/responses'), {
      method: 'POST', redirect: 'error', headers, body: JSON.stringify(json), signal
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw Error('无法连接模型 API。请检查服务地址和网络。');
  }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401 || response.status === 403) throw Error('模型 API 拒绝了认证。请检查 API 密钥与模型权限。');
    if (response.status === 429) throw Error('模型 API 已限流或配额用尽。');
    throw Error('模型 API 返回 HTTP ' + response.status + '。请检查模型名称、API 地址和接口类型。');
  }
  const data = await readUpstream(response);
  const stop = data.choices?.[0];
  const content = isChat ? stop?.message?.content : data.output?.flatMap(item => item.content ?? []) ?? [];
  if (data.status === 'incomplete' || stop?.finish_reason === 'length') {
    throw Error('模型输出达到长度限制。请减少图形数量或分步绘制。');
  }
  if ((!isChat && content.some(item => item.type === 'refusal')) || (isChat && stop?.message?.refusal)) {
    throw Error('模型没有接受这次绘图请求。请调整描述后重试。');
  }
  return parsePlan(isChat ? content : content.filter(item => item.type === 'output_text').map(item => item.text).join(''));
}

function nativeCandidates(env) {
  const executable = process.platform === 'win32' ? 'codex.exe' : 'codex';
  const dirs = String(env.PATH ?? '').split(path.delimiter)
    .map(dir => dir.replace(/^"|"$/g, '')).filter(dir => path.isAbsolute(dir));
  const candidates = dirs.map(dir => path.join(dir, executable));
  if (process.platform === 'win32') {
    // npm 的 cmd/PowerShell 包装需要一个 shell。直接找到同一安装的原生程序。
    const triple = process.arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
    const npmArch = process.arch === 'arm64' ? 'arm64' : 'x64';
    for (const dir of dirs) {
      const npmRoot = path.join(dir, 'node_modules', '@openai');
      for (const vendor of [
        path.join(npmRoot, 'codex', 'node_modules', '@openai', 'codex-win32-' + npmArch, 'vendor'),
        path.join(npmRoot, 'codex-win32-' + npmArch, 'vendor'),
        path.join(npmRoot, 'codex', 'vendor')
      ]) {
        candidates.push(path.join(vendor, triple, 'bin', executable), path.join(vendor, triple, 'codex', executable));
      }
    }
  }
  return candidates;
}

async function findCodex(env) {
  const configuredPath = env.FIGURELAB_CODEX_BIN?.trim();
  if (configuredPath && (!path.isAbsolute(configuredPath) ||
      process.platform === 'win32' && !configuredPath.toLowerCase().endsWith('.exe'))) return undefined;
  const candidates = configuredPath ? [configuredPath] : nativeCandidates(env);
  for (const candidate of new Set(candidates)) {
    try {
      await access(candidate, constants.X_OK);
      if ((await stat(candidate)).isFile()) return candidate;
    } catch { /* PATH can contain missing or inaccessible entries. */ }
  }
}

function codexEnvironment(env) {
  // 继承 CLI 启动和登录所需的值，不把其他本地凭据交给子进程。
  const allowed = new Set(['path', 'systemroot', 'systemdrive', 'windir', 'comspec', 'pathext', 'userprofile', 'appdata',
    'localappdata', 'programdata', 'temp', 'tmp', 'tmpdir', 'home', 'shell', 'lang', 'lc_all', 'xdg_config_home',
    'xdg_data_home', 'codex_home', 'codex_api_key']);
  return Object.fromEntries(Object.entries(env).filter(([key]) => allowed.has(key.toLowerCase())));
}

function run(executable, args, options, input = '') {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {...options, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe']});
    let length = 0;
    const stdout = [], stderr = [];
    function append(buffer, chunk) {
      length += chunk.length;
      if (length <= outputLimit) buffer.push(chunk);
      else child.kill();
    }
    child.stdout.on('data', chunk => append(stdout, chunk));
    child.stderr.on('data', chunk => append(stderr, chunk));
    child.stdin.on('error', () => {});
    child.on('error', reject);
    child.on('close', code => {
      if (options.signal?.aborted) { reject(options.signal.reason); return; }
      if (length > outputLimit) { reject(Error('Codex CLI 返回过多输出，请缩小绘图范围。')); return; }
      resolve({code, stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8')});
    });
    child.stdin.end(input, 'utf8');
  });
}

async function inspectCodex(env) {
  const executable = await findCodex(env);
  if (!executable) return {message: '找不到 Codex CLI。请安装 CLI，或用 FIGURELAB_CODEX_BIN 指向原生可执行文件。'};
  const runOptions = {env: codexEnvironment(env), signal: AbortSignal.timeout(5000)};
  try {
    const {code, stdout} = await run(executable, ['exec', '--help'], runOptions);
    const flags = ['--ignore-user-config', '--ignore-rules', '--ephemeral', '--output-schema', '--output-last-message'];
    if (code !== 0 || !flags.every(flag => stdout.includes(flag))) {
      return {message: '当前 Codex CLI 缺少隔离运行选项。请更新 CLI 后重启 FigureLab。'};
    }
    const features = await run(executable, ['features', 'list'], runOptions);
    const supported = new Set(features.stdout.split(/\r?\n/).map(line => line.trim().split(/\s+/, 1)[0]));
    if (features.code !== 0 || !supported.has('shell_tool') || !supported.has('unified_exec')) {
      return {message: '无法确认 Codex CLI 的执行工具开关。请更新 CLI 后重启 FigureLab。'};
    }
    return {executable, runEnvironment: runOptions.env, disabledFeatures: toolFeatures.filter(feature => supported.has(feature))};
  } catch {
    return {message: '无法启动 Codex CLI。请检查可执行文件路径后重启 FigureLab。'};
  }
}

async function generateCodex(config, request, signal) {
  const scratch = await mkdtemp(path.join(tmpdir(), 'figurelab-codex-'));
  const work = path.join(scratch, 'canvas');
  const schema = path.join(scratch, 'plan-schema.json');
  const result = path.join(scratch, 'plan.json');
  try {
    await mkdir(work);
    await writeFile(schema, JSON.stringify(planSchema), {flag: 'wx'});
    // 使用空工作目录并忽略用户配置，避免将项目规则、插件或 MCP 工具交给绘图任务。
    const args = ['--ask-for-approval', 'never', 'exec', '--sandbox', 'read-only',
      '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--ephemeral',
      '--output-schema', schema, '--output-last-message', result, '--color', 'never',
      '-c', 'web_search="disabled"', '-c', 'shell_environment_policy.inherit="none"'];
    // CLI 版本之间的工具名称会变，启动时已检查其功能开关表。
    for (const feature of config.disabledFeatures) args.push('--disable', feature);
    if (config.model) args.push('-m', config.model);
    args.push('-');
    let output;
    try {
      output = await run(config.executable, args, {cwd: work, env: config.runEnvironment, signal},
        instructions + '\n\n对话和画布摘要（JSON 数据）\n' + JSON.stringify(messages(request)));
    } catch (error) {
      if (signal.aborted || !error.code) throw error;
      throw Error('无法运行 Codex CLI。请检查本机安装。');
    }
    if (output.code !== 0) {
      // CLI 日志可能有本机路径和登录信息，只向页面传可处理的错误。
      if (/401|unauthori[sz]ed|not logged in|authentication|auth token/i.test(output.stderr)) {
        throw Error('Codex CLI 登录无效。请在终端运行 codex login。');
      }
      if (/429|rate.limit|usage limit/i.test(output.stderr)) throw Error('Codex CLI 已限流或当前账户配额用尽。');
      throw Error('Codex CLI 未完成请求。请检查 CLI 版本、登录状态和模型设置。');
    }
    let final;
    try {
      if ((await stat(result)).size <= outputLimit) final = await readFile(result, 'utf8');
    } catch { /* A successful exit can still produce no final plan. */ }
    return parsePlan(final);
  } finally {
    // 路径由 mkdtemp 创建，删除范围仅限该次请求的临时目录。
    if (path.dirname(path.resolve(scratch)) === path.resolve(tmpdir()) &&
        path.basename(scratch).startsWith('figurelab-codex-')) {
      await rm(scratch, {recursive: true, force: true, maxRetries: 2, retryDelay: 100}).catch(() => {});
    }
  }
}

function configureAPI(env) {
  const model = env.FIGURELAB_AGENT_MODEL?.trim() || 'gpt-6.1-terra';
  const key = env.OPENAI_API_KEY?.trim();
  const api = env.FIGURELAB_AGENT_API?.trim() || 'responses';
  if (!['responses', 'chat'].includes(api)) return {model, message: 'FIGURELAB_AGENT_API 取值应为 responses 或 chat。'};
  try {
    const base = new URL(env.OPENAI_BASE_URL?.trim() || apiDefault);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
    if (base.protocol !== 'https:' && !(local && base.protocol === 'http:') ||
        base.username || base.password || base.search || base.hash) throw Error();
    if (base.hostname === 'api.openai.com' && !key) return {model, message: '请在服务端设置 OPENAI_API_KEY。'};
    return {model, key, api, base: base.href.replace(/\/+$/, '')};
  } catch {
    return {model, message: 'OPENAI_BASE_URL 需要 HTTPS 地址，或使用本机 HTTP 服务。地址中请省略认证与查询参数。'};
  }
}

export async function createProvider(env = process.env) {
  const provider = env.FIGURELAB_AGENT_PROVIDER?.trim() || (env.OPENAI_API_KEY || env.OPENAI_BASE_URL ? 'openai' : 'codex');
  const model = env.FIGURELAB_AGENT_MODEL?.trim() || null;
  const configuration = provider === 'openai' ? configureAPI(env) :
    provider === 'codex' ? {...await inspectCodex(env), model} :
    {model, message: 'FIGURELAB_AGENT_PROVIDER 取值应为 codex 或 openai。'};
  const status = {
    available: !configuration.message, provider, model: configuration.model,
    message: configuration.message || (provider === 'codex' ? '已找到 Codex CLI。首次发送时检查模型。' : '模型 API 已配置。首次发送时检查服务与模型。')
  };
  return {
    status,
    async getStatus() {
      if (!status.available || provider !== 'codex' || configuration.runEnvironment.CODEX_API_KEY) return status;
      try {
        // 只检查本机 CLI 的登录凭据。用户登录后刷新面板即可，无需重启。
        const {code} = await run(configuration.executable, ['login', 'status'],
          {env: configuration.runEnvironment, signal: AbortSignal.timeout(5000)});
        if (code === 0) return {...status, message: '已找到登录的 Codex CLI。'};
        return {...status, available: false, message: '已找到 Codex CLI。请在终端运行 codex login，再检查连接。'};
      } catch {
        return {...status, available: false, message: '暂时无法读取 Codex CLI 登录状态。请检查连接后重试。'};
      }
    },
    generate(request, signal) {
      if (configuration.message) throw Error(configuration.message);
      return provider === 'openai' ? generateAPI(configuration, request, signal) : generateCodex(configuration, request, signal);
    }
  };
}
