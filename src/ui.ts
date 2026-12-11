export const h = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#14324a"/><path d="M18 20h28M18 32h20M18 44h12" stroke="#f2c14e" stroke-width="6" stroke-linecap="round"/><circle cx="46" cy="44" r="6" fill="#5fc4a8"/></svg>`;
export const faviconSvg = FAVICON;

const CSS = `
:root{--ink:#14202e;--muted:#5b6675;--line:#e3e6ea;--bg:#f7f7f5;--card:#fff;--brand:#14324a;--accent:#0f6e56;--accent-bg:#e3f4ee;--warn:#8a5a00;--warn-bg:#fdf1dc;--bad:#a12b2b;--bad-bg:#fbe7e7;--perp:#a12b2b;--vict:#1f5fa8;--act:#14324a;--radius:12px}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg)}
a{color:var(--accent)}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #f2c14e;outline-offset:2px}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;background:#fff;padding:8px 12px;z-index:9}
header.top{position:sticky;top:0;z-index:5;background:var(--brand);color:#fff}
header.top .in{max-width:1100px;margin:auto;display:flex;align-items:center;gap:16px;padding:10px 16px}
.logo{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:600;white-space:nowrap;font-size:18px}
.logo img{width:28px;height:28px}
nav.main{display:flex;gap:2px;margin-left:auto;align-items:center}
nav.main a.mob{display:none}nav.main details.more{position:relative}nav.main details.more summary{list-style:none;cursor:pointer;color:#dfe7ef;padding:6px 8px;border-radius:8px;font-size:15px}nav.main details.more summary::-webkit-details-marker{display:none}nav.main details.more summary::after{content:' ▾';font-size:12px}
nav.main details.more summary:hover,nav.main details.more summary.on,nav.main details.more[open] summary{background:rgba(255,255,255,.12);color:#fff}nav.main details.more summary:focus-visible{outline:3px solid #fff;outline-offset:2px}
nav.main .mm{position:absolute;right:0;top:calc(100% + 8px);min-width:170px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.18);z-index:9;display:flex;flex-direction:column}nav.main .mm a{color:var(--ink,#14202e);padding:9px 10px}nav.main .mm a:hover,nav.main .mm a[aria-current=page]{background:#eef2f6;color:var(--ink,#14202e)}
nav.main a{color:#dfe7ef;text-decoration:none;padding:6px 8px;border-radius:8px;font-size:15px}
nav.main a[aria-current=page],nav.main a:hover{background:rgba(255,255,255,.12);color:#fff}
.burger{display:none;margin-left:auto;background:none;border:0;color:#fff;font-size:26px;line-height:1;padding:4px 8px;cursor:pointer}
main{max-width:1100px;margin:auto;padding:20px 16px 110px}
h1{font-size:28px;line-height:1.25;margin:8px 0 6px}h2{font-size:21px;margin:30px 0 10px}h3{font-size:17px;margin:18px 0 6px}
.sub{color:var(--muted);margin:0 0 18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:16px 18px;margin:0 0 14px}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
.stat{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:14px 16px}
.stat b{display:block;font-size:28px}.stat span{color:var(--muted);font-size:14px}
.badge{display:inline-block;font-size:13px;padding:2px 9px;border-radius:99px;background:#eef0f3;color:#38414d;white-space:nowrap}
.b-draft{background:var(--warn-bg);color:var(--warn)}.b-approved{background:var(--accent-bg);color:var(--accent)}.b-rejected,.b-dropped,.b-withdrawn{background:var(--bad-bg);color:var(--bad)}
.b-strong{background:var(--accent-bg);color:var(--accent)}.b-partial{background:var(--warn-bg);color:var(--warn)}.b-weak{background:var(--bad-bg);color:var(--bad)}
.s-met{background:var(--accent-bg);color:var(--accent)}.s-partly,.s-unclear{background:var(--warn-bg);color:var(--warn)}.s-missing,.s-not_met{background:var(--bad-bg);color:var(--bad)}.s-not_applicable{background:#eef0f3;color:#38414d}
.v-viable{background:var(--accent-bg);color:var(--accent)}.v-possible{background:#e7eefb;color:#1f4f8f}.v-not_yet{background:var(--warn-bg);color:var(--warn)}.v-unavailable{background:var(--bad-bg);color:var(--bad)}
.r-arguable{background:#e7eefb;color:#1f4f8f}.r-weak{background:var(--warn-bg);color:var(--warn)}.r-not_yet{background:#eef0f3;color:#38414d}
.f-violated{background:var(--bad-bg);color:var(--bad)}.f-not_violated{background:var(--accent-bg);color:var(--accent)}.f-applied,.f-not_examined{background:#eef0f3;color:#38414d}
.elements{list-style:none;padding:0;margin:6px 0 0}.elements li{display:flex;gap:10px;align-items:baseline;padding:5px 0;border-top:1px solid var(--line)}.elements li .badge{min-width:66px;text-align:center}
.warnbox{background:var(--warn-bg);border:1px solid #f0d9a8;border-radius:var(--radius);padding:10px 14px;margin:0 0 12px;font-size:15px}
.b-confirmed{background:var(--accent-bg);color:var(--accent)}.b-credible{background:#e7eefb;color:#1f4f8f}.b-alleged{background:#eef0f3;color:#38414d}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.chip{display:inline-block;margin:2px 4px 2px 0;padding:2px 10px;border-radius:99px;font-size:14px;border:1px solid var(--line);background:#fff;text-decoration:none;color:var(--ink)}
.chip.perpetrator,.chip.commander{border-color:#e9b8b8;background:#fdf3f3}.chip.victim{border-color:#b9cfee;background:#f2f7fd}
.quote{border-left:3px solid #c9d3dd;margin:8px 0;padding:4px 0 4px 12px;color:#2c3744;font-size:15px}
.quote small{display:block;color:var(--muted);font-size:13px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}
th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top;font-size:15px}th{background:#f1f3f5;font-weight:600}
.btn{display:inline-block;border:0;border-radius:10px;padding:10px 16px;font:inherit;font-weight:600;cursor:pointer;text-decoration:none;background:var(--accent);color:#fff}
.btn.ghost{background:#fff;color:var(--ink);border:1px solid var(--line)}.btn.bad{background:var(--bad)}
label{display:block;font-weight:600;margin:14px 0 4px}input,select,textarea{width:100%;font:inherit;padding:10px 12px;border:1px solid #c9ced5;border-radius:10px;background:#fff}
textarea{min-height:140px}.hint{color:var(--muted);font-size:14px;margin:2px 0 0}
.checks li{margin:4px 0}.lvl{display:inline-block;width:62px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.03em}
.lvl.high{color:var(--bad)}.lvl.medium{color:var(--warn)}.lvl.low{color:var(--muted)}
.flags{background:var(--warn-bg);border:1px solid #f0d9a8}
.timeline{list-style:none;padding:0;margin:0;border-left:3px solid #d5dbe1;margin-left:8px}
.timeline li{position:relative;padding:0 0 18px 20px}.timeline li:before{content:"";position:absolute;left:-9px;top:6px;width:15px;height:15px;border-radius:50%;background:var(--brand);border:3px solid var(--bg)}
.timeline .when{font-weight:700}.timeline .where{color:var(--muted)}
.narr p{margin:0 0 14px}.narr sup a{text-decoration:none;font-weight:700}.fn{font-size:14px;color:#38414d}.fn li{margin:0 0 6px}
.net{overflow-x:auto;background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:8px}
.net svg{min-width:760px;width:100%;height:auto;display:block}
.legend{font-size:14px;color:var(--muted);margin:6px 0}.legend i{display:inline-block;width:12px;height:12px;border-radius:3px;margin:0 4px 0 12px;vertical-align:-1px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.row select{width:auto;max-width:100%}
.casetabs{position:sticky;top:60px;z-index:4;display:flex;gap:4px;overflow-x:auto;background:var(--bg);padding:8px 0;margin:18px 0 0;border-bottom:1px solid var(--line)}.casetabs a{white-space:nowrap;padding:8px 12px;border-radius:8px;text-decoration:none;font-size:15px}.casetabs a:hover{background:#e9eef3}
h2[id]{scroll-margin-top:120px}
.grid2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}@media (max-width:600px){.grid2{grid-template-columns:minmax(0,1fr)}}
.toc{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 0}.toc a{font-size:14px}
footer.site{max-width:1100px;margin:auto;padding:24px 16px 120px;color:var(--muted);font-size:14px;border-top:1px solid var(--line)}
nav.bottom{display:none}
.btn.busy{pointer-events:none;opacity:.85}.btn.busy::before{content:'';display:inline-block;width:.9em;height:.9em;margin-right:.5em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;vertical-align:-.12em;animation:spin .7s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.jobs{max-width:1100px;margin:10px auto 0;padding:0 16px}.jobs div{display:flex;gap:10px;align-items:center;background:var(--warn-bg);border:1px solid var(--line);border-radius:10px;padding:9px 14px;margin-bottom:6px;font-size:15px}.jobs .sp{flex:none;width:1em;height:1em;border:2px solid var(--ink);border-right-color:transparent;border-radius:50%;animation:spin .8s linear infinite}.jobs .bad{border-color:var(--bad)}.jobs .ok{border-color:var(--accent)}
@media (prefers-reduced-motion:reduce){.btn.busy::before,.jobs .sp{animation-duration:4s}}
.vq.ok{color:var(--accent)}.vq.bad{color:var(--bad);font-weight:700}
.keep{display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:600;color:var(--accent);background:#e8f3ef;border-radius:999px;padding:3px 10px;margin:0 6px 0 0;cursor:pointer}.keep input{width:auto;margin:0}.keep.big{font-size:15px;vertical-align:middle}
.outrec{opacity:.6}.outrec strong{text-decoration:line-through}
.sticky-approve{position:sticky;bottom:12px;z-index:3;box-shadow:0 8px 24px rgba(0,0,0,.12)}
.cl{break-inside:avoid;border-top:1px solid var(--line);padding-top:12px;margin-top:18px}.cl ol,.cl ul{list-style:none;padding-left:0}.cl li{margin:0 0 8px;padding-left:28px;position:relative}.cl .box{position:absolute;left:0;top:3px;width:16px;height:16px;border:2px solid #5b6675;border-radius:3px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.chip{display:inline-block;font-size:13px;line-height:1.3;padding:3px 9px;margin:2px 2px 2px 0;border-radius:999px;background:#eef2f6;color:var(--brand);text-decoration:none;border:1px solid #d5dde6}a.chip:hover{background:#e2e9f0}
.safe{position:relative;flex:none}.safe summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:6px;min-height:44px;padding:0 12px;border-radius:8px;color:#fff;font-weight:600;font-size:15px;border:1px solid rgba(255,255,255,.55)}
.safe summary::-webkit-details-marker{display:none}.safe summary:focus-visible{outline:3px solid #fff;outline-offset:2px}.safe[open] summary{background:rgba(255,255,255,.14)}
.safe .menu{position:absolute;right:0;top:calc(100% + 8px);width:300px;max-width:calc(100vw - 24px);background:#fff;color:var(--ink,#14202e);border:1px solid var(--line);border-radius:10px;padding:14px;box-shadow:0 8px 24px rgba(0,0,0,.18);z-index:9}
.safe .menu p{margin:0 0 10px;font-size:14px}.safe .menu .btn{display:block;text-align:center}.safe .menu h2{font-size:15px;margin:0 0 6px}.safe .menu hr{border:0;border-top:1px solid var(--line);margin:12px 0}
.safe .menu ul{list-style:none;padding:0;margin:0 0 10px;font-size:14px}.safe .menu li{display:flex;gap:6px;align-items:flex-start;margin:0 0 6px}
.ai-s,.ai-p{display:inline-flex;align-items:center;gap:4px;font-size:13px;font-weight:600;padding:2px 9px;border-radius:99px;white-space:nowrap}
.ai-s{background:#e3f1ec;color:#0f5c44}.ai-p{background:#fbefd9;color:#7a4f00}
.aipick{border:0;padding:0;margin:14px 0 0}.aipick legend{font-weight:600;padding:0;margin-bottom:6px}
.aipick .opts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.aipick label.opt{display:flex;gap:10px;align-items:flex-start;margin:0;padding:12px;border:2px solid var(--line);border-radius:10px;cursor:pointer;font-weight:400}
.aipick label.opt input{width:auto;margin:4px 0 0}.aipick label.opt strong{display:block}.aipick label.opt:has(input:checked){border-color:var(--brand);background:#f3f7fa}
.aipick label.opt:has(input:focus-visible){outline:3px solid var(--brand);outline-offset:2px}
.aiset{display:inline-block;position:relative}.aiset summary{list-style:none;cursor:pointer}.aiset summary::-webkit-details-marker{display:none}
.aiset{margin-top:4px}.aiset .pop{margin-top:8px;padding:12px;border:1px solid var(--line);border-radius:10px;background:#fff;max-width:340px;font-size:14px}.aiset .pop p{margin:0 0 8px}
@media (max-width:560px){.aipick .opts{grid-template-columns:1fr}}
@media (max-width:760px){
 nav.main{display:none;position:absolute;top:100%;left:0;right:0;flex-direction:column;background:var(--brand);padding:8px}
 nav.main.open{display:flex;align-items:stretch}.burger{display:block}nav.main details.more{display:none}nav.main a.mob{display:block}nav.main a{padding:10px 12px}
 .safe{order:1;margin-left:auto}.burger{order:2;margin-left:4px}.safe summary{padding:0 12px}
 h1{font-size:23px}
 @media (max-width:430px){.safe .sl{display:none}}
 nav.bottom{display:flex;position:fixed;bottom:0;left:0;right:0;z-index:6;background:#fff;border-top:1px solid var(--line);justify-content:space-around;padding:6px 0 calc(6px + env(safe-area-inset-bottom))}
 nav.bottom a{display:flex;flex-direction:column;align-items:center;font-size:12px;color:var(--muted);text-decoration:none;min-width:60px;padding:4px}
 nav.bottom a span{font-size:20px;line-height:1.1}nav.bottom a[aria-current=page]{color:var(--accent);font-weight:700}
 main table{display:block;overflow-x:auto;max-width:100%;position:relative}th,td{padding:8px;min-width:84px}td:first-child,th:first-child{min-width:150px}main .card table td,main .card table th{min-width:0}
}
.casetabs a[aria-current=true]{background:var(--brand);color:#fff}.tabpane[hidden]{display:none}.tabpane>h2:first-child{margin-top:18px}
.next{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:18px 0 8px}.next a.step{display:flex;gap:12px;align-items:flex-start;padding:16px;border:1px solid var(--line);border-radius:12px;background:#fff;text-decoration:none;color:var(--ink,#14202e)}
.next a.step:hover{border-color:var(--brand)}.next a.step.go{border:2px solid var(--accent);background:var(--accent-bg)}.next .num{flex:none;width:30px;height:30px;border-radius:50%;background:var(--brand);color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center}
.next strong{display:block;font-size:17px}.next span.d{font-size:14px;color:var(--muted)}
.grid.small .stat{padding:10px 14px}.grid.small .stat b{font-size:20px}
details.fold{margin:14px 0}details.fold>summary{cursor:pointer;font-weight:600;padding:10px 0}details.fold[open]>summary{margin-bottom:4px}
@media (max-width:760px){.next{grid-template-columns:1fr}}
.how7{list-style:none;counter-reset:h;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;padding:0;margin:8px 0 10px}.how7 li{counter-increment:h;background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px;font-size:13.5px;line-height:1.4}.how7 li::before{content:counter(h);display:flex;width:24px;height:24px;border-radius:50%;background:var(--accent);color:#fff;font-weight:700;align-items:center;justify-content:center;margin-bottom:6px;font-size:13px}.how7 li.you{background:#fff8e1;border-color:#f0d58a}.how7 li.you::before{background:var(--brand)}.how7 b{display:block}
@media (max-width:900px){.how7{grid-template-columns:repeat(2,minmax(0,1fr))}}
.revnav{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:14px 0;padding:10px 12px;background:#fff;border:1px solid var(--line);border-radius:10px}.revnav strong{margin-right:auto}.revstep[hidden]{display:none}
@media print{.tabpane[hidden],.revstep[hidden]{display:block!important}.revnav{display:none}}
@media print{header.top,nav.bottom,footer.site,.noprint{display:none!important}main{padding:0}body{background:#fff}.card{border:0;padding:0}}
`;

