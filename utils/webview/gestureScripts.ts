/**
 * Page gestures Android's WebView doesn't give us natively (iOS has both):
 *
 * - Long-press a link or image → posts LINK_LONG_PRESS so the app can show its
 *   own menu (open in new or private tab, copy, share, save image).
 * - Pull down at the top of the page → posts PULL_REFRESH phases so the app can
 *   draw the indicator and reload on release.
 *
 * Plain ES5, no dependencies on the wallet bridge, so it also runs in Web2 mode.
 */
export const PULL_REFRESH_THRESHOLD = 88

export const ANDROID_GESTURES_JS = `(function(){
  if (window.__bsvGestures) return; window.__bsvGestures = 1;
  function post(m){ try { window.ReactNativeWebView.postMessage(JSON.stringify(m)); } catch(e){} }

  document.addEventListener('contextmenu', function(e){
    var a = null, img = null;
    for (var n = e.target; n && n.nodeType === 1; n = n.parentNode) {
      if (!img && n.tagName === 'IMG') img = n;
      if (n.tagName === 'A' && n.href) { a = n; break; }
    }
    var href = a && /^https?:/i.test(a.href) ? a.href : null;
    var src = img ? (img.currentSrc || img.src || '') : '';
    if (!/^https?:/i.test(src) && !(/^data:image\\//i.test(src) && src.length < 2000000)) src = null;
    if (!href && !src) return;
    e.preventDefault();
    var text = a ? String(a.innerText || a.title || '').replace(/\\s+/g, ' ').trim().slice(0, 120) : '';
    post({ type: 'LINK_LONG_PRESS', href: href, src: src, text: text });
  }, true);

  var THRESHOLD = ${PULL_REFRESH_THRESHOLD};
  var startY = null, last = 0;
  function atTop(target){
    var se = document.scrollingElement || document.documentElement;
    if ((se && se.scrollTop > 0) || window.scrollY > 0) return false;
    // inner scrollers (app-like pages) that aren't at their top
    for (var n = target; n && n.nodeType === 1; n = n.parentNode) { if (n.scrollTop > 0) return false; }
    return true;
  }
  function stop(phase){ if (startY !== null && last > 0) post({ type: 'PULL_REFRESH', phase: phase }); startY = null; last = 0; }
  window.addEventListener('touchstart', function(e){
    startY = e.touches.length === 1 && atTop(e.target) ? e.touches[0].clientY : null; last = 0;
  }, { passive: true });
  window.addEventListener('touchmove', function(e){
    if (startY === null) return;
    // the page handles this drag itself (maps, carousels, games)
    if (e.defaultPrevented || e.touches.length !== 1 || window.scrollY > 0) return stop('cancel');
    var d = Math.round(e.touches[0].clientY - startY);
    if (d <= 0) { if (last > 0) stop('cancel'); else startY = null; return; }
    var q = Math.min(d, THRESHOLD * 1.6);
    if (Math.abs(q - last) >= 4) { last = q; post({ type: 'PULL_REFRESH', phase: 'move', d: q }); }
  }, { passive: true });
  window.addEventListener('touchend', function(){ stop(last >= THRESHOLD ? 'release' : 'cancel'); }, { passive: true });
  window.addEventListener('touchcancel', function(){ stop('cancel'); }, { passive: true });
})();true;`
