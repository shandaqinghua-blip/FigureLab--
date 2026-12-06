const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const AgentPlan = require('../agent-plan.js');

const bounds = { width: 1000, height: 700 };
const rect = { type: 'rect', x: 15, y: 20, w: 45, h: 70 };
const label = { type: 'text', x: 18, y: 26, w: 100, h: 20, text: '+ pH & time < 10' };
const plan = (...operations) => ({ reply: '已生成图形。', operations });

test('validates native drawing coordinates and strips nullable optional data', () => {
  const valid = AgentPlan.validate(plan(
    { ...rect, fill: '#123ABC', rx: null, points: null },
    { type: 'path', x: 10, y: 12, w: 30, h: 20, points: [[0, 0], [30, 15], [0, 20]], closed: true },
    { type: 'arrow', x: 15, y: 20, w: 0, h: 80, flipY: true },
    label
  ), bounds);
  assert.equal(valid.operations[0].fill, '#123abc');
  assert.equal(valid.operations[0].rx, 0);
  assert.equal(valid.operations[0].points, undefined);
  assert.deepEqual(valid.operations[1].points[2], [0, 20]);
  assert.equal(valid.operations[2].flipY, true);
  assert.equal(valid.operations[3].text, label.text);
  assert.deepEqual(AgentPlan.validate(plan(), bounds).operations, []);
});

test('rejects unsupported node types, properties, paint and unsafe coordinates', () => {
  const bad = [
    { ...rect, type: 'script' },
    { ...rect, href: 'https://example.com' },
    { ...rect, onclick: 'alert(1)' },
    { ...rect, fill: 'url(#paint)' },
    { ...rect, stroke: 'currentColor' },
    { ...rect, x: -1 },
    { ...rect, x: 999 },
    { ...rect, y: NaN },
    { ...rect, w: 0 },
    { ...rect, w: '45' },
    { ...rect, stroke: 'none', fill: 'none' },
    { ...rect, type: 'path', points: [[0, 0], [0, 5000]] },
    { ...label, fontFamily: 'serif' }
  ];
  for (const object of bad) assert.throws(() => AgentPlan.validate(plan(rect, object), bounds), /第 2 个绘图对象/);
  assert.throws(() => AgentPlan.validate(plan(...Array(81).fill(rect)), bounds), /最多 80/);
  assert.throws(() => AgentPlan.validate({ ...plan(rect), reply: '<\u0000>' }, bounds), /有效文字/);
});

test('context summary shares visible geometry only and keeps the latest fifty', () => {
  const doc = {
    layers: [{ id: 'v', visible: true }, { id: 'h', visible: false }],
    objects: [
      ...Array.from({ length: 52 }, (_, index) => ({ ...rect, x: index, layer: 'v', name: 'Secret' })),
      { ...rect, layer: 'v', opacity: 0 }, { ...rect, layer: 'h' },
      { ...label, layer: 'v', visible: false },
      { ...rect, layer: 'v', type: 'chart', csv: 'private values', xLabel: 'private label', rotation: 0 }
    ]
  };
  const result = AgentPlan.summarize(doc);
  assert.equal(result.length, 50);
  assert.equal(result[0].x, 3);
  assert.deepEqual(result.at(-1), { type: 'chart', x: 15, y: 20, w: 45, h: 70, rotation: 0 });
  assert.doesNotMatch(JSON.stringify(result), /Secret|private/);
});

// 用小型 SVG 夹具加载实际 Editor，把验证、画布预览与撤销放在同一条路径测试。
function makeEditor() {
  class Node {
    constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.style = {}; this.dataset = {}; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(key, value) { this.attrs[key] = value; }
    getScreenCTM() { return null; }
    addEventListener() {}
    getBBox() { return { x: 0, y: 0, width: 75, height: 22 }; }
    remove() {}
  }
  const source = fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8');
  const window = {};
  vm.runInNewContext(source, {
    window,
    self: { crypto },
    CSS: { supports: () => true },
    document: {
      createElementNS: (namespace, tag) => new Node(tag),
      createDocumentFragment: () => new Node('#fragment'),
      body: new Node('body')
    },
    ResizeObserver: class { observe() {} },
    XMLSerializer: class { serializeToString(el) { return JSON.stringify(el); } }
  });
  const svg = new Node('svg');
  return new window.Editor(svg);
}

test('preview never changes the project or export, and batch apply is one history entry', () => {
  const editor = makeEditor();
  editor.add(rect);
  const original = editor.snapshot().doc, history = editor.past.length;
  const proposal = plan(rect, label);
  AgentPlan.preview(editor, proposal);
  assert.equal(editor.snapshot().doc, original);
  assert.equal(editor.past.length, history);
  assert.match(JSON.stringify(editor.svg), /agent-preview/);
  assert.doesNotMatch(editor.exportSVG(), /agent-preview|pH & time/);
  AgentPlan.clearPreview(editor);
  assert.doesNotMatch(JSON.stringify(editor.svg), /agent-preview/);
  assert.equal(AgentPlan.apply(editor, proposal), 2);
  assert.equal(editor.doc.layers.length, 2);
  assert.equal(editor.doc.objects.length, 3);
  assert.equal(editor.past.length, history + 1);
  assert.equal(editor.doc.layers[1].locked, false);
  assert.equal(editor.doc.objects[2].layer, editor.doc.layers[1].id);
  assert.match(editor.exportSVG(), /pH & time/);
  editor.undo();
  assert.equal(editor.snapshot().doc, original);
  editor.redo();
  assert.equal(editor.doc.objects.length, 3);
});

test('invalid proposals leave the history and project unchanged', () => {
  const editor = makeEditor();
  const original = editor.snapshot().doc;
  assert.throws(() => AgentPlan.apply(editor, plan(rect, { ...label, text: '' })), /文本对象不能为空/);
  assert.throws(() => editor.addShapesInLayer([rect, { type: 'unsupported' }]), /无法识别/);
  assert.equal(editor.snapshot().doc, original);
  assert.equal(editor.past.length, 0);
  AgentPlan.preview(editor, plan(rect));
  editor.load(JSON.parse(original));
  assert.doesNotMatch(JSON.stringify(editor.svg), /agent-preview/);
});