const NAV = [['/', 'Home', '⌂'], ['/upload', 'Hand in', '＋'], ['/events', 'Events', '▤'], ['/cases', 'Cases', '▣'], ['/actors', 'People', '◉'], ['/law', 'Law', '§'], ['/search', 'Search', '⌕'], ['/admin', 'Admin', '⚙'], ['/account', 'Account', '☺'], ['/help', 'Help', '?']];
const MORE = ['/law', '/admin', '/account', '/help'];
const BOTTOM = NAV.filter(n => !MORE.includes(n[0]) && n[0] !== '/actors');

// The public demo: read-only, example data, no kill switch.
let DEMO = false;
export const setDemo = (v: boolean) => { DEMO = v; };
// The safety menu in the header: which AIs this workspace has, and the kill switch.
type AiBar = { both: boolean; locked: boolean; admin: boolean; secModel: string; mainModel: string; oneModel: string; fallback: 'secure' | 'powerful' } | null;
let AIBAR: AiBar = null;
export const setAiBar = (v: AiBar) => { AIBAR = v; };
export const LOCK_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M8 1a3.5 3.5 0 0 0-3.5 3.5V7H4a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-.5V4.5A3.5 3.5 0 0 0 8 1zm-2 3.500a2 2 0 1 1 4 0V7H6z"/></svg>';
export const BOLT_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M9.500 1 3 9h4l-.500 6L13 7H9z"/></svg>';
const SHIELD_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M8 1 2.5 3v4.200C2.500 10.700 4.800 13.700 8 15c3.200-1.300 5.500-4.300 5.500-7.800V3zm0 1.600 4 1.450v3.150c0 2.700-1.650 5.100-4 6.250z"/></svg>';
function safetyMenu() {
  if (DEMO) return '';
  const a = AIBAR;
  const ai = !a ? '' : a.locked ? `<h2>The AI</h2><p>${LOCK_SVG} This workspace is locked to the secure AI. Every document goes to it.</p>`
    : a.both ? `<h2>Two AIs</h2><p>Each document is set to one of them when it's handed in, and you can change it later.</p><ul><li><span class="ai-s">${LOCK_SVG} Secure</span><span>for sensitive material<br><span class="hint" style="word-break:break-all">${h(a.secModel)}</span></span></li><li><span class="ai-p">${BOLT_SVG} Powerful</span><span>for public or training material<br><span class="hint" style="word-break:break-all">${h(a.mainModel)}</span></span></li></ul><p class="hint">A case, or anything that reads several documents, uses the secure AI as soon as one of them is sensitive.</p>`
    : `<h2>The AI</h2><p class="hint" style="word-break:break-all">${h(a.oneModel)}</p>`;
  const more = a?.admin ? `<p><a href="/admin/ai">AI settings…</a></p>` : '';
  return `<details class="safe"><summary aria-label="Safety: the AI and the kill switch">${SHIELD_SVG}<span class="sl">Safety</span></summary><div class="menu">${ai}${more}${ai || more ? '<hr>' : ''}<h2>Kill switch</h2><p>Deletes every record and file in this workspace.</p>${a && !a.admin ? '<p class="hint">Only an administrator can use it. In an emergency, call one.</p>' : '<a class="btn bad" href="/admin/wipe">Delete everything…</a>'}</div></details>`;
}
// The AI a document is set to, as a small tag. With the change form when there are two AIs to choose from.
export function aiTag(s: { id: string; ai_mode?: string | null }, editable = true) {
  const a = AIBAR;
  if (DEMO || !a || !a.both) return '';
  const sec = (s.ai_mode === 'powerful' ? 'powerful' : s.ai_mode === 'secure' ? 'secure' : a.fallback) === 'secure';
  const tag = sec ? `<span class="ai-s">${LOCK_SVG} Secure AI</span>` : `<span class="ai-p">${BOLT_SVG} Powerful AI</span>`;
  if (!editable) return tag;
  const form = sec ? `<form method="post" action="/sources/${h(s.id)}/ai"><input type="hidden" name="mode" value="powerful"><p>Send this document to the powerful AI from now on.</p><label style="display:flex;gap:8px;align-items:flex-start;font-weight:400"><input type="checkbox" name="public" value="1" required style="width:auto;margin-top:4px"> <span>This is public material, or for training.</span></label><p style="margin:8px 0 0"><button class="btn ghost">Use the powerful AI</button></p></form>`
    : `<form method="post" action="/sources/${h(s.id)}/ai"><input type="hidden" name="mode" value="secure"><p>Send this document to the secure AI from now on.</p><button class="btn ghost">Use the secure AI</button></form>`;
  return `<details class="aiset"><summary title="Change which AI reads this document">${tag} <span class="hint">change</span></summary><div class="pop">${form}<p class="hint" style="margin-top:8px">What was already sent stays with that AI's provider.</p></div></details>`;
}
// The choice at hand-in: secure unless the person says otherwise.
export function aiPicker() {
  const a = AIBAR;
  if (DEMO || !a || !a.both) return a?.locked ? `<p class="hint">${LOCK_SVG} This workspace sends everything to the secure AI.</p>` : '';
  return `<fieldset class="aipick"><legend>Which AI may read it?</legend><div class="opts">
<label class="opt"><input type="radio" name="ai_mode" value="secure" checked><span><strong>${LOCK_SVG} Secure AI</strong>Sensitive material: testimonies, names, anything that could put someone at risk.</span></label>
<label class="opt"><input type="radio" name="ai_mode" value="powerful"><span><strong>${BOLT_SVG} Powerful AI</strong>Public material or training: published reports, press releases, court decisions.</span></label>
</div><p class="hint">Choosing the powerful AI means you confirm this is public material, or for training. If this goes in a case with sensitive documents, the case's analyses still use the secure AI.</p></fieldset><p></p>`;
}
export function page(title: string, body: string, path = '/', org = 'Evidence Desk') {
  const cur = (href: string) => (href === '/' ? path === '/' : path.startsWith(href)) ? ' aria-current="page"' : '';
  const links0 = NAV.filter(n => !DEMO || (n[0] !== '/admin' && n[0] !== '/upload' && n[0] !== '/account')).filter(n => n[0] !== '/admin' || !AIBAR || AIBAR.admin);
  const a = ([href, label]: string[], cls = '') => `<a href="${href}"${cls ? ` class="${cls}"` : ''}${cur(href)}>${label}</a>`;
  const main = links0.filter(n => !MORE.includes(n[0])), more = links0.filter(n => MORE.includes(n[0]));
  const links = main.map(n => a(n)).join('') + (more.length ? `<details class="more"><summary${more.some(n => cur(n[0])) ? ' class="on"' : ''}>More</summary><div class="mm">${more.map(n => a(n)).join('')}</div></details>${more.map(n => a(n, 'mob')).join('')}` : '');
  const bottom = BOTTOM.filter(n => !DEMO || n[0] !== '/upload').map(([href, label, icon]) => `<a href="${href}"${cur(href)}><span aria-hidden="true">${icon}</span>${label}</a>`).join('');
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${h(title)} · ${h(org)}</title>
<meta name="robots" content="noindex,nofollow">
<meta name="description" content="Human rights documentation: ingest testimonies, check what is missing, see who did what to whom.">
<meta property="og:title" content="${h(title)} · ${h(org)}"><meta property="og:type" content="website">
<meta property="og:description" content="Human rights documentation workspace."><meta name="twitter:card" content="summary">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="theme-color" content="#14324a">
<style>${CSS}</style></head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="in"><a class="logo" href="/"><img src="/favicon.svg" alt="" width="28" height="28">${h(org)}</a>
<button class="burger" aria-label="Menu" aria-expanded="false" aria-controls="mainnav" onclick="const n=document.getElementById('mainnav');const o=n.classList.toggle('open');this.setAttribute('aria-expanded',o)">☰</button>
<nav class="main" id="mainnav" aria-label="Main">${links}</nav>
${safetyMenu()}</div></header>
<div id="jobs" class="jobs noprint" role="status" aria-live="polite" hidden></div>
<main id="main">${DEMO ? '<div class="card" role="note" style="background:var(--warn-bg);margin-bottom:16px"><strong>Public demo.</strong> Two public examples, read-only: a Human Rights Watch release on Goma and an African Commission decision. Buttons that change things are switched off, and no AI runs here. <a href="https://evidencedesk.org/install/">Install your own</a></div>' : ''}${body}</main>
<footer class="site"><p>${h(org)} · ${DEMO ? 'public demo with example data' : 'private workspace, not indexed by search engines'} · <a href="/help">Help</a> · <a href="/accessibility">Accessibility statement</a></p></footer>
<script>
/* Tabs: each link in .casetabs that points to a heading on the page turns that heading and what follows it into one tab. */
(function(){var nav=document.querySelector('nav.casetabs');if(!nav)return;var links=[].slice.call(nav.querySelectorAll('a[href^="#"]')).filter(function(a){return document.getElementById(a.getAttribute('href').slice(1))});if(links.length<2)return;
var ids=links.map(function(a){return a.getAttribute('href').slice(1)}),panes={};
ids.forEach(function(id){var hd=document.getElementById(id),d=document.createElement('div');d.className='tabpane';d.setAttribute('data-tab',id);hd.parentNode.insertBefore(d,hd);var n=hd;while(n&&!(n!==hd&&((n.id&&ids.indexOf(n.id)>-1)||(n.classList&&n.classList.contains('tabpane'))))){var nx=n.nextSibling;d.appendChild(n);n=nx}panes[id]=d});
function show(jump){var id=decodeURIComponent(location.hash.slice(1)),t=id&&document.getElementById(id),p=t&&t.closest('.tabpane'),cur=p?p.getAttribute('data-tab'):ids[0];
for(var k in panes)panes[k].hidden=k!==cur;links.forEach(function(a){a.setAttribute('aria-current',a.getAttribute('href')==='#'+cur?'true':'false')});
if(jump&&t){(t.id===cur?nav:t).scrollIntoView()}}
addEventListener('hashchange',function(){show(true)});show(!!location.hash)})();
</script>
<script>
/* Checking a draft: one event at a time, with Previous and Next. "Show all" puts them back on one page. */
(function(){var st=[].slice.call(document.querySelectorAll('.revstep'));if(st.length<2)return;var i=0,all=false;
function bar(){var d=document.createElement('div');d.className='revnav noprint';d.innerHTML='<strong></strong><button type="button" class="btn ghost" data-d="-1">Previous</button><button type="button" class="btn" data-d="1">Next event</button><button type="button" class="btn ghost" data-d="0">Show all</button>';
d.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var k=+b.getAttribute('data-d');if(k===0){all=!all}else{i=Math.max(0,Math.min(st.length-1,i+k))}show(true)});return d}
var top=bar(),bot=bar();st[0].parentNode.insertBefore(top,st[0]);st[st.length-1].parentNode.insertBefore(bot,st[st.length-1].nextSibling);
function show(jump){st.forEach(function(s,k){s.hidden=!all&&k!==i});[top,bot].forEach(function(b){b.querySelector('strong').textContent=all?'All '+st.length+' events':'Event '+(i+1)+' of '+st.length;
b.querySelector('[data-d="-1"]').disabled=all||i===0;var n=b.querySelector('[data-d="1"]');n.disabled=all||i===st.length-1;n.className=i===st.length-1?'btn ghost':'btn';b.querySelector('[data-d="0"]').textContent=all?'One at a time':'Show all'});
if(jump)top.scrollIntoView({block:'center'})}
show(false)})();
</script>
<script>
/* A wheel inside the button that was pressed, so a click always shows that something is happening. */
document.addEventListener('submit', function (e) { var b = e.submitter || e.target.querySelector('button'); if (b) { b.classList.add('busy'); b.setAttribute('aria-busy', 'true'); setTimeout(function () { b.disabled = true; }, 0); } });
window.addEventListener('pageshow', function () { document.querySelectorAll('.btn.busy').forEach(function (b) { b.classList.remove('busy'); b.disabled = false; b.removeAttribute('aria-busy'); }); });
/* Status bar: what the AI is doing in the background, when it finishes and when it fails. */
(function () {
  var bar = document.getElementById('jobs'); if (!bar) return;
  var NAMES = { code: 'Reading and coding a source', review: 'Checking what is missing', narrative: 'Writing the narrative', legal: 'Legal analysis of an event', case_legal: 'Legal analysis of the case', submission: 'Drafting the submission', case_narrative: 'Writing the case narrative', recheck: 'Checking the quotes against the file', suggest_cases: 'Grouping events into cases' };
  var seen = {}, finished = [];
  function row(cls, text, link, linkText) { var d = document.createElement('div'); if (cls === 'sp') { var s = document.createElement('span'); s.className = 'sp'; d.appendChild(s); } else d.className = cls; var t = document.createElement('span'); t.textContent = text; d.appendChild(t); if (link) { var a = document.createElement('a'); a.href = link; a.textContent = linkText; d.appendChild(a); } return d; }
  function mins(s) { return s < 60 ? 'just started' : Math.floor(s / 60) + ' min'; }
  function tick() {
    fetch('/jobs.json', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
      var act = [], fail = [], now = {};
      d.jobs.forEach(function (j) { now[j.id] = j.status; if (j.status === 'failed') fail.push(j); else if (j.status !== 'done') act.push(j); });
      Object.keys(seen).forEach(function (id) { if (now[id] === 'done' || now[id] === undefined) { finished.push(seen[id]); delete seen[id]; } else if (now[id] === 'failed') delete seen[id]; });
      act.forEach(function (j) { seen[j.id] = j; });
      var here = finished.filter(function (j) { return j.target && j.target.split('#')[0] === location.pathname; });
      var typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
      if (here.length && !typing) { location.replace(here[0].target.split('#')[0] + (here[0].target.indexOf('#') > -1 ? '#' + here[0].target.split('#')[1] : '')); if (here[0].target.indexOf('#') > -1) location.reload(); return; }
      bar.textContent = '';
      act.forEach(function (j) { bar.appendChild(row('sp', (NAMES[j.kind] || 'Working') + (j.status === 'retrying' ? ': a first try failed, trying again' : j.status === 'queued' ? ': waiting to start' : j.progress ? '. ' + j.progress.replace(/\\.$/, '') : ': working') + ' (' + mins(j.secs) + '). You can leave this page.', '', '')); });
      finished.forEach(function (j) { bar.appendChild(row('ok', (NAMES[j.kind] || 'Work') + ' is finished.', j.target || '/', 'See it')); });
      fail.forEach(function (j) { bar.appendChild(row('bad', (NAMES[j.kind] || 'Work') + ' failed: ' + (j.error || 'no reason given'), '', '')); });
      bar.hidden = !(act.length || finished.length || fail.length);
      setTimeout(tick, act.length ? 5000 : 30000);
    }).catch(function () { setTimeout(tick, 30000); });
  }
  tick();
})();
</script>
<nav class="bottom" aria-label="Quick links">${bottom}</nav>
</body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

