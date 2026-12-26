import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_SEARCH_ENGINE,
  normalizeSearchTemplate,
  SEARCH_ENGINE_STORAGE_KEY,
  SEARCH_ENGINES,
  type SearchEngineOption,
} from './searchEngines';

export const START_PAGE_URL = 'awrit://start';
export { DEFAULT_SEARCH_ENGINE, normalizeSearchTemplate, SEARCH_ENGINES, type SearchEngineOption };

export function isStartPageUrl(url: string): boolean {
  return (
    url === START_PAGE_URL ||
    url.startsWith(`${START_PAGE_URL}/`) ||
    url.startsWith(`${START_PAGE_URL}?`)
  );
}

export function searchEngineOrigin(template?: string): string | null {
  try {
    const resolved = normalizeSearchTemplate(template);
    return new URL(resolved.replace('%s', 'query')).origin;
  } catch {
    return null;
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildEngineList(defaultTemplate: string): SearchEngineOption[] {
  const existing = SEARCH_ENGINES.find((e) => e.template === defaultTemplate);
  if (existing) return [...SEARCH_ENGINES];
  let label = 'Custom';
  try {
    label = new URL(defaultTemplate.replace('%s', 'q')).hostname.replace(/^www\./, '');
  } catch {}
  return [{ id: 'custom', label, template: defaultTemplate }, ...SEARCH_ENGINES];
}

export function renderStartPageHtml(
  searchTemplate?: string,
  background?: string,
  scheme: 'light' | 'dark' = 'dark',
): string {
  const defaultTemplate = normalizeSearchTemplate(searchTemplate);
  const engines = buildEngineList(defaultTemplate);
  const defaultEngine = engines.find((e) => e.template === defaultTemplate) ?? engines[0];

  const isLight = scheme === 'light';
  const bg =
    background && /^#[0-9a-f]{6}$/i.test(background)
      ? background
      : isLight
        ? '#f8f8f7'
        : '#0e0e0e';
  const fg = isLight ? '#141414' : '#eaeaea';
  const muted = isLight ? '#666666' : '#858585';
  const surface = isLight ? '#ffffff' : '#171717';
  const border = isLight ? '#dedede' : '#2a2a2a';
  const borderFocus = '#767676';
  const pillActiveBg = isLight ? '#141414' : '#eaeaea';
  const pillActiveFg = isLight ? '#ffffff' : '#0e0e0e';
  const kbdBg = isLight ? '#ededec' : '#1e1e1e';

  const enginesJson = JSON.stringify(engines).replaceAll('<', '\\u003c');
  const defaultIdJson = JSON.stringify(defaultEngine.id).replaceAll('<', '\\u003c');
  const defaultPlaceholder = escapeHtml(`Search ${defaultEngine.label} or enter address`);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>awrit</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%;background:${bg};color:${fg};font:15px/1.4 ui-sans-serif,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
  main{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px 24px 10vh}
  .stack{width:100%;max-width:560px;display:flex;flex-direction:column;gap:14px}
  .bar{position:relative;display:flex;align-items:center}
  .bar svg{position:absolute;left:15px;width:16px;height:16px;color:${muted};pointer-events:none}
  .bar input{width:100%;padding:14px 44px 14px 42px;border-radius:10px;border:1px solid ${border};background:${surface};color:${fg};font:inherit;outline:none;transition:border-color 120ms ease}
  .bar input::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none}
  .bar input::placeholder{color:${muted}}
  .bar input:focus{border-color:${borderFocus}}
  .bar kbd{position:absolute;right:12px;padding:2px 6px;border-radius:5px;border:1px solid ${border};background:${kbdBg};color:${muted};font:500 11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;pointer-events:none}
  .engines{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;padding:0 2px}
  .engines button{appearance:none;border:1px solid ${border};background:transparent;color:${muted};padding:5px 11px;border-radius:999px;font:500 12px/1.2 ui-sans-serif,system-ui,-apple-system,sans-serif;cursor:pointer;transition:background 100ms ease,color 100ms ease,border-color 100ms ease}
  .engines button:hover{color:${fg};border-color:${borderFocus}}
  .engines button[aria-pressed="true"]{background:${pillActiveBg};color:${pillActiveFg};border-color:${pillActiveBg}}
</style>
</head>
<body>
<main>
  <div class="stack">
    <form class="bar" id="f" autocomplete="off">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7"></circle>
        <path d="m20 20-3.5-3.5"></path>
      </svg>
      <input id="q" type="search" autofocus placeholder="${defaultPlaceholder}" aria-label="Search or enter address">
      <kbd>↵</kbd>
    </form>
    <div class="engines" id="engines" role="group" aria-label="Search engine"></div>
  </div>
</main>
<script>
const ENGINES=${enginesJson};
const DEFAULT_ID=${defaultIdJson};
const KEY=${JSON.stringify(SEARCH_ENGINE_STORAGE_KEY)};
const f=document.getElementById('f');
const q=document.getElementById('q');
const box=document.getElementById('engines');

function readSaved(){
  try{return localStorage.getItem(KEY);}catch{return null;}
}
function writeSaved(id){
  try{localStorage.setItem(KEY,id);}catch{}
}
function findEngine(id){
  return ENGINES.find(e=>e.id===id)||ENGINES.find(e=>e.id===DEFAULT_ID)||ENGINES[0];
}
let active=findEngine(readSaved());
function apply(next,persist,notify){
  active=next;
  if(persist)writeSaved(next.id);
  if(notify)window.postMessage({type:'awrit:set-search-engine',id:next.id},'*');
  q.placeholder='Search '+next.label+' or enter address';
  for(const btn of box.children){
    btn.setAttribute('aria-pressed',btn.dataset.id===next.id?'true':'false');
  }
}
for(let i=0;i<ENGINES.length;i++){
  const e=ENGINES[i];
  const b=document.createElement('button');
  b.type='button';
  b.dataset.id=e.id;
  b.textContent=e.label;
  b.addEventListener('click',()=>{apply(e,true,true);q.focus();});
  box.appendChild(b);
}
apply(active,false,false);
window.__awritSetEngine=function(id){apply(findEngine(id),true,false);};
function focusInput(){if(!box.contains(document.activeElement))q.focus();}
focusInput();
requestAnimationFrame(focusInput);
window.addEventListener('focus',focusInput);
window.addEventListener('pageshow',focusInput);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)focusInput();});

