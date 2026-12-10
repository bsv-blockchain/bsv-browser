/**
 * Injected into pages for Settings → Keep playing in the background.
 *
 *  - Pages are told they're still visible (document.hidden false, visibilitychange swallowed), as
 *    Brave does, so a site like YouTube doesn't pause itself when the app leaves the screen.
 *  - Playing media is reported to the app as MEDIA_STATE { playing, video, fullscreen, w, h,
 *    title }, which keeps Android's background service and picture in picture in step.
 *  - The app can pause everything with window.__bsvPauseMedia().
 */
export function backgroundMediaScript(keepVisible: boolean): string {
  return `(function(){
  if (window.__bsvMedia) return; window.__bsvMedia = true;
  ${
    keepVisible
      ? `try {
    Object.defineProperty(document, 'hidden', { configurable: true, get: function(){ return false; } });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: function(){ return 'visible'; } });
    Object.defineProperty(document, 'webkitHidden', { configurable: true, get: function(){ return false; } });
    var stop = function(e){ e.stopImmediatePropagation(); };
    window.addEventListener('visibilitychange', stop, true);
    window.addEventListener('webkitvisibilitychange', stop, true);
  } catch (e) {}`
      : ''
  }
  var last = '';
  var report = function(){
    try {
      var media = document.querySelectorAll('video, audio');
      var playing = false, video = false, w = 0, h = 0;
      for (var i = 0; i < media.length; i++) {
        var m = media[i];
        if (!m.paused && !m.ended && m.readyState > 2 && !m.muted && m.volume > 0) {
          playing = true;
          if (m.tagName === 'VIDEO' && m.videoWidth > 0) { video = true; w = m.videoWidth; h = m.videoHeight; }
        }
      }
      var fs = !!(document.fullscreenElement || document.webkitFullscreenElement);
      var state = JSON.stringify({ type: 'MEDIA_STATE', playing: playing, video: video, fullscreen: fs, w: w, h: h, title: document.title || '' });
      if (state === last) return;
      last = state;
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(state);
    } catch (e) {}
  };
  ['play', 'playing', 'pause', 'ended', 'emptied', 'volumechange', 'loadedmetadata'].forEach(function(name){
    document.addEventListener(name, function(){ setTimeout(report, 0); }, true);
  });
  document.addEventListener('fullscreenchange', report, true);
  document.addEventListener('webkitfullscreenchange', report, true);
  window.addEventListener('pagehide', function(){
    window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MEDIA_STATE', playing: false, video: false, fullscreen: false, w: 0, h: 0, title: '' }));
  });
  window.__bsvPauseMedia = function(){
    var media = document.querySelectorAll('video, audio');
    for (var i = 0; i < media.length; i++) { try { media[i].pause(); } catch (e) {} }
  };
})();true;`
}