export const badge = (v: string, prefix = 'b-') => v ? `<span class="badge ${prefix}${h(v)}">${h(v)}</span>` : '';
export const actLabel = (a: any) => a.act_label || String(a.act_type || '').replace(/_/g, ' ');
export const who = (p: any) => `<a class="chip ${h(p.role)}" href="/actors/${h(p.actor_id)}">${h(p.name)}<span class="hint" style="display:inline"> · ${h(p.role_detail || p.role)}</span></a>`;
const vq = (e: any) => e.verified === 1 ? ' · <span class="vq ok">matches the source word for word</span>' : e.verified === 0 ? ' · <span class="vq bad">not found word for word in the source: check it</span>' : ' · <span class="vq">not checked automatically</span>';
export const quote = (e: any) => `<blockquote class="quote">“${h(e.quote)}”<small>${h(e.source_title || '')}${e.locator ? ' · ' + h(e.locator) : ''}${e.evidence_kind ? ' · ' + h(e.evidence_kind) : ''}${vq(e)}</small></blockquote>`;
// Only web links are ever rendered as links
export const safeUrl = (u: any) => /^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '';

export function checksList(checks: any[]) {
  if (!checks.length) return '<p>No gaps found by the automatic checks.</p>';
  const order = { high: 0, medium: 1, low: 2 } as any;
  // Group the same gap across acts, so a case with ten acts shows one line per gap
  const groups = new Map<string, { level: string; check: string; acts: string[] }>();
  for (const c of checks) {
    const key = c.check.replace(/: ".*$/, '').replace(/ \(.*\)$/, '');
    const g = groups.get(key) || { level: c.level, check: key, acts: [] as string[] };
    if (c.act) g.acts.push(c.act + (key !== c.check ? ` (${c.check.slice(key.length).replace(/^: /, '').replace(/^ /, '')})` : ''));
    groups.set(key, g);
  }
  return `<ul class="checks">${[...groups.values()].sort((a, b) => order[a.level] - order[b.level] || b.acts.length - a.acts.length).map(g =>
    `<li><span class="lvl ${g.level}">${g.level}</span><strong>${h(g.check)}</strong>${g.acts.length ? ` <span class="hint" style="display:inline">· ${g.acts.length} act${g.acts.length > 1 ? 's' : ''}</span><details style="margin:2px 0 0 62px"><summary class="hint">Which</summary><ul>${g.acts.map(a => `<li>${h(a)}</li>`).join('')}</ul></details>` : ''}</li>`).join('')}</ul>`;
}

// Who → did what → to whom: perpetrators left, acts centre (by date), victims right
export function networkSvg(acts: any[]) {
  if (!acts.length) return '';
  const W = 960, rowH = 64, top = 46;
  const H = top + acts.length * rowH + 20;
  const left = new Map<string, { name: string; kind: string; idx: number[] }>(), right = new Map<string, { name: string; kind: string; idx: number[] }>();
  acts.forEach((a, i) => a.participants.forEach((p: any) => {
    const m = (p.role === 'perpetrator' || p.role === 'commander') ? left : p.role === 'victim' ? right : null;
    if (!m) return;
    if (!m.has(p.actor_id)) m.set(p.actor_id, { name: p.name, kind: p.kind, idx: [] });
    m.get(p.actor_id)!.idx.push(i);
  }));
  const place = (m: Map<string, any>) => {
    const arr = [...m.entries()].map(([id, v]) => ({ id, ...v, want: top + (v.idx.reduce((s: number, x: number) => s + x, 0) / v.idx.length) * rowH + rowH / 2 }));
    arr.sort((a, b) => a.want - b.want);
    const gap = Math.max(40, Math.min(rowH, (H - top) / Math.max(arr.length, 1)));
    let y = top + 20;
    for (const n of arr) { n.y = Math.max(n.want, y); y = n.y + gap; }
    const over = y - gap - (H - 24); if (over > 0) arr.forEach(n => n.y -= over * (n.y - top) / (H - top));
    return new Map(arr.map(n => [n.id, n]));
  };
  const L = place(left), R = place(right);
  const cut = (s: string, n: number) => s.length > n ? s.slice(0, n - 1) + '…' : s;
  const ax = 360, aw = 240;
  let lines = '', nodes = '';
  acts.forEach((a, i) => {
    const y = top + i * rowH + rowH / 2;
    a.participants.forEach((p: any) => {
      if (L.has(p.actor_id) && (p.role === 'perpetrator' || p.role === 'commander')) {
        const n = L.get(p.actor_id); lines += `<path d="M232 ${n.y} C300 ${n.y},${ax - 60} ${y},${ax} ${y}" fill="none" stroke="#c0392b" stroke-opacity=".55" stroke-width="1.6" ${p.role === 'commander' ? 'stroke-dasharray="5 4"' : ''}/>`;
      }
      if (R.has(p.actor_id) && p.role === 'victim') {
        const n = R.get(p.actor_id); lines += `<path d="M${ax + aw} ${y} C${ax + aw + 60} ${y},660 ${n.y},728 ${n.y}" fill="none" stroke="#1f5fa8" stroke-opacity=".55" stroke-width="1.6"/>`;
      }
    });
    nodes += `<g><rect x="${ax}" y="${y - 24}" width="${aw}" height="48" rx="9" fill="#14324a"/><text x="${ax + 12}" y="${y - 4}" fill="#fff" font-size="14" font-weight="600">${h(cut(actLabel(a), 30))}</text><text x="${ax + 12}" y="${y + 14}" fill="#c9d6e2" font-size="12">${h(cut([a.date_text, a.place_name].filter(Boolean).join(' · ') || 'date unknown', 36))}</text></g>`;
  });
  L.forEach(n => { nodes += `<g><rect x="12" y="${n.y - 18}" width="220" height="36" rx="18" fill="#fdf3f3" stroke="#e3a5a5"/><text x="26" y="${n.y + 5}" font-size="13" fill="#7a1f1f">${h(cut(n.name, 28))}</text></g>`; });
  R.forEach(n => { nodes += `<g><rect x="728" y="${n.y - 18}" width="220" height="36" rx="18" fill="#f2f7fd" stroke="#a9c3e8"/><text x="742" y="${n.y + 5}" font-size="13" fill="#173f73">${h(cut(n.name, 28))}</text></g>`; });
  const head = `<text x="122" y="24" text-anchor="middle" font-size="13" font-weight="700" fill="#5b6675">WHO</text><text x="${ax + aw / 2}" y="24" text-anchor="middle" font-size="13" font-weight="700" fill="#5b6675">DID WHAT · WHEN · WHERE</text><text x="838" y="24" text-anchor="middle" font-size="13" font-weight="700" fill="#5b6675">TO WHOM</text>`;
  return `<div class="net"><svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="nett"><title id="nett">Who did what to whom: perpetrators on the left, acts in date order in the centre, victims on the right</title>${head}${lines}${nodes}</svg></div>
<p class="legend"><i style="background:#fdf3f3;border:1px solid #e3a5a5"></i>Perpetrator or commander (dashed line = gave orders)<i style="background:#14324a"></i>Act<i style="background:#f2f7fd;border:1px solid #a9c3e8"></i>Victim</p>`;
}

// Automatic narrative from the records, every sentence footnoted
export function autoNarrative(acts: any[]) {
  const notes: any[] = [];
  const paras = acts.map(a => {
    const perps = a.participants.filter((p: any) => p.role === 'perpetrator' || p.role === 'commander');
    const vics = a.participants.filter((p: any) => p.role === 'victim');
    const wits = a.participants.filter((p: any) => p.role === 'witness');
    const refs = a.evidence.map((e: any) => { notes.push(e); return `<sup><a href="#fn${notes.length}" id="r${notes.length}">${notes.length}</a></sup>`; }).join('');
    const when = a.date_text ? `${h(a.date_text)}` : 'On a date not yet established';
    const where = a.place_name ? ` in ${h(a.place_name)}` : '';
    const by = perps.length ? perps.map((p: any) => `${h(p.name)}${p.role === 'commander' ? ' (ordering)' : ''}`).join(' and ') : 'unidentified perpetrators';
    const to = vics.length ? vics.map((p: any) => h(p.name)).join(', ') : 'victims not yet recorded';
    const conf = a.confidence === 'confirmed' ? '' : ` <em>(${h(a.confidence)})</em>`;
    return `<p><strong>${when}${where}.</strong> ${h(actLabel(a))} by ${by}, against ${to}.${conf} ${h(a.description || '')}${wits.length ? ` Witnesses: ${wits.map((w: any) => h(w.name)).join(', ')}.` : ''}${refs}</p>`;
  }).join('');
  const fns = notes.map((e, i) => `<li id="fn${i + 1}">“${h(e.quote)}” <span class="hint" style="display:inline">${h(e.source_title)}${e.locator ? ', ' + h(e.locator) : ''}</span> <a href="#r${i + 1}" aria-label="Back to text">↩</a></li>`).join('');
  return `<div class="narr">${paras}</div><ol class="fn">${fns}</ol>`;
}

export const staleNote = (x: any, what: string) => x?.stale ? `<div class="warnbox"><strong>Out of date.</strong> A source this ${what} drew on has since been deleted. Run it again before you use it.</div>` : '';

export function savedNarrative(n: any) {
  const body = h(n.body).split(/\n\s*\n/).map((p: string) => `<p>${p.replace(/\[\^(\d+)\]/g, '<sup><a href="#sfn$1" id="sr$1">$1</a></sup>')}</p>`).join('');
  const fns = (n.footnotes || []).map((f: any) => `<li id="sfn${f.n}" value="${f.n}">“${h(f.quote)}” <span class="hint" style="display:inline">${h(f.source_title || '')}${f.locator ? ', ' + h(f.locator) : ''}</span> <a href="#sr${f.n}" aria-label="Back to text">↩</a></li>`).join('');
  return `${staleNote(n, 'narrative')}<div class="narr">${body}</div><ol class="fn">${fns}</ol>`;
}

const pretty = (v: string) => String(v || '').replace(/_/g, ' ');
const tag = (v: string, prefix: string) => v ? `<span class="badge ${prefix}${h(v)}">${h(pretty(v))}</span>` : '';

const arr = (x: any): any[] => Array.isArray(x) ? x : x == null || x === '' ? [] : [x];
export function legalSection(la: any) {
  if (!la) return '<p class="hint">No legal analysis yet.</p>';
  const a = la.analysis;
  return `${staleNote(la, 'analysis')}<div class="warnbox"><strong>Draft for a lawyer, not legal advice.</strong> Check every qualification, forum and admissibility point with counsel before anything is filed.</div>
<div class="card"><h3 style="margin-top:0">Facts</h3><p>${h(a.facts_summary)}</p>${a.context ? `<h3>Context</h3><p>${h(a.context)}</p>` : ''}<p class="hint">Prepared by ${h(la.created_by)} via ${h(la.via)} · ${h(la.created_at)}</p></div>
<h3>Legal qualification</h3>
${arr(a.qualifications).map((q: any) => `<div class="card"><div class="row"><strong>${h(q.qualification)}</strong><span class="badge">${h(q.instrument)}, ${h(q.provision)}</span></div><p class="hint" style="margin:2px 0 0">${h(q.acts)}</p>
<ul class="elements">${arr(q.elements).map((e: any) => `<li>${tag(e.status, 's-')}<span><strong>${h(e.element)}</strong>${e.basis ? `<br><span class="hint">${h(e.basis)}</span>` : ''}</span></li>`).join('')}</ul></div>`).join('')}
${a.responsibility?.length ? `<h3>Responsibility</h3><table><thead><tr><th>Who</th><th>Type</th><th>Status</th><th>Basis</th></tr></thead><tbody>${arr(a.responsibility).map((r: any) => `<tr><td>${h(r.subject)}</td><td>${h(pretty(r.type))}</td><td>${tag(r.status, 'r-')}</td><td>${h(r.basis || '')}</td></tr>`).join('')}</tbody></table>` : ''}
<h3>Where it could go</h3>
${arr(a.forums).map((f: any) => `<div class="card"><div class="row"><strong>${h(f.forum)}</strong>${tag(f.verdict, 'v-')}</div>${f.jurisdiction ? `<p style="margin:6px 0">${h(f.jurisdiction)}</p>` : ''}
${f.admissibility?.length ? `<ul class="elements">${arr(f.admissibility).map((t: any) => `<li>${tag(t.status, 's-')}<span><strong>${h(t.test)}</strong>${t.note ? `<br><span class="hint">${h(t.note)}</span>` : ''}</span></li>`).join('')}</ul>` : ''}
${f.next_step ? `<p style="margin:8px 0 0"><strong>Next step:</strong> ${h(f.next_step)}</p>` : ''}</div>`).join('')}
${a.law_cited?.length ? `<h3>Law relied on</h3><p class="hint">Quoted from the law library that ships with this workspace. Each quote is compared with the article as stored in the library.</p>${arr(a.law_cited).map((c: any) => `<div class="card"><div class="row"><strong><a href="/law/${h(c.instrument_id)}#art-${h(c.article)}">${h(c.instrument)}, ${h((c.unit || 'Article').toLowerCase())} ${h(c.article)}</a></strong>${c.heading ? `<span class="hint">${h(c.heading)}</span>` : ''}</div>${c.quote ? `<blockquote>“${h(c.quote)}”</blockquote><p class="vq ${c.verified === 1 ? 'ok' : c.verified === 0 ? 'bad' : ''}">${c.verified === 1 ? 'matches the article word for word' : c.verified === 0 ? 'not found word for word in the article: read the article itself' : 'not checked'}</p>` : ''}${c.used_for ? `<p class="hint" style="margin:4px 0 0">Used for: ${h(c.used_for)}</p>` : ''}</div>`).join('')}` : ''}
${a.removed_law ? `<p class="hint">${h(a.removed_law)} cited article${a.removed_law > 1 ? 's were' : ' was'} removed because ${a.removed_law > 1 ? 'they are' : 'it is'} not in the law selected for this workspace or case.</p>` : ''}
${a.law_library ? `<p class="hint">Law library used: ${a.law_library.length ? arr(a.law_library).map(h).join(', ') : 'none selected'}. <a href="/law">Change the selection</a></p>` : ''}
${a.removed_precedents ? `<p class="hint">${h(a.removed_precedents)} cited decision${a.removed_precedents > 1 ? 's were' : ' was'} removed because ${a.removed_precedents > 1 ? 'they are' : 'it is'} not in your database.</p>` : ''}${a.precedents?.length ? `<h3>Precedents in the database</h3>${arr(a.precedents).map((p: any) => `<div class="card"><strong>${p.decision_id ? `<a href="/decisions/${h(p.decision_id)}">${h(p.title)}</a>` : h(p.title)}</strong><p style="margin:6px 0 0">${h(p.relevance)}</p>${p.distinguish ? `<p class="hint" style="margin:4px 0 0">How this case differs: ${h(p.distinguish)}</p>` : ''}</div>`).join('')}` : ''}
${a.gaps?.length ? `<h3>To strengthen the legal case</h3><ol>${arr(a.gaps).map((g: string) => `<li>${h(g)}</li>`).join('')}</ol>` : ''}`;
}

export function findingsTable(findings: any[]) {
  return `<table><thead><tr><th>Instrument</th><th>Provision</th><th>Finding</th><th>Reasoning</th></tr></thead><tbody>${findings.map(f => `<tr><td>${h(f.instrument)}</td><td>${h(f.provision)}${f.topic ? `<br><span class="hint">${h(f.topic)}</span>` : ''}</td><td>${tag(f.finding, 'f-')}</td><td>${f.reasoning_quote ? `“${h(f.reasoning_quote)}”` : ''}${f.locator ? `<br><span class="hint">${h(f.locator)}</span>` : ''}</td></tr>`).join('')}</tbody></table>`;
}

export const chips = (items: { id: string; title: string }[], base: string) => items.map(i => `<a class="chip" href="${base}${i.id}">${h(i.title)}</a>`).join(' ');
