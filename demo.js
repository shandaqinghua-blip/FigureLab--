(() => {
  'use strict';
  window.makeDemo = function makeDemo() {
    const doc = {
      title: '紫外–可见吸收光谱', width: 1000, height: 680, widthMM: 180,
      layers: [
        { id: 'figure', name: '图题与分图标记', visible: true, locked: false },
        { id: 'beam', name: '光束与波长选择', visible: true, locked: false },
        { id: 'instruments', name: '光学元件', visible: true, locked: false },
        { id: 'captions', name: '元件标注', visible: true, locked: false },
        { id: 'data', name: '吸收光谱 · CSV', visible: true, locked: false }
      ],
      objects: []
    };
    let layer = 'figure';
    const navy = '#233E48', gray = '#536C76', teal = '#147D79';
    function put(type, name, x, y, w, h, extra = {}) {
      doc.objects.push({ id: 'o' + (doc.objects.length + 1), type, name, layer, x, y, w, h, rotation: 0, stroke: 'none', fill: 'none', strokeWidth: 1.5, opacity: 1, ...extra });
    }
    function txt(name, x, y, w, size, value, weight = 400, color = navy, align = 'left') {
      put('text', name, x, y, w, size * 1.17, { text: value, fontSize: size, fontFamily: 'Arial', fontWeight: weight, fill: color, align });
    }
    function rect(name, x, y, w, h, fill, stroke = 'none', rx = 0, strokeWidth = 1.5) {
      put('rect', name, x, y, w, h, { fill, stroke, rx, strokeWidth });
    }
    function oval(name, x, y, w, h, fill, stroke = 'none', strokeWidth = 1.5) {
      put('ellipse', name, x, y, w, h, { fill, stroke, strokeWidth });
    }
    function line(name, x1, y1, x2, y2, stroke, strokeWidth = 1.5) {
      put('line', name, Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1),
        { stroke, strokeWidth, flipX: x1 > x2, flipY: y1 > y2 });
    }
    function shape(name, pts, fill, stroke = 'none', thickness = 1.5, closed = true) {
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys);
      put('path', name, x, y, Math.max(...xs) - x, Math.max(...ys) - y, {
        points: pts.map(p => [p[0] - x, p[1] - y]), fill, stroke, strokeWidth: thickness, closed
      });
    }
    function panel(letter, title, y) {
      rect('分图 ' + letter, 54, y, 31, 30, navy, 'none', 4);
      txt('分图标记 ' + letter, 54, y + 4, 31, 21, letter, 700, '#FFFFFF', 'center');
      txt(title, 99, y + 2, 740, 23, title, 600);
    }
    txt('图题', 53, 28, 894, 38, 'UV–visible absorption spectroscopy', 700);
    txt('图题说明', 55, 81, 890, 17, 'Optical measurement scheme and simulated absorption spectra', 400, gray);
    line('图题分隔线', 55, 114, 945, 114, '#B4C6C9', 1);
    panel('A', 'Optical measurement scheme', 131);
    panel('B', 'Concentration-dependent absorption', 347);
    line('分图分隔线', 55, 330, 945, 330, '#C5D2D3', 1);

    layer = 'beam';
    shape('入射白光', [[166,212],[337,201],[337,239],[166,228]], '#FFF3D3');
    line('入射光轴', 170, 220, 339, 220, '#DDAE55', 2);
    shape('选波光束上界', [[372,212],[472,199],[472,210],[372,221]], '#D7E5FA');
    shape('选波光束中带', [[371,219],[472,210],[472,226],[370,227]], '#C3E6DE');
    shape('选波光束下界', [[370,226],[472,226],[472,240],[369,232]], '#F3DECB');
    shape('单色光', [[472,215],[611,215],[611,225],[472,225]], '#C7E9DF');
    line('选择波长', 471, 220, 607, 220, '#43A991', 2.5);
    shape('透射光', [[654,216],[810,216],[810,224],[654,224]], '#E0EEE7');
    line('透射光轴', 650, 220, 810, 220, '#69B4A3', 1.8);
    // Source housing with a cut-away window and tungsten filament.
    layer = 'instruments';
    rect('光源支座', 110, 250, 22, 13, '#A2B5B8', navy);
    rect('光源底座', 87, 261, 68, 5, '#B9CBCD', navy, 2);
    shape('光源壳体侧面', [[80,196],[92,186],[157,186],[148,196]], '#E0EAEB', navy);
    shape('光源壳体厚度', [[148,196],[157,186],[157,242],[148,252]], '#AFC2C5', navy);
    rect('光源外壳', 80, 196, 68, 56, '#D3DFE0', navy, 3);
    rect('灯室观察窗', 90, 205, 48, 34, '#FCF4DF', navy, 3);
    line('灯丝左接线', 95, 224, 100, 224, '#94611E', 1.7);
    shape('连续灯丝', [[100,224],[104,216],[108,228],[112,215],[116,228],[120,215],[124,224],[132,224]], 'none', '#AA7324', 1.9, false);
    rect('光源准直镜筒', 153, 210, 17, 22, '#C1D2D4', navy, 2);
    oval('光源出射面', 166, 210, 8, 22, '#FAE2A9', navy);
    // Prism shown in oblique projection with three glass faces.
    shape('色散棱镜后表面', [[322,250],[356,178],[399,249]], '#DEF0EB', '#548A86', 1.7);
    shape('棱镜入射面', [[307,258],[341,187],[356,178],[322,250]], '#C0E2DA', '#548A86', 1.7);
    shape('棱镜前表面', [[307,258],[341,187],[385,257]], '#D7F0E8', '#558C88', 1.9);
    shape('棱镜出射面', [[341,187],[356,178],[399,249],[385,257]], '#A8D3C9', '#558C88', 1.8);
    line('棱镜内部光路', 326, 219, 360, 216, '#79B5A6', 1.6);
    line('棱镜内部折射线', 360, 216, 380, 222, '#79B5A6', 1.6);
    rect('出射狭缝上挡片', 468, 196, 7, 19, '#6E8386', navy, 1);
    rect('出射狭缝下挡片', 468, 225, 7, 19, '#6E8386', navy, 1);
    // Sample cuvette and liquid have separate editable glass and liquid surfaces.
    shape('比色皿正面', [[588,185],[639,185],[639,263],[588,263]], '#ECF7F4', '#557F82', 1.8);
    shape('比色皿右侧', [[639,185],[653,176],[653,253],[639,263]], '#CDE6E1', '#557F82', 1.8);
    shape('样液正面', [[592,213],[636,213],[636,259],[592,259]], '#8ED0BD', '#73AF9F', 1);
    shape('样液侧面', [[641,212],[650,206],[650,250],[641,257]], '#68B59D');
    shape('样液上表面', [[592,213],[602,207],[649,207],[636,214]], '#B1DFCF', '#78B09F', 1);
    shape('比色皿开口', [[588,185],[602,176],[653,176],[639,185]], '#F7FCFA', '#557F82', 1.6);
    line('玻璃反光', 596, 190, 596, 254, '#FFFFFF', 2.8);
    line('样品内光轴', 589, 220, 650, 220, '#6CB9A7', 1.5);
    // Detector housing, entrance aperture, display and signal trace.
    shape('探测器顶板', [[816,193],[831,182],[903,182],[890,193]], '#D8E5E7', navy);
    shape('探测器侧板', [[890,193],[903,182],[903,241],[890,253]], '#ACC1C5', navy);
    rect('探测器外壳', 815, 193, 75, 60, '#CADADC', navy, 2);
    rect('探测器窗口', 824, 201, 54, 33, '#304C57', navy, 2);
    shape('信号轨迹', [[829,223],[839,223],[843,221],[847,216],[850,210],[854,224],[858,217],[862,220],[871,220]], 'none', '#A8DECA', 1.8, false);
    rect('探测器入射窗口', 807, 210, 9, 19, '#AFC6CA', navy, 2);
    oval('仪器指示灯', 871, 240, 5, 5, teal);
    line('探测器通风槽', 825, 243, 844, 243, '#6C858B', 1.6);
    layer = 'captions';
    for (const [cx, title, sub] of [
      [128, 'Light source', 'Broadband emission'],
      [358, 'Monochromator', 'Prism + exit slit'],
      [620, 'Sample cuvette', 'Optical path: 1 cm'],
      [856, 'Detector', 'Transmitted intensity']
    ]) {
      txt(title, cx - 108, 278, 216, 18, title, 600, navy, 'center');
      txt(sub, cx - 108, 302, 216, 14, sub, 400, gray, 'center');
    }
    layer = 'data';
    const data = ['Wavelength,10 µM,20 µM,30 µM'];
    for (let wave = 400; wave <= 700; wave += 3) {
      const peak = 0.35 * Math.exp(-0.5 * ((wave - 536) / 31) ** 2) + 0.061 * Math.exp(-0.5 * ((wave - 479) / 18) ** 2) + 0.006;
      data.push([wave, ...[1, 2, 3].map(c => (c * peak).toFixed(5))].join(','));
    }
    put('chart', '浓度系列 · 模拟吸收光谱', 71, 391, 874, 237, {
      csv: data.join('\n'), xLabel: 'Wavelength (nm)', yLabel: 'Absorbance',
      fontSize: 15, strokeWidth: 3, colors: ['#167E73', '#7466B4', '#C17D39']
    });
    layer = 'figure';
    txt('数据说明', 54, 648, 895, 14, 'Simulated spectra  ·  Beer–Lambert scaling at constant path length.', 400, gray);
    return doc;
  };

  // 用确定的教学数据展示不等次数的测量。每行是一件独立薄膜样品，
  // 与真实实验数据使用相同的 CSV 入口，读者可以逐行核算误差线。
  window.makeRepeatDemo = function makeRepeatDemo() {
    const csv = [
      'Temperature (°C),Film A,Film B',
      '20,1.81,1.62', '20,1.95,1.70', '20,1.67,1.55',
      '40,2.05,1.77', '40,2.20,1.88', '40,1.90,1.65',
      '60,2.28,1.89', '60,2.44,2.01', '60,2.18,1.82', '60,2.38,1.95',
      '80,2.57,2.10', '80,2.69,2.19', '100,2.87,2.32'
    ].join('\n');
    const text = (id, name, x, y, size, value, color, weight=400) => ({
      id, name, layer:'notes', type:'text', x, y, w:890, h:size*1.3,
      text:value, fill:color, stroke:'none', fontSize:size, fontWeight:weight, fontFamily:'Arial'
    });
    return {
      title:'薄膜温度响应 · 重复测量', width:1000, height:650, widthMM:180,
      layers:[
        {id:'notes',name:'图题与方法',visible:true,locked:false},
        {id:'measurements',name:'薄膜电导率 · 重复测量',visible:true,locked:false}
      ],
      objects:[
        text('study','图题',56,40,35,'Temperature response of thin films','#233E48',700),
        text('method','样品说明',58,97,18,'Simulated conductivity measurements on independent film specimens','#536C76'),
        {id:'rule',name:'标题分隔线',type:'line',layer:'notes',x:58,y:140,w:884,h:0,stroke:'#A7C0BD',strokeWidth:1.6},
        {id:'conductivity',name:'薄膜电导率',type:'chart',layer:'measurements',x:68,y:165,w:855,h:372,
          csv,plotMode:'sd',xLabel:'Temperature (°C)',yLabel:'Conductivity (S/m)',
          fontSize:17,strokeWidth:2.8,colors:['#167E73','#745BB1']},
        text('caption','图注',58,567,16,'Each row is one observation per film type at the stated temperature.','#334F58',600),
        text('simulation','数据来源',58,600,15,'Teaching dataset  ·  Simulated values for demonstrating replicate analysis.','#536C76')
      ]
    };
  };
})();
