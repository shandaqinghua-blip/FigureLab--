/* 对话视图只管理消息与待确认方案。图形由现有编辑器绘制，模型连接由本地服务提供。 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);

  function create(editor, toast) {
    const panel = $('agent-panel');
    const messages = $('agent-messages');
    const thread = messages.parentElement;
    const input = $('agent-input');
    const history = [];
    const onFile = location.protocol === 'file:';
    let configured = false;
    let checked = false;
    let pending = null;
    let request = null;

    function sync() {
      $('agent-send').disabled = !configured || request !== null || !input.value.trim();
      $('agent-stop').hidden = request === null;
      $('agent-example').disabled = request !== null;
      $('agent-proposal').hidden = pending === null;
      $('agent-apply').disabled = request !== null;
      $('agent-discard').disabled = request !== null;
      const reset = $('agent-reset');
      reset.disabled = !request && !pending && !messages.childElementCount && !input.value;
      if (pending) $('agent-proposal-label').textContent = pending.operations.length + ' 个可编辑对象';
    }

    function display(role, text) {
      const bubble = document.createElement('p');
      bubble.className = 'agent-message';
      bubble.dataset.role = role;
      const author = document.createElement('strong');
      author.textContent = {user:'你',assistant:'绘图 Agent',error:'提示',example:'内置示例'}[role];
      // 模型文字只作为纯文本显示，回复里的标签与链接不能变成页面元素。
      bubble.append(author, document.createTextNode(text));
      messages.append(bubble);
      if (messages.childElementCount > 60) messages.firstElementChild.remove();
      thread.scrollTop = thread.scrollHeight;
    }

    function connection(label, message, state) {
      $('agent-provider').textContent = label;
      $('agent-status-text').textContent = message;
      $('agent-indicator').dataset.state = state;
    }

    async function checkConnection() {
      checked = true;
      configured = false;
      sync();
      if (onFile) {
        connection('离线绘图', '用 Node 启动本地服务可连接 Agent。', 'offline');
        return;
      }
      connection('绘图 Agent', '正在检查连接…', 'idle');
      const retry = $('agent-refresh');
      retry.disabled = true;
      try {
        const response = await fetch('/api/agent/status', {cache:'no-store', signal:AbortSignal.timeout(5000)});
        if (!response.ok) throw Error('status');
        const info = await response.json();
        configured = info.available === true;
        const provider = {codex:'本地 Codex',openai:'模型 API'}[info.provider] || '绘图 Agent';
        const label = configured && info.model ? provider + ' · ' + info.model : provider;
        connection(label, info.message || (configured ? '已载入服务配置' : '服务尚未配置'), configured ? 'ready' : 'offline');
      } catch {
        connection('Agent 服务未连接', '启动本地服务后，在它提供的地址打开此页面。', 'offline');
      } finally {
        retry.disabled = false;
        sync();
      }
    }

    function showPending(plan) {
      if (plan && !panel.hidden) AgentPlan.preview(editor, plan);
      else AgentPlan.clearPreview(editor);
      pending = plan;
      sync();
    }

    function stop() {
      if (!request) return;
      const active = request;
      request = null;
      active.controller.abort();
      sync();
      return active.message;
    }

    function reset() {
      stop();
      showPending(null);
      history.length = 0;
      messages.replaceChildren();
      $('agent-welcome').hidden = false;
      $('agent-context').checked = false;
      input.value = '';
      input.placeholder = '描述你要画的图形…';
      sync();
    }

    function remember(entry) {
      history.push(entry);
      if (history.length > 8) history.shift();
    }

    function replyContext(plan) {
      const reply = plan.reply.slice(0, 1900);
      const shapes = JSON.stringify(plan.operations);
      // 同一对话可延续上轮图形。把模型自己提出的图元带回去，便于识别
      // “把第二个框画窄些”这样的后续请求，不读取项目中的原始图表数据。
      return shapes.length < 4000 && plan.operations.length ? reply + '\n前次提案图元：' + shapes : reply;
    }

    async function send() {
      const message = input.value.trim();
      if (!configured || request || !message) return;
      const { width, height, widthMM } = editor.doc;
      const objects = $('agent-context').checked ? AgentPlan.summarize(editor.doc) : [];
      const active = {controller:new AbortController(), stale:false, message};
      request = active;
      $('agent-welcome').hidden = true;
      display('user', message);
      input.value = '';
      input.placeholder = 'Agent 正在构思图形…';
      sync();
      try {
        const response = await fetch('/api/agent', {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({message, history, context:{width,height,widthMM,objects}}),
          signal:active.controller.signal
        });
        const data = await response.json();
        if (request !== active) return;
        if (!response.ok) throw Error(typeof data.error === 'string' ? data.error : '模型请求未完成。');
        if (active.stale) throw Error('询问期间图版已修改。请以当前图版重新发起请求。');
        const plan = AgentPlan.validate(data, editor.doc);
        if (plan.operations.length) showPending(plan);
        remember({role:'user', content:message});
        remember({role:'assistant', content:replyContext(plan)});
        display('assistant', plan.reply || '已生成待确认的绘图方案。');
      } catch (error) {
        if (request !== active) return;
        display('error', error instanceof SyntaxError ? '本地服务未返回有效的绘图方案。' : error.message);
        if (!input.value) input.value = message;
      } finally {
        if (request === active) {
          request = null;
          input.placeholder = '描述你要画的图形…';
          sync();
        }
      }
    }

    function previewExample() {
      const {width, height} = editor.doc;
      const boxW = width * .19;
      const boxH = height * .12;
      const rowX = width * .145;
      const rowY = height * .41;
      const step = width * .26;
      const strokeWidth = Math.min(Math.min(width, height) * .003, 200);
      const fontSize = Math.max(.1, Math.min(boxW * .16, boxH * .36, 90));
      const operations = [];
      for (const [i, text] of ['样品准备','信号测量','数据整理'].entries()) {
        const x = rowX + i * step;
        operations.push(
          {type:'rect',x,y:rowY,w:boxW,h:boxH,rx:Math.min(boxW,boxH)*.15,fill:'#E5F2EB',stroke:'#1C7660',strokeWidth},
          {type:'text',x,y:rowY+(boxH-fontSize)/2,w:boxW,h:fontSize*1.25,text,fontSize,fill:'#244D44',align:'center'}
        );
        if (i < 2) operations.push({
          type:'arrow', x:x+boxW+width*.01, y:rowY+boxH/2, w:step-boxW-width*.02, h:0, stroke:'#317866', strokeWidth
        });
      }
      try {
        const plan = AgentPlan.validate({reply:'这是一组本地流程图示例，应用后可在图层和属性面板中编辑。',operations},editor.doc);
        showPending(plan);
        display('example', plan.reply);
      } catch (error) {
        display('error', error.message);
      }
    }

    $('agent-refresh').onclick = checkConnection;
    $('agent-example').onclick = previewExample;
    $('agent-reset').onclick = reset;
    $('agent-stop').onclick = () => {
      const message = stop();
      if (!input.value && message) input.value = message;
      input.placeholder = '描述你要画的图形…';
      display('error', '请求已停止。');
      sync();
    };
    $('agent-discard').onclick = () => { showPending(null); toast('已舍弃绘图预览'); };
    $('agent-apply').onclick = () => {
      const plan = pending;
      if (!plan || request) return;
      showPending(null);
      try {
        const count = AgentPlan.apply(editor, plan);
        toast('已应用 ' + count + ' 个对象，可一次撤销');
      } catch (error) {
        display('error', error.message);
      }
    };
    $('agent-form').onsubmit = event => { event.preventDefault(); void send(); };
    input.oninput = sync;
    input.onkeydown = event => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        void send();
      }
    };
    for (const button of panel.querySelectorAll('[data-agent-prompt]')) {
      button.onclick = () => { input.value = button.dataset.agentPrompt; input.focus(); sync(); };
    }
    sync();
    return {
      setVisible(visible) {
        panel.hidden = !visible;
        if (!visible) AgentPlan.clearPreview(editor);
        else {
          if (!checked) void checkConnection();
          if (pending) showPending(pending);
        }
      },
      documentChanged(reason) {
        if (reason === 'load') reset();
        else if (!['selection','tool'].includes(reason)) {
          if (request) request.stale = true;
          if (pending) {
            showPending(null);
            display('error', '图版已经修改，旧预览已清除。');
          }
        }
      }
    };
  }

  window.AgentChat = { create };
})();
