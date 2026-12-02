/* Two-finger text resizing. One-finger scrolling remains native. */
(() => {
  'use strict';
  window.ReaderPinch = {
    install({surface, canStart, getSize, capture, apply, finish}) {
      let pinch = null, frame = 0, pending = null;
      let locked = false, owned = false, suppressClickUntil = 0;
      const clamp = value => Math.min(200, Math.max(8, Math.round(value)));
      const gap = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const prevent = event => { if (event.cancelable) event.preventDefault(); };
      const eligible = touch => {
        const target = touch.target;
        return target && surface.contains(target) &&
          !target.closest('a,button,input,select,textarea,[contenteditable],.table-wrap');
      };
      function flush() {
        if (!pinch || pending === null || pending === pinch.applied) return;
        apply(pending, pinch.anchor);
        pinch.applied = pending;
      }
      function endPinch() {
        if (!pinch) return;
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        flush();
        const anchor = pinch.anchor;
        pinch = null;
        pending = null;
        document.documentElement.classList.remove('reader-pinching');
        finish(anchor);
        suppressClickUntil = Date.now() + 450;
      }
      function start(event) {
        if (event.touches.length < 2) return;
        if (locked) {
          if (owned) prevent(event);
          if (event.touches.length !== 2) endPinch();
          return;
        }
        // Once multiple fingers have appeared, all must lift before a new pinch.
        locked = true;
        const touches = Array.from(event.touches);
        if (touches.length !== 2 || !canStart() || !touches.every(eligible)) return;
        owned = true;
        prevent(event);
        const [a, b] = touches, distance = gap(a, b);
        if (!Number.isFinite(distance) || distance < 8) return;
        const size = getSize();
        pinch = {ids:[a.identifier,b.identifier], distance, size, applied:size,
          anchor:capture((a.clientY + b.clientY) / 2)};
        document.documentElement.classList.add('reader-pinching');
      }
      function move(event) {
        if (owned) prevent(event);
        if (!pinch) return;
        const touches = Array.from(event.touches);
        const a = touches.find(t => t.identifier === pinch.ids[0]);
        const b = touches.find(t => t.identifier === pinch.ids[1]);
        if (touches.length !== 2 || !a || !b) { endPinch(); return; }
        const value = pinch.size * gap(a, b) / pinch.distance;
        if (!Number.isFinite(value)) return;
        pending = clamp(value);
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; flush(); });
      }
      function end(event) {
        if (owned) prevent(event);
        endPinch();
        if (owned) suppressClickUntil = Date.now() + 450;
        if (!event.touches.length) { locked = false; owned = false; }
      }
      document.addEventListener('touchstart', start, {passive:false});
      document.addEventListener('touchmove', move, {passive:false});
      document.addEventListener('touchend', end, {passive:false});
      document.addEventListener('touchcancel', end, {passive:false});
      document.addEventListener('click', event => {
        if (event.detail !== 0 && event.sourceCapabilities?.firesTouchEvents !== false &&
            Date.now() < suppressClickUntil && surface.contains(event.target)) {
          event.preventDefault(); event.stopPropagation();
        }
      }, true);
      surface.classList.add('reader-touch');
      return {cancel:endPinch};
    }
  };
})();
