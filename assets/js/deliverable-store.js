/* ─────────────────────────────────────────────
   deliverables · IndexedDB persistence
   Front-end demo storage. Replace this layer with
   the real API/object storage when the backend is ready.
   ───────────────────────────────────────────── */

(function () {
  'use strict';

  const D = window.ITO_DATA;
  const DB_NAME = 'ito-deliverables-v3';
  const DB_VERSION = 1;
  const SEED_VERSION = '2026-11-12-v4';
  const SAMPLE_BASE = 'assets/samples/deliverables/';
  const DEMO_BASE = 'assets/samples/demo-deliverables/';
  const DEMO_BASELINE_KEY = 'ito.deliverables.baseline.v1.';

  const state = {
    db: null,
    memoryMode: false,
    memoryBlobs: new Map(),
    submissions: new Map(),
    summaries: new Map(),
    workflow: new Map(),
    leaderWorkflow: new Map(),
    files: new Map(),
    error: null,
    ready: null,
    resolveReady: null
  };

  const SEEDS = [
    {
      subId: 'T10026-01', taskId: 'T10026',
      note: '需求评审完成，方案与回退安排已确认。',
      submittedAt: '2026-11-02 16:40',
      files: ['需求评审方案.docx']
    },
    {
      subId: 'T10024-01', taskId: 'T10024',
      note: '告警规则梳理完成，重复告警已收敛。',
      submittedAt: '2026-11-01 17:05',
      files: ['告警规则梳理报告.pdf']
    },
    {
      subId: 'T10016-01', taskId: 'T10016',
      note: '10 月缺失监测数据补录完成，跨系统核对一致。',
      submittedAt: '2026-11-01 17:20',
      files: ['监测数据补录清单.xlsx']
    },
    {
      subId: 'T10017-01', taskId: 'T10017',
      note: '滤网清洗与冷媒检测完成，现场照片已归档。',
      submittedAt: '2026-11-02 10:15',
      files: ['空调滤网清洗照片.png']
    },
    {
      subId: 'T10029-01', taskId: 'T10029',
      note: '交换机日志巡检完成，发现 2 个端口错包增长。',
      submittedAt: '2026-11-01 16:50',
      files: ['交换机日志巡检记录.pdf']
    },
    {
      subId: 'T10022-01', taskId: 'T10022',
      note: '数据库容量评估完成，建议本月内扩容 2TB。',
      submittedAt: '2026-11-02 11:20',
      files: ['数据库容量评估.xlsx']
    },
    {
      taskId: 'T10029', summary: true,
      note: '核心交换机巡检汇总：设备整体正常，2 个端口错包已转整改。',
      submittedAt: '2026-11-02 19:40',
      files: ['核心交换机巡检汇总.pptx', '巡检照片.zip']
    },
    {
      subId: 'T10027-03', taskId: 'T10027',
      note: 'UPS 电池组放电测试完成，放电曲线与内阻数据已归档。',
      submittedAt: '2026-11-05 09:00',
      files: ['UPS电池组放电测试记录.xlsx']
    },
    {
      subId: 'T10023-01', taskId: 'T10023',
      note: '防火墙策略评审完成，高风险端口已按最小权限收敛。',
      submittedAt: '2026-11-09 10:00',
      files: ['防火墙策略评审意见.pdf']
    },
    {
      subId: 'T10022-02', taskId: 'T10022',
      note: '扩容实施完成，回退验证通过，连接池参数已更新。',
      submittedAt: '2026-11-06 10:00',
      files: ['扩容实施与回退验证.docx']
    },
    {
      subId: 'T10018-02', taskId: 'T10018',
      note: '缓存策略调整完成，命中率提升 12%，慢查询下降。',
      submittedAt: '2026-11-02 10:00',
      files: ['缓存策略调整报告.pdf']
    }
  ];

  function requestToPromise(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error('IndexedDB transaction aborted')); };
    });
  }

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('当前浏览器不支持 IndexedDB'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains('fileMeta')) db.createObjectStore('fileMeta', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('fileBlobs')) db.createObjectStore('fileBlobs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('submissions')) db.createObjectStore('submissions', { keyPath: 'subId' });
        if (!db.objectStoreNames.contains('summaries')) db.createObjectStore('summaries', { keyPath: 'taskId' });
        if (!db.objectStoreNames.contains('workflow')) db.createObjectStore('workflow', { keyPath: 'subId' });
        if (!db.objectStoreNames.contains('leaderWorkflow')) db.createObjectStore('leaderWorkflow', { keyPath: 'taskId' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () {
        reject(new Error('成果物数据库被其他后台标签页占用，请关闭其他后台标签页后刷新'));
      };
    });
  }

  function readAll(storeName) {
    const tx = state.db.transaction(storeName, 'readonly');
    return requestToPromise(tx.objectStore(storeName).getAll());
  }

  function put(storeName, value) {
    if (!state.db) {
      if (storeName === 'submissions') state.submissions.set(value.subId, value);
      else if (storeName === 'summaries') state.summaries.set(value.taskId, value);
      else if (storeName === 'workflow') state.workflow.set(value.subId, value);
      else if (storeName === 'leaderWorkflow') state.leaderWorkflow.set(value.taskId, value);
      return Promise.resolve();
    }
    const tx = state.db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    return txDone(tx);
  }

  function putFiles(fileMetas, blobs) {
    if (!state.db) {
      fileMetas.forEach(function (meta, i) { state.memoryBlobs.set(meta.id, blobs[i]); });
      return Promise.resolve();
    }
    const tx = state.db.transaction(['fileMeta', 'fileBlobs'], 'readwrite');
    fileMetas.forEach(function (meta, i) {
      tx.objectStore('fileMeta').put(meta);
      tx.objectStore('fileBlobs').put({ id: meta.id, blob: blobs[i] });
    });
    return txDone(tx);
  }

  function idFor(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function mimeOf(name, type) {
    if (type) return type;
    const ext = String(name).split('.').pop().toLowerCase();
    return {
      pdf: 'application/pdf',
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
      txt: 'text/plain', csv: 'text/csv', json: 'application/json', md: 'text/markdown',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      zip: 'application/zip', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav'
    }[ext] || 'application/octet-stream';
  }

  function embeddedSample(base, name) {
    const map = window.ITO_EMBEDDED_SAMPLES;
    if (!map) return null;
    const item = map[base + name] || map[name];
    if (!item || !item.data) return null;
    try {
      const binary = atob(item.data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: item.type || mimeOf(name) });
    } catch (e) {
      return null;
    }
  }

  function formatSize(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let n = bytes;
    let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
    return (i === 0 ? n : n.toFixed(n >= 10 ? 0 : 1)) + ' ' + units[i];
  }

  async function addFiles(files, uploadedBy, uploadedAt) {
    if (!state.db && !state.memoryMode) throw new Error('成果物存储未初始化，请刷新页面后重试');
    const metas = [];
    const blobs = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      if (!file || !file.size) throw new Error('不能上传空文件：' + (file ? file.name : '未知文件'));
      const id = idFor('DEL');
      metas.push({
        id: id,
        name: file.name,
        mime: mimeOf(file.name, file.type),
        size: file.size,
        uploadedBy: uploadedBy || '当前用户',
        uploadedAt: uploadedAt || new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-')
      });
      blobs.push(file instanceof Blob ? file : new Blob([file]));
    }
    await putFiles(metas, blobs);
    metas.forEach(function (m) { state.files.set(m.id, m); });
    return metas;
  }

  async function deleteFiles(ids) {
    const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    if (!list.length) return 0;
    if (!state.db) {
      list.forEach(function (id) {
        state.memoryBlobs.delete(id);
        state.files.delete(id);
      });
      return list.length;
    }
    const tx = state.db.transaction(['fileMeta', 'fileBlobs'], 'readwrite');
    list.forEach(function (id) {
      tx.objectStore('fileMeta').delete(id);
      tx.objectStore('fileBlobs').delete(id);
    });
    await txDone(tx);
    list.forEach(function (id) { state.files.delete(id); });
    return list.length;
  }

  function latestOf(record) {
    if (!record || !record.versions || !record.versions.length) return null;
    return record.versions[record.versions.length - 1];
  }

  async function saveSubmission(subId, taskId, payload) {
    const files = Array.isArray(payload.files) ? payload.files : [];
    const existingFiles = Array.isArray(payload.existingFiles) ? payload.existingFiles : [];
    if (!files.length && !existingFiles.length) throw new Error('请至少保留或上传 1 个成果物文件');
    const metas = existingFiles.concat(files.length ? await addFiles(files, payload.submittedBy, payload.submittedAt) : []);
    const existing = state.submissions.get(subId);
    const record = existing || { subId: subId, taskId: taskId, versions: [] };
    const version = {
      version: record.versions.length + 1,
      note: payload.note || '',
      submittedBy: payload.submittedBy || '当前用户',
      submittedAt: payload.submittedAt || new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-'),
      files: metas
    };
    record.versions.push(version);
    await put('submissions', record);
    state.submissions.set(subId, record);
    return version;
  }

  async function saveSummary(taskId, payload) {
    const files = Array.isArray(payload.files) ? payload.files : [];
    if (!files.length) throw new Error('请至少上传 1 个汇总附件');
    const metas = await addFiles(files, payload.submittedBy, payload.submittedAt);
    const existing = state.summaries.get(taskId);
    const record = existing || { taskId: taskId, versions: [] };
    const version = {
      version: record.versions.length + 1,
      note: payload.note || '',
      submittedBy: payload.submittedBy || '当前用户',
      submittedAt: payload.submittedAt || new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-'),
      files: metas
    };
    record.versions.push(version);
    await put('summaries', record);
    state.summaries.set(taskId, record);
    return version;
  }

  async function saveWorkflow(subId, taskId, patch) {
    const record = { subId: subId, taskId: taskId, patch: patch || {}, updatedAt: Date.now() };
    await put('workflow', record);
    state.workflow.set(subId, record);
    return record;
  }

  async function saveLeaderWorkflow(taskId, patch) {
    const record = { taskId: taskId, patch: patch || {}, updatedAt: Date.now() };
    await put('leaderWorkflow', record);
    state.leaderWorkflow.set(taskId, record);
    return record;
  }

  function applyWorkflow() {
    const data = (window.ITO && ITO.state && ITO.state.tasks) || (window.ITO_DATA && ITO_DATA.tasks) || [];
    data.forEach(function (task) {
      const leader = state.leaderWorkflow.get(task.id);
      if (leader && leader.patch) Object.assign(task, leader.patch);
      (task.subs || []).forEach(function (sub) {
        const rec = state.workflow.get(sub.id);
        if (rec && rec.patch) Object.assign(sub, rec.patch);
      });
    });
    return data.length;
  }

  async function getFile(fileId) {
    const meta = state.files.get(fileId);
    if (!meta) return null;
    if (!state.db) {
      const blob = state.memoryBlobs.get(fileId);
      return blob ? { meta: meta, blob: blob } : null;
    }
    const tx = state.db.transaction('fileBlobs', 'readonly');
    const rec = await requestToPromise(tx.objectStore('fileBlobs').get(fileId));
    if (!rec || !rec.blob) return null;
    return { meta: meta, blob: rec.blob };
  }

  async function download(fileId) {
    const rec = await getFile(fileId);
    if (!rec) throw new Error('成果物文件不存在');
    const url = URL.createObjectURL(rec.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = rec.meta.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  async function seedSamples() {
    let failures = 0;
    const idMap = window.ITO_TASK_ID_MAP || {};
    for (let i = 0; i < SEEDS.length; i += 1) {
      const item = SEEDS[i];
      const taskId = idMap[item.taskId] || item.taskId;
      const subId = item.subId ? (idMap[item.subId] || item.subId) : '';
      if (item.summary) {
        if (state.summaries.has(taskId)) continue;
      } else if (state.submissions.has(subId)) {
        continue;
      }
      try {
        const blobs = [];
        for (let j = 0; j < item.files.length; j += 1) {
          const name = item.files[j];
          let blob = embeddedSample(SAMPLE_BASE, name);
          if (!blob && location.protocol !== 'file:') {
            try {
              const res = await fetch(SAMPLE_BASE + encodeURIComponent(name));
              if (res.ok) blob = await res.blob();
            } catch (e) {
              blob = null;
            }
          }
          if (!blob) {
            blob = new Blob(['IT 演示样例文件 · ' + name + '\n\n当前为离线演示模式，文件内容为占位示例。'], { type: mimeOf(name) });
          }
          blobs.push(new File([blob], name, { type: mimeOf(name, blob.type) }));
        }
        const payload = {
          note: item.note,
          submittedBy: item.submittedBy || '演示数据',
          submittedAt: item.submittedAt,
          files: blobs
        };
        if (item.summary) await saveSummary(taskId, payload);
        else await saveSubmission(subId, taskId, payload);
      } catch (err) {
        failures += 1;
        if (window.console && console.warn) console.warn('[deliverables] seed skipped:', err.message);
      }
    }
    if (failures === 0) await put('meta', { key: 'seedVersion', value: SEED_VERSION });
  }

  /* ── December demo deliverables ───────────── */
  function demoDay(offset, hour, minute) {
    const base = new Date(String((D && D.meta && D.meta.today) || '').replace(/-/g, '/'));
    if (isNaN(base.getTime())) base.setTime(Date.now());
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    const pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(hour) + ':' + pad(minute || 0);
  }

  function demoDefs() {
    const samples = (window.ITO_DECEMBER && window.ITO_DECEMBER.samples) || [];
    if (samples.length < 10) return [];
    const by = function (i) { return samples[i]; };
    return [
      {
        subId: by(3).subId, taskId: by(3).id,
        note: '初稿完成，已补充割接回退与演练要求，待补充演练记录。',
        submittedBy: '赵明川', submittedAt: demoDay(-1, 15, 10),
        files: ['应急预案修订稿.docx']
      },
      {
        subId: by(4).subId, taskId: by(4).id,
        note: '固件升级测试通过，链路切换 2.1s，待主管审批。',
        submittedBy: '赵明川', submittedAt: demoDay(0, 9, 10),
        files: ['固件升级测试报告.docx', '升级变更记录.xlsx']
      },
      {
        subId: by(5).subId, taskId: by(5).id,
        note: '盘点完成，2 项物料存在差异，已附差异说明。',
        submittedBy: '赵明川', submittedAt: demoDay(-1, 10, 20),
        files: ['备品备件盘点表.xlsx']
      },
      {
        subId: by(8).subId, taskId: by(8).id,
        note: '巡检完成，配线间滤网已安排清洗，其余区域正常。',
        submittedBy: '赵明川', submittedAt: demoDay(-2, 17, 10),
        files: ['机房空调巡检记录.xlsx', '巡检现场照片.png']
      },
      {
        taskId: by(9).id, summary: true,
        note: '本月割接记录已汇总，提交领导审批归档。',
        submittedBy: '赵明川', submittedAt: demoDay(-1, 17, 30),
        files: ['12月割接记录汇总.pdf']
      }
    ];
  }

  async function fetchSample(name) {
    const embedded = embeddedSample(DEMO_BASE, name);
    if (embedded) return embedded;
    if (location.protocol !== 'file:') {
      try {
        const res = await fetch(DEMO_BASE + encodeURIComponent(name));
        if (res.ok) return await res.blob();
      } catch (e) { /* 占位兜底 */ }
    }
    return new Blob(['IT 演示样例文件 · ' + name + '\n\n当前为离线演示模式，文件内容为占位示例。'], { type: mimeOf(name) });
  }

  async function seedDemoSamples() {
    const defs = demoDefs();
    if (!defs.length) return;
    for (let i = 0; i < defs.length; i += 1) {
      const item = defs[i];
      if (item.summary) {
        if (state.summaries.has(item.taskId)) continue;
      } else if (state.submissions.has(item.subId)) {
        continue;
      }
      try {
        const blobs = [];
        for (let j = 0; j < item.files.length; j += 1) {
          const name = item.files[j];
          const blob = await fetchSample(name);
          blobs.push(new File([blob], name, { type: mimeOf(name, blob.type) }));
        }
        const payload = {
          note: item.note,
          submittedBy: item.submittedBy,
          submittedAt: item.submittedAt,
          files: blobs
        };
        if (item.summary) await saveSummary(item.taskId, payload);
        else await saveSubmission(item.subId, item.taskId, payload);
      } catch (err) {
        if (window.console && console.warn) console.warn('[deliverables] demo seed skipped:', err.message);
      }
    }
  }

  function demoBaselineKey() {
    const d = (window.ITO_DATA && window.ITO_DATA.meta && window.ITO_DATA.meta.today) || '';
    return DEMO_BASELINE_KEY + d;
  }

  function demoRecords() {
    const samples = (window.ITO_DECEMBER && window.ITO_DECEMBER.samples) || [];
    const subs = {};
    const summaries = {};
    samples.forEach(function (s) {
      if (!s) return;
      if (s.subId && state.submissions.has(s.subId)) subs[s.subId] = state.submissions.get(s.subId);
      if (s.id && state.summaries.has(s.id)) summaries[s.id] = state.summaries.get(s.id);
    });
    return { subs: subs, summaries: summaries };
  }

  /* All 10 sample records, including the hero live upload (not pre-seeded). */
  function allSampleDefs() {
    const samples = (window.ITO_DECEMBER && window.ITO_DECEMBER.samples) || [];
    return samples.map(function (s, i) {
      return { subId: s.subId, taskId: s.id, summary: i === samples.length - 1 };
    });
  }

  async function deleteKey(store, key) {
    if (!state.db) return;
    const tx = state.db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    await txDone(tx);
  }

  async function removeDemoRecord(item, withFiles) {
    if (item.summary) {
      const rec = state.summaries.get(item.taskId);
      if (!rec) return;
      if (withFiles) {
        const ids = [];
        (rec.versions || []).forEach(function (v) { (v.files || []).forEach(function (f) { if (f && f.id) ids.push(f.id); }); });
        if (ids.length) await deleteFiles(ids);
      }
      await deleteKey('summaries', item.taskId);
      state.summaries.delete(item.taskId);
    } else {
      const rec = state.submissions.get(item.subId);
      if (!rec) return;
      if (withFiles) {
        const ids = [];
        (rec.versions || []).forEach(function (v) { (v.files || []).forEach(function (f) { if (f && f.id) ids.push(f.id); }); });
        if (ids.length) await deleteFiles(ids);
      }
      await deleteKey('submissions', item.subId);
      state.submissions.delete(item.subId);
    }
  }

  async function setDemoBaseline() {
    const data = demoRecords();
    const payload = {
      date: (window.ITO_DATA && window.ITO_DATA.meta && window.ITO_DATA.meta.today) || '',
      savedAt: new Date().toISOString(),
      submissions: data.subs,
      summaries: data.summaries
    };
    try {
      if (window.localStorage) window.localStorage.setItem(demoBaselineKey(), JSON.stringify(payload));
    } catch (e) { throw new Error('基线保存失败：本地存储不可用'); }
    return payload;
  }

  async function restoreDemoBaseline() {
    let raw = null;
    try { raw = window.localStorage ? window.localStorage.getItem(demoBaselineKey()) : null; } catch (e) { raw = null; }
    if (!raw) throw new Error('该日期还没有设置成果物基线');
    let payload;
    try { payload = JSON.parse(raw); } catch (e) { throw new Error('成果物基线数据损坏'); }
    const defs = allSampleDefs();
    for (let i = 0; i < defs.length; i += 1) {
      await removeDemoRecord(defs[i], false);
    }
    const subs = payload.submissions || {};
    const summaries = payload.summaries || {};
    for (const key of Object.keys(subs)) {
      await put('submissions', subs[key]);
      state.submissions.set(key, subs[key]);
    }
    for (const key of Object.keys(summaries)) {
      await put('summaries', summaries[key]);
      state.summaries.set(key, summaries[key]);
    }
    return payload;
  }

  async function resetDemoSamples() {
    const defs = allSampleDefs();
    for (let i = 0; i < defs.length; i += 1) {
      const item = defs[i];
      await removeDemoRecord(item, true);
      if (item.summary) {
        await deleteKey('leaderWorkflow', item.taskId);
        state.leaderWorkflow.delete(item.taskId);
      } else {
        await deleteKey('workflow', item.subId);
        state.workflow.delete(item.subId);
      }
    }
    await seedDemoSamples();
    return true;
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fileExt(name) {
    return String(name || '').split('.').pop().toLowerCase();
  }

  function fileListHtml(files, opts) {
    const list = Array.isArray(files) ? files : [];
    if (!list.length) return '<div class="deliverable-empty">暂无成果物</div>';
    return '<div class="deliverable-file-list">' + list.map(function (f) {
      const ext = fileExt(f.name).toUpperCase().slice(0, 4) || 'FILE';
      return '<div class="deliverable-file">' +
        '<span class="deliverable-file-icon">' + esc(ext) + '</span>' +
        '<span class="deliverable-file-main"><b>' + esc(f.name) + '</b><small>' + formatSize(f.size) +
          (f.uploadedBy ? ' · ' + esc(f.uploadedBy) : '') +
          (f.uploadedAt ? ' · ' + esc(f.uploadedAt) : '') + '</small></span>' +
        '<span class="deliverable-file-actions">' +
          '<button class="btn btn-ghost btn-sm" type="button" data-deliv-preview="' + esc(f.id) + '">预览</button>' +
          '<button class="btn btn-ghost btn-sm" type="button" data-deliv-download="' + esc(f.id) + '">下载</button>' +
        '</span></div>';
    }).join('') + '</div>';
  }

  function mountUploader(container, opts) {
    const options = opts || {};
    let files = [];
    let existing = Array.isArray(options.existing) ? options.existing.slice() : [];
    if (!container) return { getFiles: function () { return files; }, getKept: function () { return existing; } };

    container.classList.add('deliverable-uploader');
    container.innerHTML =
      '<input type="file" multiple hidden>' +
      '<div class="deliverable-drop" tabindex="0" role="button" aria-label="选择成果物文件">' +
        '<b>点击选择或拖拽上传成果物</b>' +
        '<span>支持 PDF、图片、Office、压缩包、音视频；可多选</span>' +
      '</div>' +
      '<div class="deliverable-picked"></div>';

    const input = container.querySelector('input[type=file]');
    const drop = container.querySelector('.deliverable-drop');
    const picked = container.querySelector('.deliverable-picked');

    function rowHtml(file, kind, index) {
      const ext = fileExt(file.name).toUpperCase().slice(0, 4) || 'FILE';
      const action = kind === 'existing'
        ? '<button class="btn btn-ghost btn-sm" type="button" data-deliv-remove-existing="' + index + '">移除</button>'
        : '<button class="btn btn-ghost btn-sm" type="button" data-deliv-remove="' + index + '">移除</button>';
      return '<div class="deliverable-file">' +
        '<span class="deliverable-file-icon">' + esc(ext) + '</span>' +
        '<span class="deliverable-file-main"><b>' + esc(file.name) + '</b><small>' + formatSize(file.size) +
          (kind === 'existing' && file.uploadedAt ? ' · ' + esc(file.uploadedAt) : '') + '</small></span>' +
        '<span class="deliverable-file-actions">' + action + '</span>' +
      '</div>';
    }

    function render() {
      if (!existing.length && !files.length) {
        picked.innerHTML = '<div class="deliverable-empty">尚未选择文件</div>';
        return;
      }
      let html = '';
      if (existing.length) {
        html += '<div class="deliverable-existing-label">已有成果物 · 保存后保留</div>' +
          '<div class="deliverable-file-list">' + existing.map(function (f, i) { return rowHtml(f, 'existing', i); }).join('') + '</div>';
      }
      if (files.length) {
        html += (existing.length ? '<div class="deliverable-existing-label">新增文件</div>' : '') +
          '<div class="deliverable-file-list">' + files.map(function (f, i) { return rowHtml(f, 'new', i); }).join('') + '</div>';
      }
      picked.innerHTML = html;
    }

    function add(list) {
      Array.prototype.forEach.call(list || [], function (file) {
        if (!file || !file.size) return;
        files.push(file);
      });
      render();
      if (typeof options.onChange === 'function') options.onChange(files);
    }

    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') input.click(); });
    input.addEventListener('change', function () { add(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach(function (name) {
      drop.addEventListener(name, function (e) { e.preventDefault(); drop.classList.add('is-drag'); });
    });
    ['dragleave', 'drop'].forEach(function (name) {
      drop.addEventListener(name, function (e) { e.preventDefault(); drop.classList.remove('is-drag'); });
    });
    drop.addEventListener('drop', function (e) { add(e.dataTransfer.files); });
    container.addEventListener('click', function (e) {
      const oldBtn = e.target.closest('[data-deliv-remove-existing]');
      if (oldBtn) {
        existing.splice(Number(oldBtn.dataset.delivRemoveExisting), 1);
        render();
        if (typeof options.onChange === 'function') options.onChange(files);
        return;
      }
      const btn = e.target.closest('[data-deliv-remove]');
      if (!btn) return;
      files.splice(Number(btn.dataset.delivRemove), 1);
      render();
      if (typeof options.onChange === 'function') options.onChange(files);
    });
    render();
    return {
      getFiles: function () { return files.slice(); },
      getKept: function () { return existing.slice(); },
      isEmpty: function () { return files.length === 0 && existing.length === 0; }
    };
  }

  async function resetAll() {
    if (!state.db) {
      state.submissions.clear();
      state.summaries.clear();
      state.files.clear();
      state.workflow.clear();
      state.leaderWorkflow.clear();
      state.memoryBlobs.clear();
      return true;
    }
    const stores = ['submissions', 'summaries', 'fileMeta', 'fileBlobs', 'workflow', 'leaderWorkflow', 'meta'];
    await new Promise(function (resolve, reject) {
      const tx = state.db.transaction(stores, 'readwrite');
      stores.forEach(function (name) { tx.objectStore(name).clear(); });
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('清理成果物失败')); };
      tx.onabort = function () { reject(tx.error || new Error('清理成果物中止')); };
    });
    state.submissions.clear();
    state.summaries.clear();
    state.files.clear();
    state.workflow.clear();
    state.leaderWorkflow.clear();
    return true;
  }

  async function init() {
    try {
      state.db = await openDB();
      const results = await Promise.all([
        readAll('submissions'), readAll('summaries'), readAll('fileMeta'), readAll('meta'),
        readAll('workflow'), readAll('leaderWorkflow')
      ]);
      results[0].forEach(function (r) { state.submissions.set(r.subId, r); });
      results[1].forEach(function (r) { state.summaries.set(r.taskId, r); });
      results[2].forEach(function (r) { state.files.set(r.id, r); });
      results[4].forEach(function (r) { state.workflow.set(r.subId, r); });
      results[5].forEach(function (r) { state.leaderWorkflow.set(r.taskId, r); });
      const seeded = results[3].some(function (m) { return m.key === 'seedVersion' && m.value === SEED_VERSION; });
      if (!seeded) await seedSamples();
      await seedDemoSamples();
    } catch (err) {
      state.memoryMode = true;
      state.db = null;
      state.error = location.protocol === 'file:' ? null : err;
      if (window.console && console.warn) console.warn('[deliverables] 使用内存演示模式:', err.message);
      try {
        await seedSamples();
        await seedDemoSamples();
      } catch (seedErr) {
        if (window.console && console.warn) console.warn('[deliverables] 内存样例种子失败:', seedErr.message);
      }
    }
    if (state.resolveReady) state.resolveReady();
  }

  state.ready = new Promise(function (resolve) { state.resolveReady = resolve; });
  init();

  window.DeliverableStore = {
    ready: state.ready,
    get error() { return state.error; },
    getSubmission: function (subId) { return state.submissions.get(subId) || null; },
    getLatestSubmission: function (subId) { return latestOf(state.submissions.get(subId)); },
    getSummary: function (taskId) { return state.summaries.get(taskId) || null; },
    getLatestSummary: function (taskId) { return latestOf(state.summaries.get(taskId)); },
    getFile: getFile,
    download: download,
    saveFiles: addFiles,
    deleteFiles: deleteFiles,
    saveSubmission: saveSubmission,
    saveSummary: saveSummary,
    saveWorkflow: saveWorkflow,
    saveLeaderWorkflow: saveLeaderWorkflow,
    applyWorkflow: applyWorkflow,
    resetAll: resetAll,
    seedSamples: seedSamples,
    seedDemoSamples: seedDemoSamples,
    setDemoBaseline: setDemoBaseline,
    restoreDemoBaseline: restoreDemoBaseline,
    resetDemoSamples: resetDemoSamples,
    demoRecords: demoRecords,
    fileListHtml: fileListHtml,
    mountUploader: mountUploader,
    formatSize: formatSize,
    mimeOf: mimeOf
  };
})();
