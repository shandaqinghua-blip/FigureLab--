// Run from any directory with: node --test tests/science.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = { window: {} };
vm.runInNewContext(readFileSync(path.join(__dirname, '..', 'science.js'), 'utf8'), context);
const { prepareChart, parseCSV, preflight } = context.window.Science;

test('unsorted and equivalent X values group together without changing the raw rows', () => {
  const csv = 'X,A,B\n3,8,10\n1,1,-3\n1.0,3,0\n1e0,5,3\n3,8,10\n2,9,-1';
  const stats = prepareChart({ csv, plotMode: 'sd' });
  assert.deepEqual(Array.from(stats.groups, group => [group.x, group.n]), [[1,3],[2,1],[3,2]]);
  const [a,b] = stats.groups[0].values;
  assert.equal(a.mean, 3);
  assert.equal(a.sd, 2);
  assert.equal(a.sem, 2 / Math.sqrt(3));
  assert.equal(b.mean, 0);
  assert.equal(b.sd, 3);
  assert.equal(stats.groups[2].values[0].sd, 0);
  assert.equal(stats.groups[1].values[0].sd, null);
  assert.equal(stats.groups[1].values[0].sem, null);
  assert.equal(stats.singletons, 1);
  assert.equal(stats.rows[0][0], 3);
  for (const mode of ['sd','sem']) {
    const result = prepareChart({ csv, plotMode: mode });
    for (const { values } of result.groups) {
      for (const value of values) {
        assert.ok(result.ys.project(value.plotY - (value[mode] ?? 0)) >= result.ys.lo);
        assert.ok(result.ys.project(value.plotY + (value[mode] ?? 0)) <= result.ys.hi);
      }
    }
  }
});

test('old charts retain line and scatter mode preserves duplicate observations', () => {
  const csv = 'X,Y\n2,3\n1,8\n2,3';
  assert.equal(prepareChart({ csv }).mode, 'line');
  const points = prepareChart({ csv, plotMode: 'points' });
  assert.equal(points.groups.length, 0);
  assert.equal(points.rows.length, 3);
  assert.equal(points.rows[1][1], 8);
  assert.throws(() => prepareChart({ csv, plotMode: 'stdev-population' }));
});

test('stable variances for large offsets, cancellation, tiny values and range limits', () => {
  const near = prepareChart({ plotMode: 'sd', csv: 'X,Y\n1,10000000000000000\n1,10000000000000002' });
  assert.equal(near.yOrigin, 1e16);
  assert.equal(near.groups[0].values[0].plotY, 1);
  assert.equal(near.groups[0].values[0].sd, Math.SQRT2);
  assert.equal(near.groups[0].values[0].sem, 1);
  assert.ok(near.ys.lo < 0 && near.ys.hi > 2);
  const mixed = prepareChart({ plotMode: 'sd', csv: 'X,Y\n1,1e100\n1,1\n1,-1e100' });
  assert.equal(mixed.groups[0].values[0].mean, 1/3);
  assert.equal(mixed.groups[0].values[0].sd, 1e100);
  const tiny = prepareChart({ plotMode: 'sem', csv: 'X,Y\n1,-1e-100\n1,1e-100' });
  assert.ok(Math.abs(tiny.groups[0].values[0].sem / 1e-100 - 1) < 1e-14);
});

test('CSV parser accepts quoted TSV and rejects ambiguous measurements with row context', () => {
  const parsed = parseCSV('\uFEFF"Time"\t"Signal, A"\r\n1\t2\r\n2\t-1e-100');
  assert.deepEqual(Array.from(parsed.headers), ['Time', 'Signal, A']);
  assert.equal(parsed.rows[1][1], -1e-100);
  for (const [source, pattern] of [
    ['X,Y\n1,1\n2,', /第 3 行/],
    ['X,Y\n1,1\n2,1e-101', /第 3 行/],
    ['X,Y\n1,1\n2,1e101', /第 3 行/],
    ['X,Y\n1,1\n2,1e-400', /第 3 行/],
    ['X,Y\n1,10000000000000000\n2,10000000000000001', /分辨率/],
    ['X,X\n1,2\n3,4', /唯一/],
    ['X,Y\n1,2\n3,4,5', /第 3 行/],
    ['X,Y\n1,2\n3,"4', /引号/],
    ['X,Y\n1,2\n', /至少两行|至少需要两行/]
  ]) assert.throws(() => parseCSV(source), pattern);
  const max = 'X,Y\n' + '1,2\n'.repeat(10000);
  assert.equal(parseCSV(max).rows.length, 10000);
  assert.throws(() => parseCSV(max + '2,3'), /10,000/);
});

test('singleton preflight issue only applies to aggregated visible charts', () => {
  const chart = { type: 'chart', id: 'chart', layer: 'l1', x: 0, y: 0, w: 700, h: 400,
    csv: 'X,Y\n1,2\n2,4', xLabel: 'X', yLabel: 'Y', plotMode: 'sem' };
  const doc = { width: 1000, height: 600, widthMM: 180, layers: [{id:'l1'}], objects: [chart] };
  const singletonIssues = () => preflight(doc).filter(i => i.code === 'replicates');
  assert.equal(singletonIssues()[0].id, 'chart');
  chart.plotMode = 'points';
  assert.equal(singletonIssues().length, 0);
  chart.plotMode = 'sd';
  doc.layers[0].visible = false;
  assert.equal(singletonIssues().length, 0);
});