document.addEventListener('keydown',e=>{
  if(e.key!=='Tab'||e.ctrlKey||e.altKey||e.metaKey)return;
  const controls=[q,...box.querySelectorAll('button')];
  const i=controls.indexOf(document.activeElement);
  if(i<0){
    e.preventDefault();
    controls[e.shiftKey?controls.length-1:0].focus();
    return;
  }
  if((e.shiftKey&&i===0)||(!e.shiftKey&&i===controls.length-1)){
    e.preventDefault();
    controls[e.shiftKey?controls.length-1:0].focus();
  }
});

box.addEventListener('keydown',e=>{
  if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
  const i=ENGINES.indexOf(active);
  const next=ENGINES[(i+(e.key==='ArrowRight'?1:ENGINES.length-1))%ENGINES.length];
  e.preventDefault();
  apply(next,true,true);
  box.children[ENGINES.indexOf(next)]?.focus();
});

f.addEventListener('submit',e=>{
  e.preventDefault();
  const v=q.value.trim();
  if(!v)return;
  if(!/\\s/.test(v)&&/^(localhost|127\\.0\\.0\\.1|\\[::1\\])(:\\d+)?(\\/|\\?|#|$)/i.test(v)){location.href='http://'+v;return;}
  if((!/\\s/.test(v)&&/^(?:[a-z][a-z0-9+.-]*:\\/\\/|about:|mailto:)/i.test(v))||/^data:[^,]*,/i.test(v)){location.href=v;return;}
  if(!/\\s/.test(v)&&/^[\\w-]+(\\.[\\w-]+)+(:\\d+)?(\\/|$)/.test(v)){location.href='https://'+v;return;}
  location.href=active.template.replace('%s',encodeURIComponent(v));
});
</script>
</body>
</html>`;
}

export function renderStartPageDataUrl(
  searchTemplate?: string,
  background?: string,
  scheme: 'light' | 'dark' = 'dark',
): string {
  return `data:text/html;charset=utf-8,${encodeURIComponent(
    renderStartPageHtml(searchTemplate, background, scheme),
  )}`;
}

/** Writes start.html into appData when changed so Chromium persists localStorage on file://. */
export function writeStartPageFile(
  appDataDir: string,
  searchTemplate?: string,
  background?: string,
  scheme: 'light' | 'dark' = 'dark',
): string {
  const html = renderStartPageHtml(searchTemplate, background, scheme);
  const filePath = path.join(appDataDir, 'start.html');
  let current: string | undefined;
  try {
    if (existsSync(filePath)) current = readFileSync(filePath, 'utf8');
  } catch {}
  if (current !== html) {
    mkdirSync(appDataDir, { recursive: true });
    writeFileSync(filePath, html, 'utf8');
  }
  return pathToFileURL(filePath).href;
}
