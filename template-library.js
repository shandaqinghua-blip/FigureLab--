/* 目录提供图元配方。预览、打开与插入使用同一份配方，避免预览和成图不一致。 */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const groups=[
    ['数据图表','比较与分布','趋势与关系','统计与评估'],
    ['研究示意','实验与装置','流程与机制'],
    ['论文与汇报','论文排版','科研信息图']
  ];
  const items=[
    ...window.FigureChartTemplates,
    ...window.FigureMethodTemplates,
    ...window.FigureLayoutTemplates
  ];

  function project(template) {
    const layer='template-layer';
    return {
      title:template.title,width:template.width,height:template.height,widthMM:180,
      layers:[{id:layer,name:template.title}],
      objects:template.build().map((object,index)=>({...object,id:'template-'+(index+1),layer}))
    };
  }

  function insert(editor,template) {
    // 等比缩放，给已有画布留出边距。只缩放画布单位，像素尺寸、数据与角度保持原值。
    const {width,height}=editor.doc;
    const factor=Math.min(width*.86/template.width,height*.86/template.height);
    const dx=(width-template.width*factor)/2,dy=(height-template.height*factor)/2;
    const shapes=template.build().map(object=>{
      const copy={...object,x:dx+object.x*factor,y:dy+object.y*factor,w:object.w*factor,h:object.h*factor};
      for(const key of ['strokeWidth','fontSize','rx','textDx','textDy']){
        if(Number.isFinite(object[key]))copy[key]=object[key]*factor;
      }
      if(Array.isArray(copy.points))copy.points=copy.points.map(([x,y])=>[x*factor,y*factor]);
      if(Array.isArray(copy.dash))copy.dash=copy.dash.map(value=>value*factor);
      return copy;
    });
    return editor.addShapesInLayer(shapes,template.title);
  }

  function create(editor,onInsert,onOpen) {
    const dialog=$('template-gallery');
    const list=$('template-list'),scroll=list.parentElement;
    const D=FigureDialogs;
    const allButton=D.button('全部模板',()=>setCategory(''));
    $('template-filters').append(allButton);
    const dropdown=$('template-category');
    dropdown.add(new Option('全部分类',''));
    const filters=new Map([['',allButton]]);
    let category='',selected=null;
    for(const [group,...categories] of groups){
      $('template-filters').append(D.el('h3',group));
      const options=D.el('optgroup');options.label=group;
      for(const name of categories){
        const button=D.button(name,()=>setCategory(name));
        filters.set(name,button);
        $('template-filters').append(button);
        options.append(new Option(name,name));
      }
      dropdown.append(options);
    }
    const observer=new IntersectionObserver(entries=>{
      for(const {isIntersecting,target} of entries){
        if(!isIntersecting)continue;
        observer.unobserve(target);
        const template=itemsById.get(target.parentElement.dataset.template);
        if(template)target.replaceChildren(preview(template));
      }
    },{root:scroll,rootMargin:'100px'});
    const itemsById=new Map(items.map(template=>[template.id,template]));
    function preview(template){
      try { return editor.previewShapes(template.build(),template.width,template.height); }
      catch { return D.note('暂时无法显示预览'); }
    }
    function select(template) {
      selected=template;
      for(const card of list.children)card.setAttribute('aria-pressed',String(card.dataset.template===selected?.id));
      $('template-preview').replaceChildren(...(template?[preview(template)]:[]));
      $('template-preview-category').textContent=template?.category??'';
      $('template-preview-title').textContent=template?.title??'';
      $('template-preview-description').textContent=template?.description??'';
      let kind='';
      if(template){
        const objects=template.build();
        if(objects.some(object=>object.type==='chart'))kind='可换数据 · 选中图表后点击“编辑源数据”';
        else if(objects.some(object=>object.type==='image'))kind='图片占位 · 双击图片区替换本地图片';
        else kind='可编辑矢量 · 在属性面板修改图形与标注';
      }
      $('template-preview-kind').textContent=kind;
      $('template-open').disabled=$('template-insert').disabled=!template;
      $('template-footer-note').textContent='示例数据可用于试排和预览';
    }
    function setCategory(next) {
      category=next;
      dropdown.value=next;
      for(const [name,button] of filters)button.setAttribute('aria-pressed',String(name===category));
      render();
    }
    function render(){
      const terms=$('template-search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const filtered=items.filter(template=>{
        const text=[template.title, template.category, template.description, ...template.tags].join(' ').toLowerCase();
        return (!category||template.category===category)&&terms.every(term=>text.includes(term));
      });
      observer.disconnect();
      list.replaceChildren();
      scroll.scrollTop=0;
      for(const template of filtered){
        const button=D.button('',()=>select(template));
        button.className='template-card';
        button.dataset.template=template.id;
        const thumb=D.el('div',null,'template-thumbnail');
        button.append(thumb,D.el('strong',template.title),D.el('span',template.category));
        list.append(button);
        observer.observe(thumb);
      }
      $('template-empty').hidden=filtered.length>0;
      $('template-count').textContent=filtered.length+' / '+items.length+' 个模板';
      select(filtered.find(template=>template.id===selected?.id)??filtered[0]??null);
    }
    $('template-close').onclick=()=>dialog.close();
    $('template-search').oninput=render;
    dropdown.onchange=()=>setCategory(dropdown.value);
    $('template-insert').onclick=()=>{
      if(!selected)return;
      try { onInsert(selected);dialog.close(); }
      catch(error) { $('template-footer-note').textContent=error.message; }
    };
    $('template-open').onclick=()=>{
      if(!selected)return;
      const template=selected;
      dialog.close();
      onOpen(template);
    };
    dialog.addEventListener('close',()=>observer.disconnect());
    return {
      open(){
        if(dialog.open)return;
        dialog.showModal();
        $('template-close').focus();
        setCategory(category);
      }
    };
  }
  window.FigureTemplateLibrary={create,project,insert};
})();
