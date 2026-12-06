/* Local project, data and publication dialogs. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function button(text, fn, primary = false) {
    const b = el('button', text, primary ? 'fl-btn primary' : 'fl-btn');
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function field(label, input) {
    const l = el('label', null, 'fl-field');
    l.append(el('span', label), input);
    return l;
  }
  function input(value, type = 'text') {
    const i = el('input');
    i.type = type;
    i.value = value ?? '';
    return i;
  }
  function select(items, value) {
    const s = el('select');
    for (const [v,t] of items) { const o = el('option',t); o.value = v; s.append(o); }
    s.value = value;
    return s;
  }
  function row(...children) {
    const n = el('div', null, 'fl-row');
    n.append(...children);
    return n;
  }
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = el('a');
    a.href = url;
    a.download = filename.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,180);
    document.body.append(a);
    a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function show(title, contents, actions) {
    const d = $('dialog');
    $('dialog-title').textContent = title;
    $('dialog-body').replaceChildren(...contents);
    $('dialog-footer').replaceChildren(...actions);
    if (!d.open) d.showModal();
  }
  const close = () => $('dialog').close();
  const cancel = () => button('取消', close);
  const note = text => el('p',text,'fl-note');
  const nameOf = doc => (doc.title || '未命名图版').trim().slice(0,120);
  function chart(editor, toast) {
    const obj = editor.selected?.type === 'chart' ? editor.selected : null;
    const csv = el('textarea');
    csv.className = 'fl-csv';
    csv.spellcheck = false;
    csv.value = obj ? obj.csv : Science.defaultCSV;
    const x = input(obj?.xLabel ?? 'Wavelength (nm)'), y = input(obj?.yLabel ?? 'Absorbance');
    x.maxLength=200; y.maxLength=200;
    const mode = select([
      ['line', '折线 · 按原始行序连接'],
      ['points', '散点 · 保留每次观测'],
      ['bars', '柱状 · 多个 Y 列以分组显示'],
      ['stack', '堆叠柱状 · 用颜色区分组成'],
      ['area', '面积 · 单个 Y 系列'],
      ['sd', '重复观测 · 均值 ± 样本标准差（SD）'],
      ['sem', '重复观测 · 均值 ± 均值标准误（SEM）']
    ], obj?.plotMode ?? 'line');
    const method = note('');
    const groupPanel = el('details', null, 'fl-group-stats');
    const groupTitle = el('summary'), tableFrame = el('div', null, 'fl-group-table');
    const pager = el('div', null, 'fl-group-pages');
    groupPanel.append(groupTitle, tableFrame, pager);
    let prepared = null, page = 0;
    const pageSize = 12;
    // 每页只渲染少量行；几千个 X 组也能逐页核对，且不挤占整块预览区域。
    function showGroups() {
      if (!prepared?.groups.length || !groupPanel.open) return;
      const { groups, headers, mode: statistic, yOrigin } = prepared;
      const pages = Math.ceil(groups.length / pageSize);
      page = Math.max(0, Math.min(page, pages - 1));
      const table = el('table'), head = table.createTHead().insertRow();
      const meanLabel = yOrigin ? '均值偏移量' : '均值';
      for (const name of [headers[0], 'n', ...headers.slice(1).map(h => h + '（' + meanLabel + ' ± ' + statistic.toUpperCase() + '）')]) {
        const th = el('th', name);
        th.scope = 'col'; head.append(th);
      }
      const body = table.createTBody();
      for (const group of groups.slice(page * pageSize, (page + 1) * pageSize)) {
        const tr = body.insertRow();
        tr.insertCell().textContent = String(group.x);
        tr.insertCell().textContent = String(group.n);
        for (const value of group.values) {
          const err = value[statistic];
          tr.insertCell().textContent = String(yOrigin ? value.plotY : value.mean) + (err === null ? '（一次观测）' : ' ± ' + String(err));
        }
      }
      const prev = button('上一页', () => { page--; showGroups(); });
      const next = button('下一页', () => { page++; showGroups(); });
      prev.disabled = page === 0; next.disabled = page + 1 === pages;
      pager.replaceChildren(prev, el('span', (page + 1) + ' / ' + pages), next);
      pager.hidden = pages <= 1;
      tableFrame.replaceChildren(table);
      if (yOrigin) tableFrame.prepend(note('均值 = ' + yOrigin + ' + 表中偏移量。误差使用原单位。'));
    }
    groupPanel.ontoggle = showGroups;
    let previousHeader=JSON.stringify(Science.parseCSV(csv.value).headers);
    let manualX=!!obj,manualY=!!obj;
    const source = el('input'); source.type = 'file'; source.accept = '.csv,.tsv,.txt,.svg,text/plain,text/csv,image/svg+xml'; source.hidden = true;
    let sourceName = obj?.sourceName || '';
    const defaultColors=['#138878','#7668be','#c87c35','#42779d','#c65372','#70884b','#775e54','#435063'];
    let colors = obj?.colors?.slice() || [];
    const palette=el('details',null,'fl-palette'),colorFields=el('div',null,'fl-swatches');
    palette.append(el('summary','系列配色'),colorFields);
    const embedded=el('div'); embedded.hidden=true;
    const report = el('div',null,'fl-note'), preview = el('div',null,'fl-preview');
    const apply = button(obj ? '更新图表' : '插入图表', () => {
      try {
        const data = {csv:csv.value,xLabel:x.value.trim(),yLabel:y.value.trim(),sourceName,colors,plotMode:mode.value};
        Science.validateChart(data);
        if (obj) editor.update(data);
        else {
          const layer = editor.doc.layers.find(l => l.id === editor.activeLayer);
          if (layer?.locked || layer?.visible === false) throw Error('请在可见且未锁定的图层中插入图表。');
          const w = editor.doc.width * .76, h = editor.doc.height * .49;
          editor.add({...data,type:'chart',name:'数据图表',layer:editor.activeLayer,x:(editor.doc.width-w)/2,y:(editor.doc.height-h)/2,w,h,rotation:0,fill:'none',stroke:'#257367',fontSize:15,strokeWidth:2});
        }
        close(); toast(obj ? '已按新数据重绘图表' : '已插入数据图表');
      } catch (err) { report.textContent = err.message; }
    },true);
    function refresh() {
      try {
        prepared = Science.prepareChart({csv:csv.value,plotMode:mode.value});
        const {headers,rows,groups,singletons} = prepared;
        const signature=JSON.stringify(headers);
        if(signature!==previousHeader) {
          if(!manualX)x.value=headers[0];
          if(!manualY)y.value=headers.length===2?headers[1]:'';
          previousHeader=signature;
        }
        const bounds = {w:560,h:205};
        const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('viewBox','0 0 560 205');
        svg.append(Science.renderChart({...obj,...bounds,fontSize:12,strokeWidth:2,csv:csv.value,xLabel:x.value,yLabel:y.value,colors,plotMode:mode.value},prepared));
        preview.replaceChildren(svg);
        colorFields.replaceChildren(...headers.slice(1).map((name,i)=>{
          const c=input(colors[i]||defaultColors[i],'color');
          c.onchange=()=>{colors=headers.slice(1).map((_,index)=>index===i?c.value:colors[index]||defaultColors[index]);refresh();};
          return field(name,c);
        }));
        report.classList.remove('fl-error');
        report.textContent = (sourceName ? sourceName + '  ·  ' : '') + rows.length + ' 行原始观测  ·  ' + (headers.length-1) + ' 个系列';
        if (singletons) report.textContent += '  ·  ' + singletons + ' 个 X 组只有一次观测，仅绘制均值点。';
        method.textContent = {
          line: '按输入行序连接每列数值。连接顺序应当符合实验的采集顺序。',
          points: '每一行绘制一个观测点，数值相同的点将重叠。',
          bars: '按 X 的数值排列，多个 Y 系列同组并列。每个 X 需要唯一的数据行。',
          stack: '每根柱的总高等于同一 X 的所有 Y 值之和。Y 值必须非负，每个 X 只能出现一次。',
          area: '按 X 的数值依次连接单个 Y 系列，并填充曲线与零基线之间的区域。每个 X 只能出现一次。',
          sd: '相同数值的 X 归为一组，每个 Y 系列单独汇总。样本标准差（分母 n−1）表示组内观测的离散程度。',
          sem: '相同数值的 X 归为一组，每个 Y 系列单独汇总。SEM = 样本标准差 / √n；用于估计均值的不确定性时，组内观测应相互独立。'
        }[mode.value];
        groupPanel.hidden = groups.length === 0;
        groupTitle.textContent = '查看每组的样本量与计算结果（' + groups.length + ' 个 X 组）';
        showGroups();
        apply.disabled = false;
      } catch (err) {
        prepared = null; groupPanel.hidden = true; method.textContent = '';
        preview.replaceChildren(); report.textContent = err.message; report.classList.add('fl-error'); apply.disabled = true;
      }
    }
    source.onchange = async () => {
      const f = source.files[0]; if (!f) return;
      const isSVG=/\.svg$/i.test(f.name);
      try {
        if (f.size > (isSVG?24:2)*1024*1024) throw Error('数据文件超过大小限制。');
        const content=await f.text();embedded.hidden=true;
        if(isSVG) {
          const charts=FigureArchive.readChartsSVG(content);
          const chooser=select(charts.map((c,i)=>[String(i),String(c.name||'图表 '+(i+1))]),'0');
          const useChart=()=>{
            const c=charts[Number(chooser.value)];
            Science.validateChart(c);
            csv.value=c.csv; x.value=c.xLabel??''; y.value=c.yLabel??'';
            manualX=manualY=true; colors=c.colors||[]; sourceName=c.sourceName||f.name;
            mode.value=c.plotMode??'line'; page=0; refresh();
          };
          chooser.onchange=()=>{try{useChart();}catch(e){report.textContent=e.message;}};
          embedded.replaceChildren(field('SVG 中的图表',chooser));embedded.hidden=charts.length===1;useChart();
        } else {csv.value=content;sourceName=f.name;page=0;refresh();}
      } catch (e) { report.textContent=e.message || '读取文件失败。'; }
      finally {source.value='';}
    };
    mode.onchange=()=>{page=0;refresh();};
    csv.oninput = ()=>{page=0;refresh();}; x.oninput = ()=>{manualX=true;refresh();}; y.oninput = ()=>{manualY=true;refresh();};
    const actions = row(button('读取 CSV / TSV / SVG',()=>source.click()),button('下载当前数据',()=>download(new Blob(['\uFEFF',csv.value],{type:'text/plain;charset=utf-8'}),/\t/.test(csv.value.split(/\r?\n/)[0])?'data.tsv':'data.csv')));
    show(obj ? '编辑图表数据' : '从数据创建图表', [note('首行填写列名，第一列为数值型 X，其余列各代表一个 Y 系列。'),actions,source,embedded,field('源数据',csv),row(field('横轴名称与单位',x),field('纵轴名称与单位',y)),field('绘制方式',mode),method,palette,report,preview,groupPanel],[cancel(),apply]);
    refresh();
  }
  function preflight(editor, locate) {
    const font = input(editor.doc.minFontPt ?? 6,'number'), line = input(editor.doc.minLinePt ?? .25,'number');
    font.min='0.1'; font.max='100'; font.step='.1'; line.min='.01'; line.max='20'; line.step='.01';
    const results = el('div',null,'fl-checks');
    function run() {
      if (!font.value || !line.value || !font.checkValidity() || !line.checkValidity()) { results.textContent = '请输入有效的正数阈值。'; return; }
      const opts = {minFontPt:Number(font.value),minLinePt:Number(line.value)};
      const issues = Science.preflight(editor.doc,opts);
      results.replaceChildren(el('strong',issues.length ? issues.length + ' 项需要复核' : '当前检查项全部通过'));
      for (const issue of issues) {
        const n = el('div',null,'fl-issue');
        const body = el('div'); body.append(el('b',issue.message),el('small',issue.detail));
        n.append(body);
        if (editor.doc.objects.some(o=>o.id===issue.id)) n.append(button('定位',()=>{close(); locate(issue.id);}));
        results.append(n);
      }
    }
    font.oninput = run; line.oninput = run;
    show('终稿检查',[note('按成图宽度 '+editor.doc.widthMM+' mm 换算实际字号和线宽。阈值可按目标期刊调整。'),row(field('最小字号 / pt',font),field('最小线宽 / pt',line)),results],[button('完成',()=>{ if(font.value && line.value && font.checkValidity() && line.checkValidity() && (+font.value !== (editor.doc.minFontPt??6) || +line.value !== (editor.doc.minLinePt??.25))) editor.setDocument({minFontPt:+font.value,minLinePt:+line.value}); close(); },true)]);
    run();
  }
  function exportFigure(editor,toast) {
    const fmt=select([['svg','SVG · 矢量图'],['png','PNG · 位图']],'svg');
    const dpi=select([['150','150 DPI'],['300','300 DPI'],['600','600 DPI']],'300');
    const density=field('输出分辨率',dpi), info=note(''), err=el('div','','fl-error');
    const chartCount=FigureArchive.visibleCharts(editor.doc).length;
    const options=[['none','仅导出图形']];
    if (chartCount) options.push(['charts','附带可见图表的源数据']);
    options.push(['project','附带完整可编辑工程']);
    const scope=select(options,'none'), scopeLabel=field('随 SVG 共享的内容',scope), scopeInfo=note('');
    const descriptions={
      none:'适合投稿。接收者可在矢量编辑器中调整图形。',
      charts:'包含 '+chartCount+' 个可见图表的原始表格、源文件名、轴标签、配色和绘制方式。接收者可在“数据绘图”中读取。',
      project:'将公开全部原始数据、源文件名、隐藏图层和对象。接收者可用“打开工程”恢复整张图版。'
    };
    const refresh=()=>{
      density.hidden=fmt.value!=='png';
      scopeLabel.hidden=scopeInfo.hidden=fmt.value!=='svg';
      scopeInfo.textContent=descriptions[scope.value];
      const dims=FigureArchive.rasterDimensions(editor.doc,Number(dpi.value));
      info.textContent='成图宽度 '+editor.doc.widthMM+' mm  ·  '+(fmt.value==='png'?dims.join(' × ')+' px':'保留文字、曲线与矢量路径');
      err.textContent='';
    };
    const save=button('导出文件',async()=>{
      save.disabled=true;
      try {
        const format=fmt.value;
        const share=format==='svg'?scope.value:'none';
        const suffix={none:'',charts:'-源数据',project:'-可编辑'}[share];
        const blob=format==='svg'?FigureArchive.svgBlob(editor,share):await FigureArchive.pngBlob(editor,Number(dpi.value));
        download(blob,nameOf(editor.doc)+suffix+'.'+format);
        close(); toast('已生成导出文件');
      } catch(e) { err.textContent=e.message; } finally { save.disabled=false; }
    },true);
    fmt.onchange=dpi.onchange=scope.onchange=refresh;
    show('导出图版',[field('文件格式',fmt),density,info,scopeLabel,scopeInfo,err],[cancel(),save]); refresh();
  }
  window.FigureDialogs={el,button,field,input,select,row,note,show,close,cancel,download,chart,preflight,exportFigure};
})();
