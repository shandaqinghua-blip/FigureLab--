/* 科研图表模板使用自造演示数据。普通图元与 CSV 图表共用 FigureLab 的编辑和导出流程。 */
(() => {
  'use strict';
  const templates = [];
  const W = 1000;
  const H = 680;
  const FONT = 'Arial, Microsoft YaHei, PingFang SC, sans-serif';
  const ink = '#193A42';
  const muted = '#506773';
  const grid = '#DDE7E8';
  const teal = '#127D72';
  const purple = '#6654A2';
  const orange = '#AB5E2C';
  const fills = ['#C6E8E1', '#E1D8F1', '#F6E1D0'];
  const colors = [teal, purple, orange];
  const dataGuide = 'https://www.data-to-viz.com/';
  const plotGuide = 'https://observablehq.com/@observablehq/-/collection/plot-examples';
  const residualGuide = 'https://www.itl.nist.gov/div898/handbook/pri/section2/pri24.htm';
  const rocGuide = 'https://scikit-learn.org/stable/auto_examples/model_selection/plot_roc.html';
  const agreementGuide = 'https://pubmed.ncbi.nlm.nih.gov/10501650/';
  const compare = '比较与分布';
  const trend = '趋势与关系';
  const stats = '统计与评估';

  function makeScene() {
    const objects = [];
    const put = (type, name, x, y, w, h, style) => {
      objects.push({type,name,x,y,w,h,rotation:0,opacity:1,fill:'none',stroke:'none',strokeWidth:0,...style});
    };
    const text = (value, x, y, w, fontSize=19, options={}) => {
      put('text', options.name || value, x,y,w,fontSize*1.3,{
        text:value,fontFamily:FONT,fontSize,fontWeight:options.weight || 'normal',
        fill:options.fill || ink,align:options.align || 'left'
      });
    };
    const line = (name, x1,y1,x2,y2,stroke=ink,strokeWidth=1.8,dash=false) => {
      put('line',name,Math.min(x1,x2),Math.min(y1,y2),Math.abs(x2-x1),Math.abs(y2-y1),
        {stroke,strokeWidth,dash,flipX:x1>x2,flipY:y1>y2});
    };
    const rect = (name,x,y,w,h,fill,stroke='none',strokeWidth=1.4) => put('rect',name,x,y,w,h,{fill,stroke,strokeWidth});
    const dot = (name,x,y,r,fill,stroke='none',strokeWidth=1.7) => put('ellipse',name,x-r,y-r,r*2,r*2,{fill,stroke,strokeWidth});
    const path = (name,coordinates,style) => {
      const xs=coordinates.map(point=>point[0]);
      const ys=coordinates.map(point=>point[1]);
      const x=Math.min(...xs), y=Math.min(...ys);
      put('path',name,x,y,Math.max(...xs)-x,Math.max(...ys)-y,{
        ...style,points:coordinates.map(point=>[point[0]-x,point[1]-y])
      });
    };
    return {objects,put,text,line,rect,dot,path};
  }

  function add(id, title, category, description, tags, draw, options={}) {
    const dataBound=options.dataBound === true;
    templates.push({
      id:'chart-'+id,title,category,description,tags,width:W,height:H,dataBound,
      source:options.source || dataGuide,
      build:()=>{
        const scene=makeScene();
        scene.text(title,55,37,885,35,{weight:'bold'});
        scene.text(options.subtitle || (dataBound ? '可替换数据的科研图表' : '可逐对象编辑的矢量图表'),56,88,885,18,{fill:muted});
        scene.line('页眉分隔线',56,121,944,121,grid,1.8);
        draw(scene,title);
        scene.line('页脚分隔线',56,615,944,615,grid,1.8);
        scene.text('演示数据 · '+(options.note || (dataBound ? '选中图表后可替换 CSV / TSV。' : '请用实际结果替换示例图元和文字。')),56,634,888,17,{fill:muted});
        return scene.objects;
      }
    });
  }

  function native(mode, headers, rows, yLabel, palette=colors) {
    const csv=[headers,...rows].map(row=>row.join(',')).join('\n');
    return (scene,name='数据图表')=>scene.put('chart',name,87,155,825,430,{
      csv,plotMode:mode,fontSize:20,fontFamily:FONT,stroke:'#314751',strokeWidth:3.2,
      xLabel:headers[0],yLabel,colors:palette
    });
  }

  function axes(scene, config) {
    const {left=128,right=910,top=177,bottom=540,xDomain,yDomain,xTicks=[],yTicks=[],xLabel,yLabel}=config;
    const X=x=>left+(x-xDomain[0])/(xDomain[1]-xDomain[0])*(right-left);
    const Y=y=>bottom-(y-yDomain[0])/(yDomain[1]-yDomain[0])*(bottom-top);
    const tick = value => Array.isArray(value)?value:[value,String(value)];
    for (const value of yTicks) {
      const [y,label]=tick(value);
      scene.line('Y 轴网格 '+label,left,Y(y),right,Y(y),grid,1.35,true);
      scene.text(label,24,Y(y)-9,left-38,17,{align:'right',fill:muted});
    }
    scene.line('X 轴',left,bottom,right,bottom,muted,2);
    scene.line('Y 轴',left,bottom,left,top,muted,2);
    for (const value of xTicks) {
      const [x,label]=tick(value);
      scene.line('X 刻度 '+label,X(x),bottom,X(x),bottom+6,muted,1.4);
      scene.text(label,X(x)-56,bottom+14,112,17,{align:'center',fill:muted});
    }
    if (xLabel) scene.text(xLabel,left,bottom+46,right-left,20,{align:'center'});
    if (yLabel) scene.text(yLabel,left,147,right-left,20,{weight:'bold'});
    return {X,Y,left,right,top,bottom};
  }

  const observations = [
    [14.3,15.8,17.1,18.2,19.4,19.7,20.4,21.9,22.3,24.6,26.4],
    [17.1,19.7,21.2,22.4,23.0,23.2,24.9,25.4,26.2,28.7,31.1],
    [16.7,18.2,20.0,21.5,23.5,24.6,26.8,28.2,30.7,31.1,34.1]
  ];
  const mean = values => values.reduce((sum,value)=>sum+value,0)/values.length;
  const quantile = (ordered,p) => {
    const i=(ordered.length-1)*p;
    const base=Math.floor(i);
    return ordered[base]+(ordered[Math.ceil(i)]-ordered[base])*(i-base);
  };
  const categories = ['A','B','C'];
  const groupedRows = [[1,22,28,30],[2,31,42,40],[3,45,44,50],[4,54,49,60],[5,51,62,68]];

  add('bar','柱状图',compare,'从零基线比较各编号的数值。',['bar','分组','比较'],
    native('bars',['样本编号','测量值'],[[1,19],[2,28],[3,23],[4,41],[5,37],[6,52]],'信号强度 (a.u.)'),
    {dataBound:true});

  add('grouped-bars','分组柱状图',compare,'同一编号内并排比较两组及以上的数据系列。',['grouped bar','干预','多组'],
    native('bars',['条件编号','基线组','处理组','参照组'],groupedRows,'信号强度 (a.u.)'),
    {dataBound:true});

  add('stacked-bars','堆叠柱状图',compare,'以总高度表达总量，用分段颜色区分非负分量。',['stacked bar','组成','构成'],
    native('stack',['样本编号','组分 A','组分 B','组分 C'],[
      [1,28,14,19],[2,36,21,17],[3,21,30,24],[4,42,23,22],[5,30,38,27]
    ],'质量 (mg)'),
    {dataBound:true,source:plotGuide});

  add('lollipop','棒棒糖图',compare,'按数值排序并用细线和端点表现排名。',['lollipop','排序','排行'],scene=>{
    const rows=[['试样 F',74],['试样 D',65],['试样 B',56],['试样 A',48],['试样 C',40],['试样 E',21]];
    const plot=axes(scene,{left:190,xDomain:[0,80],yDomain:[0,6],xTicks:[0,20,40,60,80],xLabel:'响应指数'});
    for (const [i,[label,value]] of rows.entries()) {
      const y=plot.Y(5.5-i);
      scene.text(label,70,y-9,103,18,{align:'right'});
      scene.line(label+' 基线',plot.left,y,plot.right,y,grid,1.35);
      scene.line(label+' 棒',plot.left,y,plot.X(value),y,teal,4);
      scene.dot(label+' 端点',plot.X(value),y,8,teal);
      scene.text(String(value),plot.X(value)+14,y-9,53,18,{fill:teal});
    }
  });

  add('histogram','等宽直方图',compare,'用相邻的等宽分箱表示一个连续变量的频数。',['histogram','频数','连续数据'],scene=>{
    const data=observations.flat();
    const edges=[12,16,20,24,28,32,36];
    const plot=axes(scene,{xDomain:[12,36],yDomain:[0,16],xTicks:edges,yTicks:[0,4,8,12,16],
      xLabel:'测量值',yLabel:'频数'});
    for (let i=0;i<edges.length-1;i++) {
      const a=edges[i],b=edges[i+1];
      const count=data.filter(value=>value>=a&&(i===edges.length-2?value<=b:value<b)).length;
      scene.rect(a+'–'+b+' 频数 '+count,plot.X(a),plot.Y(count),plot.X(b)-plot.X(a),plot.bottom-plot.Y(count),fills[0],teal,1.7);
    }
  },{note:'等宽为 4，最后一个分箱含右边界。'});

  add('box','箱线图',compare,'标出中位数、四分位区间、箱须和离群观测。',['boxplot','IQR','四分位'],scene=>{
    const groups=observations.map((series,i)=>i===0?[...series,35]:series);
    const plot=axes(scene,{xDomain:[.5,3.5],yDomain:[10,36],xTicks:categories.map((label,i)=>[i+1,'组 '+label]),
      yTicks:[10,15,20,25,30,35],xLabel:'试验组',yLabel:'响应值 (a.u.)'});
    for (const [i,group] of groups.entries()) {
      const x=plot.X(i+1), q1=quantile(group,.25), q2=quantile(group,.5), q3=quantile(group,.75), iqr=q3-q1;
      const interior=group.filter(v=>v>=q1-1.5*iqr&&v<=q3+1.5*iqr);
      const lower=plot.Y(interior[0]), upper=plot.Y(interior.at(-1));
      const shade=colors[i];
      scene.line('须 '+categories[i],x,upper,x,lower,shade,2.5);
      scene.line('上须 '+categories[i],x-19,upper,x+19,upper,shade,2.4);
      scene.line('下须 '+categories[i],x-19,lower,x+19,lower,shade,2.4);
      scene.rect('箱体 '+categories[i],x-40,plot.Y(q3),80,plot.Y(q1)-plot.Y(q3),fills[i],shade,2.5);
      scene.line('中位数 '+categories[i],x-40,plot.Y(q2),x+40,plot.Y(q2),shade,3.5);
      group.filter(value=>!interior.includes(value)).forEach(v=>scene.dot('离群观测 '+v,x,plot.Y(v),5,'#FFFFFF',shade,2.2));
    }
  },{note:'箱体为 Q1–Q3，箱须延至 1.5×IQR 内最远的观测值。'});

  add('violin','小提琴图',compare,'用镜像核密度轮廓对照各组分布与中位数。',['violin','密度','分布'],scene=>{
    const plot=axes(scene,{xDomain:[.5,3.5],yDomain:[10,38],xTicks:categories.map((label,i)=>[i+1,'组 '+label]),
      yTicks:[10,15,20,25,30,35],xLabel:'试验组',yLabel:'响应值 (a.u.)'});
    const ys=Array.from({length:71},(_,i)=>10+i*.4);
    const bandwidth=1.35;
    const densities=observations.map(group=>ys.map(y=>mean(group.map(value=>Math.exp(-.5*((value-y)/bandwidth)**2)))));
    const peak=Math.max(...densities.flat());
    for (const [i,density] of densities.entries()) {
      const cx=plot.X(i+1);
      const side=sign=>ys.map((y,j)=>[cx+sign*density[j]*72/peak,plot.Y(y)]);
      scene.path('镜像密度 '+categories[i],[...side(-1),...side(1).reverse()],
        {closed:true,stroke:colors[i],strokeWidth:2.4,fill:fills[i]});
      for (const value of observations[i]) scene.dot('观测 '+value,cx,plot.Y(value),3.2,colors[i]);
      scene.dot('中位数',cx,plot.Y(quantile(observations[i],.5)),7,'#FFFFFF',colors[i],2.6);
    }
  },{note:'高斯核带宽 1.35，三个组采用统一密度尺度。'});

  const traceRows=[[0,8],[10,12],[20,23],[30,31],[40,38],[50,36],[60,33],[70,34],[80,32],[90,31],[100,30]];
  add('line','单序列折线图',trend,'按采集顺序连接一个系列，适合展示变化轨迹。',['line','时间','序列'],
    native('line',['时间 (s)','信号'],traceRows,'信号 (a.u.)'),{dataBound:true});

  add('multi-line','多序列折线图',trend,'在一套坐标轴下对照多个条件的时间轨迹。',['line','多组','时间序列'],
    native('line',['时间 (s)','条件 A','条件 B','条件 C'],traceRows.map(([t,v])=>[t,v,v*.7+3,v*.44+5]),'信号 (a.u.)'),
    {dataBound:true});

  const pairs=[[12,12],[15,21],[17,18],[19,24],[21,23],[22,29],[26,26],[28,34],[29,31],[33,39],[36,41],[39,38],[42,47],[46,49]];
  add('scatter','散点图',trend,'展示两个测量指标的配对观测与关系。',['scatter','相关','观察值'],
    native('points',['指标 X','配对观测'],pairs,'指标 Y'),{dataBound:true});

  add('area','单序列面积图',trend,'以曲线和零基线之间的填色突出序列量级。',['area','趋势','总量'],
    native('area',['时间 (s)','采集速率'],traceRows,'采集速率 (次/min)'),{dataBound:true});

  add('bubble','气泡图',trend,'用 X、Y 位置表示两个变量，用圆面积表示样本量。',['bubble','大小','三变量'],scene=>{
    const plot=axes(scene,{xDomain:[5,50],yDomain:[0,55],xTicks:[10,20,30,40,50],yTicks:[0,10,20,30,40,50],
      xLabel:'输入量 (mg)',yLabel:'产出量 (mg)'});
    for (const [i,[x,y,n]] of [[10,15,10],[15,12,18],[18,23,45],[23,20,26],[28,32,22],[31,35,60],[37,41,34],[43,39,12],[45,47,27]].entries()) {
      scene.dot('样本 '+(i+1)+'，n='+n,plot.X(x),plot.Y(y),Math.sqrt(n)*3.15,fills[0],teal,2);
    }
    for(const [i,n] of [10,30,60].entries()){
      const x=[196,268,352][i];
      scene.dot('图例 n='+n,x,216,Math.sqrt(n)*3.15,fills[0],teal,1.6);
      scene.text('n='+n,x-33,248,66,14,{align:'center',fill:muted});
    }
  },{note:'面积与样本量成正比，三种样本量示于图例。'});

  add('dose-response','剂量响应曲线',trend,'用 log₁₀ 浓度轴展示饱和响应的形态。',['dose-response','log10','浓度'],
    native('line',['log₁₀(浓度 / µM)','模拟响应'],Array.from({length:17},(_,i)=>{
      const exponent=-2+i*.25;
      return [exponent,(6+90/(1+10**((.25-exponent)*1.21))).toFixed(2)];
    }),'响应 (%)'),{dataBound:true,note:'示例为模拟曲线。替换数据时请先转换 X 为 log₁₀ 浓度。'});

  add('correlation','相关系数热图',trend,'按颜色深浅和正负标注对照变量间的 Pearson 相关。',['heatmap','correlation','矩阵'],scene=>{
    const labels=['温度','压力','强度','信噪比'];
    const data=[[12,18,13,19,17,24,21,28],[28,24,25,20,20,19,20,16],[16,15,20,19,22,24,25,29],[14,17,19,14,21,16,20,18]];
    const corr=(a,b)=>{
      const ax=mean(a),by=mean(b);
      let xx=0,yy=0,xy=0;
      a.forEach((v,i)=>{const x=v-ax,y=b[i]-by;xx+=x*x;yy+=y*y;xy+=x*y;});
      return xy/Math.sqrt(xx*yy);
    };
    const x=300,y=190,size=86;
    const shade=value=>{
      const edge=value<0?[123,69,136]:[23,118,105], mid=[246,245,240];
      return '#'+mid.map((color,i)=>Math.round(color+(edge[i]-color)*Math.abs(value)).toString(16).padStart(2,'0')).join('');
    };
    labels.forEach((label,i)=>{
      scene.text(label,x+i*size,154,size,18,{align:'center',weight:'bold'});
      scene.text(label,x-132,y+i*size+33,117,18,{align:'right',weight:'bold'});
      labels.forEach((other,j)=>{
        const value=corr(data[i],data[j]);
        scene.rect(label+' × '+other,x+j*size,y+i*size,size,size,shade(value),'#FFFFFF',1.7);
        scene.text(value.toFixed(2),x+j*size,y+i*size+34,size,19,{align:'center',fill:Math.abs(value)>.62?'#FFFFFF':ink});
      });
    });
    for(let n=0;n<=20;n++) scene.rect('色阶 '+n,710,223+n*12,35,12,shade(1-n/10));
    scene.text('Pearson r',686,180,120,17,{weight:'bold'});
    [[1,221],[0,341],[-1,462]].forEach(([value,labelY])=>scene.text(String(value),763,labelY,60,17,{fill:muted}));
  });

  const repeats=[[1,12,15],[1,17,21],[1,15,19],[2,18,27],[2,22,30],[2,26,32],
    [3,28,39],[3,31,42],[3,33,46],[4,29,48],[4,34,51],[4,37,54],[5,38,55],[5,43,59],[5,44,63]];
  add('sd','重复测量：均值 ± SD',stats,'按同一 X 汇总独立读数，误差线表达样本标准差。',['标准差','SD','error bars'],
    native('sd',['条件编号','样本 A','样本 B'],repeats,'响应值 (a.u.)'),{dataBound:true,source:plotGuide});

  add('sem','重复测量：均值 ± SEM',stats,'按同一 X 汇总独立读数，误差线表达均值标准误。',['标准误','SEM','error bars'],
    native('sem',['条件编号','样本 A','样本 B'],repeats,'响应值 (a.u.)'),
    {dataBound:true,source:plotGuide,note:'SEM = 样本 SD / √n，用于独立观测。可替换 CSV / TSV。'});

  add('forest','森林图',stats,'逐条显示效应比值与其置信区间，提供无效应参考线。',['forest','置信区间','CI','效应量'],scene=>{
    const studies=[['实验 A',.82,.64,1.05],['实验 B',1.11,.87,1.42],['实验 C',.71,.53,.93],
      ['实验 D',1.25,.97,1.61],['实验 E',.93,.76,1.14]];
    const plot=axes(scene,{left:260,right:753,xDomain:[-1,1],yDomain:[0,5],xTicks:[[-1,'0.5'],[Math.log2(.75),'0.75'],[0,'1'],[Math.log2(1.5),'1.5'],[1,'2']],
      xLabel:'效应比值（对数刻度）'});
    scene.text('研究',68,147,150,19,{weight:'bold'});
    scene.text('效应值 [95% CI]',772,147,177,18,{weight:'bold'});
    scene.line('无效应线',plot.X(0),plot.top,plot.X(0),plot.bottom,muted,2,true);
    for(const [i,[name,estimate,lo,hi]] of studies.entries()){
      const y=plot.Y(4.5-i), u=plot.X(Math.log2(lo)), v=plot.X(Math.log2(hi)), x=plot.X(Math.log2(estimate));
      scene.text(name,70,y-9,150,18);
      scene.line('置信区间 '+name,u,y,v,y,teal,3);
      scene.line('下端 '+name,u,y-6,u,y+6,teal,2);
      scene.line('上端 '+name,v,y-6,v,y+6,teal,2);
      scene.rect('效应值 '+name,x-6,y-6,12,12,teal);
      scene.text(estimate.toFixed(2)+' ['+lo.toFixed(2)+', '+hi.toFixed(2)+']',772,y-9,170,16,{fill:muted});
    }
  },{source:'https://training.cochrane.org/handbook/current/chapter-10',note:'演示区间只说明表现形式。请替换为分析得到的估计与置信区间。'});

  add('roc','ROC 曲线',stats,'展示二分类器在不同阈值下的真阳性率和假阳性率。',['ROC','AUC','分类器'],scene=>{
    const p=axes(scene,{left:201,right:810,xDomain:[0,1],yDomain:[0,1],xTicks:[0,.2,.4,.6,.8,1],yTicks:[0,.2,.4,.6,.8,1],
      xLabel:'假阳性率 (FPR)',yLabel:'真阳性率 (TPR)'});
    const xs=[0,.04,.11,.2,.33,.52,.74,1], ys=[0,.35,.6,.75,.87,.94,.98,1];
    const roc=xs.map((x,i)=>[p.X(x),p.Y(ys[i])]);
    const auc=xs.slice(1).reduce((sum,x,i)=>sum+(x-xs[i])*(ys[i+1]+ys[i])/2,0);
    scene.line('机会对角线',p.X(0),p.Y(0),p.X(1),p.Y(1),muted,2,true);
    scene.path('ROC 曲线',roc,{stroke:teal,strokeWidth:4,fill:'none'});
    scene.text('AUC = '+auc.toFixed(3),601,458,190,24,{weight:'bold',fill:teal});
  },{source:rocGuide,note:'AUC 以折线梯形面积计算。示例仅演示图形结构。'});

  add('bland-altman','Bland–Altman 一致性图',stats,'横轴是两法的平均值，纵轴是差值，并标出偏倚及一致性限。',['Bland-Altman','bias','方法比较','LoA'],scene=>{
    const paired=[[10.4,11.7],[12.7,11.8],[14.1,13.7],[16.3,13.9],[18.4,19.6],[20.1,18.5],[23.1,24.6],
      [26.4,25.1],[28.9,28.1],[31.6,29.9],[34.8,32.9],[38.2,39.0],[40.3,38.2],[43.7,43.3]];
    const difference=paired.map(([a,b])=>a-b);
    const bias=mean(difference);
    const sd=Math.sqrt(difference.reduce((sum,v)=>sum+(v-bias)**2,0)/(difference.length-1));
    const p=axes(scene,{right:798,xDomain:[8,46],yDomain:[-4,4],xTicks:[10,15,20,25,30,35,40,45],yTicks:[-4,-2,0,2,4],
      xLabel:'两方法的平均值 (a.u.)',yLabel:'方法 A − 方法 B (a.u.)'});
    for(const [name,value,dash] of [['上限',bias+1.96*sd,true],['偏倚',bias,false],['下限',bias-1.96*sd,true]]){
      scene.line(name,p.left,p.Y(value),p.right,p.Y(value),purple,2.3,dash);
      scene.text(name+' '+value.toFixed(2),811,p.Y(value)-9,145,17,{fill:purple});
    }
    paired.forEach(([a,b],i)=>scene.dot('配对读数 '+(i+1),p.X((a+b)/2),p.Y(a-b),5.5,teal));
  },{source:agreementGuide,note:'一致性限是样本平均差 ± 1.96×样本标准差。'});

  add('residual','残差图',stats,'用零参考线检查拟合残差的系统性变化与离群值。',['residual','回归诊断','拟合'],scene=>{
    const mx=mean(pairs.map(row=>row[0])), my=mean(pairs.map(row=>row[1]));
    let ssxx=0,ssxy=0;
    pairs.forEach(([x,y])=>{ssxx+=(x-mx)**2;ssxy+=(x-mx)*(y-my);});
    const slope=ssxy/ssxx;
    const p=axes(scene,{xDomain:[10,52],yDomain:[-8,8],xTicks:[10,20,30,40,50],yTicks:[-8,-4,0,4,8],
      xLabel:'拟合值',yLabel:'观测值 − 拟合值'});
    scene.line('零残差线',p.left,p.Y(0),p.right,p.Y(0),purple,2,true);
    for (const [i,[x,y]] of pairs.entries()) {
      const fit=my+slope*(x-mx);
      scene.dot('残差 '+(i+1),p.X(fit),p.Y(y-fit),6,teal);
    }
  },{source:residualGuide,note:'图中残差来自演示数据的最小二乘直线拟合。'});

  if (typeof module==='object' && module.exports) module.exports=templates;
  else globalThis.FigureChartTemplates=templates;
})();
