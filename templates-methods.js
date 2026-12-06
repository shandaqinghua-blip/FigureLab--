/* FigureLab 科研示意图。各图均由可单独修改的原生矢量图形和文字构成。 */
(() => {
  'use strict';
  const P = {
    ink: '#253D4A', muted: '#596F7C', paper: '#FFFFFF', rule: '#C8D7D9',
    teal: '#16776D', tealPale: '#E3F2EE', blue: '#376B9B', bluePale: '#E7EFF8',
    violet: '#725CA2', violetPale: '#F0EBF7', gold: '#A26A2D', goldPale: '#F9EFE0',
    gray: '#F0F4F5'
  };
  const tones = [[P.teal, P.tealPale], [P.blue, P.bluePale], [P.violet, P.violetPale], [P.gold, P.goldPale]];

  function drawing(title, subtitle, foot, shade) {
    const objects = [];
    const add = (type, name, x, y, w, h, style = {}) => objects.push({type, name, x, y, w, h, ...style});
    function box(name, x, y, w, h, fill = P.paper, stroke = P.rule, rx = 10, strokeWidth = 2) {
      add('rect', name, x, y, w, h, {fill, stroke, rx, strokeWidth});
    }
    function disc(name, cx, cy, w, h = w, fill = P.paper, stroke = P.rule, strokeWidth = 2) {
      add('ellipse', name, cx - w / 2, cy - h / 2, w, h, {fill, stroke, strokeWidth});
    }
    function segment(type, name, x1, y1, x2, y2, stroke, strokeWidth, dash) {
      add(type, name, Math.min(x1, x2), Math.min(y1, y2), Math.abs(x1 - x2), Math.abs(y1 - y2), {
        stroke, strokeWidth, dash, fill: 'none', flipX: x1 > x2, flipY: y1 > y2
      });
    }
    const line = (name, x1, y1, x2, y2, stroke = P.rule, weight = 2, dash = false) =>
      segment('line', name, x1, y1, x2, y2, stroke, weight, dash);
    const arrow = (name, x1, y1, x2, y2, stroke = P.teal, weight = 3, dash = false) =>
      segment('arrow', name, x1, y1, x2, y2, stroke, weight, dash);
    function path(name, vertices, fill = 'none', stroke = P.ink, weight = 2) {
      // 自由路径按对象局部坐标存储，整张图仍可由编辑器等比缩放或单独移动。
      const xx = vertices.map(point => point[0]), yy = vertices.map(point => point[1]);
      const x = Math.min(...xx), y = Math.min(...yy);
      add('path', name, x, y, Math.max(...xx) - x, Math.max(...yy) - y, {
        points: vertices.map(([px, py]) => [px - x, py - y]), fill, stroke, strokeWidth: weight,
        closed: fill !== 'none'
      });
    }
    function label(value, x, y, w, size = 24, color = P.ink, align = 'left', weight = 'normal') {
      add('text', value.replace(/\n/g, ' '), x, y, w, size * (value.split('\n').length + .4), {
        text: value, fontSize: size, fontFamily: 'Arial, Microsoft YaHei, sans-serif',
        fill: color, stroke: 'none', align, fontWeight: weight
      });
    }
    const center = (value, x, y, w, size = 24, color = P.ink, weight = 'normal') =>
      label(value, x, y, w, size, color, 'center', weight);
    function card(title, detail, x, y, w, h, tone = 0) {
      const [accent, fill] = tones[tone];
      box(title + '外框', x, y, w, h, fill, accent, 11, 2);
      const titleY = detail ? y + h / 2 - 24 : y + h / 2 - 11;
      center(title, x + 6, titleY, w - 12, 22, P.ink, 'bold');
      if (detail) center(detail, x + 6, titleY + 31, w - 12, 17, P.muted);
    }
    function elbow(name, points, color = P.teal, width = 3, dash = false) {
      for (let i = 1; i < points.length; i++) {
        const draw = i === points.length - 1 ? arrow : line;
        draw(name, ...points[i - 1], ...points[i], color, width, dash);
      }
    }
    function badge(value, cx, cy, radius = 18, tone = 0) {
      const [stroke, fill] = tones[tone];
      disc(value + '标记', cx, cy, radius * 2, radius * 2, fill, stroke, 2);
      center(value, cx - radius, cy - 10, radius * 2, 21, P.ink, 'bold');
    }
    box('标题色条', 48, 49, 6, 64, tones[shade][0], 'none', 3, 0);
    label(title, 70, 48, 876, 38, P.ink, 'left', 'bold');
    label(subtitle, 71, 94, 875, 18, P.muted);
    line('标题分隔线', 50, 137, 950, 137);
    line('图注分隔线', 50, 606, 950, 606);
    label(foot, 51, 627, 897, 18, P.muted);
    return {objects, box, disc, line, arrow, path, label, center, card, elbow, badge};
  }

  const experiment = '实验与装置', mechanism = '流程与机制';
  function template(id, title, category, description, foot, tags, compose, shade = 0) {
    return {
      id, title, category, description, tags, width: 1000, height: 680,
      build() {
        const figure = drawing(title, description, foot, shade);
        compose(figure);
        return figure.objects;
      }
    };
  }
  const templates = [
    template('method-optical-path', '光学测量光路', experiment, '用元件位置、主光轴和参考光路说明光学测量装置。',
      '示意图。请以实际元件位置、光束方向与检测通道替换模板内容。', ['光路', '光学', '设备', '检测', 'optics'], d => {
        d.path('主光束', [[191,307],[758,309],[758,330],[191,333]], P.goldPale, 'none', 0);
        d.box('光源外壳', 68, 264, 120, 107, P.gray, P.ink);
        d.disc('发光单元', 126, 318, 47, 47, P.goldPale, P.gold, 2);
        d.line('发光单元横线', 108, 318, 144, 318, P.gold, 2);
        d.line('发光单元竖线', 126, 300, 126, 336, P.gold, 2);
        d.arrow('入射光', 192, 319, 281, 319, P.gold);
        d.disc('透镜', 316, 319, 53, 163, P.bluePale, P.blue, 3);
        d.line('透镜中心', 316, 242, 316, 396, P.blue, 1.5, true);
        d.arrow('准直光', 348, 319, 442, 319, P.gold);
        d.path('分光元件', [[485,278],[526,319],[485,360],[444,319]], P.violetPale, P.violet, 3);
        d.line('分光界面', 463, 340, 505, 299, P.violet, 2);
        d.arrow('样品光路', 530, 319, 585, 319, P.gold);
        d.arrow('参考光路', 485, 274, 485, 208, P.violet, 3, true);
        d.card('参考通道', '', 417, 165, 136, 41, 2);
        d.box('样品池', 597, 265, 77, 107, P.bluePale, P.blue, 7);
        d.box('池中液面', 605, 313, 61, 50, P.tealPale, P.teal, 4);
        d.line('池中光束', 598, 319, 674, 319, P.gold, 2);
        d.arrow('透射光', 678, 319, 762, 319, P.gold);
        d.box('探测器外壳', 775, 253, 155, 131, P.gray, P.ink, 12);
        d.box('探测器显示屏', 793, 275, 119, 67, P.paper, P.ink, 6);
        d.path('检测信号', [[804,314],[825,314],[838,300],[851,326],[865,306],[874,314],[899,314]], 'none', P.teal, 3);
        for (const [title, x, w] of [['光源',55,140],['透镜',249,135],['分光片',415,140],['样品池',560,150],['探测器',775,155]]) {
          d.center(title, x, 422, w, 25, P.ink, 'bold');
        }
        d.arrow('主光路图例', 308, 523, 375, 523, P.gold);
        d.label('测量光路', 388, 514, 158, 20);
        d.arrow('参考光路图例', 551, 523, 617, 523, P.violet, 3, true);
        d.label('参考光路', 629, 514, 158, 20);
      }, 3),

    template('method-microscopy', '显微成像示意', experiment, '连接照明、样品、物镜与成像端，并附可替换的视野示意。',
      '右侧为示意视野。替换时请使用原始实验图像和经校准的比例尺。', ['显微', '成像', '视野', 'image', 'microscopy'], d => {
        d.box('成像装置区', 55, 168, 500, 397, P.gray);
        d.box('视野区域', 615, 168, 333, 397);
        d.path('成像光锥', [[262,510],[344,510],[317,393],[347,285],[259,285],[289,393]], P.goldPale, 'none', 0);
        d.line('显微主轴', 303, 236, 303, 515, P.gold, 2, true);
        d.box('照明模块', 240, 506, 126, 29, P.goldPale, P.gold, 4);
        d.box('样品托盘', 209, 404, 188, 15, P.tealPale, P.teal, 4);
        d.disc('样本截面', 303, 396, 61, 14, P.tealPale, P.teal);
        d.box('物镜结构', 259, 276, 88, 66, P.bluePale, P.blue, 4);
        d.disc('物镜下端', 303, 342, 88, 17, P.bluePale, P.blue);
        d.box('成像探测器', 237, 205, 132, 52, P.violetPale, P.violet, 6);
        d.disc('传感单元', 303, 231, 25, 25, P.violet, P.violet);
        for (const [name, y, x, end] of [['照明',509,129,228],['样品',397,129,197],['物镜',301,129,246],['成像端',221,149,225]]) {
          d.label(name, 79, y, 134, 21);
          d.line(name + '引线', x, y + 10, end, y + 10, P.muted, 1.5);
        }
        d.arrow('成像方向', 384, 230, 622, 230, P.violet, 3, true);
        d.center('示意视野', 632, 194, 290, 23, P.ink, 'bold');
        d.box('视野占位', 648, 268, 267, 223, P.tealPale, P.teal, 2);
        for (const [x,y,w,h] of [[690,309,35,25],[759,325,50,31],[855,313,35,22],[709,378,52,38],[823,370,44,34],[877,414,38,22],[757,431,47,36]]) {
          d.disc('视野示意结构', x, y, w, h, P.paper, P.teal, 2.5);
          d.disc('示意结构中心', x+2, y, w*.26, h*.29, P.teal, P.teal, 1);
        }
        d.center('此区域放置代表性图像', 631, 518, 300, 18, P.muted);
      }, 1),

    template('method-cohort-selection', '样本筛选与分组', experiment, '以树状分支记录纳入、排除、分组与最终分析。',
      '使用研究记录填写各阶段来源、纳排理由与真实样本数。', ['纳入', '排除', '样本', '队列', '分组', 'selection'], d => {
        d.card('候选样本', '初始数量 n = __', 340, 168, 320, 70);
        d.arrow('进入资格评估', 502, 240, 502, 272);
        d.card('资格评估', '纳入标准与质量筛查', 340, 274, 320, 70, 1);
        d.elbow('排除分支', [[661,307],[695,307],[695,266],[735,266]], P.gold, 3, true);
        d.card('排除样本', '原因与数量 n = __', 736, 234, 202, 69, 3);
        d.line('分组主干', 502, 345, 502, 375, P.teal, 3);
        for (const [group, x, tone] of [['A',119,0],['B',578,2]]) {
          const [color] = tones[tone], mid = x + 151;
          d.elbow('分入 ' + group, [[502,375],[mid,375],[mid,404]], color);
          d.card(group + ' 组', '原定计划 n = __', x, 405, 303, 69, tone);
          d.arrow('完成分析', mid, 476, mid, 505, color);
          d.card(group + ' 组分析集', '最终数量 n = __', x, 508, 303, 69, tone);
        }
      }),

    template('method-experimental-design', '对照实验设计', experiment, '用两列匹配状态对照，突出处理条件与测量流程。',
      '样本数为占位。请根据实际设计补充随机化、盲法或配对信息。', ['对照', '处理组', '设计', '随机化', 'control'], d => {
        for (const [x, title, treatment, tone] of [[158,'对照组','基准条件',1],[548,'处理组','目标条件',0]]) {
          const [stroke, fill] = tones[tone];
          d.box(title + '栏外框', x, 177, 321, 381, P.paper, stroke, 13);
          d.box(title + '表头', x+1, 177, 319, 67, fill, 'none', 12, 0);
          d.center(title, x+3, 201, 315, 27, P.ink, 'bold');
          for (const offset of [98,161,224]) d.disc(title + '样本', x+offset, 286, 35, 35, fill, stroke, 2.5);
          d.center('样本数 n = __', x+19, 321, 280, 20, P.muted);
          d.arrow('进入处理条件', x+160, 349, x+160, 374, stroke, 2.5);
          d.card(treatment, '', x+38, 376, 245, 58, tone);
          d.arrow('进入统一测量', x+160, 436, x+160, 463, stroke, 2.5);
          d.card('相同测量流程', '', x+38, 466, 245, 58, tone);
        }
        for (const [title, y] of [['分组',202],['样本',277],['处理',397],['读出',489]]) d.label(title, 62, y, 84, 21, P.muted);
      }),

    template('method-timeline', '实验时间轴', experiment, '在同一相对时间轴上标注干预、观测与随访节点。',
      '时间与标记为占位。请替换相对时间、观测项目及干预区间。', ['时间轴', '随访', '计划', 'timeline'], d => {
        const ticks = [[123,'T₀','基线测量',1],[304,'T₁','开始处理',0],[496,'T₂','中期观测',1],[685,'T₃','结束处理',0],[870,'T₄','终点随访',2]];
        d.arrow('实验时间方向', 73, 356, 948, 356, P.ink, 3);
        for (const [i,[x,time,title,tone]] of ticks.entries()) {
          const top = i % 2 === 0, y = top ? 203 : 431;
          d.line('时间引线', x, top ? y+69 : y, x, 356, tones[tone][0], 2.5);
          d.badge(time, x, 356, 22, tone);
          d.card(title, '', x-70, y, 140, 69, tone);
        }
        d.box('持续处理标记', 304, 530, 381, 37, P.tealPale, P.teal, 5);
        d.center('处理时间段', 315, 539, 359, 20, P.ink, 'bold');
        d.arrow('后续观察指向', 690, 548, 920, 548, P.violet, 2, true);
        d.label('时间', 87, 393, 96, 19, P.muted);
      }),

    template('method-sampling-grid', '网格与区域采样', experiment, '对照采样框、目标区域编号与记录项目，展示采样位置。',
      '采样点与边界为占位。实际报告应说明选点规则、空间尺度和重复方式。', ['区域', '位置', '采样点', '样方', 'sampling'], d => {
        d.box('采样框', 73, 181, 517, 375, P.gray, P.ink, 4, 2.5);
        d.box('中心区域', 245, 306, 172, 125, P.tealPale, 'none', 0, 0);
        for (const x of [245,417]) d.line('垂直网格', x, 183, x, 554, P.rule, 2, true);
        for (const y of [306,431]) d.line('水平网格', 75, y, 588, y, P.rule, 2, true);
        d.path('参考边界', [[99,227],[179,220],[207,296],[305,291],[350,232],[473,245],[541,362],[484,493],[364,520],[256,475],[157,478],[107,393],[99,227]], 'none', P.blue, 2.5);
        for (const [x,y,value] of [[156,246,'A'],[501,248,'B'],[331,369,'C'],[156,493,'D'],[501,493,'E']]) d.badge(value, x, y, 20);
        d.box('登记说明区域', 624, 183, 320, 369);
        d.label('采样记录', 649, 211, 273, 28, P.ink, 'left', 'bold');
        d.card('A、B、D、E', '外围点位', 656, 265, 254, 84, 1);
        d.card('C', '中心点位', 656, 367, 254, 84);
        d.disc('图例采样点', 677, 498, 21, 21, P.paper, P.teal, 2);
        d.label('重复观测位置', 701, 489, 190, 20);
      }, 1),

    template('method-sample-preparation', '样本处理链', experiment, '用不同图元区分样本接收、分装、检测与记录。',
      '处理条件与参数由实际方法填写。模板中的容器与仪器仅作示意。', ['样本', '分装', '测定', '记录', 'preparation'], d => {
        for (const [i,title] of ['样本接收','按组分装','测量检测','结果记录'].entries()) {
          const x = 66 + i * 230, [stroke] = tones[i];
          d.box(title + '外框', x, 234, 178, 268, P.paper, stroke, 12);
          d.badge(String(i+1), x+89, 218, 17, i);
          d.center(title, x+3, 443, 172, 23, P.ink, 'bold');
          if (i < 3) d.arrow('流转至下一步', x+182, 348, x+225, 348);
        }
        d.box('接收容器', 121, 294, 69, 110, P.tealPale, P.teal, 10);
        d.box('容器盖', 114, 286, 83, 29, P.gray, P.teal, 4);
        d.box('样本标记', 132, 338, 46, 24, P.paper, P.teal, 3);
        for (const x of [321,359,397]) {
          d.path('分装容器', [[x,318],[x+24,318],[x+24,369],[x+12,392],[x,369]], P.bluePale, P.blue, 2.5);
          d.line('容器盖顶部', x-2, 317, x+26, 317, P.blue, 2.5);
        }
        d.box('检测模块', 557, 304, 118, 91, P.gray, P.violet, 9);
        d.box('读数屏', 574, 319, 84, 36, P.violetPale, P.violet, 3);
        d.path('读数轨迹', [[581,340],[595,340],[603,329],[617,347],[625,338],[651,338]], 'none', P.violet);
        d.disc('检测按钮', 645, 377, 14, 14, P.violet, P.violet);
        d.path('记录文件', [[805,298],[868,298],[883,315],[883,402],[805,402]], P.goldPale, P.gold, 2.5);
        d.path('纸张折线', [[866,299],[866,318],[882,318]], 'none', P.gold);
        for (const y of [341,359,377]) d.line('占位记录', 819, y, 870, y, P.gold, 2.5);
      }),

    template('method-flow-measurement', '流动测量装置', experiment, '通过供给、测试段、测量探头与回收端说明流动路径。',
      '装置无尺寸或控制参数。按真实装置替换管路和传感器编号。', ['装置', '管路', '流动', '传感器', 'fluidics'], d => {
        for (const [x,y,title,tone] of [[66,355,'供给端',1],[804,390,'回收端',0]]) {
          const [stroke, fill] = tones[tone];
          d.box(title + '容器', x, 270, 133, 201, P.gray, P.ink, 9);
          d.box(title + '液体示意', x+10, y, 113, 460-y, fill, 'none', 5, 0);
          d.line(title + '液面', x+12, y+1, x+122, y+1, stroke, 3);
          d.center(title, x, 491, 133, 23, P.ink, 'bold');
        }
        d.arrow('管路入口', 201, 389, 264, 389, P.blue, 4);
        d.disc('泵体', 302, 389, 70, 70, P.bluePale, P.blue, 3);
        d.path('泵体方向', [[289,373],[321,389],[289,405]], P.blue, P.blue);
        d.center('流动驱动', 233, 445, 138, 20);
        d.arrow('通向测试段', 343, 389, 395, 389, P.blue, 4);
        d.box('测试段外壳', 404, 349, 309, 80, P.tealPale, P.teal, 10, 3);
        d.arrow('测试段流向', 428, 389, 687, 389, P.teal, 4);
        d.arrow('通往回收端', 715, 389, 803, 389, P.teal, 4);
        d.center('测试段', 405, 448, 309, 21, P.ink, 'bold');
        d.card('同步记录', '', 484, 188, 146, 70, 2);
        d.elbow('探头 A 信号', [[473,349],[473,282],[524,282],[524,261]], P.violet, 2.5, true);
        d.elbow('探头 B 信号', [[633,349],[633,282],[591,282],[591,261]], P.violet, 2.5, true);
        d.label('探头 A', 402, 313, 123, 18);
        d.label('探头 B', 643, 313, 123, 18);
      }, 1),

    template('method-decision-workflow', '实验流程与判定', mechanism, '用菱形决策节点区分通过、复核与回到测量的条件。',
      '判定阈值和复核规则为占位。请替换为实际标准。', ['流程图', '判定', '分支', '测量', 'flowchart'], d => {
        d.card('获取样本', '', 80, 309, 174, 74, 1);
        d.arrow('开始测量', 256, 346, 305, 346, P.blue);
        d.card('执行测量', '', 308, 309, 169, 74);
        d.arrow('进入判定', 480, 346, 533, 346);
        d.path('判定菱形', [[630,265],[730,346],[630,427],[530,346]], P.goldPale, P.gold, 3);
        d.center('符合标准？', 550, 333, 160, 24, P.ink, 'bold');
        d.elbow('通过分支', [[685,302],[685,221],[756,221]]);
        d.label('是', 700, 199, 47, 19);
        d.card('进入分析', '', 758, 189, 172, 65);
        d.elbow('复核分支', [[685,391],[685,463],[756,463]], P.gold);
        d.label('否', 700, 440, 47, 19);
        d.card('复核与备注', '', 758, 431, 172, 65, 3);
        d.elbow('回到测量', [[842,497],[842,548],[392,548],[392,385]], P.blue, 2.5, true);
        d.center('必要时复测', 462, 518, 280, 19, P.muted);
      }, 3),

    template('method-feedback-loop', '反馈控制闭环', mechanism, '把目标、执行、测量和反馈放在沿顺时针阅读的闭环中。',
      '符号代表流程节点。箭头方向与闭环边界可按实际机制修改。', ['反馈', '闭环', '控制', '循环', 'feedback'], d => {
        d.card('设定目标', '', 384, 179, 232, 70, 1);
        d.card('执行动作', '', 708, 328, 204, 73);
        d.card('采集反馈', '', 384, 481, 232, 71, 2);
        d.card('比较并调整', '', 83, 328, 208, 73, 3);
        d.elbow('目标到执行', [[619,213],[811,213],[811,325]], P.blue, 3);
        d.elbow('执行至采集', [[811,404],[811,515],[620,515]], P.teal, 3);
        d.elbow('采集至比较', [[380,515],[186,515],[186,404]], P.violet, 3);
        d.elbow('调整至目标', [[186,325],[186,213],[380,213]], P.gold, 3);
        d.disc('中心循环轮廓', 500, 365, 145, 145, P.gray, P.rule, 2);
        d.center('反馈闭环', 425, 349, 150, 26, P.ink, 'bold');
        d.label('目标量', 643, 184, 96, 19, P.muted);
        d.label('过程读出', 650, 525, 128, 19, P.muted);
        d.label('偏差反馈', 211, 525, 129, 19, P.muted);
        d.label('调整量', 221, 183, 102, 19, P.muted);
      }, 2),

    template('method-data-pipeline', '数据处理管线', mechanism, '在记录、处理与交付三条泳道内描述输入、步骤和产物。',
      '各步骤与产物名称为占位。可补充软件版本、参数和质量控制规则。', ['数据处理', '泳道', '管线', '软件', 'pipeline'], d => {
        for (const [i,title] of ['数据记录','计算处理','输出交付'].entries()) {
          const y = 174 + i * 139;
          d.box(title + '泳道', 61, y, 874, 113, P.paper, P.rule, 8);
          d.box(title + '标题栏', 62, y+1, 170, 111, tones[i][1], 'none', 8, 0);
          d.center(title, 70, y+43, 154, 23, P.ink, 'bold');
        }
        d.card('原始文件', '采集记录', 266, 194, 186, 74, 1);
        d.card('元数据', '编号与条件', 481, 194, 185, 74, 1);
        d.card('版本快照', '保存输入', 696, 194, 186, 74, 1);
        d.card('标准化', '统一格式', 266, 333, 186, 74);
        d.card('质量核查', '记录剔除原因', 481, 333, 185, 74);
        d.card('分析计算', '记下参数', 696, 333, 186, 74);
        d.arrow('统一结果至核查', 454, 369, 478, 369);
        d.arrow('核查结果至分析', 668, 369, 693, 369);
        d.arrow('原始文件输入', 359, 270, 359, 330, P.blue);
        d.arrow('元数据输入', 573, 270, 573, 330, P.blue);
        d.arrow('分析结果输出', 789, 409, 789, 470, P.violet);
        d.card('运行日志', '可追溯记录', 330, 471, 241, 74, 2);
        d.card('图表与结果', '配套源文件', 668, 471, 214, 74, 2);
      }, 1),

    template('method-validation-streams', '发现与验证双路径', mechanism, '以并行通道区分发现数据与独立验证，再在结论区汇合。',
      '请填写数据来源与独立性依据，并记录一致和不一致的结果。', ['发现', '独立验证', '对照', '分析', 'validation'], d => {
        d.box('发现通道', 62, 196, 673, 150, P.bluePale, P.blue, 12);
        d.box('验证通道', 62, 406, 673, 150, P.tealPale, P.teal, 12);
        d.label('发现路径', 83, 219, 228, 22, P.ink, 'left', 'bold');
        d.label('独立验证路径', 83, 429, 228, 22, P.ink, 'left', 'bold');
        for (const [y, i, source, tasks, tone] of [
          [261, 0, '发现数据', ['估计效应','形成假设'], 1],
          [471, 1, '验证数据', ['按原标准检验','评估一致性'], 0]
        ]) {
          for (const [column, value] of [source, ...tasks].entries()) {
            const x = 82 + column * 218;
            d.card(value, '', x, y, 190, 65, tone);
            if (column !== 2) d.arrow('通道 ' + (i+1), x+193, y+32, x+214, y+32, tones[tone][0], 2.5);
          }
        }
        d.elbow('发现证据汇入', [[737,294],[830,294],[830,328]], P.blue);
        d.elbow('验证证据汇入', [[737,503],[830,503],[830,426]], P.teal);
        d.card('汇总证据', '比较推断边界', 764, 330, 174, 94, 2);
      }),

    template('method-causal-mechanism', '机理与假设路径', mechanism, '以主路径与调节分支呈现因素、过程和可观测读出。',
      '箭头用于表达拟检验假设。请为图中的因果或调节关系提供相应证据。', ['机理', '假设', '调节', '因果', 'mechanism'], d => {
        d.card('上游因素', '输入或条件变化', 66, 331, 230, 105, 1);
        d.card('中间机理', '可观察的过程', 383, 331, 232, 105);
        d.card('功能读出', '测量指标', 702, 331, 230, 105, 2);
        d.arrow('上游至机理', 297, 383, 381, 383, P.blue, 4);
        d.arrow('机理至读出', 617, 383, 700, 383, P.teal, 4);
        d.card('可能的调节因素', '', 369, 181, 258, 69, 3);
        d.arrow('调节作用', 498, 253, 498, 328, P.gold, 3, true);
        d.label('可能调节', 515, 280, 132, 19, P.muted);
        d.arrow('主路径图例', 265, 526, 331, 526, P.teal, 3);
        d.label('主路径', 345, 517, 116, 19);
        d.arrow('调节图例', 491, 526, 557, 526, P.gold, 3, true);
        d.label('待验证调节', 570, 517, 175, 19);
      }, 3),

    template('method-layered-section', '层状结构与界面机理', mechanism, '用剖面和引线描述覆盖层、功能层、基底及其界面。',
      '层厚、几何与粒子分布仅示意。请按材料结构和尺度重新标定。', ['截面', '材料', '表面', '分层', 'interface'], d => {
        const strata = [
          [315, P.tealPale, P.teal, '覆盖层'], [395, P.bluePale, P.blue, '功能层'], [475, P.violetPale, P.violet, '基底']
        ];
        for (const [y,fill,stroke,name] of [...strata].reverse()) {
          d.path(name + '剖面', [[79,y],[490,y],[562,y+50],[562,y+96],[153,y+96],[79,y+47]], fill, stroke, 3);
          d.line(name + '水平界面', 154, y+50, 558, y+50, stroke, 2.5);
          d.line(name + '侧边', 153, y+51, 153, y+94, stroke, 2.5);
        }
        for (const [i,x] of [232,311,389,465].entries()) {
          d.disc('表面位置示意', x, 333, 19, 13, P.teal, P.teal, 2);
          if (i % 2 === 0) d.arrow('入射或传递方向', x, 229, x, 308, P.gold, 3, true);
        }
        d.label('输入方向', 102, 207, 170, 22, P.muted);
        for (const [i,[y,,stroke,title]] of strata.entries()) {
          const labelY = 288 + i * 86;
          d.elbow(title + '标注引线', [[564,y+65],[621,y+65],[621,labelY+31],[658,labelY+31]], stroke, 2.5);
          d.card(title, '', 660, labelY, 231, 62, i);
        }
      }, 2),

    template('method-system-architecture', '系统组成与数据流', mechanism, '在同一结构图中区分数据来源、处理模块、记录与输出。',
      '组件与接口名称为占位。可以分别替换数据流、控制流与记录路径。', ['系统', '架构', '数据流', '模块', 'architecture'], d => {
        d.box('中央处理器边界', 309, 185, 381, 313, P.gray, P.blue, 12);
        d.center('中央处理模块', 324, 215, 351, 27, P.ink, 'bold');
        d.card('采集接口', '', 347, 273, 305, 62, 1);
        d.card('状态管理', '', 347, 380, 305, 62);
        d.arrow('模块内部数据', 499, 337, 499, 378);
        d.card('采集端 A', '', 64, 229, 173, 67, 1);
        d.card('采集端 B', '', 64, 380, 173, 67, 1);
        d.elbow('数据源 A', [[239,264],[267,264],[267,293],[343,293]], P.blue);
        d.elbow('数据源 B', [[239,412],[281,412],[281,314],[343,314]], P.blue);
        d.card('浏览与展示', '', 761, 239, 177, 67, 2);
        d.card('导出与归档', '', 761, 380, 177, 67, 2);
        d.elbow('展示路径', [[655,398],[718,398],[718,271],[759,271]], P.violet);
        d.arrow('归档路径', 656, 423, 758, 423, P.violet);
        d.arrow('记录路径', 498, 448, 498, 526, P.gold, 3, true);
        d.card('本地记录', '', 370, 528, 256, 52, 3);
      }, 1),

    template('method-factor-network', '因素与观测网络', mechanism, '组合中心观测量、多个因素节点及辅助关联。',
      '所有连线为假设示意。请依据实际模型或统计结果修改关系与方向。', ['网络图', '因素', '关系', '假设', 'network'], d => {
        const vertices = [
          [387,306,250,110,'目标观测量',0],
          [391,174,242,65,'因素 A',1],
          [77,242,224,65,'因素 B',1],
          [719,242,224,65,'因素 C',2],
          [77,461,224,65,'条件 D',3],
          [719,461,224,65,'条件 E',3]
        ];
        d.arrow('因素 A 关联', 512, 240, 512, 304, P.blue, 3);
        d.arrow('因素 B 关联', 304, 274, 383, 330, P.blue, 3);
        d.arrow('因素 C 关联', 715, 274, 642, 330, P.violet, 3);
        d.arrow('条件 D 关联', 304, 493, 383, 396, P.gold, 3, true);
        d.arrow('条件 E 关联', 716, 493, 642, 396, P.gold, 3, true);
        d.line('潜在协变量 B–D', 188, 308, 188, 459, P.muted, 2, true);
        d.line('潜在协变量 C–E', 831, 308, 831, 459, P.muted, 2, true);
        for (const [x,y,w,h,title,tone] of vertices) d.card(title, '', x, y, w, h, tone);
        d.arrow('直接关联图例', 303, 550, 366, 550, P.blue, 3);
        d.label('直接关联', 380, 540, 123, 20);
        d.line('辅助联系图例', 534, 550, 598, 550, P.gold, 3, true);
        d.label('辅助联系', 612, 540, 123, 20);
      }, 2)
  ];

  globalThis.FigureMethodTemplates = templates;
})();
