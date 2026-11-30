/* ─────────────────────────────────────────────
   ITO OPS · replaceable data source
   Default: local Node service (data/ito.db).
   Fallback: browser-local demo persistence.
   ───────────────────────────────────────────── */

(function () {
  'use strict';

  const STORAGE_KEY = 'ito.ops.demo.snapshot.v1';
  const BASELINE_KEY = 'ito.ops.demo.baseline.v1';
  const API_BASE = '/api';

  function createLocalAdapter() {
    let memorySnapshot = null;
    let memoryBaseline = null;

    function readKey(key) {
      try {
        return window.localStorage ? window.localStorage.getItem(key) : null;
      } catch (e) {
        return null;
      }
    }

    function readStorage() {
      return readKey(STORAGE_KEY);
    }

    return {
      mode: 'local',
      load: function (meta) {
        let raw = readStorage();
        if (!raw && memorySnapshot) raw = JSON.stringify(memorySnapshot);
        if (!raw) return null;
        try {
          const payload = JSON.parse(raw);
          const expected = meta || {};
          if (payload.version !== expected.version) return null;
          if (payload.today !== expected.today) return null;
          if (!!payload.demoOverride !== !!expected.demoOverride) return null;
          return payload.data || null;
        } catch (e) {
          return null;
        }
      },
      /* 大屏只校验演示日期，不绑定后台构建版本，用于读取后台当前快照。 */
      loadLatest: function (meta) {
        let raw = readStorage();
        if (!raw && memorySnapshot) raw = JSON.stringify(memorySnapshot);
        if (!raw) return null;
        try {
          const payload = JSON.parse(raw);
          const expected = meta || {};
          if (expected.today && payload.today !== expected.today) return null;
          if (expected.demoOverride != null && !!payload.demoOverride !== !!expected.demoOverride) return null;
          return payload.data || null;
        } catch (e) {
          return null;
        }
      },
      save: function (data, meta) {
        const payload = {
          version: (meta || {}).version || '',
          today: (meta || {}).today || '',
          demoOverride: !!(meta || {}).demoOverride,
          savedAt: new Date().toISOString(),
          data: data
        };
        memorySnapshot = payload;
        try {
          if (window.localStorage) {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
            return true;
          }
        } catch (e) {
          if (window.console && console.warn) console.warn('[data-source] 本地持久化不可用，当前使用内存快照:', e.message);
        }
        return false;
      },
      setBaseline: function (meta) {
        let raw = readStorage();
        if (!raw && memorySnapshot) raw = JSON.stringify(memorySnapshot);
        if (!raw) return false;
        try {
          const payload = JSON.parse(raw);
          const expected = meta || {};
          if (expected.version && payload.version !== expected.version) return false;
          if (expected.today && payload.today !== expected.today) return false;
          memoryBaseline = payload;
        } catch (e) {
          return false;
        }
        try {
          if (window.localStorage) window.localStorage.setItem(BASELINE_KEY, raw);
        } catch (e) {
          /* 内存基线仍然可用 */
        }
        return true;
      },
      restoreBaseline: function (meta) {
        let raw = readKey(BASELINE_KEY);
        if (!raw && memoryBaseline) raw = JSON.stringify(memoryBaseline);
        if (!raw) return null;
        let payload;
        try {
          payload = JSON.parse(raw);
        } catch (e) {
          return null;
        }
        const expected = meta || {};
        if (expected.version && payload.version !== expected.version) {
          throw new Error('基线版本与当前演示版本不一致，请重新设基线');
        }
        if (expected.today && payload.today !== expected.today) {
          throw new Error('基线日期与当前演示日期不一致，请重新设基线');
        }
        memorySnapshot = payload;
        try {
          if (window.localStorage) window.localStorage.setItem(STORAGE_KEY, raw);
        } catch (e) {
          /* 内存快照仍然可用 */
        }
        return payload.data || null;
      },
      clear: function () {
        memorySnapshot = null;
        memoryBaseline = null;
        try {
          if (window.localStorage) {
            window.localStorage.removeItem(STORAGE_KEY);
            window.localStorage.removeItem(BASELINE_KEY);
          }
        } catch (e) {
          /* noop */
        }
      },
      info: function () {
        return { mode: 'local', key: STORAGE_KEY, hasBaseline: !!(readKey(BASELINE_KEY) || memoryBaseline) };
      }
    };
  }

  function notify(detail) {
    try {
      window.dispatchEvent(new CustomEvent('ito:datasource', { detail: detail }));
    } catch (e) { /* noop */ }
  }

  function createHttpAdapter(base) {
    const local = createLocalAdapter();
    const root = base || API_BASE;
    let mode = 'http';
    let cache = null; /* { date, data, baselineSet, updatedAt } */

    function withTimeout(ms, signal) {
      const controller = new AbortController();
      const timer = setTimeout(function () { controller.abort(); }, ms || 8000);
      if (signal) {
        if (signal.aborted) controller.abort();
        else signal.addEventListener('abort', function () { controller.abort(); }, { once: true });
      }
      return { signal: controller.signal, done: function () { clearTimeout(timer); } };
    }

    async function request(path, options, timeout) {
      const t = withTimeout(timeout || 8000, options && options.signal);
      try {
        const res = await fetch(root + path, Object.assign({}, options, { signal: t.signal, cache: 'no-store' }));
        return res;
      } finally {
        t.done();
      }
    }

    function expectedDate(meta) {
      return String((meta || {}).today || '');
    }

    return {
      get mode() { return mode; },
      prefetch: async function (meta) {
        const expected = meta || {};
        const date = expectedDate(expected);
        if (!date) return null;
        try {
          const res = await request('/snapshot?date=' + encodeURIComponent(date), { method: 'GET' }, 5000);
          if (res.status === 404) {
            mode = 'http';
            cache = { date: date, data: null, baselineSet: false, updatedAt: '' };
            notify({ mode: mode, ok: true, hasSnapshot: false });
            return null;
          }
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const row = await res.json();
          if (row.exists === false || !row.data) {
            mode = 'http';
            cache = { date: date, data: null, baselineSet: false, updatedAt: '' };
            notify({ mode: mode, ok: true, hasSnapshot: false });
            return null;
          }
          mode = 'http';
          cache = {
            date: row.date || date,
            data: row.data || null,
            baselineSet: !!row.baselineSet,
            updatedAt: row.updatedAt || ''
          };
          notify({ mode: mode, ok: true, hasSnapshot: !!row.data });
          return cache.data;
        } catch (e) {
          mode = 'local';
          const data = local.load(expected);
          cache = { date: date, data: data, baselineSet: false, updatedAt: '' };
          notify({ mode: mode, ok: false, error: e.message || '本地数据服务未连接' });
          return data;
        }
      },
      load: function (meta) {
        const date = expectedDate(meta);
        if (mode === 'http') {
          if (cache && (!date || cache.date === date)) return cache.data;
          return null;
        }
        return local.load(meta);
      },
      loadLatest: function (meta) {
        const date = expectedDate(meta);
        if (mode === 'http') {
          if (cache && (!date || cache.date === date)) return cache.data;
          return null;
        }
        return local.loadLatest(meta);
      },
      refreshLatest: async function (meta) {
        const expected = meta || {};
        const date = expectedDate(expected);
        if (mode === 'local') return local.loadLatest(expected);
        if (!date) return null;
        try {
          const res = await request('/snapshot?date=' + encodeURIComponent(date), { method: 'GET' }, 5000);
          if (res.status === 404) {
            cache = { date: date, data: null, baselineSet: false, updatedAt: '' };
            return null;
          }
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const row = await res.json();
          if (row.exists === false || !row.data) {
            cache = { date: date, data: null, baselineSet: false, updatedAt: '' };
            return null;
          }
          cache = {
            date: row.date || date,
            data: row.data || null,
            baselineSet: !!row.baselineSet,
            updatedAt: row.updatedAt || ''
          };
          return cache.data;
        } catch (e) {
          return cache && cache.date === date ? cache.data : null;
        }
      },
      save: function (data, meta) {
        const expected = meta || {};
        const date = expectedDate(expected);
        if (!date) return Promise.resolve(false);
        if (mode === 'local') {
          const ok = local.save(data, expected);
          notify({ mode: mode, ok: ok, local: true });
          return Promise.resolve(ok);
        }
        return request('/snapshot', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: date, data: data, version: expected.version || '' })
        }, 12000).then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json().then(function (row) {
            if (cache && cache.date === date) {
              cache.data = data;
              cache.updatedAt = row.updatedAt || '';
            }
            notify({ mode: mode, ok: true });
            return true;
          });
        }).catch(function (e) {
          mode = 'local';
          local.save(data, expected);
          notify({ mode: mode, ok: false, error: e.message || '保存失败，已回退本地' });
          throw e;
        });
      },
      clear: async function (meta) {
        const date = expectedDate(meta);
        local.clear();
        if (mode === 'http' && date) {
          try {
            await request('/reset', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ date: date })
            }, 8000);
          } catch (e) { /* 本地清除已生效 */ }
        }
        cache = null;
      },
      setBaseline: async function (meta) {
        const date = expectedDate(meta);
        if (mode !== 'http') throw new Error('当前为本地模式，无法设置数据库基线');
        const res = await request('/baseline', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: date })
        }, 8000);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        if (cache && cache.date === date) cache.baselineSet = true;
        return true;
      },
      restoreBaseline: async function (meta) {
        const date = expectedDate(meta);
        if (mode !== 'http') throw new Error('当前为本地模式，无法恢复数据库基线');
        const res = await request('/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: date })
        }, 10000);
        if (!res.ok) throw new Error(res.status === 409 ? '该日期还没有设置基线' : 'HTTP ' + res.status);
        const row = await res.json();
        if (cache && cache.date === date) {
          cache.data = row.data || null;
          cache.baselineSet = true;
        }
        return row.data || null;
      },
      info: function () {
        return { mode: mode, base: root, date: cache ? cache.date : '', hasBaseline: !!(cache && cache.baselineSet) };
      }
    };
  }

  const isFile = (function () {
    try { return location.protocol === 'file:'; } catch (e) { return true; }
  })();
  const isStatic = isFile || (typeof window !== 'undefined' && window.ITO_STATIC_DEMO === true);

  window.ITO_DATA_SOURCE = window.ITO_DATA_SOURCE || (isStatic ? createLocalAdapter() : createHttpAdapter());
  window.ITO_DATA_SOURCE.createLocal = createLocalAdapter;
  window.ITO_DATA_SOURCE.createHttp = createHttpAdapter;
})();
