/**
 * Injected at document start (top frame only): tells the app when the page first paints
 * something (the browser's first-contentful-paint), so the load cover fades as soon as there is a
 * page to see, not when every image has finished. DOMContentLoaded (plus a moment) stands in where
 * paint timing isn't reported. Android's own error page ("This site can't be reached") never
 * counts: the app's error screen takes over from the cover instead, and that page stays hidden.
 */
export const PAINT_MESSAGE = '{"type":"__PAINT"}'

export const PAINT_SIGNAL_JS = `(function(){
  try {
    if (window.top !== window || window.__bsvPaintSignal) return;
    window.__bsvPaintSignal = true;
    // The default homepage's web page sits under the native start page, never seen: it mustn't
    // take focus (its search field did, which raised the keyboard over the start page)
    if (/^(www\\.)?mobile\\.bsvb\\.tech$/i.test(location.hostname) &&
        ['', '/', '/landing', '/landing.html', '/index.html'].indexOf(location.pathname.toLowerCase()) >= 0) {
      try {
        HTMLElement.prototype.focus = function(){};
        document.addEventListener('focusin', function(e){ try { e.target.blur(); } catch (x) {} }, true);
      } catch (e) {}
    }
    var sent = false;
    function isErrorPage(){
      return location.protocol === 'chrome-error:' || !!document.getElementById('main-frame-error') ||
        (!!document.body && / neterror /.test(' ' + document.body.className + ' '));
    }
    function hideErrorPage(){
      try {
        var st = document.createElement('style');
        st.textContent = 'html,body{visibility:hidden!important}';
        (document.head || document.documentElement).appendChild(st);
      } catch (e) {}
    }
    if (location.protocol === 'chrome-error:') { hideErrorPage(); return; }
    function send(){
      if (sent) return;
      if (isErrorPage()) { hideErrorPage(); return; }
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
