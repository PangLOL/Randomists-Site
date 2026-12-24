// Loading UI follows work that has been started, including bytes still
// arriving. Completed files are not required for the bar to move. The
// displayed value never goes backwards, never exceeds 99% while anything
// is unfinished, and reaches 100% only after markFinished().

export const UNFINISHED_CAP = 99;

// Stable public files requested on a first visit to / or /circuit.
// Seeded up front so the denominator already includes the large meshes
// before those requests start. Hashed JS/CSS are picked up from
// PerformanceObserver instead of this list.
export const BOOT_FILES = [
  ['/', 7533],
  ['/circuit', 7533],
  ['/assets/logo-mark-dark.jpg', 224590],
  ['/assets/shajing/shajing-cad-no-curbs.glb', 3115668],
  ['/assets/shajing/shajing-curbs.glb', 559184],
  ['/assets/karts/go-kart.glb', 576596],
  ['/assets/cars/prelude-bb4.glb', 105308],
  ['/draco/draco_wasm_wrapper.js', 58456],
  ['/draco/draco_decoder.wasm', 192420],
  ['/assets/furniture/dining_table_foldable.glb', 157240],
  ['/assets/furniture/dining_chair.glb', 483884],
  ['/assets/furniture/sofa.glb', 849260],
  ['/assets/furniture/desk_wood_living.glb', 518440],
  ['/assets/furniture/tv_cabinet.glb', 556860],
  ['/assets/furniture/coat_closet.glb', 373388],
  ['/assets/furniture/shoe_cabinet.glb', 452860],
  ['/assets/furniture/desk_pink_bedroom.glb', 326196],
  ['/assets/furniture/vault.json', 4272],
  ['/assets/furniture/manifest.json', 600],
  ['/assets/fonts/helvetiker_bold.typeface.json', 61632],
  ['/layouts/furniture.json', 215],
];

const SKIP_PATH = /(?:^|\/)(?:cdn-cgi|rooms)(?:\/|$)|(?:^|\/)@|hot-update|\.map(?:$|\?)/i;

export function createLoadProgress() {
  const items = new Map();
  const listeners = new Set();
  let shown = 0;
  let finished = false;

  function emit() {
    const pct = percent();
    for (const listener of listeners) listener(pct, snapshot());
  }

  function ensure(id, estimate = 0) {
    const key = String(id);
    let item = items.get(key);
    if (!item) {
      item = {
        id: key,
        started: false,
        loaded: 0,
        total: Math.max(0, Number(estimate) || 0),
        done: false,
      };
      items.set(key, item);
    } else if (estimate > item.total) {
      item.total = estimate;
    }
    return item;
  }

  function start(id, total = 0) {
    const item = ensure(id, total);
    item.started = true;
    if (total > 0) item.total = Math.max(item.total, total);
    emit();
    return item;
  }

  function update(id, loaded, total = 0) {
    const item = start(id, total);
    item.loaded = Math.max(item.loaded, Math.max(0, Number(loaded) || 0));
    if (total > 0) item.total = Math.max(item.total, total);
    else if (item.loaded > item.total) item.total = item.loaded;
    emit();
    return item;
  }

  function complete(id, total = 0) {
    const item = start(id, total);
    if (total > 0) item.total = Math.max(item.total, total);
    if (item.total <= 0) item.total = Math.max(item.loaded, 1);
    item.loaded = Math.max(item.loaded, item.total);
    item.done = true;
    emit();
    return item;
  }

  function attemptedOf(item) {
    const weight = Math.max(item.total, item.loaded, 1);
    if (!item.started) return 0;
    if (item.done) return weight;
    // A started file counts as soon as the request is in flight, then
    // follows bytes received so a large download keeps the bar moving.
    const floor = Math.max(1, Math.round(weight * 0.02));
    return Math.min(weight, Math.max(item.loaded, floor));
  }

  function totals() {
    let attempted = 0;
    let total = 0;
    for (const item of items.values()) {
      const weight = Math.max(item.total, item.loaded, 1);
      total += weight;
      attempted += attemptedOf(item);
    }
    return { attempted, total };
  }

  function snapshot() {
    const { attempted, total } = totals();
    return {
      attempted,
      total,
      finished,
      shown,
      items: [...items.values()].map((item) => ({ ...item })),
    };
  }

  function rawPercent() {
    const { attempted, total } = totals();
    if (total <= 0) return 0;
    return (attempted / total) * 100;
  }

  function percent() {
    if (finished) {
      shown = 100;
      return 100;
    }
    const next = Math.min(UNFINISHED_CAP, Math.floor(rawPercent()));
    shown = Math.max(shown, next);
    return shown;
  }

  function ratio() {
    return percent() / 100;
  }

  function seed(entries) {
    for (const [id, bytes] of entries) ensure(id, bytes);
    emit();
  }

  function markFinished() {
    for (const item of items.values()) {
      if (!item.started) continue;
      item.done = true;
      if (item.total <= 0) item.total = Math.max(item.loaded, 1);
      item.loaded = Math.max(item.loaded, item.total);
    }
    finished = true;
    shown = 100;
    emit();
  }

  function onChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    ensure,
    seed,
    start,
    update,
    complete,
    percent,
    ratio,
    snapshot,
    markFinished,
    onChange,
    get finished() {
      return finished;
    },
  };
}

