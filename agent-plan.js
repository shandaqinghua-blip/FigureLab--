/* 模型只提出图形参数。绘图、预览和写入始终通过 FigureLab 编辑器执行。 */
(() => {
  'use strict';

  const types = new Set(['rect', 'ellipse', 'line', 'arrow', 'path', 'text']);
  const fields = new Set([
    'type', 'x', 'y', 'w', 'h', 'name', 'rotation', 'fill', 'stroke', 'strokeWidth',
    'opacity', 'rx', 'dash', 'flipX', 'flipY', 'points', 'closed', 'text', 'fontSize',
    'fontWeight', 'align'
  ]);
  const paintPattern = /^(?:none|#[0-9a-f]{3}|#[0-9a-f]{6})$/i;
  const maxObjects = 80;

  function record(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function number(value, label, min, max) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
      throw Error(label + '超出有效范围 ' + min + '–' + max);
    }
    return value;
  }

  function text(value, label, max) {
    if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value)) {
      throw Error(label + '必须是有效文字，最长 ' + max + ' 字符');
    }
    return value;
  }

  function color(value, label) {
    if (typeof value !== 'string' || !paintPattern.test(value)) {
      throw Error(label + '请使用十六进制颜色或 none');
    }
    return value.toLowerCase();
  }

  function bool(value, label) {
    if (typeof value !== 'boolean') throw Error(label + '必须为布尔值');
    return value;
  }

  function choice(value, valid, label) {
    if (!valid.includes(value)) throw Error(label + '超出支持范围');
    return value;
  }

  function shape(raw, width, height) {
    if (!record(raw) || !types.has(raw.type)) throw Error('对象类型无法识别');
    for (const key of Object.keys(raw)) {
      if (!fields.has(key)) throw Error('不支持的绘图属性 ' + key);
    }
    const { type } = raw;
    const x = number(raw.x, 'X 坐标', 0, width);
    const y = number(raw.y, 'Y 坐标', 0, height);
    // 各坐标上允许微小舍入误差，避免十进制加减在贴边时误判为出界。
    const w = number(raw.w, '宽度', 0, width - x + 1e-8);
    const h = number(raw.h, '高度', 0, height - y + 1e-8);
    const shapeFill = ['rect', 'ellipse'].includes(type);
    const dimensionless = ['line', 'arrow', 'path'].includes(type);
    if (dimensionless ? !(w || h) : !(w && h)) throw Error('需要非空图形尺寸');

    const obj = {
      type, x, y, w, h,
      name: text(raw.name ?? '', '对象名称', 120).trim(),
      rotation: number(raw.rotation ?? 0, '旋转角度', -360, 360),
      opacity: number(raw.opacity ?? 1, '不透明度', 0.01, 1),
      fill: color(raw.fill ?? (type === 'text' ? '#19382c' : shapeFill ? '#e4f2ec' : 'none'), '填充颜色'),
      stroke: color(raw.stroke ?? (type === 'text' ? 'none' : '#267060'), '描边颜色'),
      strokeWidth: number(raw.strokeWidth ?? 2, '线宽', 0, 200)
    };
    // 由白名单构造新对象。模型输出的内容无法变成 SVG 节点、URL 或属性名。
    if (type === 'rect') obj.rx = number(raw.rx ?? 0, '圆角', 0, Math.min(w, h) / 2);
    if (type !== 'text') obj.dash = bool(raw.dash ?? false, '虚线开关');
    if (type === 'line' || type === 'arrow') {
      obj.flipX = bool(raw.flipX ?? false, 'FlipX');
      obj.flipY = bool(raw.flipY ?? false, 'FlipY');
    }
    if (type === 'path') {
      if (!Array.isArray(raw.points) || raw.points.length < 2 || raw.points.length > 300) {
        throw Error('自由路径需要 2 至 300 个点');
      }
      obj.points = raw.points.map(pair => {
        if (!Array.isArray(pair) || pair.length !== 2) throw Error('路径点应为相对坐标 [x,y]');
        return [number(pair[0], '路径点 X', 0, w), number(pair[1], '路径点 Y', 0, h)];
      });
      obj.closed = bool(raw.closed ?? false, '闭合路径');
    }
    if (type === 'text') {
      obj.text = text(raw.text, '图中文字', 2000);
      if (!obj.text.trim()) throw Error('文本对象不能为空');
      obj.fontSize = number(raw.fontSize ?? 20, '字号', 0.1, 256);
      obj.fontWeight = choice(raw.fontWeight ?? 'normal', ['normal', 'bold'], '字重');
      obj.align = choice(raw.align ?? 'left', ['left', 'center', 'right'], '文字对齐');
    }
    const hasFill = !['line', 'arrow'].includes(type) && obj.fill !== 'none';
    const hasStroke = type !== 'text' && obj.stroke !== 'none' && obj.strokeWidth > 0;
    if (!hasFill && !hasStroke) throw Error('对象需要有可见的填充或描边');
    return obj;
  }

  function validate(plan, doc) {
    const width = number(doc?.width, '画板宽度', 1, 100000);
    const height = number(doc?.height, '画板高度', 1, 100000);
    if (!record(plan) || !Array.isArray(plan.operations) || plan.operations.length > maxObjects) {
      throw Error('绘图方案需要 operations 数组，最多 ' + maxObjects + ' 个对象');
    }
    const reply = text(plan.reply, '助手回复', 6000);
    const operations = plan.operations.map((raw, index) => {
      try { return shape(raw, width, height); }
      catch (error) { throw Error('第 ' + (index + 1) + ' 个绘图对象：' + error.message); }
    });
    return { reply, operations };
  }

  function summarize(doc) {
    // 发送几何摘要也只能描述用户能看到的位置。对象名字、文本、原始数据都留在本地。
    const visibleLayers = new Set(doc.layers.filter(layer => layer.visible !== false).map(layer => layer.id));
    return doc.objects.filter(object => visibleLayers.has(object.layer) && object.visible !== false && object.opacity !== 0)
      .slice(-50)
      .map(({ type, x, y, w, h, rotation }) => ({ type, x, y, w, h, rotation }));
  }

  function preview(editor, plan) {
    editor.showShapePreview(validate(plan, editor.doc).operations);
  }

  function clearPreview(editor) {
    editor.showShapePreview([]);
  }

  function apply(editor, plan) {
    const { operations } = validate(plan, editor.doc);
    if (!operations.length) return 0;
    return editor.addShapesInLayer(operations, 'AI 辅助绘图');
  }

  const api = { validate, summarize, preview, clearPreview, apply };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.AgentPlan = api;
})();
