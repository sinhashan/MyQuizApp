import type { QuestionRecord } from '../types/exam.types';

export interface ReaderState {
  selected: string[];
  submitted: boolean;
  answerVisible: boolean;
  fontSize: number;
}

export type ReaderEvent =
  | { type: 'ready' }
  | { type: 'option'; id: string }
  | { type: 'answer'; visible: boolean }
  | { type: 'error'; message: string };

export interface StudyReaderProps {
  html: string;
  state: ReaderState;
  onEvent: (event: ReaderEvent) => void;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] ?? character);
}

export function fragmentHtml(value: unknown): string {
  if (typeof value === 'string') {
    return /<[a-z][\s\S]*>/i.test(value) ? value : `<p>${escapeHtml(value).replace(/\n/g, '<br>')}</p>`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return `<p>${value}</p>`;
  if (Array.isArray(value)) return value.map(fragmentHtml).join('');
  if (!isRecord(value)) return '';
  if (typeof value.html === 'string' && value.html.trim()) return value.html;
  if (typeof value.text === 'string') return `<p>${escapeHtml(value.text).replace(/\n/g, '<br>')}</p>`;
  return 'content' in value ? fragmentHtml(value.content) : '';
}

function imageReferences(value: unknown): string[] {
  const found = new Set<string>();
  const visit = (item: unknown) => {
    if (typeof item === 'string' && /^https?:\/\//i.test(item)) found.add(item);
    else if (Array.isArray(item)) item.forEach(visit);
    else if (isRecord(item)) Object.values(item).forEach(visit);
  };
  if (isRecord(value)) visit(value.images);
  return [...found];
}

function visualFragment(value: unknown): string {
  const html = fragmentHtml(value);
  // HTML is authoritative: separate image metadata must not duplicate inline illustrations.
  if (/<img\b/i.test(html)) return html;
  return html + imageReferences(value).map((src) =>
    `<img src="${escapeHtml(src)}" alt="NCERT illustration">`,
  ).join('');
}

export function getNcertQuestion(question: QuestionRecord) {
  const rawOptions: unknown[] = Array.isArray(question.options) ? question.options : [];
  const options = rawOptions
    .map((value, index) => {
      const option: Record<string, unknown> = isRecord(value) ? value : { text: value };
      return {
        id: typeof option.identifier === 'string' || typeof option.identifier === 'number'
          ? String(option.identifier) : String.fromCharCode(65 + index),
        html: visualFragment(option.content ?? option.text),
        correct: option.is_correct === true,
      };
    });
  const declared = Array.isArray(question.correct_options)
    ? question.correct_options.filter((id): id is string | number =>
      typeof id === 'string' || typeof id === 'number').map(String)
    : [];
  const correctIds = [...new Set(declared.length ? declared : options.filter((o) => o.correct).map((o) => o.id))];
  const type = isRecord(question.question_type) ? question.question_type.key : question.question_type;
  const label = isRecord(question.question_type) ? question.question_type.label : type;
  return {
    number: typeof question.number === 'number' || typeof question.number === 'string' ? String(question.number) : '',
    kind: typeof label === 'string' ? label.replace(/[_-]/g, ' ') : 'Question',
    multiple: type === 'mcq_multiple' || type === 'mcqm' || correctIds.length > 1,
    comprehension: visualFragment(question.comprehension),
    direction: visualFragment(question.direction),
    prompt: visualFragment(question.question ?? question.text),
    options,
    correctIds,
    answer: visualFragment(question.answer),
    explanation: visualFragment(question.explanation),
  };
}

export function parseReaderEvent(value: string): ReaderEvent {
  const event: unknown = JSON.parse(value);
  if (isRecord(event)) {
    if (event.type === 'ready') return { type: 'ready' };
    if (event.type === 'option' && typeof event.id === 'string') return { type: 'option', id: event.id };
    if (event.type === 'answer' && typeof event.visible === 'boolean') return { type: 'answer', visible: event.visible };
    if (event.type === 'error' && typeof event.message === 'string') return { type: 'error', message: event.message };
  }
  throw new Error('Invalid study reader message.');
}

export function serializeForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export function readerStateScript(state: ReaderState): string {
  return `window.studyReader?.setState(${serializeForScript(state)}); true;`;
}

export function createReaderDocument(
  question: ReturnType<typeof getNcertQuestion>,
  apiUrl: string,
  palette: { text: string; textSecondary: string; primary: string; border: string; success: string; error: string },
): string {
  const base = new URL(apiUrl);
  if (!['https:', 'http:'].includes(base.protocol)) throw new Error('Invalid content API URL.');
  const payload = serializeForScript({ question, apiUrl: base.href });
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-study-reader'; style-src 'unsafe-inline'; img-src ${escapeHtml(base.origin)}; base-uri 'none'; form-action 'none'; connect-src 'none'">
<title>NCERT question ${escapeHtml(question.number)}</title>
<style>
:root{--text:${palette.text};--muted:${palette.textSecondary};--primary:${palette.primary};--border:${palette.border};--success:${palette.success};--error:${palette.error};font-size:16px;color-scheme:light}
*{box-sizing:border-box}body{margin:0;padding:20px;color:var(--text);background:transparent;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;line-height:1.7}
main{max-width:880px;margin:auto}p{margin:0 0 .85em}p:last-child{margin-bottom:0}h1,h2,h3{line-height:1.35}button{font:inherit;cursor:pointer}button:disabled{cursor:default}
button:focus-visible,.scroll-region:focus-visible{outline:3px solid var(--primary);outline-offset:3px}
.heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-bottom:16px;margin-bottom:22px;border-bottom:1px solid var(--border)}
.number{color:var(--primary);font-weight:700}.eyebrow{font-size:.75rem;letter-spacing:.08em;color:var(--muted);margin-right:8px}.pill{font-size:.75rem;padding:5px 10px;border-radius:99px;background:#f1f5f9;color:var(--muted)}
.fragment{min-width:0;overflow-wrap:break-word}.context{padding:14px;background:#f8fafc;border-radius:12px;margin-bottom:16px}.direction{color:var(--muted);margin-bottom:16px}.prompt{font-size:1rem;font-weight:400}
export-math{display:contents}mjx-container{display:inline-block;max-width:100%;overflow-x:auto;overflow-y:hidden;vertical-align:middle;padding:3px 1px;overflow-wrap:normal}
mjx-container[display="true"]{display:block;margin:1em 0;text-align:center}mjx-container>svg{display:inline-block;max-width:none;flex-shrink:0}mjx-container svg svg{max-width:none}
.scroll-region{max-width:100%;overflow-x:auto;overscroll-behavior-x:contain;margin:14px 0;border-radius:10px}.scroll-hint{display:block;color:var(--muted);font-size:.75rem;margin:4px 0}
table{border-collapse:collapse;line-height:1.5;min-width:100%;font-size:.9rem}td,th{border:1px solid var(--border);padding:10px 12px;vertical-align:top;min-width:80px}th{background:#f8fafc;font-weight:600}col{min-width:80px}
pre{white-space:pre;overflow:auto;padding:12px;border-radius:10px;background:#f8fafc;font-size:.875rem}ul,ol{padding-left:24px}li{margin-bottom:8px}sup,sub{line-height:0;font-size:.75em}
.options{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin-top:22px}.option{display:flex;align-items:flex-start;gap:12px;min-width:0;width:100%;padding:14px;border:1px solid var(--border);border-radius:14px;background:transparent;color:var(--text);text-align:left;transition:background .12s,border-color .12s}
.option-body{flex:1;min-width:0}.option-id{display:flex;align-items:center;justify-content:center;min-width:32px;height:32px;padding:0 6px;border-radius:10px;background:#f1f5f9;color:var(--muted);font-size:.875rem;font-weight:600}
.option.selected{border-color:var(--primary);background:#eef2ff}.option.selected .option-id{background:var(--primary);color:white}
.option.correct{border-color:var(--success);background:#f0fdf4}.option.correct .option-id{background:#dcfce7;color:#166534}
.option.incorrect{border-color:var(--error);background:#fef2f2}.option.incorrect .option-id{background:#fee2e2;color:#991b1b}
.status{font-size:.8rem;font-weight:600;margin-bottom:6px}.correct .status{color:#166534}.incorrect .status{color:#991b1b}
.feedback{margin-top:16px;padding:12px 14px;border-radius:12px;background:#f1f5f9;font-size:.875rem}.feedback.correct{color:#166534;background:#f0fdf4}.feedback.incorrect{color:#991b1b;background:#fef2f2}
.answer-toggle{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:48px;margin-top:24px;padding:12px 14px;border:1px solid var(--border);border-radius:12px;color:var(--primary);background:transparent;font-weight:600}
.answer{margin-top:12px;padding:16px;border:1px solid var(--border);border-radius:14px;background:#f8fafc}.answer h2{font-size:1rem;margin:0 0 14px}.answer .fragment+.fragment{margin-top:16px}.muted{color:var(--muted);font-size:.875rem}
figure{margin:16px 0}figure img{display:block;max-width:100%;height:auto;margin:auto}figure button{min-height:44px;padding:8px 12px;color:var(--primary);background:transparent;border:1px solid var(--border);border-radius:10px;margin-top:8px}
.image-error{color:var(--error);font-size:.875rem}dialog{width:calc(100% - 24px);max-width:1100px;border:0;border-radius:16px;padding:16px}dialog::backdrop{background:#0f172acc}dialog img{display:block;max-width:100%;max-height:80vh;margin:auto;object-fit:contain}dialog button{min-height:44px;padding:8px 16px;margin-bottom:12px;border:1px solid var(--border);border-radius:10px;background:white}
[hidden]{display:none!important}@media(min-width:700px){body{padding:32px}}@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><main id="reader"></main><dialog id="image-dialog" aria-label="Illustration enlarged"><button type="button" id="close-image">Close illustration</button><img alt="Enlarged NCERT illustration"></dialog>
<script nonce="study-reader">
(() => {
const data=${payload};
const q=data.question, root=document.getElementById('reader');
let state={selected:[],submitted:false,answerVisible:false,fontSize:16};
function send(event){const message=JSON.stringify(event);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(message);else parent.postMessage(message,'*')}
const allowed=new Set('p div span br b strong i em u s sub sup ul ol li h1 h2 h3 h4 blockquote pre code table thead tbody tfoot tr td th colgroup col img a export-math mjx-container svg g path defs use rect line polyline polygon circle ellipse text tspan clipPath title desc'.toLowerCase().split(' '));
const attrs=new Set('class colspan rowspan span width height viewbox xmlns role focusable d transform x y x1 x2 y1 y2 cx cy r rx ry points fill stroke stroke-width stroke-linecap stroke-linejoin fill-rule clip-rule clip-path opacity fill-opacity stroke-opacity preserveaspectratio data-text data-index data-mml-node data-mjx-error'.split(' '));
function assetUrl(value){try{const url=new URL(value,data.apiUrl),base=new URL(data.apiUrl),asset=base.pathname.replace(/\\/+$/,'')+'/assets';return url.origin===base.origin&&(url.pathname===asset||url.pathname.startsWith(asset+'/'))?url.href:null}catch{return null}}
function fragment(html){
 const template=document.createElement('template');template.innerHTML=html;
 const alignments=new Map();
 for(const style of template.content.querySelectorAll('style')){
  for(const match of style.textContent.matchAll(/\\.tg\\s+\\.([\\w-]+)\\s*\\{([^}]+)\\}/g))alignments.set(match[1],match[2]);
  style.remove();
 }
 for(const el of [...template.content.querySelectorAll('*')]){
  const tag=el.tagName.toLowerCase();
  if(!allowed.has(tag)){if(['script','iframe','object','embed','link','meta','form','input','button','video','audio','foreignobject'].includes(tag))el.remove();else el.replaceWith(...el.childNodes);continue}
  const originalStyle=el.getAttribute('style')||'';
  const source=tag==='img'?assetUrl(el.getAttribute('src')||''):null;
  const alt=el.getAttribute('alt')||'NCERT illustration';
  const href=el.getAttribute('href')||el.getAttribute('xlink:href');
  for(const attr of [...el.attributes])if(!attrs.has(attr.name.toLowerCase()))el.removeAttribute(attr.name);
  const layout=document.createElement('span');
  layout.style.cssText=originalStyle+';'+[...el.classList].map(c=>alignments.get(c)||'').join(';');
  for(const property of ['text-align','vertical-align','font-weight','font-style','width','height']){
   const value=layout.style.getPropertyValue(property);
   if(value&&/^(?:-?[\\d.]+(?:px|em|ex|%|rem)?|left|right|center|justify|top|middle|bottom|baseline|normal|bold|italic)$/.test(value))el.style.setProperty(property,value);
  }
  if(tag==='a')el.replaceWith(...el.childNodes);
  if(tag==='use'&&href&&/^#[\\w:.-]+$/.test(href))el.setAttribute('href',href);
  if(tag==='export-math'&&!el.querySelector('svg')){
   el.textContent=el.getAttribute('data-text')||'Formula unavailable';
   el.style.whiteSpace='pre-wrap';send({type:'error',message:'A formula has no rendered SVG; showing its supplied text.'});
  }
  if(tag==='svg'&&el.parentElement?.tagName.toLowerCase()==='mjx-container'){
   el.setAttribute('aria-label',el.closest('export-math')?.getAttribute('data-text')||'Mathematical expression');
  }
  if(tag==='img'){
   if(!source){el.replaceWith(document.createTextNode('Illustration unavailable (invalid asset URL).'));send({type:'error',message:'An illustration has an invalid asset URL.'});continue}
   el.setAttribute('src',source);el.setAttribute('alt',alt);el.loading='lazy';
  }
 }
 const container=document.createElement('div');container.className='fragment';container.append(template.content);
 for(const table of container.querySelectorAll('table')){
  const wrapper=document.createElement('div');wrapper.className='scroll-region';wrapper.tabIndex=0;wrapper.setAttribute('role','region');wrapper.setAttribute('aria-label','Table; scroll horizontally if needed');
  const hint=document.createElement('span');hint.className='scroll-hint';hint.textContent='Scroll horizontally to see all columns';hint.hidden=true;
  table.replaceWith(wrapper);wrapper.append(table);wrapper.after(hint);
 }
 for(const image of container.querySelectorAll('img')){
  const figure=document.createElement('figure'),zoom=document.createElement('button'),error=document.createElement('p'),retry=document.createElement('button');
  image.replaceWith(figure);figure.append(image,zoom,error,retry);zoom.type=retry.type='button';zoom.textContent='Enlarge illustration';retry.textContent='Retry illustration';error.className='image-error';error.textContent='Illustration could not be loaded.';error.hidden=retry.hidden=true;
  image.addEventListener('error',()=>{error.hidden=retry.hidden=false;zoom.hidden=true;send({type:'error',message:'An illustration could not be loaded. Use Retry illustration.'})});
  image.addEventListener('load',()=>{error.hidden=retry.hidden=true;zoom.hidden=false});
  retry.onclick=()=>{image.src=image.src};
  zoom.onclick=()=>{const dialog=document.getElementById('image-dialog');dialog.querySelector('img').src=image.src;dialog.showModal()};
 }
 return container;
}
function section(html,className){if(!html)return;const el=fragment(html);if(className)el.classList.add(className);root.append(el)}
const heading=document.createElement('header');heading.className='heading';
const number=document.createElement('div'),eyebrow=document.createElement('span'),numberText=document.createElement('span'),pill=document.createElement('span');
eyebrow.className='eyebrow';eyebrow.textContent='QUESTION';numberText.className='number';numberText.textContent=q.number;pill.className='pill';pill.textContent=q.kind;number.append(eyebrow,numberText);heading.append(number,pill);root.append(heading);
section(q.comprehension,'context');section(q.direction,'direction');section(q.prompt,'prompt');
if(!q.prompt){const missing=document.createElement('p');missing.textContent='Question content is unavailable.';root.append(missing);send({type:'error',message:'Question content is unavailable.'})}
const options=document.createElement('div');options.className='options';options.setAttribute('role',q.multiple?'group':'radiogroup');options.setAttribute('aria-label',q.multiple?'Select all correct answers':'Select one answer');root.append(options);
const optionElements=q.options.map(o=>{
 // A div with keyboard semantics permits nested scrollable tables and image controls.
 const el=document.createElement('div');el.className='option';el.tabIndex=0;el.setAttribute('role',q.multiple?'checkbox':'radio');
 const id=document.createElement('span');id.className='option-id';id.textContent=o.id;
 const body=document.createElement('div');body.className='option-body';const status=document.createElement('div');status.className='status';status.hidden=true;body.append(status,fragment(o.html));el.append(id,body);
 function choose(event){if(event.target.closest('button,.scroll-region'))return;if(!state.submitted)send({type:'option',id:o.id})}
 el.onclick=choose;el.onkeydown=event=>{if(event.target!==el)return;if(event.key===' '||event.key==='Enter'){event.preventDefault();choose(event)}else if(!q.multiple&&['ArrowDown','ArrowRight','ArrowUp','ArrowLeft'].includes(event.key)){event.preventDefault();const next=(q.options.indexOf(o)+(['ArrowDown','ArrowRight'].includes(event.key)?1:-1)+q.options.length)%q.options.length;optionElements[next].el.focus();if(!state.submitted)send({type:'option',id:q.options[next].id})}};
 options.append(el);return {el,status,id:o.id};
});
const feedback=document.createElement('p');feedback.className='feedback';feedback.setAttribute('role','status');feedback.hidden=true;root.append(feedback);
const toggle=document.createElement('button');toggle.type='button';toggle.className='answer-toggle';toggle.setAttribute('aria-controls','answer');toggle.onclick=()=>{const visible=!state.answerVisible;setState({...state,answerVisible:visible});send({type:'answer',visible})};root.append(toggle);
const answer=document.createElement('section');answer.id='answer';answer.className='answer';answer.hidden=true;const answerTitle=document.createElement('h2');answerTitle.textContent='Answer & explanation';answer.append(answerTitle);
if(q.correctIds.length){const labels=document.createElement('p');labels.textContent='Correct option'+(q.correctIds.length>1?'s':'')+': '+q.correctIds.join(', ');answer.append(labels)}
if(q.answer)answer.append(fragment(q.answer));if(q.explanation)answer.append(fragment(q.explanation));
if(!q.answer&&!q.explanation&&!q.correctIds.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='An answer has not been provided for this question.';answer.append(empty)}root.append(answer);
function setState(next){
 state=next;document.documentElement.style.fontSize=Math.max(14,Math.min(22,Number(state.fontSize)||16))+'px';
 for(const o of optionElements){const selected=state.selected.includes(o.id),correct=state.submitted&&q.correctIds.includes(o.id),incorrect=state.submitted&&selected&&!q.correctIds.includes(o.id)&&q.correctIds.length>0;
  o.el.classList.toggle('selected',selected&&!state.submitted);o.el.classList.toggle('correct',correct);o.el.classList.toggle('incorrect',incorrect);o.el.setAttribute('aria-checked',String(selected));o.el.setAttribute('aria-disabled',String(state.submitted));o.status.hidden=!correct&&!incorrect;o.status.textContent=correct?'Correct answer':'Your answer';
 }
 feedback.hidden=!state.submitted||!q.options.length;
 const correct=state.selected.length===q.correctIds.length&&state.selected.every(id=>q.correctIds.includes(id));
 feedback.className='feedback'+(q.correctIds.length?(correct?' correct':' incorrect'):'');
 feedback.textContent=q.correctIds.length?(correct?'Correct answer!':'Not quite. Review the highlighted answer.'):'No answer key is available for this question.';
 toggle.textContent=state.answerVisible?'Hide answer & explanation':'Show answer & explanation';toggle.setAttribute('aria-expanded',String(state.answerVisible));answer.hidden=!state.answerVisible;
 for(const table of root.querySelectorAll('.scroll-region')){const overflow=table.scrollWidth>table.clientWidth;table.setAttribute('aria-label',overflow?'Table; scroll horizontally to see all columns':'Table');if(table.nextElementSibling?.classList.contains('scroll-hint'))table.nextElementSibling.hidden=!overflow}
}
document.getElementById('close-image').onclick=()=>document.getElementById('image-dialog').close();
window.studyReader={setState};window.addEventListener('message',event=>{if(event.source!==parent)return;const next=event.data;if(next?.type==='state')setState(next.state)});
setState(state);send({type:'ready'});
})()
</script></body></html>`;
}
