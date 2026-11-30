/* ─────────────────────────────────────────────
   assignment · overhaul conflict hints
   ───────────────────────────────────────────── */

(function () {
  'use strict';

  const D = window.ITO_DATA;

  function S() { return window.ITO.state || {}; }
  function U() { return window.ITO.ui; }
  function today() { return (D.meta && D.meta.today) || ''; }
  function noAuth(auth) {
    return !auth || auth === '无需授权' || auth === '—' || auth === '-';
  }

  function dateOnly(value) {
    const text = String(value == null ? '' : value);
    const m = text.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
  }

  function utc(key) {
    const parts = String(key || '').slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || !parts[0]) return NaN;
    return Date.UTC(parts[0], parts[1] - 1, parts[2]);
  }

  function addDays(key, n) {
    const base = utc(key);
    if (!base) return '';
    const date = new Date(base + n * 86400000);
    return date.toISOString().slice(0, 10);
  }

  function addWorkdays(key, n) {
    const base = utc(key);
    if (!base) return '';
    const date = new Date(base);
    const step = n >= 0 ? 1 : -1;
    let left = Math.abs(Number(n) || 0);
    while (left > 0) {
      date.setUTCDate(date.getUTCDate() + step);
      const day = date.getUTCDay();
      if (day !== 0 && day !== 6) left -= 1;
    }
    return date.toISOString().slice(0, 10);
  }

  function workdaysFor(hours) {
    return Math.max(1, Math.ceil((Number(hours) || 8) / 8));
  }

  function diffDays(a, b) {
    const ua = utc(a);
    const ub = utc(b);
    if (!ua || !ub) return 0;
    return Math.round((ua - ub) / 86400000);
  }

  function mmdd(key) {
    return key ? key.slice(5).replace('-', '/') : '待定';
  }

  function ownersOf(value) {
    return String(value || '').split(/[、,，/]/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  function isHighRisk(item) {
    return item.prio === '高' || item.risk === '风险';
  }

  function itemPeriod(item) {
    const start = dateOnly(item.start);
    const due = dateOnly(item.due);
    const node = due || start;
    return {
      item: item,
      start: start || (due ? addDays(due, -7) : ''),
      end: due || start,
      due: due,
      node: node,
      unknown: !node,
      highRisk: isHighRisk(item),
      overdue: !!(due && due < today())
    };
  }

  function itemsOf(name) {
    return (D.overhaul && D.overhaul.items ? D.overhaul.items : [])
      .filter(function (item) {
        return item.status !== '已完成' && ownersOf(item.owner).indexOf(name) > -1;
      })
      .map(itemPeriod)
      .sort(function (a, b) {
        if (a.unknown !== b.unknown) return a.unknown ? 1 : -1;
        if (a.node !== b.node) return String(a.node).localeCompare(String(b.node));
        return (b.highRisk ? 1 : 0) - (a.highRisk ? 1 : 0);
      });
  }

  function summaryOf(name) {
    const items = itemsOf(name);
    const staff = (S().staff || []).find(function (p) { return p.name === name; });
    const core = !!(staff && (staff.tags || []).indexOf('核心岗') > -1);
    const highRisk = items.filter(function (x) { return x.highRisk; });
    const future = items.filter(function (x) { return x.node && x.node >= today(); });
    const future60High = highRisk.filter(function (x) {
      return x.node && x.node >= today() && x.node <= addDays(today(), 60);
    }).length;
    const future90Count = future.filter(function (x) {
      return x.node <= addDays(today(), 90);
    }).length;
    const overdueCount = items.filter(function (x) { return x.overdue; }).length;
    const nearest = future[0] || items[0] || null;
    const isKey = items.length > 0 && (core || future60High > 0 || future90Count >= 3);
    const parts = [];
    if (core) parts.push('核心岗');
    parts.push('大修 ' + items.length + ' 项');
    if (future60High) parts.push('未来60天高优/风险 ' + future60High + ' 项');
    if (overdueCount) parts.push('已超期 ' + overdueCount + ' 项');
    if (nearest && nearest.node) parts.push('最近节点 ' + mmdd(nearest.node));
    return {
      name: name,
      items: items,
      count: items.length,
      highRiskCount: highRisk.length,
      future60High: future60High,
      future90Count: future90Count,
      overdueCount: overdueCount,
      nearest: nearest,
      isKey: isKey,
      chip: isKey ? '大修关键 · ' + items.length + ' 项' : '大修 ' + items.length + ' 项',
      basis: parts.join(' · ')
    };
  }

  function analyze(options, skipAlternatives) {
    const opts = options || {};
    const summary = summaryOf(opts.name);
    const due = dateOnly(opts.due);
    const currentStart = today();
    const currentEnd = due && due > currentStart ? due : currentStart;
    const conflicts = [];
    const seen = {};
    let red = false;
    let yellow = false;

    summary.items.forEach(function (p) {
      if (p.unknown) return;
      let kind = '';
      if (p.due && p.due < currentStart) {
        kind = 'overdue';
        red = true;
      } else if (p.start && p.end && p.start <= currentEnd && p.end >= currentStart) {
        kind = p.highRisk ? 'overlap-high' : 'overlap-normal';
        if (p.highRisk) red = true;
        else yellow = true;
      } else if (p.highRisk && p.due && p.due >= currentEnd && diffDays(p.due, currentEnd) <= 7) {
        kind = 'near-high';
        red = true;
      }
      if (!kind) return;
      const key = p.item.seq + '|' + kind;
      if (seen[key]) return;
      seen[key] = true;
      conflicts.push({
        item: p.item,
        node: p.node,
        due: p.due,
        highRisk: p.highRisk,
        kind: kind
      });
    });

    const level = red ? 'red' : yellow ? 'yellow' : 'none';
    const workdays = workdaysFor(opts.hours);
    const buffer = 1;
    const dated = conflicts.filter(function (c) { return c.node; });
    const priority = dated.filter(function (c) { return c.highRisk; });
    const pickPool = priority.length ? priority : dated;
    const latest = pickPool.slice().sort(function (a, b) { return String(a.node).localeCompare(String(b.node)); }).pop();
    let suggestedDate = latest ? addWorkdays(latest.node, workdays + buffer) : '';
    let suggestedItem = latest ? latest.item : null;

    if (!suggestedDate && summary.count) {
      const ref = summary.nearest;
      if (ref && ref.node && ref.node >= today()) {
        suggestedDate = addWorkdays(ref.node, workdays + buffer);
        suggestedItem = ref.item;
      }
    }
    if (suggestedDate && suggestedDate < addDays(today(), 1)) suggestedDate = addDays(today(), 1);

    /* 窗口前候选：只在最早冲突窗口尚未开始时才有意义。 */
    let beforeDate = '';
    if (dated.length) {
      const earliest = dated.slice().sort(function (a, b) {
        return String(a.start || a.node).localeCompare(String(b.start || b.node));
      })[0];
      const start = earliest && earliest.start;
      if (start) {
        const candidate = addWorkdays(start, -(workdays + buffer));
        if (candidate >= addDays(today(), 1)) beforeDate = candidate;
      }
    }

    /* 原算法给出的日期之后，可能还有未来大修窗口；标出来并给“完全避开”日期。 */
    let futureOverlapItem = null;
    let strictDate = '';
    if (suggestedDate && summary.count) {
      const conflictSeqs = {};
      conflicts.forEach(function (c) { conflictSeqs[c.item.seq] = true; });
      const future = summary.items.filter(function (p) {
        if (!p.start || !p.end) return false;
        if (p.end < today()) return false;
        if (conflictSeqs[p.item.seq]) return false;
        return p.start <= suggestedDate && p.end >= today();
      }).sort(function (a, b) { return String(a.end).localeCompare(String(b.end)); });
      if (future.length) {
        futureOverlapItem = future[future.length - 1];
        strictDate = addWorkdays(futureOverlapItem.end, workdays + buffer);
        if (strictDate <= suggestedDate) strictDate = '';
      }
    }

    const load = window.ITO.assigneeInfo
      ? window.ITO.assigneeInfo(opts.name, opts.auth, opts.hours, opts.due)
      : null;

    const fit = {
      level: level,
      summary: summary,
      conflicts: conflicts,
      conflictCount: conflicts.length,
      currentStart: currentStart,
      currentEnd: currentEnd,
      load: load,
      authOk: load ? load.authOk : true,
      workdays: workdays,
      suggestedDate: suggestedDate,
      suggestedItem: suggestedItem,
      beforeDate: beforeDate,
      strictDate: strictDate,
      futureOverlapItem: futureOverlapItem,
      alternatives: { list: [], noAlt: false, allBusy: false }
    };

    if (!skipAlternatives) {
      fit.alternatives = alternativesOf(opts, fit);
    }
    return fit;
  }

  function alternativesOf(options, fit) {
    const st = S();
    const groupId = options.group;
    const group = (st.groups || []).find(function (g) { return g.id === groupId; }) || {};
    const manager = group.manager;
    const seen = {};
    const candidates = [];
    (st.staff || []).forEach(function (p) {
      if (p.group !== groupId || p.name === options.name) return;
      if (seen[p.name]) return;
      seen[p.name] = true;
      candidates.push(p);
    });
    if (manager && manager !== options.name && !seen[manager]) {
      const mp = (st.staff || []).find(function (p) { return p.name === manager; });
      if (mp) candidates.push(mp);
    }
    const auth = options.auth || '无需授权';
    const eligible = candidates.filter(function (p) {
      return noAuth(auth) || !window.ITO.hasAuth || window.ITO.hasAuth(p.name, auth);
    });
    const ranked = eligible.map(function (p) {
      const cand = analyze({
        name: p.name,
        group: groupId,
        auth: auth,
        hours: options.hours,
        due: options.due
      }, true);
      return { person: p, fit: cand, weekRate: cand.load ? cand.load.weekRate : 0 };
    }).sort(function (a, b) {
      if (a.fit.conflictCount !== b.fit.conflictCount) return a.fit.conflictCount - b.fit.conflictCount;
      if (a.weekRate !== b.weekRate) return a.weekRate - b.weekRate;
      return a.person.name.localeCompare(b.person.name, 'zh');
    });
    const list = ranked.slice(0, 2).map(function (entry) {
      const fit2 = entry.fit;
      const near = fit2.summary.nearest;
      const oh = fit2.summary.count
        ? '大修 ' + fit2.summary.count + ' 项' + (near && near.node ? '（' + mmdd(near.node) + (near.highRisk ? ' 高优' : ' 普通') + '）' : '')
        : '无大修任务';
      return {
        name: entry.person.name,
        relation: entry.person.name === manager ? '组主管' : '同组',
        auth: noAuth(auth) ? '无需授权' : '持' + auth,
        overhaul: oh,
        conflictCount: fit2.conflictCount
      };
    });
    return {
      list: list,
      noAlt: !eligible.length,
      allBusy: !!(eligible.length && list.length && list.every(function (x) { return x.conflictCount > 0; }))
    };
  }

  function conflictLine(fit) {
    if (!fit.conflicts.length) return '';
    const first = fit.conflicts[0];
    const range = fit.currentStart + '–' + fit.currentEnd;
    if (first.kind === 'overdue') {
      return '该人员有大修任务已超期，当前任务 ' + range + ' 可能进一步挤占大修处置时间。';
    }
    if (first.kind === 'near-high') {
      return '当前任务截止 ' + mmdd(fit.currentEnd) + '，距「' + first.item.name + '」高优节点 ' + mmdd(first.node) + ' 不足 7 天。';
    }
    return '当前任务 ' + range + ' 与「' + first.item.name + '」' + mmdd(first.node) + ' 节点重叠。';
  }

  function panelHtml(fit, options) {
    const opts = options || {};
    if (!fit || !fit.summary || !fit.summary.count) return '';
    const allowPick = opts.allowPick !== false;
    const red = fit.level === 'red';
    const info = fit.level === 'none';
    const list = fit.summary.items.slice(0, 3).map(function (p) {
      const tags = [];
      if (p.highRisk) tags.push('高优');
      if (p.item.risk === '风险') tags.push('风险');
      if (p.overdue) tags.push('已超期');
      return '<li><b>' + U().esc(mmdd(p.node)) + '</b><span>' + U().esc(p.item.name) + '</span>' +
        (tags.length ? '<em>' + U().esc(tags.join(' / ')) + '</em>' : '') + '</li>';
    }).join('');
    const alts = allowPick ? fit.alternatives.list.map(function (alt) {
      return '<button class="btn btn-soft btn-sm" type="button" data-assign-pick="' + U().esc(alt.name) + '">' +
        U().esc(alt.name) + ' · ' + U().esc(alt.relation) + ' · ' + U().esc(alt.auth) + ' · ' + U().esc(alt.overhaul) + '</button>';
    }).join('') : '';
    const altNote = allowPick
      ? (fit.alternatives.noAlt
        ? '<div class="assign-fit-note">本组无同资质替代人，建议调整截止时间或协调支援。</div>'
        : fit.alternatives.allBusy
          ? '<div class="assign-fit-note">本组同资质人员均承担大修任务，改派空间有限。</div>'
          : '')
      : '';
    const currentDue = fit.currentEnd ? String(fit.currentEnd).slice(0, 10) : '';
    const dueButtons = [];

    if (fit.suggestedDate && opts.allowDue !== false && (!currentDue || fit.suggestedDate > currentDue)) {
      dueButtons.push('<button class="btn btn-ghost btn-sm" type="button" data-assign-due="' + U().esc(fit.suggestedDate) + '">' +
        (info ? '参考截止 ' : '建议截止 ') + U().esc(mmdd(fit.suggestedDate)) +
        (fit.suggestedItem ? '（避开「' + U().esc(fit.suggestedItem.name) + '」）' : '') + '</button>');
    }
    if (fit.strictDate && opts.allowDue !== false && (!currentDue || fit.strictDate > currentDue)) {
      dueButtons.push('<button class="btn btn-soft btn-sm" type="button" data-assign-due="' + U().esc(fit.strictDate) + '">' +
        '完全避开 ' + U().esc(mmdd(fit.strictDate)) + '</button>');
    }
    if (fit.beforeDate && opts.allowDue !== false && (!currentDue || fit.beforeDate < currentDue)) {
      dueButtons.push('<button class="btn btn-ghost btn-sm" type="button" data-assign-due="' + U().esc(fit.beforeDate) + '">' +
        '窗口前 ' + U().esc(mmdd(fit.beforeDate)) + '</button>');
    }

    const future = fit.futureOverlapItem;
    const note = future && fit.strictDate
      ? '<div class="assign-fit-note">建议日期后仍有「' + U().esc(future.item.name) + '」窗口 ' +
        U().esc(mmdd(future.start)) + '–' + U().esc(mmdd(future.end)) + '；完全避开建议 ' +
        U().esc(mmdd(fit.strictDate)) + '。</div>'
      : '';
    const load = fit.load
      ? '<div class="assign-fit-load">参考负荷：本周 ' + fit.load.weekRate + '% → ' + fit.load.weekAfter + '% · 本月 ' +
        fit.load.monthRate + '% → ' + fit.load.monthAfter + '% · ' + (fit.authOk ? '授权匹配' : '缺少授权') + '</div>'
      : '';
    const desc = info
      ? '该人员参与 ' + fit.summary.count + ' 项大修，指派前请确认时间与负荷。'
      : conflictLine(fit);
    const cls = info ? 'is-info' : red ? 'is-danger' : 'is-warn';
    const badge = info ? '关注' : red ? '冲突' : '需关注';

    return '<div class="assign-fit ' + cls + '">' +
      '<div class="assign-fit-head"><span class="assign-fit-badge">' + badge + '</span>' +
        '<b>后续大修专项</b><span class="assign-fit-key">' + (fit.summary.isKey ? '大修关键人员' : '大修参与人') + '</span></div>' +
      '<div class="assign-fit-basis">' + U().esc(fit.summary.basis) + '</div>' +
      '<div class="assign-fit-desc">' + U().esc(desc) + '</div>' +
      (list ? '<ul class="assign-fit-list">' + list + '</ul>' : '') +
      load +
      ((alts || altNote) ? '<div class="assign-fit-actions">' + alts + altNote + '</div>' : '') +
      ((dueButtons.length) ? '<div class="assign-fit-actions">' + dueButtons.join('') + '</div>' : '') +
      note +
    '</div>';
  }

  function bindAssignPanel(root, getFit, handlers) {
    if (!root) return;
    const h = handlers || {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-assign-pick]'), function (btn) {
      btn.addEventListener('click', function () {
        if (h.onPick) h.onPick(btn.dataset.assignPick);
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-assign-due]'), function (btn) {
      btn.addEventListener('click', function () {
        if (h.onDue) h.onDue(btn.dataset.assignDue);
      });
    });
  }

  function confirmAssignment(fits, options) {
    const opts = options || {};
    const list = (Array.isArray(fits) ? fits : [fits]).filter(function (f) { return f && f.level === 'red'; });
    if (!list.length) {
      if (opts.onConfirm) opts.onConfirm();
      return;
    }
    const body = list.map(function (fit) {
      const items = fit.summary.items.slice(0, 4).map(function (p) {
        const tags = [];
        if (p.highRisk) tags.push('高优');
        if (p.item.risk === '风险') tags.push('风险');
        if (p.overdue) tags.push('已超期');
        return '<li><b>' + U().esc(mmdd(p.node)) + '</b> ' + U().esc(p.item.name) +
          (tags.length ? ' · ' + U().esc(tags.join(' / ')) : '') + '</li>';
      }).join('');
      const load = fit.load
        ? '<div class="assign-fit-load">参考负荷：本周 ' + fit.load.weekRate + '% → ' + fit.load.weekAfter + '% · 本月 ' +
          fit.load.monthRate + '% → ' + fit.load.monthAfter + '% · ' + (fit.authOk ? '授权匹配' : '缺少授权') + '</div>'
        : '';
      return '<div class="detail-section"><h4>' + U().esc(fit.summary.name) + ' · ' + U().esc(fit.summary.basis) + '</h4>' +
        '<p style="margin:0 0 8px">' + U().esc(conflictLine(fit)) + '</p>' +
        '<ul style="margin:0 0 8px;padding-left:18px">' + items + '</ul>' + load +
        '</div>';
    }).join('');
    U().modal({
      title: list.length > 1 ? list.length + ' 名执行人存在大修冲突' : '大修冲突确认',
      sub: opts.sub || '仍可继续派发，确认后进入后续流程',
      body: body,
      foot: '<button class="btn btn-ghost" data-close type="button">返回调整</button>' +
        '<button class="btn btn-primary" data-ok type="button">' + U().esc(opts.okText || '仍要派发') + '</button>',
      onMount: function (close, root) {
        root.querySelector('[data-close]').addEventListener('click', close);
        root.querySelector('[data-ok]').addEventListener('click', function () {
          close();
          if (opts.onConfirm) opts.onConfirm();
        });
      }
    });
  }

  /* 智能推荐：授权硬过滤 + 负荷/大修/标签/历史经验综合排序，返回最多 N 名安全人选。 */
  window.ITO.recommendAssignees = function (options) {
    const opts = options || {};
    const st = S();
    const groupId = opts.group || '';
    const blocked = {};
    (st.groups || []).forEach(function (g) {
      if (g.manager) blocked[g.manager] = true;
      if (g.leader) blocked[g.leader] = true;
    });
    if (D.roleInfo && D.roleInfo.leader) blocked[D.roleInfo.leader.name] = true;
    const tags = (opts.tags || []).filter(Boolean);
    const type = opts.type || '';
    const hours = Number(opts.hours) || 0;
    const due = opts.due || '';
    const auth = opts.auth || '无需授权';
    const limit = Math.max(1, Number(opts.limit) || 3);
    const exclude = {};
    (opts.exclude || []).forEach(function (name) { exclude[name] = true; });

    const candidates = [];
    const seen = {};
    const push = function (p) {
      if (!p || !p.name || blocked[p.name] || seen[p.name] || exclude[p.name]) return;
      seen[p.name] = true;
      candidates.push(p);
    };
    (st.staff || []).forEach(function (p) {
      if (p.group !== groupId) return;
      push(p);
    });

    const todayKey = dateOnly(D.meta.today);
    const history = {};
    const active = {};
    const overdue = {};
    (st.tasks || []).forEach(function (task) {
      if (!task || task.canceled || task.draft) return;
      (task.subs || []).forEach(function (sub) {
        if (!sub || !sub.owner) return;
        if (sub.status !== '已完成' && sub.status !== '已取消') {
          active[sub.owner] = (active[sub.owner] || 0) + 1;
          const dueKey = dateOnly(sub.due);
          if (dueKey && dueKey < todayKey) overdue[sub.owner] = (overdue[sub.owner] || 0) + 1;
          return;
        }
        if (sub.status !== '已完成') return;
        const subTags = (sub.tags || []).concat(task.tags || []);
        const hit = tags.some(function (tag) { return subTags.indexOf(tag) > -1; });
        const h = history[sub.owner] || (history[sub.owner] = { tag: 0, type: 0 });
        if (hit) h.tag += 1;
        if (type && sub.type === type) h.type += 1;
      });
    });

    const hasAuth = window.ITO.hasAuth || function () { return true; };
    const infoOf = window.ITO.assigneeInfo;
    const fitOf = window.ITO.assignmentFit;
    const results = [];

    candidates.forEach(function (p) {
      if (!hasAuth(p.name, auth)) return;
      const info = infoOf ? infoOf(p.name, auth, hours, due) : null;
      if (!info) return;
      const fit = fitOf ? fitOf({ name: p.name, group: groupId, auth: auth, hours: hours, due: due }) : null;
      const safe = info.weekAfter <= 100 && info.monthAfter <= 100 && (!fit || fit.level !== 'red');
      if (!safe) return;

      const personTags = p.tags || [];
      const directHits = tags.filter(function (tag) { return personTags.indexOf(tag) > -1; });
      const h = history[p.name] || { tag: 0, type: 0 };
      const reasons = [];
      if (directHits.length) reasons.push('标签匹配：' + directHits.join(' / '));
      else if (h.tag) reasons.push('近 90 天完成同类标签 ' + h.tag + ' 项');
      if (h.type) reasons.push('近 90 天完成同类任务 ' + h.type + ' 项');
      reasons.push('承接后本周 ' + info.weekAfter + '% · 本月 ' + info.monthAfter + '%');
      reasons.push(info.authOk ? '具备' + (auth === '无需授权' ? '作业条件' : auth) : '缺少' + auth);
      if (fit && fit.summary && fit.summary.count) reasons.push('大修 ' + fit.summary.count + ' 项' + (fit.level === 'yellow' ? '（需关注）' : ''));

      let score = 100;
      score += directHits.length * 6 + (directHits.length ? 0 : Math.min(12, h.tag * 2));
      score += Math.min(10, h.type * 1);
      score -= Math.max(0, info.weekAfter - 60) * 0.8;
      score -= Math.max(0, info.monthAfter - 80) * 0.3;
      score -= fit && fit.level === 'yellow' ? 8 : 0;
      score -= (overdue[p.name] || 0) * 6;
      score -= Math.min(15, (active[p.name] || 0) * 0.4);

      results.push({
        name: p.name,
        title: p.title || '',
        score: Math.round(score * 10) / 10,
        reasons: reasons,
        directHits: directHits,
        tagHistory: h.tag,
        typeHistory: h.type,
        load: info,
        overhaul: fit,
        active: active[p.name] || 0,
        overdue: overdue[p.name] || 0
      });
    });

    results.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.load.weekAfter - b.load.weekAfter;
    });
    return results.slice(0, limit);
  };

  window.ITO.overhaulSummaryOf = summaryOf;
  window.ITO.overhaulSummaryMap = function () {
    const map = {};
    (S().staff || []).forEach(function (p) { map[p.name] = summaryOf(p.name); });
    return map;
  };
  window.ITO.assignmentFit = function (options) { return analyze(options, false); };
  window.ITO.assignPanelHtml = panelHtml;
  window.ITO.bindAssignPanel = bindAssignPanel;
  window.ITO.confirmAssignment = confirmAssignment;
})();
