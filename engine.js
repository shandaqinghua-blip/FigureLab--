/* FigureLab vector editing engine. Geometry uses document units, angles use degrees. */
(() => {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const TYPES = new Set(["rect","ellipse","line","arrow","path","text","chart","image"]);
  const imageDataPattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
  const HANDLES = {nw:[0,0], n:[.5,0], ne:[1,0], e:[1,.5], se:[1,1], s:[.5,1], sw:[0,1], w:[0,.5]};
  const blue = "#3175ed";
  const clone = value => JSON.parse(JSON.stringify(value));
  const unique = () => "f-" + (self.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
  const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
  const round = x => Math.round(x*1000)/1000;
  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(NS,tag);
    for (const [name,value] of Object.entries(attrs)) {
      if (value != null) el.setAttribute(name,String(value));
    }
    return el;
  }
  function num(value, fallback, min=-1e6, max=1e6) {
    if (value == null) return fallback;
    if (typeof value !== "number" || !Number.isFinite(value) || value<min || value>max) {
      throw Error("工程中的数值超出有效范围");
    }
    return value;
  }
  function str(value, fallback, max=512) {
    if (value == null) return fallback;
    if (typeof value!=="string" || value.length>max) throw Error("工程中的文字格式无效或过长");
    return value;
  }
  function paint(value, fallback) {
    if (value == null) return fallback;
    if (typeof value!=="string" || value.length>100 || !/^(?:none|#[a-f\d]{3,8}|[a-z]+|(?:rgba?|hsla?)\([\d.% ,/+-]+\))$/i.test(value)) {
      throw Error("请使用有效的纯色或 none");
    }
    if (value!=="none" && !CSS.supports("color",value)) throw Error("工程中含有无效颜色");
    return value;
  }
  function normObject(raw) {
    if (!raw || !TYPES.has(raw.type)) throw Error("无法识别此对象类型");
    const o = {...raw};
    o.id = str(o.id,unique());
    if (o.name != null) o.name = str(o.name,"");
    o.x=num(o.x,0); o.y=num(o.y,0);
    o.w=num(o.w,100,0); o.h=num(o.h,60,0); o.rotation=num(o.rotation,0);
    o.opacity=num(o.opacity,1,0,1); o.strokeWidth=num(o.strokeWidth,1.5,0,10000);
    o.stroke=paint(o.stroke,"#253b51");
    o.fill=paint(o.fill,o.type==="text"?"#182b40":o.type==="rect"||o.type==="ellipse"?"#d8e9f6":"none");
    o.rx=num(o.rx,0,0);
    if (o.dash != null && typeof o.dash!=="boolean" && !(Array.isArray(o.dash) && o.dash.length<64 && o.dash.every(x=>Number.isFinite(x) && x>=0))) throw Error("无效的虚线样式");
    if (o.type==="path") {
      if (!Array.isArray(o.points)||!o.points.length||o.points.length>50000) throw Error("自由路径的节点数无效");
      for (const p of o.points) {
        if (!Array.isArray(p) || p.length!==2 || p.some(x=>typeof x!=="number"||!Number.isFinite(x)||Math.abs(x)>1e6)) throw Error("无效的路径坐标");
      }
    }
    if (o.type==="text" || o.type==="chart") {
      o.fontSize=num(o.fontSize,o.type==="text"?20:12,.1,10000);
      o.fontFamily=str(o.fontFamily,"Arial, Microsoft YaHei, sans-serif",256);
    }
    if (o.type==="text") {
      o.text=str(o.text,"文字",20000);
      o.textDx=num(o.textDx,0,-20000,20000);
      o.textDy=num(o.textDy,0,0,20000);
      o.fontWeight=/^(normal|bold|[1-9]00)$/.test(String(o.fontWeight))?o.fontWeight:"normal";
      o.align=["left","center","right"].includes(o.align)?o.align:"left";
    }
    if (o.type==="chart") window.Science?.validateChart?.(o);
    if (o.type==="image") {
      o.label=str(o.label,"双击替换图片",120);
      o.fit=o.fit==="cover"?"cover":"contain";
      if (o.data!=null && (typeof o.data!=="string" || o.data.length>7_000_000 || !imageDataPattern.test(o.data))) {
        throw Error("图片应为工程内嵌的 PNG、JPEG 或 WebP");
      }
      o.pixelWidth=num(o.pixelWidth,null,1,48000000);
      o.pixelHeight=num(o.pixelHeight,null,1,48000000);
      o.stroke="none"; o.fill="none"; o.strokeWidth=0;
    }
    return o;
  }
  function validate(raw) {
    if (!raw || typeof raw!=="object" || !Array.isArray(raw.layers) || !Array.isArray(raw.objects)) throw Error("请选择有效的 FigureLab 工程文件");
    if (!raw.layers.length || raw.layers.length>256 || raw.objects.length>10000) throw Error("工程图层或对象数量超出范围");
    const d=clone(raw);
    d.title=str(d.title,"未命名图稿");
    d.width=num(d.width,1000,1,100000); d.height=num(d.height,700,1,100000);
    d.widthMM=num(d.widthMM,180,.1,10000);
    if (d.minFontPt!=null) d.minFontPt=num(d.minFontPt,6,.1,100);
    if (d.minLinePt!=null) d.minLinePt=num(d.minLinePt,.25,.01,20);
    d.background=paint(d.background,"#ffffff");
    const ids=new Set(), layers=new Set();
    for (const l of d.layers) {
      if (!l || typeof l.id!=="string" || !l.id || l.id.length>512 || layers.has(l.id)) throw Error("工程含有无效或重复的图层 ID");
      layers.add(l.id); l.name=str(l.name,"图层"); l.visible=l.visible!==false; l.locked=!!l.locked;
    }
    d.objects=d.objects.map(rawObject=>{
      const o=normObject(rawObject);
      if (!o.id || ids.has(o.id) || !layers.has(o.layer)) throw Error("对象 ID 重复或对应图层不存在");
      ids.add(o.id); return o;
    });
    return d;
  }
  function rotate(x,y,deg) {
    const r=deg*Math.PI/180, c=Math.cos(r), s=Math.sin(r);
    return {x:x*c-y*s, y:x*s+y*c};
  }
  function bounds(o) {
    const c={x:o.x+o.w/2,y:o.y+o.h/2};
    const v=rotate(o.w/2,o.h/2,o.rotation), u=rotate(o.w/2,-o.h/2,o.rotation);
    const dx=Math.max(Math.abs(v.x),Math.abs(u.x)), dy=Math.max(Math.abs(v.y),Math.abs(u.y));
    return {left:c.x-dx,right:c.x+dx,top:c.y-dy,bottom:c.y+dy,cx:c.x,cy:c.y};
  }
  const transform=o=>"translate("+o.x+" "+o.y+") rotate("+o.rotation+" "+o.w/2+" "+o.h/2+")";
  function shape(o) {
    const attrs={fill:o.fill,stroke:o.stroke,"stroke-width":o.strokeWidth,
      "stroke-linecap":"round","stroke-linejoin":"round"};
    if (o.dash) attrs["stroke-dasharray"]=Array.isArray(o.dash)?o.dash.join(" "):[o.strokeWidth*4,o.strokeWidth*3].join(" ");
    let node;
    switch(o.type) {
      case "rect": return svgEl("rect",{...attrs,width:o.w,height:o.h,rx:o.rx||0});
      case "ellipse": return svgEl("ellipse",{...attrs,cx:o.w/2,cy:o.h/2,rx:o.w/2,ry:o.h/2});
      case "line": case "arrow": {
        let x1=o.flipX?o.w:0, y1=o.flipY?o.h:0, x2=o.flipX?0:o.w, y2=o.flipY?0:o.h;
        node=svgEl("g"); const dx=x2-x1, dy=y2-y1, len=Math.hypot(dx,dy);
        let tip=null;
        if (o.type==="arrow" && len>0 && o.strokeWidth>0) {
          const length=Math.min(len*.55,Math.max(5,o.strokeWidth*4.5)), half=length*.43;
          const ux=dx/len, uy=dy/len, tx=x2, ty=y2;
          x2=tx-ux*length; y2=ty-uy*length;
          tip=svgEl("polygon",{points:[[tx,ty],[x2-uy*half,y2+ux*half],[x2+uy*half,y2-ux*half]].map(p=>p.join(",")).join(" "),fill:o.stroke});
        }
        node.append(svgEl("line",{...attrs,x1,y1,x2,y2})); if (tip) node.append(tip); return node;
      }
      case "path": {
        const d=o.points.length===1?"M"+o.points[0].join(" ")+"l0 .01":"M"+o.points.map(p=>p.join(" ")).join("L")+(o.closed?"Z":"");
        return svgEl("path",{...attrs,d});
      }
      case "text": {
        const x=(o.align==="center"?o.w/2:o.align==="right"?o.w:0)+(o.textDx||0);
        node=svgEl("text",{x,y:o.fontSize*.82+(o.textDy||0),fill:o.fill,"font-size":o.fontSize,"font-family":o.fontFamily,
          "font-weight":o.fontWeight,"text-anchor":o.align==="center"?"middle":o.align==="right"?"end":"start","xml:space":"preserve"});
        o.text.split(/\r?\n/).forEach((s,i)=>{
          const t=svgEl("tspan",{x,dy:i?o.fontSize*1.25:0}); t.textContent=s||" "; node.append(t);
        }); return node;
      }
      case "chart": return window.Science.renderChart(o);
      case "image": {
        // 嵌入图片数据让工程和 SVG 可以在另一台电脑完整打开。
        if (o.data) return svgEl("image",{width:o.w,height:o.h,href:o.data,
          preserveAspectRatio:o.fit==="cover"?"xMidYMid slice":"xMidYMid meet"});
        const placeholder=svgEl("g");
        const fontSize=Math.min(o.h*.16,o.w/Math.max(8,Array.from(o.label).length),24);
        placeholder.append(svgEl("rect",{x:1,y:1,width:Math.max(0,o.w-2),height:Math.max(0,o.h-2),
          fill:"#f2f7f5",stroke:"#88ada2","stroke-width":Math.min(2,o.w*.025,o.h*.025),"stroke-dasharray":"8 5",rx:5}));
        const label=svgEl("text",{x:o.w/2,y:o.h/2,fill:"#52776d","font-size":fontSize,
          "font-family":"Arial, Microsoft YaHei, sans-serif","text-anchor":"middle","dominant-baseline":"middle"});
        label.textContent=o.label;placeholder.append(label);return placeholder;
      }
    }
  }
  // SVG's own shaping includes fallback CJK glyphs, kerning and multiline tspan positions.
  function measureText(o) {
    const probe=svgEl("svg",{"aria-hidden":"true"});
    probe.style.cssText="position:fixed;left:-10000px;top:0;width:1px;height:1px;visibility:hidden;pointer-events:none;overflow:visible";
    const text=shape({...o,w:0,textDx:0,textDy:0});
    probe.append(text); document.body.append(probe);
    try {
      const b=text.getBBox(), dy=Math.max(0,-b.y);
      const left=b.x,right=b.x+b.width;
      const dx=o.align==="left"?Math.max(0,-left):o.align==="right"?-Math.max(0,right):0;
      const width=o.align==="center"?2*Math.max(-left,right):o.align==="right"?-left-dx:right+dx;
      return {w:Math.ceil(Math.max(1,width)),h:Math.ceil(Math.max(1,b.y+b.height+dy)),dx:round(dx),dy:round(dy)};
    } finally { probe.remove(); }
  }
  function fitText(o) {
    const m=measureText(o);
    const w=o.autoTextSize?m.w:Math.max(o.w,m.w), h=o.autoTextSize?m.h:Math.max(o.h,m.h);
    const anchor=o.align==="right"?1:o.align==="center"?.5:0;
    const dw=w-o.w, dh=h-o.h;
    // Preserve the text alignment anchor, including when its frame is rotated.
    const shift=rotate((.5-anchor)*dw,.5*dh,o.rotation);
    return {...o,x:round(o.x+shift.x-dw/2),y:round(o.y+shift.y-dh/2),w,h,textDx:m.dx,textDy:m.dy};
  }
  function drawingObject(raw) {
    const object=normObject(raw);
    return object.type==="text"?fitText(object):object;
  }
  class Editor {
    constructor(svg,onChange=()=>{}) {
      this.svg=svg; this.onChange=onChange; this.snap=true; this.tool="select";
      this.style={stroke:"#254460",fill:"#d8e9f6",strokeWidth:2,fontFamily:"Arial, Microsoft YaHei, sans-serif",fontSize:20};
      this.doc=validate({title:"未命名图稿",width:1000,height:700,widthMM:180,layers:[{id:"layer-1",name:"图层 1"}],objects:[]});
      this.activeLayer=this.doc.layers[0].id; this.selectedId=null;
      this.past=[]; this.future=[]; this.clip=null; this.gesture=null; this.cache=new Map(); this.guides={};
      this.shapePreview=[];
      svg.style.touchAction="none";
      svg.addEventListener("pointerdown",e=>this.start(e));
      svg.addEventListener("pointermove",e=>this.move(e));
      svg.addEventListener("pointerup",e=>this.end(e));
      svg.addEventListener("pointercancel",()=>this.cancel());
      svg.addEventListener("lostpointercapture",()=>this.cancel());
      svg.addEventListener("dblclick",e=>{
        if(this.tool!=="select" || e.target.closest("[data-object]")?.dataset.object!==this.selectedId) return;
        if(this.selected?.type==="text") this.editText();
        if(this.selected?.type==="image") svg.dispatchEvent(new CustomEvent("editimage",{bubbles:true,detail:{id:this.selectedId}}));
      });
      this.render();
      this.viewObserver=new ResizeObserver(()=>{
        if(this.unit()!==this.renderUnit) this.render();
      });
      this.viewObserver.observe(svg);
    }
    get selected() {return this.doc.objects.find(o=>o.id===this.selectedId)||null;}
    get canUndo() {return this.past.length>0;}
    get canRedo() {return this.future.length>0;}
    get currentLayer() {return this.doc.layers.find(l=>l.id===this.activeLayer);}
    notify(reason) {this.onChange(this,reason);}
    snapshot() {return {doc:JSON.stringify(this.doc),active:this.activeLayer,id:this.selectedId};}
    remember(snap) {
      this.past.push(snap); this.future=[];
      // Bound retained history for large datasets as well as small drawings.
      let size=0;
      for (let i=this.past.length-1;i>=0;i--) {
        size+=this.past[i].doc.length;
        if ((this.past.length-i>80 || size>16000000) && i<this.past.length-1) {this.past.splice(0,i+1); break;}
      }
    }
    changed(before,reason="change") {
      if (before.doc!==JSON.stringify(this.doc)) this.remember(before);
      this.render(); this.notify(reason);
    }
    restore(snap) {
      this.doc=JSON.parse(snap.doc); this.activeLayer=snap.active; this.selectedId=snap.id;
      this.cache.clear(); this.render(); this.notify("history");
    }
    undo() {
      this.cancel(); if (!this.past.length) return;
      this.future.push(this.snapshot()); this.restore(this.past.pop());
    }
    redo() {
      this.cancel(); if (!this.future.length) return;
      this.past.push(this.snapshot()); this.restore(this.future.pop());
    }
    load(raw) {
      const d=validate(raw);
      this.cancel(); this.doc=d; this.past=[]; this.future=[]; this.selectedId=null; this.cache.clear();
      this.shapePreview=[];
      this.activeLayer=(d.layers.slice().reverse().find(l=>l.visible&&!l.locked)||d.layers[0]).id;
      this.render(); this.notify("load");
    }
    setDocument(patch) {
      const next={...this.doc};
      for (const key of ["title","width","height","widthMM","background","minFontPt","minLinePt"]) if (key in patch) next[key]=patch[key];
      const d=validate(next); const prev=this.snapshot(); this.doc=d; this.changed(prev);
    }
    setTool(name) {
      this.cancel(); this.tool=name; this.render(); this.notify("tool");
    }
    select(id) {
      const o=this.doc.objects.find(o=>o.id===id), layer=o&&this.doc.layers.find(l=>l.id===o.layer);
      this.selectedId=layer?.visible&&!layer.locked&&o.visible!==false?o.id:null;
      if(this.selectedId) this.activeLayer=layer.id;
      this.render(); this.notify("selection");
    }
    editableLayer(id) {const l=this.doc.layers.find(l=>l.id===id); return l?.visible&&!l.locked;}
    add(raw) {
      const o=drawingObject({...raw,id:raw.id||unique(),layer:raw.layer||this.activeLayer});
      if (!this.editableLayer(o.layer)) throw Error("请先选择一个可见且未锁定的图层");
      if(this.doc.objects.some(item=>item.id===o.id)) throw Error("对象 ID 已被占用");
      if(this.doc.objects.length>=10000) throw Error("对象超过数量上限");
      const before=this.snapshot(); this.doc.objects.push(o); this.selectedId=o.id; this.activeLayer=o.layer;
      this.changed(before); return o;
    }
    showShapePreview(shapes) {
      this.shapePreview=shapes.map(drawingObject);
      this.render();
    }
    addShapesInLayer(shapes,name) {
      if(!shapes.length) return 0;
      if(this.doc.layers.length>=256) throw Error("已达到图层上限");
      if(this.doc.objects.length+shapes.length>10000) throw Error("对象超过数量上限");
      const layer={id:unique(),name:str(name,"图层"),locked:false,visible:true};
      // 先转换整批形状。任何参数无效时都保留旧工程，不产生一半写入的图层。
      const objects=shapes.map(shape=>drawingObject({...shape,id:unique(),layer:layer.id}));
      this.cancel();
      const before=this.snapshot();
      this.doc.layers.push(layer);
      this.doc.objects.push(...objects);
      this.activeLayer=layer.id;
      this.selectedId=null;
      this.shapePreview=[];
      this.changed(before,"layer");
      return objects.length;
    }
    update(patch) {
      const o=this.selected; if (!o || !this.editableLayer(o.layer)) return;
      if(patch.layer && !this.editableLayer(patch.layer)) throw Error("目标图层必须可见且未锁定");
      const before=this.snapshot();
      const proposed={...o,...patch,type:o.type,id:o.id};
      if(o.type==="path" && !patch.points && ("w" in patch||"h" in patch)) {
        proposed.points=o.points.map(([x,y])=>[o.w?x*proposed.w/o.w:x,o.h?y*proposed.h/o.h:y]);
      }
      let next=normObject(proposed);
      if(next.type==="text" && ["text","fontSize","fontFamily","fontWeight","w","h"].some(key=>key in patch)) {
        if("w" in patch || "h" in patch) next.autoTextSize=false;
        next=fitText(next);
      }
      this.doc.objects[this.doc.objects.indexOf(o)]=next; this.activeLayer=next.layer; this.changed(before);
    }
    remove() {
      const o=this.selected; if (!o || !this.editableLayer(o.layer)) return;
      const prev=this.snapshot(); this.doc.objects.splice(this.doc.objects.indexOf(o),1); this.selectedId=null; this.changed(prev);
    }
    copy() {if (this.selected) this.clip=clone(this.selected);}
    paste() {
      if (!this.clip) return;
      const o=this.add({...clone(this.clip),id:unique(),layer:this.activeLayer,x:this.clip.x+12,y:this.clip.y+12}); this.clip=clone(o); return o;
    }
    duplicate() {if (this.selected) {this.copy(); return this.paste();}}
    setActiveLayer(id) {
      if (!this.doc.layers.some(l=>l.id===id)) return;
      this.activeLayer=id;
      if (this.selected?.layer!==id) this.selectedId=null;
      this.render(); this.notify("selection");
    }
    addLayer(name) {
      if(this.doc.layers.length>=256) throw Error("已达到图层上限");
      const before=this.snapshot(), l={id:unique(),name:name||"图层 "+(this.doc.layers.length+1),locked:false,visible:true};
      this.doc.layers.push(l); this.activeLayer=l.id; this.selectedId=null; this.changed(before,"layer"); return l;
    }
    updateLayer(id,patch) {
      const l=this.doc.layers.find(l=>l.id===id); if (!l) return;
      const before=this.snapshot();
      if ("name" in patch) l.name=str(patch.name,l.name);
      if ("locked" in patch) l.locked=!!patch.locked;
      if ("visible" in patch) l.visible=!!patch.visible;
      if (this.selected?.layer===id && (!l.visible || l.locked)) this.selectedId=null;
      this.changed(before,"layer");
    }
    moveLayer(id,direction) {
      const i=this.doc.layers.findIndex(l=>l.id===id),j=i+Math.sign(direction);
      if(i<0||j<0||j>=this.doc.layers.length) return;
      const prev=this.snapshot(); [this.doc.layers[i],this.doc.layers[j]]=[this.doc.layers[j],this.doc.layers[i]]; this.changed(prev,"layer");
    }
    removeLayer(id) {
      const i=this.doc.layers.findIndex(l=>l.id===id);
      if(i<0 || this.doc.layers[i].locked || this.doc.layers.length===1) return;
      const prev=this.snapshot(); this.doc.layers.splice(i,1); this.doc.objects=this.doc.objects.filter(o=>o.layer!==id);
      if(!this.selected) this.selectedId=null;
      if(this.activeLayer===id) this.activeLayer=this.doc.layers[Math.max(0,i-1)].id; this.changed(prev,"layer");
    }
    reorder(delta) {
      const o=this.selected; if (!o||!this.editableLayer(o.layer)) return;
      const items=this.doc.objects,i=items.indexOf(o);
      for(let j=i+delta;j>=0&&j<items.length;j+=delta) {
        if(items[j].layer===o.layer) {
          const prev=this.snapshot(); [items[i],items[j]]=[items[j],items[i]]; this.changed(prev); break;
        }
      }
    }
    bringForward() {this.reorder(1);}
    sendBackward() {this.reorder(-1);}
    align(mode) {
      const o=this.selected; if(!o) return;
      const b=bounds(o),w=this.doc.width,h=this.doc.height;
      const dx={left:-b.left,center:w/2-b.cx,right:w-b.right};
      const dy={top:-b.top,middle:h/2-b.cy,bottom:h-b.bottom};
      if(mode in dx) this.update({x:o.x+dx[mode]}); else if(mode in dy) this.update({y:o.y+dy[mode]});
    }
    unit() {const m=this.svg.getScreenCTM(); return m?1/(Math.hypot(m.a,m.b)||1):1;}
    // 画廊缩略图复用实际形状渲染，预览不会污染工程、历史或画布交互。
    previewShapes(shapes,width,height) {
      const preview=svgEl("svg",{viewBox:"0 0 "+width+" "+height,"aria-hidden":"true"});
      for(const raw of shapes) preview.append(this.buildObject(normObject(raw),false));
      return preview;
    }
    point(e) {
      const m=this.svg.getScreenCTM(); const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
      return {x:round(p.x),y:round(p.y)};
    }
    editText() {this.svg.dispatchEvent(new CustomEvent("edittext",{bubbles:true,detail:{id:this.selectedId}}));}
    buildObject(o,interactive,unit=1) {
      const g=svgEl("g",{transform:transform(o),opacity:o.opacity});
      if (interactive) {
        g.dataset.object=o.id;
        // Add a tolerance for targeting narrow strokes without affecting exports.
        if (o.type==="line" || o.type==="arrow") {
          g.append(svgEl("line",{x1:o.flipX?o.w:0,y1:o.flipY?o.h:0,x2:o.flipX?0:o.w,y2:o.flipY?0:o.h,
            stroke:"transparent","stroke-width":Math.max(o.strokeWidth,10*unit),"pointer-events":"stroke"}));
        } else if (o.type==="path" && o.fill==="none") {
          const hit=shape(o); hit.setAttribute("stroke","transparent"); hit.setAttribute("stroke-width",Math.max(o.strokeWidth,9*unit)); hit.setAttribute("stroke-dasharray","none"); g.append(hit);
        } else {
          g.append(svgEl("rect",{width:o.w,height:o.h,fill:"transparent"}));
        }
      }
      g.append(shape(o)); return g;
    }
    paintPage(target,interactive) {
      target.append(svgEl("rect",{width:this.doc.width,height:this.doc.height,fill:this.doc.background}));
      const groups=new Map(), unit=interactive?this.unit():1;
      for (const l of this.doc.layers) {
        if (!l.visible) continue;
        const group=svgEl("g",{"aria-label":l.name,"pointer-events":interactive&&l.locked?"none":null});
        groups.set(l.id,group);
        target.append(group);
      }
      for (const o of this.doc.objects) {
        const group=groups.get(o.layer); if(!group || o.visible===false || (!interactive && o.opacity===0)) continue;
        if(!interactive) {group.append(this.buildObject(o,false));continue;}
        // Retain rendered charts while moving objects or changing selection.
        let entry=this.cache.get(o.id);
        const hasStrokeTarget=o.type==="line"||o.type==="arrow"||(o.type==="path"&&o.fill==="none");
        if(!entry || entry.obj!==o || (hasStrokeTarget && entry.unit!==unit)) {
          entry={el:this.buildObject(o,true,unit),obj:o,unit}; this.cache.set(o.id,entry);
        }
        group.append(entry.el);
      }
    }
    render() {
      this.svg.setAttribute("viewBox","0 0 "+this.doc.width+" "+this.doc.height);
      this.renderUnit=this.unit();
      const content=document.createDocumentFragment(); this.paintPage(content,true);
      if(this.shapePreview.length) {
        // 此预览仅在交互画布绘制，保存、导出和撤销历史都只记录 doc。
        const preview=svgEl("g",{"data-ui":"agent-preview","pointer-events":"none",opacity:.8,"aria-label":"待应用的助手草图"});
        for(const object of this.shapePreview) preview.append(this.buildObject(object,false));
        content.append(preview);
      }
      if(this.gesture?.preview) content.append(this.buildObject(this.gesture.preview,false));
      const o=this.selected;
      if(o && this.tool==="select") {
        const u=this.unit(), h=7*u, r=3.7*u;
        const g=svgEl("g",{transform:transform(o),"data-ui":"selection",stroke:blue,"stroke-width":u});
        g.append(svgEl("rect",{x:0,y:0,width:o.w,height:o.h,fill:"none","pointer-events":"none"}));
        g.append(svgEl("line",{x1:o.w/2,y1:0,x2:o.w/2,y2:-20*u,"pointer-events":"none"}));
        for (const [key,[fx,fy]] of Object.entries(HANDLES)) {
          const k=svgEl("rect",{x:o.w*fx-h/2,y:o.h*fy-h/2,width:h,height:h,rx:u,fill:"white","data-handle":key});
          k.style.cursor=key+"-resize"; g.append(k);
        }
        const knob=svgEl("circle",{cx:o.w/2,cy:-20*u,r,fill:"white","data-handle":"rotate"}); knob.style.cursor="grab"; g.append(knob); content.append(g);
      }
      for (const [axis,v] of Object.entries(this.guides)) {
        content.append(svgEl("line",axis==="x"?{x1:v,x2:v,y1:0,y2:this.doc.height,stroke:"#d153aa","stroke-width":this.unit(),"pointer-events":"none"}:
          {y1:v,y2:v,x1:0,x2:this.doc.width,stroke:"#d153aa","stroke-width":this.unit(),"pointer-events":"none"}));
      }
      this.svg.replaceChildren(content);
      const live=new Set(this.doc.objects.map(o=>o.id));
      for(const key of this.cache.keys()) if(!live.has(key)) this.cache.delete(key);
    }
    exportSVG({metadata, pixelSize} = {}) {
      // 出版 SVG 使用物理尺寸。光栅化时才替换为最终像素数，避免多次换算造成取整误差。
      const size=pixelSize || [this.doc.widthMM+"mm",this.doc.height*this.doc.widthMM/this.doc.width+"mm"];
      const root=svgEl("svg",{viewBox:"0 0 "+this.doc.width+" "+this.doc.height,width:size[0],height:size[1]});
      const title=svgEl("title"); title.textContent=this.doc.title; root.append(title);
      if (metadata) {
        const record=svgEl("metadata",{id:metadata.id});
        record.textContent=JSON.stringify(metadata.data);
        root.append(record);
      }
      this.paintPage(root,false);
      return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(root);
    }
    targets(excludeId) {
      const x=[0,this.doc.width/2,this.doc.width], y=[0,this.doc.height/2,this.doc.height];
      const layers=new Set(this.doc.layers.filter(l=>l.visible).map(l=>l.id));
      for(const o of this.doc.objects) {
        if(o.id===excludeId||o.visible===false||!layers.has(o.layer)) continue;
        const b=bounds(o); x.push(b.left,b.cx,b.right); y.push(b.top,b.cy,b.bottom);
      }
      return {x,y};
    }
    snapDelta(vals,targets,axis) {
      let min=5.5*this.unit(),delta=0;
      for(const v of vals) for(const target of targets) {
        const dist=Math.abs(target-v);
        if(dist<min) {min=dist;delta=target-v; this.guides[axis]=target;}
      }
      return delta;
    }
    snapPoint(p,g,e) {
      if(!this.snap||e.altKey) return p;
      return {x:p.x+this.snapDelta([p.x],g.targets.x,"x"),y:p.y+this.snapDelta([p.y],g.targets.y,"y")};
    }
    start(e) {
      if(this.gesture || e.button!==0 || !e.isPrimary || ["pan","hand"].includes(this.tool)) return;
      const p=this.point(e), handle=e.target.closest("[data-handle]")?.dataset.handle;
      const g={start:p,last:p,pointer:e.pointerId,moved:false,before:this.snapshot()};
      if(this.tool==="select") {
        if(handle && this.selected) {
          g.mode=handle==="rotate"?"rotate":"resize"; g.handle=handle; g.orig=clone(this.selected);
        } else {
          const id=e.target.closest("[data-object]")?.dataset.object||null;
          if(this.selectedId!==id) this.select(id);
          if(!this.selected) return;
          g.mode="move"; g.orig=clone(this.selected);
        }
        g.targets=this.targets(this.selectedId);
      } else {
        const type={brush:"path",pen:"path",pencil:"path",rectangle:"rect",circle:"ellipse"}[this.tool]||this.tool;
        if(!TYPES.has(type)||type==="chart") return;
        if(!this.editableLayer(this.activeLayer)) {this.svg.dispatchEvent(new CustomEvent("editorwarning",{bubbles:true,detail:"请先选择一个可见且未锁定的图层"})); return;}
        g.mode="draw"; g.type=type; g.targets=this.targets(); g.start=type==="path"?p:this.snapPoint(p,g,e); g.points=[[p.x,p.y]];
        if(type==="text") {
          this.guides={}; this.tool="select";
          this.add({...this.style,type,x:g.start.x,y:g.start.y,w:Math.max(80,this.style.fontSize*4),h:this.style.fontSize*1.25,
            fill:this.style.textColor||(this.style.stroke==="none"?"#182b40":this.style.stroke),autoTextSize:true,text:"文字"}); this.editText(); return;
        }
      }
      this.gesture=g; this.svg.setPointerCapture(e.pointerId); e.preventDefault();
    }
    draft(g,p,e) {
      let dx=p.x-g.start.x, dy=p.y-g.start.y;
      const type=g.type, linear=type==="line"||type==="arrow";
      if(e.shiftKey && type!=="path") {
        if(linear) {
          const length=Math.hypot(dx,dy), angle=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4;
          dx=Math.cos(angle)*length; dy=Math.sin(angle)*length;
        } else {
          const size=Math.max(Math.abs(dx),Math.abs(dy)); dx=size*(dx<0?-1:1);dy=size*(dy<0?-1:1);
        }
      }
      let x=round(Math.min(g.start.x,g.start.x+dx)), y=round(Math.min(g.start.y,g.start.y+dy));
      let w=round(Math.abs(dx)),h=round(Math.abs(dy)),points;
      if(type==="path") {
        const a=g.points;
        if(a.length<49999 && Math.hypot(p.x-a[a.length-1][0],p.y-a[a.length-1][1])>=this.unit()) a.push([p.x,p.y]);
        let maxX=x=a[0][0],maxY=y=a[0][1];
        for(const [px,py] of a) {x=Math.min(x,px); maxX=Math.max(maxX,px);y=Math.min(y,py); maxY=Math.max(maxY,py);}
        w=maxX-x;h=maxY-y; points=a.map(([px,py])=>[round(px-x),round(py-y)]);
      }
      return {...this.style,id:"preview",layer:this.activeLayer,type,x,y,w,h,strokeWidth:this.style.strokeWidth,
        rotation:0,opacity:this.style.opacity??1,fill:linear||type==="path"?"none":this.style.fill,
        flipX:linear&&dx<0,flipY:linear&&dy<0,points};
    }
    resize(o,handle,p,keepAspect) {
      const [fx,fy]=HANDLES[handle], c={x:o.x+o.w/2,y:o.y+o.h/2};
      const local=rotate(p.x-c.x,p.y-c.y,-o.rotation);
      let w=fx===.5?o.w:Math.max(.01,(fx===0?-local.x:local.x)+o.w/2);
      let h=fy===.5?o.h:Math.max(.01,(fy===0?-local.y:local.y)+o.h/2);
      if(keepAspect && o.w>0 && o.h>0) {
        const scale=fx===.5?h/o.h:fy===.5?w/o.w:Math.max(w/o.w,h/o.h);
        w=o.w*scale;h=o.h*scale;
      }
      let textMetric, fontSize;
      if(o.type==="text") {
        fontSize=o.h>.01 && fy!==.5?clamp(round(o.fontSize*h/o.h),.1,10000):o.fontSize;
        textMetric=measureText({...o,fontSize});
        w=Math.max(w,textMetric.w); h=Math.max(h,textMetric.h);
      }
      // Preserve the opposite edge or corner even when the original is rotated.
      const shift=rotate((w-o.w)*(fx-.5),(h-o.h)*(fy-.5),o.rotation);
      const next={...o,x:round(c.x+shift.x-w/2),y:round(c.y+shift.y-h/2),w:round(w),h:round(h)};
      if(o.type==="path") next.points=o.points.map(([x,y])=>[round(o.w?x*w/o.w:0),round(o.h?y*h/o.h:0)]);
      if(textMetric) Object.assign(next,{fontSize,textDx:textMetric.dx,textDy:textMetric.dy,autoTextSize:false});
      return next;
    }
    move(e) {
      const g=this.gesture; if(!g || e.pointerId!==g.pointer) return;
      const p=this.point(e), dx=p.x-g.start.x, dy=p.y-g.start.y;
      if(!g.moved && Math.hypot(dx,dy)<1.5*this.unit()) return;
      if(g.moved && p.x===g.last.x && p.y===g.last.y) return;
      g.moved=true; g.last=p; this.guides={};
      if(g.mode==="draw") {
        g.preview=this.draft(g,g.type==="path"||e.shiftKey?p:this.snapPoint(p,g,e),e);
      } else {
        const o=g.orig;let next;
        if(g.mode==="move") {
          next={...o,x:o.x+dx,y:o.y+dy};
          if(e.shiftKey) {
            if(Math.abs(dx)>=Math.abs(dy)) next.y=o.y; else next.x=o.x;
          }
          if(this.snap&&!e.altKey) {
            const b=bounds(next);
            if(!e.shiftKey || Math.abs(dx)>=Math.abs(dy)) next.x+=this.snapDelta([b.left,b.cx,b.right],g.targets.x,"x");
            if(!e.shiftKey || Math.abs(dy)>Math.abs(dx)) next.y+=this.snapDelta([b.top,b.cy,b.bottom],g.targets.y,"y");
          }
          next.x=round(next.x); next.y=round(next.y);
        } else if(g.mode==="rotate") {
          const cx=o.x+o.w/2,cy=o.y+o.h/2;
          const a=Math.atan2(p.y-cy,p.x-cx)-Math.atan2(g.start.y-cy,g.start.x-cx);
          let rot=o.rotation+a*180/Math.PI;
          if(e.shiftKey) rot=Math.round(rot/15)*15;
          next={...o,rotation:round((rot+360)%360)};
        } else {
          next=this.resize(o,g.handle,e.shiftKey?p:this.snapPoint(p,g,e),e.shiftKey);
        }
        const i=this.doc.objects.findIndex(item=>item.id===o.id);
        if(i<0) {this.cancel();return;}
        this.doc.objects[i]=next;
        const entry=this.cache.get(o.id);
        if(entry && (g.mode==="move"||g.mode==="rotate")) {
          entry.el.setAttribute("transform",transform(next)); entry.obj=next;
        }
      }
      this.render(); e.preventDefault();
    }
    end(e) {
      const g=this.gesture; if(!g||g.pointer!==e.pointerId) return;
      this.move(e); this.gesture=null; this.guides={};
      if(this.svg.hasPointerCapture(e.pointerId)) this.svg.releasePointerCapture(e.pointerId);
      if(g.mode==="draw") {
        if(g.moved || g.type==="path") {
          const o=g.preview||this.draft(g,this.point(e),e); delete o.id;
          this.tool="select"; this.add(o);
        } else this.render();
      } else if(g.moved) this.changed(g.before); else this.render();
    }
    cancel() {
      const g=this.gesture; if(!g) return;
      this.gesture=null; this.guides={};
      if(this.svg.hasPointerCapture(g.pointer)) this.svg.releasePointerCapture(g.pointer);
      if(g.mode!=="draw" && g.orig) {
        const i=this.doc.objects.findIndex(o=>o.id===g.orig.id); if(i>=0) this.doc.objects[i]=g.orig;
      }
      this.render();
    }
  }
  window.Editor=Editor;
})();
