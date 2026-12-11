/**
 * Injected at document start (top frame only): tells the app when the page first paints
 * something (the browser's first-contentful-paint), so the load cover fades as soon as there is a
 * page to see, not when every image has finished. DOMContentLoaded (plus a moment) stands in where
 * paint timing isn't reported.
 */
export const PAINT_MESSAGE = '{"type":"__PAINT"}'

export const PAINT_SIGNAL_JS = `(function(){
  try {
    if (window.top !== window || window.__bsvPaintSignal) return;
    window.__bsvPaintSignal = true;
    var sent = false;
    function send(){
      if (sent) return;
      sent = true;
      try { window.ReactNativeWebView && window.ReactNativeWebView.postMessage('${'{"type":"__PAINT"}'}'); } catch (e) {}
    }
    try {
      new PerformanceObserver(function(list){
        list.getEntries().forEach(function(e){ if (e.name === 'first-contentful-paint') send(); });
      }).observe({ type: 'paint', buffered: true });
    } catch (e) {}
    document.addEventListener('DOMContentLoaded', function(){ setTimeout(send, 250); });
  } catch (e) {}
})();true;`
