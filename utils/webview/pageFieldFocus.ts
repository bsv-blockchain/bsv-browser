/**
 * Tells the app when a text field in the page gets or loses focus, so the
 * address bar can step aside while the user types into the page.
 *
 * Runs in the main frame only (see the main-frame block of
 * documentStartScript.ts). A field inside an iframe is not seen: the top
 * document only knows that the iframe has focus.
 *
 * Posts `{ type: 'PAGE_FIELD_FOCUS', focused }`, and only when the state
 * changes. Moving from one field to the next fires `focusout` before `focusin`,
 * so the blur is checked on the next task, once the new field has focus.
 */
export const PAGE_FIELD_FOCUS_MESSAGE = 'PAGE_FIELD_FOCUS'

export const pageFieldFocusScript = `
(function() {
  var NOT_TEXT = { button: 1, checkbox: 1, color: 1, file: 1, hidden: 1, image: 1, radio: 1, range: 1, reset: 1, submit: 1 };
  function editable(el) {
    if (!el || el.disabled || el.readOnly) return false;
    if (el.isContentEditable) return true;
    var tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag !== 'INPUT') return false;
    var type = String(el.type || 'text').toLowerCase();
    return !NOT_TEXT[type];
  }
  var focused = false;
  function post(next) {
    if (next === focused) return;
    focused = next;
    var bridge = window.ReactNativeWebView;
    if (bridge && typeof bridge.postMessage === 'function') {
      bridge.postMessage(JSON.stringify({ type: '${PAGE_FIELD_FOCUS_MESSAGE}', focused: next }));
    }
  }
  document.addEventListener('focusin', function(e) { post(editable(e.target)); }, true);
  document.addEventListener('focusout', function() {
    setTimeout(function() { post(editable(document.activeElement)); }, 0);
  }, true);
  window.addEventListener('pagehide', function() { post(false); });
})();
`
