/* FigureLab application shell. All coordinates in the document are SVG user units. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const all = selector => [...document.querySelectorAll(selector)];
  const D = FigureDialogs;
  const names = {select:'选择',hand:'平移',rect:'矩形',ellipse:'椭圆',line:'直线',arrow:'箭头',path:'自由画笔',text:'文本',chart:'数据图表',image:'图片'};
  const draftKey = 'figurelab.local-project.v1';
  const themeKey = 'figurelab.theme.v1';
  const svg = $('artboard'), workspace = $('workspace'), board = $('board-wrap');
  let zoom = 1, panX = 0, panY = 0, autoFit = true, grid = true, space = false, dragPan = null;
  let dirty = false, initialized = false, storageOK = true, draftTimer, toastTimer, tabName = 'properties';
  let agentChat,templateLibrary,imageRequest;
  const round = n => Math.round(n * 100)/100;
  function toast(message) {
    const n = $('toast');
    n.textContent=message; n.hidden=false; n.classList.add('show','visible');
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{n.classList.remove('show','visible');n.hidden=true;},2600);
  }
  function storeDraft() {
    try {
      localStorage.setItem(draftKey,JSON.stringify({version:1,dirty,document:editor.doc}));
      storageOK=true; $('save-state').textContent='草稿已暂存';
    } catch { storageOK=false; $('save-state').textContent='请保存工程文件'; }
  }
  const editor = new Editor(svg,(ed,reason)=>{
    if (!initialized) return;
    agentChat?.documentChanged(reason);
    if (!['selection','tool','load'].includes(reason)) {
      dirty=true; $('save-state').textContent='正在暂存…';
      clearTimeout(draftTimer); draftTimer=setTimeout(storeDraft,250);
    }
    sync();
  });
  function sizeBoard() {
    const doc=editor.doc;
    if (autoFit) {
      const gapX=workspace.clientWidth>650 ? 84:40;
      const gapY=workspace.clientHeight>480 ? 48:24;
      zoom=Math.max(.025, Math.min((workspace.clientWidth-gapX)/doc.width,(workspace.clientHeight-gapY)/doc.height,2));
    }
    Object.assign(board.style,{width:doc.width*zoom+'px',height:doc.height*zoom+'px',left:'calc(50% + '+panX+'px)',top:'calc(50% + '+panY+'px)',transform:'translate(-50%, -50%)'});
    const value=$('zoom-value');
    value.textContent=Math.round(zoom*100)+'%';
    requestAnimationFrame(rulers);
  }
  function fit() {autoFit=true;panX=panY=0;sizeBoard();}
  function scale(mult, clientX, clientY) {
    const next=Math.max(.025,Math.min(8,zoom*mult)), r=workspace.getBoundingClientRect();
    const px=(clientX??(r.left+r.width/2))-r.left-r.width/2;
    const py=(clientY??(r.top+r.height/2))-r.top-r.height/2;
    panX=px-(px-panX)*next/zoom;panY=py-(py-panY)*next/zoom;
    zoom=next;autoFit=false;sizeBoard();
  }
  function rulers() {
    const br=board.getBoundingClientRect(), pxPerMM=br.width/editor.doc.widthMM;
    if(!Number.isFinite(pxPerMM) || pxPerMM<=0) return;
    const ideal=65/pxPerMM, base=10**Math.floor(Math.log10(ideal));
    const major=[1,2,5,10].map(v=>v*base).find(v=>v>=ideal);
    for(const [id,vertical] of [['ruler-x',false],['ruler-y',true]]) {
      const node=$(id);if(!node)continue;
      const r=node.getBoundingClientRect(),origin=vertical?br.top-r.top:br.left-r.left;
      const length=vertical?r.height:r.width, step=major*pxPerMM/5,frag=document.createDocumentFragment();
      for(let i=Math.ceil(-origin/step);i*step+origin<=length;i++) {
        const tick=D.el('i',null,'fl-tick'+(i%5===0?' major':''));
        tick.style[vertical?'top':'left']=Math.round(origin+i*step)+'px';
        if(i%5===0)tick.append(D.el('span',round(i*major/5)));
        frag.append(tick);
      }
      node.replaceChildren(frag);
    }
  }
  function setInput(id,v) {
    const n=$(id); if(document.activeElement!==n)n.value=v;
  }
  function pressed(node,on) {
    if(!node)return; node.classList.toggle('active',on);node.setAttribute('aria-pressed',String(on));
  }
  function sync() {
    const doc=editor.doc, selected=editor.selected;
    setInput('project-name',doc.title);setInput('page-width',doc.width);setInput('page-height',doc.height);setInput('page-mm',doc.widthMM);
    $('page-title').textContent=doc.title;
    $('object-count').textContent=doc.objects.length;
    $('layer-count').textContent=doc.layers.length;
    $('chart-count').textContent=doc.objects.filter(o=>o.type==='chart').length;
    $('status-size').textContent=doc.width+' × '+doc.height+' u  ·  '+doc.widthMM+' mm';
    $('page-physical').textContent='高 '+round(doc.height*doc.widthMM/doc.width)+' mm';
    all('[data-width-mm]').forEach(b=>pressed(b,Number(b.dataset.widthMm)===doc.widthMM));
    $('status-text').textContent=selected ? (selected.name || names[selected.type])+' 已选中' : names[editor.tool]+'工具';
    all('[data-tool]').forEach(n=>pressed(n,n.dataset.tool===editor.tool));
    all('[data-action=undo]').forEach(n=>n.disabled=!editor.canUndo);
    all('[data-action=redo]').forEach(n=>n.disabled=!editor.canRedo);
    pressed($('grid-toggle'),grid);pressed($('snap-toggle'),editor.snap);
    workspace.classList.toggle('no-grid',!grid);
    workspace.dataset.tool=editor.tool;
    $('page-panel').hidden=!!selected;
    $('object-panel').hidden=!selected;
    if(selected) properties(selected);
    if(tabName==='layers') renderLayers();
    sizeBoard();
  }
  function chooseTab(t) {
    tabName=t;
    all('[data-tab]').forEach(n=>{
      const selected=n.dataset.tab===t;
      n.classList.toggle('active',selected);
      n.setAttribute('aria-selected',String(selected));
      n.tabIndex=selected?0:-1;
    });
    $('prop-panel').hidden=t!=='properties';$('layers-panel').hidden=t!=='layers';
    document.querySelector('.inspector-scroll').hidden=t==='agent';
    document.body.classList.toggle('agent-open',t==='agent');
    agentChat?.setVisible(t==='agent'&&!$('inspector').hidden);
    if(t==='layers')renderLayers();
  }
  document.querySelector('.inspector-tabs').addEventListener('keydown',event=>{
    const tabs=all('[data-tab]');
    const current=tabs.indexOf(event.target);
    if(current<0)return;
    let next;
    if(event.key==='ArrowLeft')next=(current+tabs.length-1)%tabs.length;
    else if(event.key==='ArrowRight')next=(current+1)%tabs.length;
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=tabs.length-1;
    else return;
    event.preventDefault();
    event.stopPropagation();
    chooseTab(tabs[next].dataset.tab);
    tabs[next].focus();
  });
  // 校样只改变屏幕显示。原始颜色仍保存在工程中，作者可以随时对照。
  function toggleProof() {
    const on=workspace.classList.toggle('grayscale');
    pressed($('proof-toggle'),on);
    $('proof-badge').hidden=!on;
    document.querySelector('#menu-view [data-action=proof]').setAttribute('aria-checked',String(on));
    toast(on?'灰度校样已开启，保存与导出仍使用原色':'已恢复彩色视图');
  }
  function applyTheme(dark, notify=false) {
    document.documentElement.dataset.theme=dark?'dark':'light';
    const sw=$('theme-toggle');
    if(sw){
      sw.setAttribute('aria-checked',String(dark));
      sw.title=dark?'黑夜模式（点击切换为白日模式）':'白日模式（点击切换为黑夜模式）';
    }
    const menu=document.querySelector('#menu-view [data-action=theme]');
    if(menu)menu.setAttribute('aria-checked',String(dark));
    try{localStorage.setItem(themeKey,dark?'dark':'light');}catch{}
    if(notify)toast(dark?'已切换至黑夜模式（画板保持原色）':'已切换至白日模式');
  }
  function toggleTheme() {
    applyTheme(document.documentElement.dataset.theme!=='dark',true);
  }
  function showDock(visible) {
    document.body.classList.toggle('dock-hidden',!visible);
    $('inspector').hidden=!visible;
    $('dock-toggle').setAttribute('aria-expanded',String(visible));
    document.querySelector('#menu-view [data-action=dock]').setAttribute('aria-checked',String(visible));
    agentChat?.setVisible(visible&&tabName==='agent');
    sizeBoard();
  }
  function edit(fn) {
    try { fn(); } catch(e) { toast(e.message || String(e)); sync(); }
  }
  function properties(obj) {
    const host=$('object-panel');host.replaceChildren();
    const head=D.el('div',null,'fl-inspect-head');
    head.append(D.el('span',names[obj.type],'fl-kind'),D.el('h3',obj.name || names[obj.type]));
    host.append(head);
    const section = label => host.append(D.el('h4',label,'fl-section'));
    function control(label,key,type,min,max) {
      const n=D.input(typeof obj[key]==='number'?round(obj[key]):(obj[key]??''),type);
      if(type==='number') {n.step='any';if(min!=null)n.min=min;if(max!=null)n.max=max;}
      n.onchange=()=>edit(()=>{
        if(type==='number' && (!n.value || !n.checkValidity())) {sync();return;}
        editor.update({[key]:type==='number'?Number(n.value):n.value});
      });
      return D.field(label,n);
    }
    host.append(control('对象名称','name','text'));
    section('几何');
    host.append(D.row(control('X','x','number'),control('Y','y','number')),D.row(control('宽度','w','number',0),control('高度','h','number',0)),control('旋转 / °','rotation','number'));
    section('外观');
    function color(label,key) {
      const wrap=D.el('div',null,'fl-field');
      const chooser=D.input(/^#[a-f0-9]{6}$/i.test(obj[key])?obj[key]:'#22766c','color');
      chooser.setAttribute('aria-label',label);
      const enabled=D.input('','checkbox'); enabled.checked=!!obj[key] && obj[key]!=='none';
      const check=D.el('label',null,'fl-check');check.append(enabled,D.el('span',label));
      const hex=D.el('span',enabled.checked?chooser.value.toUpperCase():'无','fl-hex');
      enabled.onchange=()=>edit(()=>editor.update({[key]:enabled.checked?chooser.value:'none'}));
      chooser.onchange=()=>edit(()=>editor.update({[key]:chooser.value}));
      wrap.append(D.row(check,hex,chooser));return wrap;
    }
    if (obj.type!=='chart'&&obj.type!=='image') {
      if (!['line','arrow'].includes(obj.type)) host.append(color(obj.type==='text'?'文字颜色':'填充','fill'));
      if (obj.type!=='text')host.append(color('描边','stroke'));
    }
    if(obj.type!=='text'&&obj.type!=='image')host.append(control('线宽 / u','strokeWidth','number',0,100));
    if (obj.type==='chart')host.append(control('图表字号 / u','fontSize','number',1,256));
    if(obj.type==='text') {
      host.append(control('字号 / u','fontSize','number',1,1024));
      const fonts=[...new Set([obj.fontFamily||'Arial','Arial','Georgia','Times New Roman','Microsoft YaHei','SimSun','Consolas','sans-serif'])];
      const f=D.select(fonts.map(s=>[s,s]),obj.fontFamily||'Arial');
      f.onchange=()=>edit(()=>editor.update({fontFamily:f.value}));
      host.append(D.field('字体',f),D.button('编辑文字',()=>editText(obj.id)));
    }
    if(obj.type==='chart')host.append(D.button('编辑源数据',()=>D.chart(editor,toast)));
    if(obj.type==='image'){
      const fit=D.select([['contain','完整显示'],['cover','填满裁切']],obj.fit);
      fit.onchange=()=>edit(()=>editor.update({fit:fit.value}));
      host.append(D.field('图片适配',fit),D.button('替换图片',()=>chooseImage(obj.id)));
      if(obj.pixelWidth&&obj.pixelHeight)host.append(D.note(obj.pixelWidth+' × '+obj.pixelHeight+' px'));
    }
    const layer=D.select(editor.doc.layers.filter(l=>l.id===obj.layer||(l.visible&&!l.locked)).map(l=>[l.id,l.name]),obj.layer);
    layer.onchange=()=>edit(()=>editor.update({layer:layer.value}));
    section('排列');host.append(D.field('所属图层',layer),D.row(D.button('上移一层',()=>editor.bringForward()),D.button('下移一层',()=>editor.sendBackward())));
    const align=D.select([['','对齐到画板…'],['left','左对齐'],['center','水平居中'],['right','右对齐'],['top','顶端对齐'],['middle','垂直居中'],['bottom','底端对齐']],'');
    align.onchange=()=>{if(align.value)editor.align(align.value);};host.append(align);
  }
  const paths={
    eye:'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    off:'m3 3 18 18 M10 6.2c6-1.6 11 5.8 11 5.8a20 20 0 0 1-3.3 3.4 M6 7.5A18 18 0 0 0 2 12s4 6 10 6c1.4 0 2.7-.3 3.8-.8',
    lock:'M6 10h12v10H6z M8 10V7a4 4 0 0 1 8 0v3',unlock:'M6 10h12v10H6z M8 10V7a4 4 0 0 1 7.4-2',
    up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',trash:'M4 7h16 M9 7V4h6v3 M7 7l1 13h8l1-13',edit:'m4 20 5-1 12-12-4-4L5 15Z'
  };
  function iconButton(title,icon,fn) {
    const b=D.button('',fn);b.className='fl-icon-btn';b.title=title;b.setAttribute('aria-label',title);
    const s=document.createElementNS(svg.namespaceURI,'svg');s.setAttribute('viewBox','0 0 24 24');
    const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',paths[icon]);s.append(p);b.append(s);return b;
  }
  function renderLayers() {
    const host=$('layer-list');host.replaceChildren();
    const query=$('layer-search').value.trim().toLowerCase();
    // 对象按绘制顺序存储；面板反向显示，让最上层对象首先可见。
    const byLayer=new Map(editor.doc.layers.map(l=>[l.id,[]]));
    for(const o of editor.doc.objects) byLayer.get(o.layer).push(o);
    editor.doc.layers.slice().reverse().forEach(l=>{
      const objects=byLayer.get(l.id);
      const matches=(!query || l.name.toLowerCase().includes(query)) ? objects :
        objects.filter(o=>[o.name,o.type==='text'?o.text:'',names[o.type]].some(v=>v?.toLowerCase().includes(query)));
      if(query&&!matches.length&&!l.name.toLowerCase().includes(query))return;
      const item=D.el('div',null,'fl-layer'+(l.id===editor.activeLayer?' active':''));
      const group=D.el('div',null,'fl-layer-main');
      const name=D.button(l.name,()=>editor.setActiveLayer(l.id));name.className='fl-layer-name';
      group.append(name,iconButton(l.visible?'隐藏图层':'显示图层',l.visible?'eye':'off',()=>editor.updateLayer(l.id,{visible:!l.visible})),iconButton(l.locked?'解锁图层':'锁定图层',l.locked?'lock':'unlock',()=>editor.updateLayer(l.id,{locked:!l.locked})));
      item.append(group);
      if(l.id===editor.activeLayer) {
        const bar=D.el('div',null,'fl-layer-actions');
        bar.append(D.el('small',objects.length+' 个对象'),
          iconButton('重命名图层','edit',()=>askName('重命名图层',l.name,v=>editor.updateLayer(l.id,{name:v}))),
          iconButton('图层上移','up',()=>editor.moveLayer(l.id,1)),iconButton('图层下移','down',()=>editor.moveLayer(l.id,-1)),
          iconButton('删除图层','trash',()=>{
            if(editor.doc.layers.length<=1){toast('请至少保留一个图层');return;}
            if(l.locked){toast('请先解锁图层');return;}
            confirmAction('删除图层“'+l.name+'”？','该图层中的对象也会移除，可通过撤销恢复。','删除图层',()=>editor.removeLayer(l.id));
          }));
        item.append(bar);
      }
      if(query||l.id===editor.activeLayer) {
        const list=D.el('div',null,'object-list');
        const ordered=matches.slice().reverse();
        // 大工程按需展开，以免每次选择对象都创建数千个按钮。
        const appendPage=(start)=>{
          for(const o of ordered.slice(start,start+50)) {
            const label=o.name||o.text||names[o.type];
            const entry=D.button('',()=>{
              editor.setTool('select');editor.select(o.id);chooseTab('properties');
              document.querySelector('.inspector-scroll').scrollTop=0;
            });
            entry.className='object-entry';
            entry.disabled=!l.visible||l.locked||o.visible===false;
            entry.title=entry.disabled?'此对象已隐藏或所在图层已锁定':label;
            entry.append(D.el('small',names[o.type]),D.el('span',label));
            list.append(entry);
          }
          if(start+50<ordered.length){
            const more=D.button('显示更多对象',()=>{more.remove();appendPage(start+50);});
            list.append(more);
          }
        };
        appendPage(0); item.append(list);
      }
      host.append(item);
    });
    if(!host.childElementCount)host.append(D.note('没有匹配的图层或对象'));
  }
  function confirmAction(title,desc,ok,fn) {
    D.show(title,[D.note(desc)],[D.cancel(),D.button(ok,()=>{D.close();edit(fn);},true)]);
  }
  function askName(title,initial,fn) {
    const i=D.input(initial);i.maxLength=100;
    const save=D.button('确定',()=>{const v=i.value.trim();if(!v){i.focus();return;}D.close();edit(()=>fn(v));},true);
    i.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();save.click();}};
    D.show(title,[D.field('名称',i)],[D.cancel(),save]);i.select();
  }
  function editText(id) {
    editor.select(id);
    const o=editor.selected;if(!o||o.type!=='text')return;
    const i=D.el('textarea');i.rows=3;i.value=o.text;i.maxLength=8192;
    D.show('编辑文字',[D.field('文本内容',i)],[D.cancel(),D.button('应用',()=>{editor.update({text:i.value});D.close();},true)]);i.select();
  }
  function load(doc,edited=false) {
    editor.load(doc);$('layer-search').value='';editor.setTool('select');fit();chooseTab('properties');dirty=edited;clearTimeout(draftTimer);storeDraft();sync();
  }
  function replaceIfNeeded(fn) {
    if(dirty) confirmAction('替换当前图版？','当前编辑尚未另存为工程文件，继续将替换此工作区的草稿。','继续',fn);
    else edit(fn);
  }
  function newDocument() {
    const title=D.input('未命名图版'), width=D.input(1000,'number'),height=D.input(680,'number'),mm=D.input(180,'number'),error=D.el('div','','fl-error');
    D.show('新建图版',[D.field('工程名称',title),D.row(D.field('画板宽 / u',width),D.field('画板高 / u',height)),D.field('成图宽度 / mm',mm),error],[D.cancel(),D.button('创建',()=>{
      try {load({title:title.value.trim()||'未命名图版',width:+width.value,height:+height.value,widthMM:+mm.value,layers:[{id:'layer-1',name:'图层 1',visible:true,locked:false}],objects:[]});D.close();}
      catch(e){error.textContent=e.message;}
    },true)]);
  }
  function saveProject() {
    D.download(new Blob([JSON.stringify({format:'FigureLab',version:1,document:editor.doc},null,2)],{type:'application/json'}),editor.doc.title+'.figurelab.json');
    dirty=false;storeDraft();toast('已生成可继续编辑的工程文件');
  }
  function chooseImage(id=null) {
    imageRequest={doc:editor.doc,id};
    $('image-input').click();
  }
  async function placeImage(file,request) {
    if(!file||!request)return;
    try {
      const image=await FigureLocalImage.read(file);
      // 文件在后台解码时，用户可能已切换工程或删掉占位，不能写回其它图版。
      if(request.doc!==editor.doc)throw Error('图版已经切换，请重新选择图片。');
      const total=editor.doc.objects.reduce((sum,object)=>sum+
        (object.type==='image'&&object.id!==request.id?(object.data?.length??0):0),image.data.length);
      if(total>18*1024*1024)throw Error('当前图版内嵌图片总量过大，请缩小图片文件。');
      if(request.id){
        editor.select(request.id);
        if(editor.selected?.id!==request.id)throw Error('图片占位已不可编辑。');
        editor.update(image);
      } else {
        const {width,height}=editor.doc;
        const scale=Math.min(width*.72/image.pixelWidth,height*.72/image.pixelHeight);
        const w=image.pixelWidth*scale,h=image.pixelHeight*scale;
        editor.add({type:'image',name:file.name.slice(0,120),x:(width-w)/2,y:(height-h)/2,w,h,...image});
      }
      editor.setTool('select');showDock(true);chooseTab('properties');
      toast(request.id?'图片已替换':'已导入本地图片');
    } catch(error) { toast(error.message); }
  }
  async function openProject(file) {
    if(!file)return;
    try {
      if(file.size>24*1024*1024) throw Error('工程超过 24 MB。');
      const content=(await file.text()).replace(/^\uFEFF/,'');
      let doc;
      if(/\.svg$/i.test(file.name)||file.type==='image/svg+xml') {
        doc=FigureArchive.readProjectSVG(content);
      } else {
        const raw=JSON.parse(content);
        if(!raw||typeof raw!=='object')throw Error('请选择有效的 FigureLab 工程。');
        if(raw.format && (raw.format!=='FigureLab'||raw.version!==1))throw Error('工程格式或版本不受支持。');
        doc=raw.document??raw;
      }
      replaceIfNeeded(()=>{load(doc);toast('已打开本地工程');});
    } catch(e){toast(e instanceof SyntaxError?'不是有效的 JSON 工程文件':e.message);}
  }
  function help() {
    const data=[['V / H','选择 / 平移'],['R / E / L / A','矩形 / 椭圆 / 直线 / 箭头'],['P / T','自由画笔 / 文本'],['空格 + 拖动','平移画布'],['Ctrl + 滚轮','以指针为中心缩放'],['Ctrl + S / O','保存 / 打开工程'],['Ctrl + Z / Shift + Z','撤销 / 重做'],['Ctrl + C / V / D','复制 / 粘贴 / 创建副本'],['方向键 / Shift + 方向键','移动对象 1 / 10 个画布单位'],['Delete / 0','删除对象 / 适配画板']];
    data.push(['G / I','灰度校样 / 收展检查器'],['Shift + 拖动','约束方向或保持缩放比例'],['Alt + 拖动','暂时关闭吸附']);
    const list=D.el('div',null,'fl-shortcuts');data.forEach(([k,v])=>list.append(D.row(D.el('kbd',k),D.el('span',v))));
    D.show('键盘快捷键',[list],[D.button('完成',D.close,true)]);
  }
  const actions={
    new:()=>replaceIfNeeded(newDocument),demo:()=>replaceIfNeeded(()=>load(makeDemo())),save:saveProject,open:()=>$('open-input').click(),
    replicates:()=>replaceIfNeeded(()=>load(makeRepeatDemo())),templates:()=>templateLibrary.open(),'add-image':()=>chooseImage(),
    proof:toggleProof,theme:toggleTheme,dock:()=>showDock($('inspector').hidden),
    rename:()=>{$('project-name').focus();$('project-name').select();},
    undo:()=>editor.undo(),redo:()=>editor.redo(),copy:()=>{if(editor.selected){editor.copy();toast('已复制对象');}},paste:()=>editor.paste(),duplicate:()=>editor.duplicate(),delete:()=>editor.remove(),
    'zoom-in':()=>scale(1.2),'zoom-out':()=>scale(1/1.2),fit,
    grid:()=>{grid=!grid;sync();},snap:()=>{editor.snap=!editor.snap;sync();},
    chart:()=>D.chart(editor,toast),preflight:()=>D.preflight(editor,id=>{editor.setTool('select');editor.select(id);showDock(true);chooseTab('properties');fit();if(!editor.selected)toast('请先在图层面板解锁此对象所在图层');}),export:()=>D.exportFigure(editor,toast),
    'add-layer':()=>askName('新建图层','图层 '+(editor.doc.layers.length+1),v=>editor.addLayer(v)),help,shortcuts:help,'close-dialog':D.close
  };
  function hideMenus(){
    all('[data-menu]').forEach(b=>{const m=$('menu-'+b.dataset.menu);if(m)m.hidden=true;b.setAttribute('aria-expanded','false');});
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-menu],[data-tool],[data-tab],[data-action]');
    if(b?.dataset.menu) {
      const m=$('menu-'+b.dataset.menu),open=m.hidden;hideMenus();m.hidden=!open;b.setAttribute('aria-expanded',String(open));return;
    }
    hideMenus();
    if(b?.disabled)return;
    if(b?.dataset.tool)editor.setTool(b.dataset.tool);
    if(b?.dataset.tab)chooseTab(b.dataset.tab);
    if(b?.dataset.action && actions[b.dataset.action])edit(actions[b.dataset.action]);
  });
  $('project-name').onchange=e=>edit(()=>editor.setDocument({title:e.target.value.trim()||'未命名图版'}));
  $('layer-search').oninput=renderLayers;
  all('[data-width-mm]').forEach(b=>b.onclick=()=>edit(()=>editor.setDocument({widthMM:Number(b.dataset.widthMm)})));
  for(const [id,key] of [['page-width','width'],['page-height','height'],['page-mm','widthMM']]) {
    $(id).onchange=e=>{const n=Number(e.target.value);try{editor.setDocument({[key]:n});fit();}catch(err){e.target.value=editor.doc[key];toast(err.message);}};
  }
  $('open-input').onchange=e=>{openProject(e.target.files[0]);e.target.value='';};
  $('image-input').onchange=e=>{
    const file=e.target.files[0],request=imageRequest;
    e.target.value='';imageRequest=null;
    void placeImage(file,request);
  };
  svg.addEventListener('edittext',e=>editText(e.detail.id));
  svg.addEventListener('editimage',e=>chooseImage(e.detail.id));
  svg.addEventListener('editorwarning',e=>toast(e.detail));
  workspace.addEventListener('pointerdown',e=>{
    if(!(space||editor.tool==='hand'||e.button===1))return;
    e.preventDefault();e.stopPropagation();workspace.setPointerCapture(e.pointerId);
    dragPan={x:e.clientX,y:e.clientY,px:panX,py:panY};workspace.classList.add('panning');
  },true);
  workspace.addEventListener('pointermove',e=>{
    if(dragPan){panX=dragPan.px+e.clientX-dragPan.x;panY=dragPan.py+e.clientY-dragPan.y;sizeBoard();}
    const r=board.getBoundingClientRect();$('cursor-pos').textContent='X '+Math.round((e.clientX-r.left)/zoom)+'   Y '+Math.round((e.clientY-r.top)/zoom);
  });
  function endPan(){dragPan=null;workspace.classList.remove('panning');}
  // 空格在键盘导航时也用于按下按钮。仅在画布上下文中把它当作平移。
  workspace.addEventListener('lostpointercapture',endPan);workspace.addEventListener('pointerup',endPan);workspace.addEventListener('pointercancel',endPan);
  workspace.addEventListener('wheel',e=>{
    e.preventDefault();
    if(e.ctrlKey||e.metaKey)scale(e.deltaY<0?1.12:1/1.12,e.clientX,e.clientY);
    else {panX-=e.shiftKey?e.deltaY:e.deltaX;panY-=e.shiftKey?0:e.deltaY;sizeBoard();}
  },{passive:false});
  document.addEventListener('keydown',e=>{
    if($('template-gallery').open)return;
    if(e.key==='Escape'){hideMenus();if(!$('dialog').open){editor.setTool('select');editor.select(null);}return;}
    if($('dialog').open || e.target.closest('input,select,textarea,[contenteditable=true]'))return;
    const key=e.key.toLowerCase(),cmd=e.ctrlKey||e.metaKey;
    if(cmd){
      const action={s:'save',o:'open',n:'new',z:e.shiftKey?'redo':'undo',y:'redo',c:'copy',v:'paste',d:'duplicate'}[key];
      if(action){e.preventDefault();edit(actions[action]);}
      return;
    }
    if(e.altKey)return;
    if(key===' '){if(e.target.closest('button'))return;e.preventDefault();space=true;workspace.classList.add('space-pan');return;}
    if(key==='g'||key==='i'){if(!e.repeat)(key==='g'?actions.proof:actions.dock)();return;}
    const tool={v:'select',h:'hand',r:'rect',e:'ellipse',o:'ellipse',l:'line',a:'arrow',p:'path',t:'text'}[key];
    if(tool){e.preventDefault();editor.setTool(tool);return;}
    if(key==='delete'||key==='backspace'){e.preventDefault();editor.remove();}
    if(key==='0')fit();
    if(key==='+'||key==='=')scale(1.2);if(key==='-')scale(1/1.2);
    const delta={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[key];
    if(editor.selected&&delta){e.preventDefault();const s=e.shiftKey?10:1;editor.update({x:editor.selected.x+delta[0]*s,y:editor.selected.y+delta[1]*s});}
  });
  function endSpace(){space=false;workspace.classList.remove('space-pan');}
  document.addEventListener('keyup',e=>{if(e.code==='Space')endSpace();});
  window.addEventListener('blur',()=>{endSpace();endPan();});
  window.addEventListener('pagehide',()=>{if(dirty)storeDraft();});
  window.addEventListener('beforeunload',e=>{if(dirty&&!storageOK){e.preventDefault();e.returnValue='';}});
  let restored=false;
  try{const d=JSON.parse(localStorage.getItem(draftKey));if(d?.version===1){editor.load(d.document);dirty=d.dirty!==false;restored=true;}}
  catch{/* A corrupt or unavailable local draft does not prevent opening the sample. */}
  if(!restored)editor.load(makeDemo());
  agentChat=AgentChat.create(editor,toast);
  templateLibrary=FigureTemplateLibrary.create(editor,template=>{
    FigureTemplateLibrary.insert(editor,template);
    editor.setTool('select');chooseTab('layers');
    toast('已插入「'+template.title+'」，可整批撤销');
  },template=>replaceIfNeeded(()=>{
    load(FigureTemplateLibrary.project(template),true);
    toast('已打开「'+template.title+'」');
  }));
  initialized=true;editor.snap=true;
  try{applyTheme(localStorage.getItem(themeKey)==='dark');}catch{applyTheme(false);}
  $('save-state').textContent=restored?'已恢复本地草稿':'本地示例';
  chooseTab('properties');sync();fit();new ResizeObserver(sizeBoard).observe(workspace);
})();
