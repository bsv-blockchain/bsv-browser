// stores/readerStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'

export type ReaderBlock =
  { t: 'h' | 'p' | 'li' | 'q' | 'pre' | 'cap'; x: string } | { t: 'img'; src: string; alt: string }

export interface ReaderContent {
  title: string
  site: string
  byline: string
  words: number
  blocks: ReaderBlock[]
  url: string
}

export type ReaderTheme = 'light' | 'sepia' | 'dark'

const PREFS_KEY = 'readerPrefs_v1'
/** fewer words than this and the page isn't an article */
const MIN_WORDS = 120

/**
 * Pulls the main article out of the page (largest block of paragraph text,
 * minus navigation, sidebars and footers) and posts it to the app. Runs only
 * when Reader view is asked for.
 */
export const READER_EXTRACT_JS = `(function(){try{
var cands=document.querySelectorAll('article,main,[role=main],.post,.article,.entry-content,.post-content,#content,.content');
function score(el){var t=0;el.querySelectorAll('p').forEach(function(p){t+=(p.innerText||'').length});return t}
var best=null,bs=0;cands.forEach(function(c){var s=score(c);if(s>bs){bs=s;best=c}});
if(!best||bs<600){var m=new Map();document.querySelectorAll('p').forEach(function(p){var a=p.parentElement;if(a)m.set(a,(m.get(a)||0)+(p.innerText||'').length)});m.forEach(function(v,k){if(v>bs){bs=v;best=k}})}
var blocks=[],seen=new Set();
if(best){best.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,pre,img,figcaption').forEach(function(n){
var tag=n.tagName.toLowerCase();
if(n.closest('nav,aside,footer,form,menu,header nav,[aria-hidden=true],[role=navigation],[role=tablist],[role=menu],.share,.related,.comments,.toc,#toc,.navbox,.infobox,.sidebar,.mw-editsection,.vector-menu,.metadata'))return;
if(tag==='img'){var src=n.currentSrc||n.src;if(src&&!seen.has(src)&&(n.naturalWidth||n.width)>=240){seen.add(src);blocks.push({t:'img',src:src,alt:n.alt||''})}return}
if(tag!=='li'&&n.querySelector('p,li'))return;
if((tag==='p'||tag==='li')&&n.closest('blockquote'))return;
var x=(n.innerText||'').replace(/\\[(\\d+|[a-z]|citation needed|edit)\\]/gi,'').replace(/\\s+\\n/g,'\\n').trim();if(tag==='li'&&x.length<16&&x.split(/\\s+/).length<3)return;if(!x||seen.has(x))return;seen.add(x);
blocks.push({t:tag[0]==='h'?'h':tag==='li'?'li':tag==='blockquote'?'q':tag==='pre'?'pre':tag==='figcaption'?'cap':'p',x:x.slice(0,6000)});
})}
var words=0;blocks.forEach(function(b){if(b.x)words+=b.x.split(/\\s+/).length});
var meta=function(s){var e=document.querySelector(s);return e?(e.content||''):''};
var h1=document.querySelector('h1');
window.ReactNativeWebView.postMessage(JSON.stringify({type:'READER_CONTENT',title:(h1&&h1.innerText.trim())||document.title,site:meta('meta[property="og:site_name"]')||location.hostname.replace(/^www\\./,''),byline:meta('meta[name=author]'),words:words,blocks:blocks.slice(0,800),url:location.href}));
}catch(e){window.ReactNativeWebView.postMessage(JSON.stringify({type:'READER_CONTENT',error:String(e)}))}})();true;`

/** Reader view: the extracted article, and the person's text size and theme. */
class ReaderStore {
  visible = false
  loading = false
  /** the page to read, loaded in a hidden extraction web view (see ReaderView) */
  source: { url: string; isPrivate: boolean } | null = null
  content: ReaderContent | null = null
  size = 19
  theme: ReaderTheme | 'auto' = 'auto'

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
  }

  private async load() {
    try {
      const raw = await AsyncStorage.getItem(PREFS_KEY)
      const p = raw ? JSON.parse(raw) : null
      if (p) runInAction(() => Object.assign(this, { size: p.size ?? this.size, theme: p.theme ?? this.theme }))
    } catch {}
  }

  private savePrefs() {
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ size: this.size, theme: this.theme })).catch(() => {})
  }

  /**
   * Read a page. The open tab can't always run scripts (Apple Pay in Web2 mode
   * blocks injection on iOS), so the page loads again in a hidden web view that
   * can, sharing the same website data so sign-ins carry over.
   */
  open(url: string, isPrivate: boolean) {
    this.visible = true
    this.loading = true
    this.content = null
    this.source = { url, isPrivate }
    // a page that never answers (blocked script, PDF, offline) shows "not available"
    setTimeout(() => runInAction(() => (this.loading = false)), 12000)
  }

  receive(msg: any) {
    this.loading = false
    this.source = null
    if (!msg || msg.error || !Array.isArray(msg.blocks) || (msg.words ?? 0) < MIN_WORDS) {
      this.content = null
      return
    }
    this.content = {
      title: String(msg.title ?? ''),
      site: String(msg.site ?? ''),
      byline: String(msg.byline ?? ''),
      words: Number(msg.words) || 0,
      blocks: msg.blocks,
      url: String(msg.url ?? '')
    }
  }

  close() {
    this.visible = false
    this.source = null
  }

  stepSize(direction: 1 | -1) {
    this.size = Math.min(30, Math.max(14, this.size + direction * 2))
    this.savePrefs()
  }

  setTheme(theme: ReaderTheme | 'auto') {
    this.theme = theme
    this.savePrefs()
  }
}

const readerStore = new ReaderStore()
export default readerStore