test('bar, stacked and area plots scale from zero and enforce their input shapes', () => {
  const bars = prepareChart({ plotMode:'bars', csv:'X,Y\n3,5\n1,-4\n2,3' });
  assert.deepEqual(Array.from(bars.rows, row=>row[0]), [1,2,3]);
  assert(bars.xs.project(1)>bars.xs.lo && bars.xs.project(3)<bars.xs.hi);
  assert(bars.ys.lo<bars.ys.project(0) && bars.ys.hi>bars.ys.project(0));
  const stack = prepareChart({ plotMode:'stack', csv:'X,A,B\n1,6,7\n2,2,4' });
  assert(stack.ys.project(13)<=stack.ys.hi);
  const area = prepareChart({ plotMode:'area', csv:'X,Y\n1,4\n2,9' });
  assert(area.ys.lo<=area.ys.project(0));
  const offset = prepareChart({plotMode:'bars',csv:'X,Y\n10000000000000000,1\n10000000000000002,2'});
  assert(offset.xs.lo<offset.xs.project(1e16) && offset.xs.hi>offset.xs.project(10000000000000002));
  assert.throws(()=>prepareChart({plotMode:'bars',csv:'X,Y\n1,5\n1,7'}),/每个 X/);
  assert.throws(()=>prepareChart({plotMode:'stack',csv:'X,A,B\n1,-1,0\n2,1,0'}),/非负/);
  assert.throws(()=>prepareChart({plotMode:'area',csv:'X,A,B\n1,1,3\n2,2,6'}),/一列 Y/);
});

test('each chart template builds fresh, in-bound native vector or valid CSV objects', () => {
  const templates = require('../templates-charts.js');
  assert.equal(templates.length, 20);
  assert.equal(new Set(templates.map(template=>template.id)).size, 20);
  assert.equal(templates.filter(template=>template.dataBound).length, 10);
  for (const template of templates) {
    const objects = template.build();
    assert.notEqual(objects, template.build(), template.id);
    assert(objects.some(object=>object.text?.includes('演示数据')), template.id);
    assert.equal(objects.some(object=>object.type==='chart'), template.dataBound, template.id);
    for (const object of objects) {
      for (const property of ['x','y','w','h']) {
        assert(Number.isFinite(object[property]) && object[property]>=0, template.id+' '+object.name+' '+property);
      }
      assert(object.x+object.w<=template.width+.01 && object.y+object.h<=template.height+.01, template.id+' '+object.name);
      if (object.type==='chart') prepareChart(object);
    }
  }
});

test('new plot variants rebuild clean SVG paths when example data changes', () => {
  context.document = {
    createElementNS: (_, tag) => ({
      tag, attrs:{}, children:[],
      setAttribute(key,value) { this.attrs[key]=value; },
      appendChild(child) { this.children.push(child); return child; }
    })
  };
  try {
    const { renderChart } = context.window.Science;
    const templates = require('../templates-charts.js');
    for (const [id,part,count] of [['chart-bar','bars',1],['chart-grouped-bars','bars',3],['chart-stacked-bars','bars',3],['chart-area','area',1]]) {
      const chart = templates.find(template=>template.id===id).build().find(object=>object.type==='chart');
      const paths = object=>renderChart(object).children
        .filter(node=>node.attrs['data-part']===part).map(path=>path.attrs.d);
      const before = paths(chart);
      assert.equal(before.length,count,id);
      for(const path of before) assert.match(path,/^M[\d.]+,[\d.]+.+Z$/);
      const [header,firstRow,...rows] = chart.csv.split('\n');
      const [x,,...others] = firstRow.split(',');
      const after = paths({...chart,csv:[header,[x,2,...others].join(','),...rows].join('\n')});
      assert.notDeepEqual(before,after,id);
      assert(!after.join('').match(/NaN|Infinity/),id);
    }
  } finally {
    delete context.document;
  }
});

test('all 50 templates across charts, methods and layouts build fresh in-bound objects', () => {
  const catalogContext = { window: {}, globalThis: null };
  catalogContext.globalThis = catalogContext;
  catalogContext.window = catalogContext;
  for (const file of ['templates-charts.js', 'templates-methods.js', 'templates-layouts.js']) {
    vm.runInNewContext(readFileSync(path.join(__dirname, '..', file), 'utf8'), catalogContext);
  }
  const all = [
    ...catalogContext.FigureChartTemplates,
    ...catalogContext.FigureMethodTemplates,
    ...catalogContext.FigureLayoutTemplates
  ];
  assert.equal(all.length, 50);
  assert.equal(new Set(all.map(item => item.id)).size, 50);
  assert.equal(new Set(all.map(item => item.category)).size, 7);
  for (const template of all) {
    assert.ok(template.title && template.description && Array.isArray(template.tags) && template.tags.length > 0, template.id);
    const objects = template.build();
    assert.ok(objects.length > 0, template.id);
    assert.notEqual(objects, template.build(), template.id);
    for (const object of objects) {
      for (const property of ['x', 'y', 'w', 'h']) {
        assert(Number.isFinite(object[property]) && object[property] >= 0, template.id + ' ' + object.name + ' ' + property);
      }
      assert(object.x + object.w <= template.width + 0.01 && object.y + object.h <= template.height + 0.01, template.id + ' ' + object.name);
      if (object.type === 'chart') prepareChart(object);
    }
  }
});
