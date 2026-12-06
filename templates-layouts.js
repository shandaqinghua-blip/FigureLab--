/* 论文排版模板复用画布原生对象。照片框、编号、连线、图注都是独立对象，
   方便作者换图后仍能单独调整大小和位置。 */
(() => {
  'use strict';

  const width = 1000;
  const height = 680;
  const paper = '#FFFFFF';
  const ink = '#24394A';
  const muted = '#526674';
  const border = '#BCCAD1';
  const teal = '#20736E';
  const blue = '#3C6597';
  const ochre = '#946346';
  const plum = '#765886';
  const pale = '#F2F6F7';
  const tealWash = '#EBF5F2';
  const blueWash = '#EDF2F9';
  const ochreWash = '#F8F2E9';

  function makeFigure() {
    const objects = [];
    const shape = (type, name, x, y, w, h, style) => {
      objects.push({type, name, x, y, w, h, ...style});
    };
    const text = (value, x, y, w, fontSize = 19, style = {}) => {
      const lines = value.split('\n').length;
      const {name = value, ...format} = style;
      shape('text', name, x, y, w, Math.ceil(fontSize * (1.3 + (lines - 1) * 1.25)), {
        text: value, fontSize, fill: ink, stroke: 'none',
        fontFamily: 'Arial, Microsoft YaHei, sans-serif', ...format
      });
    };
    const rect = (name, x, y, w, h, fill = paper, stroke = border, style = {}) => {
      shape('rect', name, x, y, w, h, {fill, stroke, strokeWidth: 2, ...style});
    };
    const ellipse = (name, x, y, w, h, fill = paper, stroke = border, style = {}) => {
      shape('ellipse', name, x, y, w, h, {fill, stroke, strokeWidth: 2, ...style});
    };
    // 线段对象保存外框。端点反向标记确保箭头仍指向用户看到的终点。
    const connector = (type, name, x1, y1, x2, y2, color, weight, dash = false) => {
      shape(type, name, Math.min(x1, x2), Math.min(y1, y2), Math.abs(x1 - x2), Math.abs(y1 - y2), {
        flipX: x2 < x1, flipY: y2 < y1, fill: 'none', stroke: color, strokeWidth: weight, dash
      });
    };
    const line = (name, x1, y1, x2, y2, color = border, weight = 2, dash = false) => {
      connector('line', name, x1, y1, x2, y2, color, weight, dash);
    };
    const arrow = (name, x1, y1, x2, y2, color = teal, weight = 4) => {
      connector('arrow', name, x1, y1, x2, y2, color, weight);
    };
    const photo = (name, x, y, w, h) => {
      shape('image', name, x, y, w, h, {label: '双击替换图片', fit: 'contain'});
    };
    const heading = (title, subtitle) => {
      text(title, 56, 41, 888, 35, {fontWeight: 'bold'});
      if (subtitle) text(subtitle, 57, 88, 886, 19, {fill: muted});
      line('图题分隔线', 56, 123, 944, 123);
    };
    const caption = (value) => {
      line('图注分隔线', 56, 597, 944, 597);
      text(value, 56, 616, 888, 19, {fill: muted, name: '图注'});
    };
    const panelTitle = (letter, title, x, y, w) => {
      text(letter, x, y - 2, 30, 23, {fontWeight: 'bold', name: '分图标记 ' + letter});
      text(title, x + 32, y, w - 32, 21, {fontWeight: 'bold'});
    };
    const panel = (letter, title, x, y, w, h) => {
      panelTitle(letter, title, x, y, w);
      photo(title + '图片', x, y + 34, w, h - 34);
    };
    return {objects, text, rect, ellipse, line, arrow, photo, heading, caption, panelTitle, panel};
  }

  function template(id, title, category, description, tags, draw) {
    return {id, title, category, description, tags, width, height, build() {
      const figure = makeFigure();
      draw(figure);
      return figure.objects;
    }};
  }

  const layouts = [
    template('paper-two-panels', '双分图并排', '论文排版',
      '两张等宽分图共用图注，适合条件对比或两类互补结果。',
      ['panel', 'a b', '双栏', '并排', '图片'], ({heading, caption, panel}) => {
        heading('双分图标题', '替换图题，并填入每个分图的结果或实验条件');
        panel('a', '左侧分图', 56, 159, 426, 393);
        panel('b', '右侧分图', 518, 159, 426, 393);
        caption('图注  依编号说明分图内容、样本条件与符号。');
      }),

    template('paper-four-panels', '四分图网格', '论文排版',
      '两行两列等大的图片区域，适合多条件对比或四组观测。',
      ['panel', '2×2', '网格', '矩阵', '四图'], ({heading, caption, panel}) => {
        heading('四分图标题', '按阅读顺序排列 a 至 d');
        panel('a', '分图一', 56, 148, 426, 204);
        panel('b', '分图二', 518, 148, 426, 204);
        panel('c', '分图三', 56, 375, 426, 204);
        panel('d', '分图四', 518, 375, 426, 204);
        caption('图注  说明四个分图之间的联系和比较条件。');
      }),

    template('paper-overview-details', '总览与两组细节', '论文排版',
      '左侧主图展示全貌，右侧两张细节图补充局部或独立验证。',
      ['overview', 'detail', '主图', '局部', '互证'], ({heading, caption, panel}) => {
        heading('全貌与细节', '一张主图配两张高分辨率细节或补充证据');
        panel('a', '总览图', 56, 149, 523, 425);
        panel('b', '细节一', 611, 149, 333, 198);
        panel('c', '细节二', 611, 376, 333, 198);
        caption('图注  标明细节的来源、观察条件或图中对应位置。');
      }),

    template('paper-before-after', '干预前后图像对照', '论文排版',
      '对应位置显示同一样本的两个时间点或两种条件。',
      ['before after', '处理前后', '对照', '双图'], ({heading, caption, panel, line, text}) => {
        heading('干预前后对照', '使用一致的视野、取景与显示参数');
        panel('a', '干预前', 56, 151, 405, 374);
        panel('b', '干预后', 539, 151, 405, 374);
        line('对照组分隔线', 500, 174, 500, 525);
        text('时间点 / 条件：填写', 56, 548, 405, 20, {fill: muted});
        text('时间点 / 条件：填写', 539, 548, 405, 20, {fill: muted});
        caption('图注  写明时间间隔、干预条件和两张图像的匹配方式。');
      }),

    template('paper-micrograph-inset', '显微图与局部放大', '论文排版',
      '视野框、局部连线和比例尺独立编辑，替换图片后可按实际校准。',
      ['microscopy', 'inset', 'ROI', '显微', '比例尺', '放大'], ({heading, caption, panel, rect, line, text}) => {
        heading('显微图与局部放大', '替换两张图像并在总览图上移动视野框');
        panel('a', '原始视野', 56, 154, 453, 356);
        panel('b', '局部放大', 598, 154, 346, 356);
        rect('局部视野框', 345, 269, 116, 105, 'none', teal, {strokeWidth: 4});
        line('视野上边连线', 461, 269, 596, 190, teal, 2, true);
        line('视野下边连线', 461, 374, 596, 509, teal, 2, true);
        line('原始视野比例尺', 70, 539, 140, 539, ink, 4);
        line('局部放大比例尺', 612, 539, 670, 539, ink, 4);
        text('按校准填写物理长度', 70, 553, 350, 18, {fill: muted, name: '原图比例尺标签'});
        text('按校准填写物理长度', 612, 553, 310, 18, {fill: muted, name: '放大图比例尺标签'});
        caption('图注  说明样本与成像条件。缩放图像后复核两条比例尺。');
      }),

    template('paper-micrograph-channels', '显微通道与合并图', '论文排版',
      '分通道与合并图使用一致尺寸和视野，在每个分图下填写通道。',
      ['microscopy', 'channels', 'merge', '荧光', '多通道', '合并图'], ({heading, caption, panel, line}) => {
        heading('多通道成像', '填写通道名称与颜色对应关系，并保证分图视野一致');
        panel('a', '通道 1', 56, 154, 208, 354);
        panel('b', '通道 2', 283, 154, 208, 354);
        panel('c', '通道 3', 510, 154, 208, 354);
        panel('d', '合并图', 737, 154, 207, 354);
        line('通道一图例', 57, 533, 104, 533, blue, 5);
        line('通道二图例', 284, 533, 331, 533, ochre, 5);
        line('通道三图例', 511, 533, 558, 533, plum, 5);
        line('合并图比例尺', 738, 533, 785, 533, ink, 5);
        caption('图注  填写各通道标记物、合并方式与校准后的比例尺长度。');
      }),

    template('paper-research-poster', '科研海报图文排版', '论文排版',
      '预留题目、作者、实验设计、主图结果与结论。适合作为组会或海报初稿。',
      ['poster', '会议', '研究海报', '横版', '分栏'], ({text, rect, line, photo}) => {
        rect('海报标题底色', 55, 42, 890, 117, tealWash, 'none');
        text('研究题目', 79, 60, 835, 40, {fontWeight: 'bold'});
        text('作者姓名  ·  单位  ·  联系方式', 80, 118, 835, 20, {fill: muted});
        line('海报分栏线', 377, 185, 377, 560);
        text('背景与问题', 57, 181, 302, 24, {fontWeight: 'bold'});
        text('说明研究背景\n提出待回答的问题', 57, 223, 302, 19, {fill: muted});
        text('材料与方法', 57, 320, 302, 24, {fontWeight: 'bold'});
        text('填写研究对象、比较条件\n与主要测量方式', 57, 362, 302, 19, {fill: muted});
        text('致谢与资助', 57, 464, 302, 24, {fontWeight: 'bold'});
        text('填写项目号或合作单位', 57, 506, 302, 19, {fill: muted});
        text('关键结果图', 411, 181, 530, 24, {fontWeight: 'bold'});
        photo('海报主图', 411, 218, 530, 330);
        rect('海报结论底色', 55, 579, 890, 53, teal, 'none');
        text('结论  用一句话总结主要发现', 74, 594, 847, 22, {fill: paper, fontWeight: 'bold'});
      }),

    template('info-graphical-abstract', '三阶段图形摘要', '科研信息图',
      '用背景、方法、结果三栏叙述研究。每栏保留独立图像位和一句说明。',
      ['graphical abstract', '图文摘要', '视觉摘要', '方法', '结果'], ({heading, caption, text, rect, photo, arrow}) => {
        heading('用一句话概括研究问题', '从左向右梳理研究背景、验证路径和可支持的结论');
        const steps = [
          {label: '研究背景', summary: '描述研究对象和问题', x: 56, accent: blue, wash: blueWash},
          {label: '研究方法', summary: '替换为核心方法图', x: 359, accent: teal, wash: tealWash},
          {label: '研究结果', summary: '填入主要发现及单位', x: 662, accent: ochre, wash: ochreWash}
        ];
        for (const step of steps) {
          rect(step.label + '卡片', step.x, 184, 282, 341, step.wash, 'none', {rx: 14});
          text(step.label, step.x + 16, 207, 250, 25, {fill: step.accent, fontWeight: 'bold'});
          photo(step.label + '配图', step.x + 16, 257, 250, 182);
          text(step.summary, step.x + 16, 463, 250, 19, {fill: muted});
        }
        arrow('从背景到方法', 339, 342, 357, 342, blue, 3);
        arrow('从方法到结果', 642, 342, 660, 342, teal, 3);
        caption('总结  用一句可由数据支持的话填写结论。');
      }),

    template('info-central-abstract', '中心辐射式摘要', '科研信息图',
      '以核心问题或模型为中心，向四个方向展开研究要素。',
      ['graphical abstract', 'radial', '中心', '发散', '系统概览'], ({heading, caption, rect, ellipse, text, arrow}) => {
        heading('研究主题与关键要素', '以中央问题为起点，展开四条互补证据或研究方向');
        const sectors = [
          {x: 66, y: 170, label: '研究对象', detail: '填写对象与纳入范围', color: blue, wash: blueWash},
          {x: 694, y: 170, label: '比较条件', detail: '填写处理与对照', color: teal, wash: tealWash},
          {x: 66, y: 435, label: '发现与证据', detail: '写明主要证据来源', color: plum, wash: '#F3EEF7'},
          {x: 694, y: 435, label: '适用边界', detail: '填写适用条件或限制', color: ochre, wash: ochreWash}
        ];
        arrow('连接研究对象', 414, 304, 310, 243, blue, 3);
        arrow('连接比较条件', 586, 304, 690, 243, teal, 3);
        arrow('连接发现与证据', 414, 426, 310, 493, plum, 3);
        arrow('连接适用边界', 586, 426, 690, 493, ochre, 3);
        ellipse('核心问题', 365, 237, 270, 256, tealWash, teal, {strokeWidth: 3});
        text('核心问题', 385, 333, 230, 31, {align: 'center', fontWeight: 'bold'});
        text('填写研究主题', 385, 378, 230, 21, {align: 'center', fill: muted});
        for (const item of sectors) {
          rect(item.label + '框', item.x, item.y, 240, 119, item.wash, item.color, {rx: 10});
          text(item.label, item.x + 17, item.y + 20, 206, 24, {fontWeight: 'bold'});
          text(item.detail, item.x + 17, item.y + 68, 206, 18, {fill: muted});
        }
        caption('图注  说明各方向的证据来源与假设关系。');
      }),

    template('info-research-timeline', '研究时间轴与里程碑', '科研信息图',
      '交错排列的四个里程碑，适合报告研究计划、随访或项目进度。',
      ['timeline', 'milestone', '时间轴', '随访', '项目进度'], ({heading, caption, rect, ellipse, line, arrow, text}) => {
        heading('研究时间轴', '按真实时点填写日期、阶段和预计交付');
        arrow('时间方向', 58, 357, 943, 357, teal, 4);
        const times = [
          {x: 161, top: 173, title: '准备与登记', when: '填写日期'},
          {x: 378, top: 407, title: '采集与质控', when: '填写日期'},
          {x: 599, top: 173, title: '分析与验证', when: '填写日期'},
          {x: 831, top: 407, title: '报告与归档', when: '填写日期'}
        ];
        for (const item of times) {
          if (item.top < 357) line('上方里程碑连接线', item.x, item.top + 138, item.x, 347, teal);
          else line('下方里程碑连接线', item.x, 367, item.x, item.top, teal);
          ellipse('里程碑节点', item.x - 11, 346, 22, 22, paper, teal, {strokeWidth: 4});
          rect(item.title + '框', item.x - 92, item.top, 184, 138, pale, border, {rx: 12});
          text(item.when, item.x - 77, item.top + 17, 154, 18, {fill: muted});
          text(item.title, item.x - 77, item.top + 54, 154, 23, {fontWeight: 'bold'});
          text('说明这一阶段的交付', item.x - 77, item.top + 96, 154, 14, {fill: muted});
        }
        caption('图注  若横向距离有时间含义，请按真实时间比例调整。');
      }),

    template('info-study-design', '对照研究设计', '科研信息图',
      '展示样本纳入、双分支处理和统一的终点判断，适用于一般对照研究。',
      ['study design', 'control', '研究设计', '实验组', '对照组', '终点'], ({heading, caption, text, rect, arrow}) => {
        heading('研究设计与对照', '填写纳入条件、分组依据、测量计划和主要终点');
        arrow('分支到实验组', 448, 257, 301, 317, teal, 3);
        arrow('分支到对照组', 552, 257, 698, 317, blue, 3);
        arrow('实验到终点', 301, 411, 448, 475, teal, 3);
        arrow('对照到终点', 698, 411, 552, 475, blue, 3);
        const card = (title, detail, x, y, wash, color) => {
          rect(title + '框', x, y, 280, 90, wash, color, {rx: 10});
          text(title, x + 12, y + 15, 256, 23, {align: 'center', fontWeight: 'bold'});
          text(detail, x + 12, y + 53, 256, 17, {align: 'center', fill: muted});
        };
        card('候选样本', '按纳入与排除标准筛选', 360, 164, pale, border);
        card('实验组', '填写干预或实验条件', 161, 319, tealWash, teal);
        card('对照组', '填写参照条件与匹配依据', 558, 319, blueWash, blue);
        card('终点与对比', '填写主要终点和统计方法', 360, 477, pale, border);
        caption('图注  仅在实际使用随机化或盲法时填写对应说明。');
      }),

    template('info-dataset-card', '数据集概览卡', '科研信息图',
      '集中展示样本数、特征数和研究覆盖范围，并附质控与访问条件。',
      ['dataset', 'metadata', '数据集', '样本数', '元数据', '质控'], ({heading, caption, text, rect, line}) => {
        heading('数据集概览', '用最少字段交代研究范围、采集方式和数据限制');
        const metrics = [
          {x: 56, name: '样本数', note: '注明分析单位'},
          {x: 354, name: '特征数', note: '注明纳入规则'},
          {x: 652, name: '覆盖范围', note: '填写时段或地区'}
        ];
        for (const {x, name, note} of metrics) {
          rect(name + '卡片', x, 157, 292, 174, tealWash, 'none', {rx: 12});
          text(name, x + 18, 174, 250, 21, {fontWeight: 'bold'});
          text('—', x + 17, 216, 250, 42, {fill: teal, name: name + '数值'});
          text(note, x + 18, 286, 250, 17, {fill: muted});
        }
        line('指标与说明分隔', 56, 369, 944, 369);
        text('数据来源与采样', 56, 399, 419, 23, {fontWeight: 'bold'});
        text('填写采集来源和时间\n说明采样频率与代表性', 56, 448, 419, 19, {fill: muted});
        text('质量控制与访问', 528, 399, 416, 23, {fontWeight: 'bold'});
        text('记录缺失值与排除规则\n填写访问条件和版本号', 528, 448, 416, 19, {fill: muted});
        caption('数据标识  填写登记号、持久链接或访问声明。');
      }),

    template('info-evidence-matrix', '证据矩阵图', '科研信息图',
      '用行表示研究问题，使用不同结果列记录证据和限制。',
      ['evidence matrix', '矩阵', '证据', '结果表', '报告'], ({heading, caption, rect, text, line}) => {
        heading('证据矩阵', '用同一套术语整理各研究问题的观察结果、来源和限制');
        const starts = [56, 258, 491, 724, 944];
        const columns = ['研究问题', '观察结果', '证据来源', '适用边界'];
        rect('列标题底色', 56, 160, 888, 57, tealWash, 'none');
        columns.forEach((name, index) => {
          text(name, starts[index] + 13, 180, starts[index + 1] - starts[index] - 26, 20, {fontWeight: 'bold'});
        });
        for (let row = 0; row < 4; row++) {
          const y = 217 + 88 * row;
          if (row % 2 === 1) rect('矩阵行底色', 56, y, 888, 88, pale, 'none');
          line('矩阵行分隔线', 56, y, 944, y);
          text('研究问题 ' + (row + 1), 69, y + 32, 176, 20, {fontWeight: 'bold'});
          for (let col = 1; col < 4; col++) {
            text('待录入', starts[col] + 13, y + 32, starts[col + 1] - starts[col] - 26, 19, {
              fill: muted, name: '第 ' + (row + 1) + ' 行 ' + columns[col]
            });
          }
        }
        line('证据矩阵底线', 56, 569, 944, 569);
        caption('图注  给出证据分类规则并补足可追溯来源。');
      }),

    template('info-report-results', '汇报结论与证据卡', '科研信息图',
      '左侧放置主要发现和证据来源，右侧替换为关键结果图。',
      ['presentation', 'results', '结论', '汇报', '组会'], ({text, rect, photo, line, caption}) => {
        rect('汇报标题底色', 56, 42, 888, 97, '#24394A', 'none', {rx: 8});
        text('用一句话说明主要发现', 78, 67, 840, 37, {fontWeight: 'bold', fill: paper});
        text('证据说明', 57, 166, 342, 22, {fontWeight: 'bold', fill: teal});
        text('填写关键对比\n与相应结果数值', 57, 216, 342, 31, {fontWeight: 'bold'});
        line('结论与适用条件分隔', 57, 330, 392, 330);
        text('适用条件', 57, 352, 342, 22, {fontWeight: 'bold'});
        text('填写样本、策略与时间范围\n指明误差或结论的边界', 57, 397, 342, 19, {fill: muted});
        text('下一步  填写后续验证方向', 57, 504, 342, 19, {fill: teal});
        text('主要结果图', 435, 165, 509, 21, {fontWeight: 'bold'});
        photo('主要结果图图片', 435, 207, 509, 350);
        caption('来源  填写图表编号、论文引用或分析版本。');
      })
  ];

  window.FigureLayoutTemplates = layouts;
})();
