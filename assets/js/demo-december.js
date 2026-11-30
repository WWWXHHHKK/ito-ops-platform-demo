/* ─────────────────────────────────────────────
   ITO OPS · December demo month
   190 December records: 180 background + 10 demo samples.
   The November cockpit dashboard is computed before this
   file loads, so the main 701/241/460 report stays intact.
   ───────────────────────────────────────────── */

(function () {
  'use strict';

  const D = window.ITO_DATA;
  if (!D || !Array.isArray(D.tasks)) return;

  const today = String(D.meta && D.meta.today || '');
  if (!/^2026-12-\d{2}$/.test(today)) return;

  const pad = function (n) { return n < 10 ? '0' + n : String(n); };
  const parse = function (s) { return new Date(String(s || '').replace(/-/g, '/')); };
  const dayKey = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const dt = function (d, h, m) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(h) + ':' + pad(m || 0);
  };
  const now = parse(D.meta.demoNow) || new Date();
  const day = Number(today.slice(8, 10));
  const sampleBase = day === 9 ? 9101 : day === 10 ? 9201 : 9001;

  const monthStart = new Date(2026, 11, 1);
  const at = function (dayNo, hour, minute) {
    const d = new Date(2026, 11, dayNo);
    return dt(d, hour, minute);
  };
  const todayAt = function (hour, minute) {
    return at(day, hour, minute);
  };

  const commOwners = ['郭远山', '周文博', '罗子谦', '梁思远', '宋云开', '唐正阳', '许星河', '邓嘉树'];
  const groupOwners = {
    comm: commOwners,
    app: ['李承远', '陈启航', '林书言', '何俊驰', '高远航'],
    online: ['孙立恒', '吴承宇', '冯亦辰', '曹景明', '彭泽宇'],
    infra: ['刘景行', '郑云舟', '袁浩然', '潘立新', '蒋云帆']
  };
  const groupManagers = { comm: '赵宏毅', app: '王振邦', online: '李国维', infra: '刘建安' };
  const types = ['巡检', '变更', '维保', '操作', '开发', '工单', '综合'];
  const levels = ['一般', '一般', '重要', '重要', '紧急'];
  const tagPool = ['计划内', '需验收', '通信线路', '机房', '割接', '维护窗口', '跨组协同'];

  function pick(list, i) { return list[i % list.length]; }

  function makeBackground(i) {
    const group = i % 10 < 7 ? 'comm' : (i % 3 === 0 ? 'app' : i % 3 === 1 ? 'online' : 'infra');
    const owners = groupOwners[group];
    const owner = pick(owners, i);
    const completed = i < 117;
    const overdue = !completed && i >= 117 && i < 122;
    const createdDay = 1 + (i % 5);
    const createdHour = 8 + (i % 8);
    const createdAt = at(createdDay, createdHour, (i * 7) % 60);
    let dueDay;
    let dueHour;
    if (completed) {
      dueDay = 2 + (i % 6);
      dueHour = 9 + (i % 8);
    } else if (overdue) {
      dueDay = 6 + (i % 2);
      dueHour = 10 + (i % 6);
    } else {
      /* 12 月初演示：在办任务尽量排到中下旬，避免月初周负荷过满。 */
      dueDay = 15 + (i % 13);
      dueHour = 9 + (i % 8);
    }
    const due = at(dueDay, dueHour, (i * 11) % 60);
    const completedAt = completed
      ? (i < 5
        ? todayAt(9 + (i % 6), 10 + (i % 40))
        : at(2 + (i % 5), 10 + (i % 7), (i * 13) % 60))
      : '';
    const type = pick(types, i);
    const name = (group === 'comm' ? '通信' : group === 'app' ? '应用' : group === 'online' ? '在线' : '基础设施') +
      pick(['日常巡检', '变更保障', '维保执行', '线路核查', '告警处置', '配置核对', '专项检查'], i) +
      '（12月第 ' + (i + 1) + ' 批）';
    return {
      id: 'TS-202612-' + String(i + 1).padStart(4, '0'),
      name: name,
      group: group,
      owner: owner,
      initiator: groupManagers[group],
      level: pick(levels, i),
      type: type,
      due: due,
      tags: [pick(tagPool, i)],
      desc: name + '，按 12 月运维计划执行并留痕。',
      source: 'self',
      mode: 'single',
      subs: [],
      extra: {},
      draft: false,
      canceled: null,
      summaryRework: false,
      leaderApproval: null,
      status: completed ? '已完成' : '执行中',
      progress: completed ? 100 : 20 + (i % 70),
      hours: 2 + (i % 7) * 2,
      completedAt: completedAt,
      createdAt: createdAt,
      createdBy: groupManagers[group],
      updatedAt: completedAt || createdAt,
      updatedBy: groupManagers[group],
      audit: [{ time: createdAt, actor: groupManagers[group], action: '创建任务' }]
    };
  }

  function makeSub(taskId, o) {
    return {
      id: taskId + '-01',
      name: o.name,
      group: 'comm',
      owner: o.owner,
      initiator: '赵宏毅',
      level: o.level || '重要',
      type: o.type || '操作',
      status: o.status,
      due: o.due,
      hours: o.hours || 0,
      progress: o.progress == null ? 0 : o.progress,
      auth: o.auth || '无需授权',
      ticket: !!o.ticket,
      tags: o.tags || [],
      ...(o.submittedAt ? { submittedAt: o.submittedAt } : {}),
      ...(o.approval ? { approval: o.approval } : {}),
      ...(o.completedAt ? { completedAt: o.completedAt } : {}),
      ...(o.draft ? { draft: true } : {})
    };
  }

  function makeTask(taskId, o, sub) {
    return {
      id: taskId,
      name: o.name,
      group: 'comm',
      owner: '赵宏毅',
      initiator: '赵宏毅',
      level: o.level || '重要',
      type: o.type || '操作',
      due: o.due,
      tags: o.tags || [],
      desc: o.desc || '',
      source: o.source || 'self',
      mode: sub ? 'split' : 'single',
      subs: sub ? [sub] : [],
      extra: {},
      draft: !!o.draft,
      canceled: o.canceled || null,
      summaryRework: !!o.summaryRework,
      leaderApproval: o.leaderApproval || null,
      status: o.status || '执行中',
      progress: o.progress == null ? 0 : o.progress,
      hours: o.hours || 0,
      completedAt: o.completedAt || '',
      createdAt: o.createdAt,
      createdBy: '赵宏毅',
      updatedAt: o.updatedAt || o.createdAt,
      updatedBy: '赵宏毅',
      audit: [{ time: o.createdAt, actor: '赵宏毅', action: '创建任务' }]
    };
  }

  function buildSamples() {
    const ids = [];
    for (let i = 0; i < 10; i += 1) ids.push('TS-202612-' + (sampleBase + i));
    const [heroId, draftId, dispatchId, execId, approvalId, rejectId, suspendId, cancelId, doneId, summaryId] = ids;
    const todayCreated = todayAt(8, 20);
    const yesterdayCreated = at(day - 1, 16, 30);

    const heroSub = makeSub(heroId, {
      name: '核心链路割接实施', owner: '郭远山', status: '执行中', due: at(24, 18),
      hours: 16, progress: 30, auth: '高风险作业授权', ticket: true, level: '紧急', type: '变更'
    });
    const hero = makeTask(heroId, {
      name: '通信核心链路割接保障', owner: '郭远山', level: '紧急', type: '变更',
      due: at(24, 18), tags: ['核心链路', '割接'],
      desc: '完成核心通信链路割接、回退验证与现场保障，确保生产网络零中断。',
      status: '执行中', progress: 30, hours: 16, createdAt: todayAt(9, 0)
    }, heroSub);

    const draftSub = makeSub(draftId, {
      name: '管井巡检补录', owner: '赵明川', status: '草稿', due: at(15, 18),
      hours: 8, progress: 0, draft: true, level: '一般', type: '巡检'
    });
    const draft = makeTask(draftId, {
      name: '厂区通信管井巡检补录', owner: '赵明川', level: '一般', type: '巡检',
      due: at(15, 18), tags: ['通信线路'], desc: '补录 11 月厂区通信管井巡检记录。',
      status: '草稿', draft: true, hours: 8, createdAt: todayCreated
    }, draftSub);

    const dispatchSub = makeSub(dispatchId, {
      name: '无线覆盖优化实施', owner: '郭远山', status: '待分发', due: at(14, 18),
      hours: 8, progress: 0, level: '重要', type: '操作'
    });
    const dispatch = makeTask(dispatchId, {
      name: '二号厂房无线覆盖优化', owner: '郭远山', level: '重要', type: '操作',
      due: at(14, 18), tags: ['AP', '厂房通信系统'], desc: '优化二号厂房无线覆盖盲区，完成现场测试。',
      status: '待分发', hours: 8, createdAt: todayCreated
    }, dispatchSub);

    const execSub = makeSub(execId, {
      name: '应急预案修订', owner: '赵明川', status: '执行中', due: at(18, 18),
      hours: 8, progress: 55, level: '重要', type: '开发'
    });
    const exec = makeTask(execId, {
      name: '通信应急预案修订', owner: '赵明川', level: '重要', type: '开发',
      due: at(18, 18), tags: ['需复盘'], desc: '修订通信系统应急预案，补充割接回退与演练要求。',
      status: '执行中', progress: 55, hours: 8, createdAt: todayCreated
    }, execSub);

    const approvalSub = makeSub(approvalId, {
      name: '固件升级与验证', owner: '赵明川', status: '审批中', due: at(10, 18),
      hours: 12, progress: 100, auth: '工作负责人授权', ticket: true, level: '重要', type: '变更',
      submittedAt: todayAt(9, 10),
      approval: {
        level: 1, approver: '赵宏毅', status: '待审批',
        submittedAt: todayAt(9, 10), dueAt: at(11, 9), decidedAt: '', comment: ''
      }
    });
    const approval = makeTask(approvalId, {
      name: '核心交换机固件升级', owner: '赵明川', level: '重要', type: '变更',
      due: at(10, 18), tags: ['交换机', '维护窗口'], desc: '完成核心交换机固件升级与回归验证。',
      status: '审批中', progress: 100, hours: 12, createdAt: todayCreated
    }, approvalSub);

    const rejectSub = makeSub(rejectId, {
      name: '备品备件盘点', owner: '赵明川', status: '执行中', due: at(12, 18),
      hours: 6, progress: 90, level: '一般', type: '操作',
      submittedAt: at(day - 1, 10, 20),
      approval: {
        level: 1, approver: '赵宏毅', status: '驳回',
        submittedAt: at(day - 1, 10, 20), dueAt: at(day + 2, 10), decidedAt: at(day - 1, 16, 40),
        comment: '盘点数量与台账不一致，请补充差异说明后重新提交。'
      }
    });
    const reject = makeTask(rejectId, {
      name: '通信备品备件盘点', owner: '赵明川', level: '一般', type: '操作',
      due: at(12, 18), tags: ['需验收'], desc: '盘点通信备品备件，核对台账差异。',
      status: '执行中', progress: 90, hours: 6, createdAt: todayCreated
    }, rejectSub);

    const suspendSub = makeSub(suspendId, {
      name: '临时专线开通', owner: '赵明川', status: '已挂起', due: at(15, 18),
      hours: 4, progress: 40, level: '一般', type: '操作'
    });
    const suspend = makeTask(suspendId, {
      name: '临时专线开通', owner: '赵明川', level: '一般', type: '操作',
      due: at(15, 18), tags: ['临时作业'], desc: '按业务申请开通临时专线，等待端口资源确认。',
      status: '已挂起', progress: 40, hours: 4, createdAt: todayCreated
    }, suspendSub);

    const cancelSub = makeSub(cancelId, {
      name: '老旧配线架更换', owner: '赵明川', status: '已取消', due: at(16, 18),
      hours: 6, progress: 0, level: '一般', type: '维保'
    });
    const cancel = makeTask(cancelId, {
      name: '老旧配线架更换', owner: '赵明川', level: '一般', type: '维保',
      due: at(16, 18), tags: ['机房'], desc: '更换老旧配线架，因业务窗口调整取消。',
      status: '已取消', progress: 0, hours: 6, createdAt: todayCreated,
      canceled: { reason: '业务窗口调整，任务取消', by: '赵宏毅', at: at(day - 1, 15, 20) }
    }, cancelSub);

    const doneSub = makeSub(doneId, {
      name: '空调巡检与记录归档', owner: '赵明川', status: '已完成', due: at(day - 2, 18),
      hours: 6, progress: 100, level: '一般', type: '巡检', completedAt: at(day - 2, 17, 10)
    });
    const done = makeTask(doneId, {
      name: '通信机房空调巡检', owner: '赵明川', level: '一般', type: '巡检',
      due: at(day - 2, 18), tags: ['机房', '空调'], desc: '完成通信机房空调巡检并归档记录。',
      status: '已完成', progress: 100, hours: 6, completedAt: at(day - 2, 17, 10),
      createdAt: yesterdayCreated
    }, doneSub);

    const summarySub = makeSub(summaryId, {
      name: '割接记录汇总', owner: '赵明川', status: '已完成', due: at(day - 1, 18),
      hours: 4, progress: 100, level: '重要', type: '综合', completedAt: at(day - 1, 17, 30)
    });
    const summary = makeTask(summaryId, {
      name: '本月割接记录归档', owner: '赵明川', level: '重要', type: '综合',
      due: at(day - 1, 18), tags: ['需验收'], desc: '汇总本月割接记录，提交领导审批归档。',
      source: 'leader', status: '待汇总', progress: 100, hours: 4,
      completedAt: at(day - 1, 17, 30), createdAt: yesterdayCreated,
      leaderApproval: {
        status: '待汇总', approver: '张维远',
        submittedAt: at(day - 1, 17, 30), dueAt: at(day + 2, 17, 30),
        decidedAt: '', comment: ''
      }
    }, summarySub);

    return [hero, draft, dispatch, exec, approval, reject, suspend, cancel, done, summary];
  }

  const samples = buildSamples();
  const background = [];
  for (let i = 0; i < 180; i += 1) background.push(makeBackground(i));

  const existing = new Set(D.tasks.map(function (t) { return t.id; }));
  samples.concat(background).forEach(function (t) {
    if (!existing.has(t.id)) {
      D.tasks.push(t);
      existing.add(t.id);
    }
  });

  /* 12 月演示把赵明川的一条历史大工时任务转给同组，保证演示身份负荷低于 100%。 */
  const LOAD_RELIEF = { 'TS-202610-0423-02': '周文博' };
  D.tasks.forEach(function (t) {
    const subs = t.subs || [];
    subs.forEach(function (s) {
      if (LOAD_RELIEF[s.id] && s.owner === '赵明川') s.owner = LOAD_RELIEF[s.id];
    });
    if (LOAD_RELIEF[t.id] && t.owner === '赵明川') t.owner = LOAD_RELIEF[t.id];
  });

  function isCanceled(t) {
    if (t.canceled) return true;
    const subs = t.subs || [];
    return subs.length > 0 && subs.every(function (s) { return s.status === '已取消'; });
  }
  function isDraft(t) {
    if (t.draft) return true;
    const subs = t.subs || [];
    return subs.length > 0 && subs.every(function (s) { return s.status === '草稿' || s.draft; });
  }
  function isCompleted(t) {
    const la = t.leaderApproval;
    if (la && ['待汇总', '审批中', '已驳回', '已挂起'].indexOf(la.status) > -1) return false;
    const subs = t.subs || [];
    if (subs.length) return subs.every(function (s) { return s.status === '已完成'; });
    return t.status === '已完成';
  }
  function isActive(t) {
    return !isCanceled(t) && !isDraft(t) && !isCompleted(t);
  }
  /* 主任务 completedAt 可能为空：回退到最晚完成的子任务时间。 */
  function closedAt(t) {
    if (!isCompleted(t)) return '';
    if (t.completedAt) return t.completedAt;
    const subs = t.subs || [];
    if (!subs.length) return '';
    return subs.reduce(function (max, s) {
      const value = String(s.completedAt || '');
      return value > max ? value : max;
    }, '');
  }

  function computeStats(tasks, meta) {
    const list = (tasks || D.tasks || []).filter(function (t) {
      return /^TS-202612-/.test(String(t.id || ''));
    });
    const todayKey = String((meta && meta.today) || D.meta.today || '');
    const demoNow = parse((meta && meta.demoNow) || D.meta.demoNow) || now;
    const active = list.filter(isActive);
    const completed = list.filter(isCompleted);
    return {
      month: '2026-12',
      newTasks: list.length,
      active: active.length,
      closed: completed.length,
      overdue: active.filter(function (t) { return t.due && parse(t.due) < demoNow; }).length,
      todayCreated: list.filter(function (t) { return String(t.createdAt || '').slice(0, 10) === todayKey; }).length,
      todayClosed: list.filter(function (t) { return closedAt(t).slice(0, 10) === todayKey; }).length
    };
  }

  function footHtml(stats) {
    const extras = Math.max(0, Number(stats.newTasks || 0) - Number(stats.closed || 0) - Number(stats.active || 0));
    const extraNote = extras ? '（含取消/草稿 ' + extras + '）' : '';
    const title = '12 月至今新增 ' + stats.newTasks + '，闭环 ' + stats.closed + '，在办 ' + stats.active +
      '；今日新增 ' + stats.todayCreated + '，今日闭环 ' + stats.todayClosed +
      (extras ? '；另有取消/草稿 ' + extras + ' 项' : '');
    return '<span class="dec-live-kpis" title="' + title + '">' +
      '<em class="dec-live-chip">实时</em>' +
      '12 月至今 · 新增 <b>' + stats.newTasks + '</b>' + extraNote +
      ' · 闭环 <b>' + stats.closed + '</b>' +
      ' · 在办 <b>' + stats.active + '</b>' +
      ' · 今日新增 <b>' + stats.todayCreated + '</b>' +
      ' · 今日闭环 <b>' + stats.todayClosed + '</b>' +
    '</span>';
  }

  if (window.ITO && ITO.normalizeAuthAssignments) ITO.normalizeAuthAssignments(D.tasks);

  D.decemberStats = computeStats(D.tasks, D.meta);
  window.ITO_DECEMBER = {
    sampleBase: sampleBase,
    samples: samples.map(function (t) { return { id: t.id, name: t.name, subId: t.subs[0] ? t.subs[0].id : '' }; }),
    computeStats: computeStats,
    footHtml: footHtml
  };
})();