export function trackableUrl(url, base = 'https://randomists.local/') {
  if (!url || typeof url !== 'string') return null;
  if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('ws:') || url.startsWith('wss:')) {
    return null;
  }
  let parsed;
  try {
    parsed = new URL(url, base);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (SKIP_PATH.test(parsed.pathname)) return null;
  return parsed.pathname;
}

function headerSize(headers) {
  if (!headers || typeof headers.get !== 'function') return 0;
  const raw = headers.get('content-length') || headers.get('Content-Length') || headers.get('X-File-Size');
  const size = raw ? Number(raw) : 0;
  return Number.isFinite(size) && size > 0 ? size : 0;
}

function wrapResponse(progress, id, response) {
  const total = headerSize(response.headers);
  progress.start(id, total);
  if (!response.body || typeof response.body.getReader !== 'function') {
    progress.complete(id, total);
    return response;
  }
  const reader = response.body.getReader();
  let loaded = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          progress.complete(id, total || loaded);
          controller.close();
          return;
        }
        loaded += value?.byteLength || 0;
        progress.update(id, loaded, total);
        controller.enqueue(value);
      } catch (error) {
        progress.complete(id, total || loaded);
        controller.error(error);
      }
    },
    cancel(reason) {
      progress.complete(id, total || loaded);
      return reader.cancel(reason);
    },
  });
  return new Response(stream, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

function requestUrl(input) {
  if (typeof input === 'string') return input;
  if (input && typeof input.url === 'string') return input.url;
  return String(input || '');
}

export function installLoadTracking(progress, env = globalThis) {
  if (!progress || env.__randomistsLoadTracking) return progress;
  env.__randomistsLoadTracking = true;

  const origin = env.location?.origin || 'https://randomists.local';
  const noteExisting = () => {
    const perf = env.performance;
    if (!perf?.getEntriesByType) return;
    const nav = perf.getEntriesByType('navigation')[0];
    if (nav) {
      const id = trackableUrl(env.location?.href || '/', origin) || '/';
      const size = nav.decodedBodySize || nav.encodedBodySize || nav.transferSize || 1;
      progress.complete(id, size);
    }
    for (const entry of perf.getEntriesByType('resource')) {
      const id = trackableUrl(entry.name, origin);
      if (!id) continue;
      const size = entry.decodedBodySize || entry.encodedBodySize || entry.transferSize || 1;
      if (entry.responseEnd > 0) progress.complete(id, size);
      else progress.start(id, size);
    }
  };
  noteExisting();

  if (typeof env.PerformanceObserver === 'function') {
    try {
      const observer = new env.PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const id = trackableUrl(entry.name, origin);
          if (!id) continue;
          const size = entry.decodedBodySize || entry.encodedBodySize || entry.transferSize || 0;
          if (entry.responseEnd > 0) progress.complete(id, size || undefined);
          else progress.start(id, size);
        }
      });
      observer.observe({ type: 'resource', buffered: true });
    } catch {
      // Older browsers still get fetch wrapping.
    }
  }

  if (typeof env.fetch === 'function') {
    const originalFetch = env.fetch.bind(env);
    env.fetch = async (input, init) => {
      const id = trackableUrl(requestUrl(input), origin);
      if (id) progress.start(id);
      try {
        const response = await originalFetch(input, init);
        if (!id) return response;
        return wrapResponse(progress, id, response);
      } catch (error) {
        if (id) progress.complete(id);
        throw error;
      }
    };
  }

  return progress;
}

export function paintLoadProgress(progress, nodes = {}) {
  const pct = progress.percent();
  if (nodes.fill) nodes.fill.style.width = `${pct}%`;
  if (nodes.percent) nodes.percent.textContent = `${pct}%`;
  if (nodes.label && nodes.labelText) nodes.label.textContent = nodes.labelText;
  return pct;
}
