(() => {
  'use strict';
  if (location.origin !== 'https://autio-player.vercel.app' || window.__audioMacMedia) return;
  const session = navigator.mediaSession;
  if (!session) return;
  const proto = Object.getPrototypeOf(session);
  const setAction = proto.setActionHandler;
  const setPosition = proto.setPositionState;
  const handlers = new Map();
  let position = null;
  let lastAction = null;
  let cachedCover = { url: '', data: null };
  const allowed = new Set(['play', 'pause', 'nexttrack', 'previoustrack', 'seekto']);
  function invoke(action, details, origin) {
    const handler = handlers.get(action);
    if (!handler) return false;
    const now = performance.now();
    if (lastAction && lastAction.action === action && lastAction.origin !== origin && now - lastAction.time < 180) return true;
    lastAction = { action, origin, time: now };
    handler(details || { action });
    return true;
  }
  // Preserve ordinary WebKit handlers and capture the exact callbacks that Audio
  // registers. Native commands use these callbacks, not clicks or simulated keys.
  proto.setActionHandler = function(action, handler) {
    if (this !== session || !allowed.has(action)) return Reflect.apply(setAction, this, arguments);
    if (handler === null) handlers.delete(action);
    else if (typeof handler === 'function') handlers.set(action, handler);
    return setAction.call(this, action, handler === null ? null : details => invoke(action, details, 'web'));
  };
  if (typeof setPosition === 'function') {
    proto.setPositionState = function(state) {
      const result = Reflect.apply(setPosition, this, arguments);
      if (this === session) position = state && Number.isFinite(state.duration) && state.duration > 0
        ? { duration: state.duration, position: state.position || 0, rate: state.playbackRate || 1, at: performance.now() }
        : null;
      return result;
    };
  }
  function cover(metadata) {
    const src = metadata.artwork && metadata.artwork[0] && metadata.artwork[0].src;
    if (!src) { cachedCover = { url: '', data: null }; return null; }
    let url;
    try { url = new URL(src, location.href).href; } catch { return null; }
    if (cachedCover.url === url && cachedCover.data) return cachedCover.data;
    cachedCover = { url, data: null };
    // Only the already-rendered current artwork, no fetch of unrelated images.
    const img = Array.from(document.images).find(i => i.complete && i.naturalWidth > 0 && (i.currentSrc === url || i.src === url));
    if (!img) return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 192;
      canvas.getContext('2d').drawImage(img, 0, 0, 192, 192);
      cachedCover.data = canvas.toDataURL('image/jpeg', 0.82).split(',')[1] || null;
    } catch {}
    return cachedCover.data;
  }
  Object.defineProperty(window, '__audioMacMedia', {
    value: Object.freeze({
      snapshot() {
        const m = session.metadata;
        if (!m || !m.title || !handlers.size) return null;
        const playing = session.playbackState === 'playing';
        const current = position ? Math.min(position.duration, Math.max(0, position.position + (playing ? (performance.now() - position.at) * position.rate / 1000 : 0))) : 0;
        return {
          title: String(m.title).slice(0, 512), artist: String(m.artist || '').slice(0, 512),
          album: String(m.album || '').slice(0, 512), playing,
          duration: position ? position.duration : 0, position: current,
          actions: [...handlers.keys()], artwork: cover(m)
        };
      },
      dispatch(action) {
        if (action === 'toggle') action = session.playbackState === 'playing' ? 'pause' : 'play';
        return allowed.has(action) && invoke(action, { action }, 'native');
      }
    }), configurable: false, writable: false
  });
})();
