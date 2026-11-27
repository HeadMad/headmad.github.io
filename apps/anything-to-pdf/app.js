(async function(){
if(!window.PDFLib){alert("pdf-lib not loaded");return}
const{PDFDocument,rgb}=PDFLib;
const SIZES={a4:[595.28,841.89],a3:[841.89,1190.55],a5:[419.53,595.28],letter:[612,792],legal:[612,1008]};
const TEXT_EXT=new Set(['.txt','.md','.markdown','.js','.mjs','.cjs','.ts','.tsx','.jsx','.css','.scss','.sass','.less','.styl','.html','.htm','.xml','.svg','.json','.json5','.jsonc','.py','.pyw','.java','.c','.cpp','.cc','.cxx','.h','.hpp','.hxx','.sh','.bash','.zsh','.fish','.yml','.yaml','.toml','.sql','.php','.rb','.go','.rs','.kt','.kts','.swift','.vue','.svelte','.ini','.cfg','.conf','.config','.log','.csv','.tsv','.env','.bat','.cmd','.ps1','.r','.scala','.lua','.pl','.pm','.clj','.cljs','.edn','.ex','.exs','.erl','.hs','.ml','.fs','.fsx','.dart','.elm','.jl','.tf']);
const TEXT_NM=new Set(['dockerfile','makefile','readme','license','changelog','authors','contributors','todo','manifest']);
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const fmtSz=b=>b<1024?b+' B':b<1048576?(b/1024).toFixed(1)+' KB':(b/1048576).toFixed(2)+' MB';
const p2=n=>String(n).padStart(2,'0');
const $=id=>document.getElementById(id);
function classify(f){if(f.type==='application/pdf')return'pdf';if(f.type.startsWith('image/'))return'image';if(f.type.startsWith('text/')||f.type==='application/json'||f.type==='application/xml'||f.type==='application/javascript'||f.type==='application/x-sh'||f.type==='application/x-yaml'||f.type==='application/x-httpd-php')return'text';const n=f.name.toLowerCase();if(TEXT_EXT.has(n.slice(n.lastIndexOf('.'))))return'text';if(TEXT_NM.has(n.split('/').pop()))return'text';return'text'}
function typeLbl(f,k){if(k==='image')return f.type.split('/')[1].toUpperCase().replace('JPEG','JPG').replace('SVG+XML','SVG');if(k==='pdf')return'PDF';return'TXT'}
function fn(e){return e.displayName||e.file.name}

const L={ru:{dropText:'ОТПУСТИТЕ ФАЙЛЫ ДЛЯ ДОБАВЛЕНИЯ',addFiles:'+ ВЫБРАТЬ ФАЙЛЫ',addFilesShort:'+ ФАЙЛ',fromClipboard:'ИЗ БУФЕРА ОБМЕНА',fromClipboardShort:'БУФЕР',pageSetup:'НАСТРОЙКИ СТРАНИЦЫ',format:'Формат',headers:'Колонтитулы',enable:'ВКЛЮЧИТЬ',navigation:'Навигация',toc:'ЛИСТ СОДЕРЖАНИЯ',queue:'ОЧЕРЕДЬ ОБРАБОТКИ',filesS:'ФАЙЛ',filesP:'ФАЙЛОВ',clear:'ОЧИСТИТЬ',convert:'КОНВЕРТИРОВАТЬ →',processing:'ОБРАБОТКА...',generated:'СГЕНЕРИРОВАННЫЕ ФАЙЛЫ',download:'СКАЧАТЬ ↓',formatBySize:'ПО РАЗМЕРУ ФАЙЛА',customFmt:'ПОЛЬЗОВАТЕЛЬСКИЙ',portrait:'Портрет',landscape:'Ландшафт',fitToPage:'Вписать в 1 лист',fontSize:'Размер шрифта, pt',margins:'Поля, pt',pageSize:'Размер листа, pt (Ш × В)',orientation:'Ориентация',modalFormat:'ФОРМАТ СТРАНИЦЫ',modalHeaders:'КОЛОНТИТУЛЫ',modalToc:'СОДЕРЖАНИЕ',cancel:'ОТМЕНИТЬ',save:'СОХРАНИТЬ',reset:'СБРОСИТЬ',headerTop:'Верхний колонтитул (слева)',headerBottom:'Нижний колонтитул (справа)',footerDef:'Стр. {n} / {total}',tocTitle:'Заголовок',tocItems:'Пункты',varsAvailable:'Доступные переменные:',varFilename:'Имя исходного файла',varN:'Номер текущей страницы',varTotal:'Общее количество страниц',pending:'ОЖИДАЕТ',done:'ГОТОВО',error:'ОШИБКА',clientSide:'ЛОКАЛЬНО · БЕЗ ЗАГРУЗКИ',heroSub:'Перетащите файлы в любое место окна. Изображения, текст, код или PDF — всё соберётся в один документ локально.',clipEmpty:'Буфер обмена пуст',clipErr:'Не удалось прочитать буфер обмена',sys:'СИСТЕМА',theme:'ТЕМА',lang:'EN',a4:'A4',a3:'A3',a5:'A5',letter:'LETTER',legal:'LEGAL'},en:{dropText:'DROP FILES TO ADD',addFiles:'+ CHOOSE FILES',addFilesShort:'+ FILES',fromClipboard:'FROM CLIPBOARD',fromClipboardShort:'CLIPBOARD',pageSetup:'PAGE SETUP',format:'Format',headers:'Headers',enable:'ENABLE',navigation:'Navigation',toc:'TABLE OF CONTENTS',queue:'PROCESSING QUEUE',filesS:'FILE',filesP:'FILES',clear:'CLEAR',convert:'CONVERT →',processing:'PROCESSING...',generated:'GENERATED FILES',download:'DOWNLOAD ↓',formatBySize:'FIT TO CONTENT',customFmt:'CUSTOM',portrait:'Portrait',landscape:'Landscape',fitToPage:'Fit to 1 page',fontSize:'Font size, pt',margins:'Margins, pt',pageSize:'Page size, pt (W × H)',orientation:'Orientation',modalFormat:'PAGE FORMAT',modalHeaders:'HEADERS / FOOTERS',modalToc:'TABLE OF CONTENTS',cancel:'CANCEL',save:'SAVE',reset:'RESET',headerTop:'Top header (left)',headerBottom:'Bottom footer (right)',footerDef:'Page {n} / {total}',tocTitle:'Title',tocItems:'Items',varsAvailable:'Available variables:',varFilename:'Source file name',varN:'Current page number',varTotal:'Total pages',pending:'PENDING',done:'DONE',error:'ERROR',clientSide:'CLIENT-SIDE · NO UPLOAD',heroSub:'Drag files anywhere on the page. Images, text, code or PDF — everything is combined into one document locally.',clipEmpty:'Clipboard is empty',clipErr:'Could not read clipboard',sys:'SYSTEM',theme:'THEME',lang:'RU',a4:'A4',a3:'A3',a5:'A5',letter:'LETTER',legal:'LEGAL'}};
let lang=localStorage.getItem('atp-lang')||'ru';
function t(k){return(L[lang]&&L[lang][k])||k}
function updateI18n(){
  document.querySelectorAll('[data-t]').forEach(el=>{
    const k=el.getAttribute('data-t');
    if(el.tagName==='INPUT'||el.tagName==='TEXTAREA')return;
    if(L[lang][k])el.textContent=L[lang][k];
  });
  $('m-ori').options[0].text=t('portrait');$('m-ori').options[1].text=t('landscape');
  $('theme-btn').textContent=({system:t('sys'),light:lang==='ru'?'СВЕТЛАЯ':'LIGHT',dark:lang==='ru'?'ТЁМНАЯ':'DARK'})[theme]||theme.toUpperCase();
  $('lang-btn').textContent=t('lang');
  buildFormatSelect();updateQueueCount();
}
 $('lang-btn').addEventListener('click',()=>{lang=lang==='ru'?'en':'ru';localStorage.setItem('atp-lang',lang);updateI18n()});

let S={format:'a4',orientation:'portrait',fitMode:false,fontSize:10,margin:40,pageW:595,pageH:842,headersEnabled:false,headerText:'{filename}',footerText:'Стр. {n} / {total}',tocEnabled:false};
let files=[],results=[],appFontBuf=null,appFontB64=null;
let converting=false,regenNeeded=false;
let reorderDragId=null,internalDragActive=false,dragCount=0;
let tocTitle='СОДЕРЖАНИЕ',tocOverrides={},tocHasEdits=false,lastResultIdx=-1,editingNameId=null;

const fileInput=Object.assign(document.createElement('input'),{type:'file',multiple:true,style:'display:none'});
document.body.appendChild(fileInput);

let theme=localStorage.getItem('atp-theme')||'system';
function applyTheme(){
  const e=theme==='system'?(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'):theme;
  document.documentElement.setAttribute('data-theme',e);localStorage.setItem('atp-theme',theme);
  const labels={system:t('sys'),light:t('theme').replace('ТЕМА','СВЕТЛАЯ').replace('THEME','LIGHT'),dark:t('theme').replace('ТЕМА','ТЁМНАЯ').replace('THEME','DARK')};
  $('theme-btn').textContent=labels[theme]||theme.toUpperCase();
}
 $('theme-btn').addEventListener('click',()=>{theme=['system','light','dark'][(['system','light','dark'].indexOf(theme)+1)%3];applyTheme()});
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>{if(theme==='system')applyTheme()});applyTheme();

try{const r=await fetch('./vendor/DejaVuSansMono.ttf');appFontBuf=await r.arrayBuffer();const b=new Uint8Array(appFontBuf);let s='';for(let i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);appFontB64=btoa(s)}catch(e){}

document.querySelectorAll('.modal-close').forEach(b=>b.addEventListener('click',()=>$(b.dataset.target).classList.remove('show')));
document.querySelectorAll('.modal-overlay').forEach(o=>o.addEventListener('click',e=>{if(e.target===o)o.classList.remove('show')}));
function markDirty(){regenNeeded=true;refreshConvertBtn();render()}

function formatLabel(v){if(v==='custom')return t('formatBySize');if(v==='custom-size')return t('customFmt');return t(v)||v.toUpperCase()}
function buildFormatSelect(){const sel=$('page-format');const cur=sel.value||S.format;sel.innerHTML=`<option value="custom"${cur==='custom'?' selected':''}>${t('formatBySize')}</option>`;['a4','a3','a5','letter','legal'].forEach(k=>{sel.innerHTML+=`<option value="${k}"${cur===k?' selected':''}>${t(k)}</option>`});if(S.format==='custom-size'){sel.innerHTML+=`<option value="custom-size" selected>${t('customFmt')}</option>`}}
function updateQueueCount(){$('queue-count').textContent=`${files.length} ${files.length===1?t('filesS'):t('filesP')}`}
 $('page-format').addEventListener('change',()=>{S.format=$('page-format').value;if(S.format!=='custom'&&SIZES[S.format]){let[w,h]=SIZES[S.format];if(S.orientation==='landscape')[w,h]=[h,w];S.pageW=Math.round(w);S.pageH=Math.round(h)}markDirty()}); $('headers-chk').addEventListener('change',()=>{S.headersEnabled=$('headers-chk').checked;$('pencil-headers').classList.toggle('hidden',!S.headersEnabled);markDirty()});
  $('toc-chk').addEventListener('change',()=>{S.tocEnabled=$('toc-chk').checked;$('pencil-toc').classList.toggle('hidden',!S.tocEnabled);markDirty()});

function openFormatModal(){
  $('m-fs').value=S.fontSize;$('m-mg').value=S.margin;$('m-ori').value=S.orientation;$('m-pw').value=S.pageW;$('m-ph').value=S.pageH;$('m-fit').checked=S.fitMode;
  const isCustom=S.format==='custom';
  $('mf-orient').style.display=isCustom?'none':'';$('mf-sizes').style.display=isCustom?'none':'';$('mf-fit').style.display=isCustom?'none':'';$('m-fs').disabled=!isCustom&&S.fitMode;
  $('mf-title').textContent=t('modalFormat')+': '+formatLabel(S.format);$('modal-format').classList.add('show');
}
function syncFormatFromModal(){
  const pw=parseInt($('m-pw').value,10)||595,ph=parseInt($('m-ph').value,10)||842;
  const ori=$('m-ori').value;let detectedFormat='custom-size';
  if(ori==='portrait'){for(const[k,[w,h]]of Object.entries(SIZES)){if(Math.round(w)===pw&&Math.round(h)===ph){detectedFormat=k;break}}}
  else{for(const[k,[w,h]]of Object.entries(SIZES)){if(Math.round(h)===pw&&Math.round(w)===ph){detectedFormat=k;break}}}
  S.pageW=pw;S.pageH=ph;S.orientation=ori;S.format=detectedFormat;S.fontSize=Math.max(1,parseInt($('m-fs').value,10)||10);S.margin=Math.max(0,parseInt($('m-mg').value,10)||0);S.fitMode=$('m-fit').checked;
}
 $('gear-format').addEventListener('click',openFormatModal);
 $('m-ori').addEventListener('change',()=>{const t1=$('m-pw').value;$('m-pw').value=$('m-ph').value;$('m-ph').value=t1;syncFormatFromModal();$('mf-title').textContent=t('modalFormat')+': '+formatLabel(S.format)});
 $('m-swap').addEventListener('click',()=>{$('m-ori').value=$('m-ori').value==='portrait'?'landscape':'portrait';const t1=$('m-pw').value;$('m-pw').value=$('m-ph').value;$('m-ph').value=t1;syncFormatFromModal();$('mf-title').textContent=t('modalFormat')+': '+formatLabel(S.format)});
 $('m-pw').addEventListener('input',()=>{syncFormatFromModal();$('mf-title').textContent=t('modalFormat')+': '+formatLabel(S.format)});
 $('m-ph').addEventListener('input',()=>{syncFormatFromModal();$('mf-title').textContent=t('modalFormat')+': '+formatLabel(S.format)});
 $('m-fit').addEventListener('change',()=>{$('m-fs').disabled=S.format!=='custom'&&$('m-fit').checked});
 $('mf-cancel').addEventListener('click',()=>$('modal-format').classList.remove('show'));
 $('mf-save').addEventListener('click',()=>{syncFormatFromModal();buildFormatSelect();$('modal-format').classList.remove('show');markDirty()});

function openHeadersModal(){
  $('m-ht').value=S.headerText===t('footerDef')&&lang==='ru'?'Стр. {n} / {total}':S.headerText;
  $('m-ft').value=S.footerText;
  $('modal-headers').classList.add('show');
}
 $('pencil-headers').addEventListener('click',openHeadersModal);
 $('mh-cancel').addEventListener('click',()=>$('modal-headers').classList.remove('show'));
 $('mh-save').addEventListener('click',()=>{S.headerText=$('m-ht').value;S.footerText=$('m-ft').value;$('modal-headers').classList.remove('show');markDirty()});

function openTocModal(){
  const snapshot=JSON.parse(JSON.stringify(tocOverrides));const editTemp=JSON.parse(JSON.stringify(tocOverrides));
  $('m-tt').value=tocTitle;
  function populate(){$('toc-entries').innerHTML=files.map((f,i)=>`<div class="toc-entry-row"><span class="toc-entry-idx">${p2(i+1)}</span><input type="text" class="toc-entry-input" data-id="${f.id}" value="${esc(editTemp[f.id]!==undefined?editTemp[f.id]:fn(f))}"></div>`).join('');document.querySelectorAll('.toc-entry-input').forEach(inp=>inp.addEventListener('input',()=>{editTemp[inp.dataset.id]=inp.value;updateTocReset()}))}
  function updateTocReset(){$('m-toc-reset').disabled=!tocHasEdits&&JSON.stringify(editTemp)===JSON.stringify(snapshot)}
  $('m-tt').addEventListener('input',updateTocReset);
  $('m-toc-reset').addEventListener('click',()=>{Object.assign(editTemp,JSON.parse(JSON.stringify(snapshot)));$('m-tt').value=tocTitle;populate();updateTocReset()});
  populate();updateTocReset();$('modal-toc').classList.add('show');
  $('mt-cancel').onclick=()=>$('modal-toc').classList.remove('show');
  $('mt-save').onclick=()=>{tocOverrides=JSON.parse(JSON.stringify(editTemp));tocTitle=$('m-tt').value;tocHasEdits=true;$('modal-toc').classList.remove('show');markDirty()};
}
 $('pencil-toc').addEventListener('click',openTocModal);

/* ── D&D: Разделение глобального и внутреннего ── */
window.addEventListener('dragenter',e=>{if(internalDragActive)return;e.preventDefault();dragCount++;document.body.classList.add('dragging')});
window.addEventListener('dragleave',e=>{if(internalDragActive)return;if(--dragCount<=0){dragCount=0;document.body.classList.remove('dragging')}});
window.addEventListener('dragover',e=>{if(internalDragActive)return;e.preventDefault()});
window.addEventListener('drop',e=>{e.preventDefault();dragCount=0;document.body.classList.remove('dragging');if(!internalDragActive&&e.dataTransfer&&e.dataTransfer.files.length>0)addFiles(e.dataTransfer.files);if(reorderDragId)reorderDragId=null;if(internalDragActive)internalDragActive=false;cleanupReorder()});

 $('hero-add-btn').addEventListener('click',e=>{e.stopPropagation();fileInput.click()});
 $('list-add-btn').addEventListener('click',()=>fileInput.click());
fileInput.addEventListener('change',e=>{addFiles(e.target.files);fileInput.value=''});

async function addFromClipboard(){try{const txt=await navigator.clipboard.readText();if(!txt||!txt.trim()){alert(t('clipEmpty'));return}const d=new Date(),stamp=`${d.getFullYear()}${p2(d.getMonth()+1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;addFiles([new File([txt],`clipboard-${stamp}.txt`,{type:'text/plain'})])}catch(e){alert(t('clipErr'))}}
 $('hero-clip-btn').addEventListener('click',e=>{e.stopPropagation();addFromClipboard()});
 $('list-clip-btn').addEventListener('click',addFromClipboard);

async function addFiles(list){for(const f of list){const entry={id:Math.random().toString(36).slice(2,10),file:f,kind:classify(f),status:'pending',pages:1,displayName:''};if(entry.kind==='pdf'){try{entry.pages=(await PDFDocument.load(await f.arrayBuffer())).getPageCount()}catch{entry.status='error'}}files.push(entry)}markDirty();render()}

function cleanupReorder(){reorderDragId=null;document.querySelectorAll('.dragging-row').forEach(r=>r.classList.remove('dragging-row'));document.querySelectorAll('.drop-indicator').forEach(el=>el.remove())}
function showIndicator(row,cy){document.querySelectorAll('.drop-indicator').forEach(el=>el.remove());const lr=$('file-list').getBoundingClientRect(),rc=row.getBoundingClientRect(),el=document.createElement('div');el.className='drop-indicator';el.style.left=lr.left+'px';el.style.width=lr.width+'px';el.style.top=(cy<rc.top+rc.height/2?rc.top:rc.bottom)+'px';document.body.appendChild(el)}
 $('file-list').addEventListener('dragstart',e=>{
  if(converting){e.preventDefault();return}
  const row=e.target.closest('.file-row');if(!row||e.target.closest('.file-name')||e.target.closest('.file-remove')){e.preventDefault();return}
  internalDragActive=true;reorderDragId=row.dataset.id;row.classList.add('dragging-row');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',reorderDragId);
});
 $('file-list').addEventListener('dragover',e=>{
  if(!reorderDragId)return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
  const row=e.target.closest('.file-row');if(!row||row.dataset.id===reorderDragId){document.querySelectorAll('.drop-indicator').forEach(el=>el.remove());return}
  showIndicator(row,e.clientY);
});
 $('file-list').addEventListener('dragleave',e=>{if(!$('file-list').contains(e.relatedTarget))document.querySelectorAll('.drop-indicator').forEach(el=>el.remove())});
 $('file-list').addEventListener('drop',e=>{
  if(!reorderDragId)return;e.preventDefault();e.stopPropagation();
  document.querySelectorAll('.drop-indicator').forEach(el=>el.remove());
  const row=e.target.closest('.file-row');if(!row||row.dataset.id===reorderDragId){cleanupReorder();return}
  const fi=files.findIndex(f=>f.id===reorderDragId),ti=files.findIndex(f=>f.id===row.dataset.id);
  if(fi!==-1&&ti!==-1){const[m]=files.splice(fi,1);files.splice(ti,0,m)}
  cleanupReorder();markDirty();render();
  setTimeout(()=>{internalDragActive=false},0);
});
window.addEventListener('dragend',e=>{
  if(e.target.closest('#file-list')&&reorderDragId){
    cleanupReorder();setTimeout(()=>{internalDragActive=false},0);
  }
});
 $('file-list').addEventListener('dblclick',e=>{const nameEl=e.target.closest('.file-name');if(!nameEl)return;const row=nameEl.closest('.file-row'),id=row.dataset.id,entry=files.find(f=>f.id===id);if(!entry||editingNameId)return;editingNameId=id;const inp=document.createElement('input');inp.type='text';inp.className='file-name-input';inp.value=fn(entry);nameEl.replaceWith(inp);inp.focus();inp.select();const save=()=>{const v=inp.value.trim();entry.displayName=v&&v!==entry.file.name?v:'';editingNameId=null;render()};inp.addEventListener('blur',save);inp.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();inp.blur()}if(ev.key==='Escape'){editingNameId=null;render()}})});
 $('file-list').addEventListener('click',e=>{if(!e.target.classList.contains('file-remove'))return;files=files.filter(f=>f.id!==e.target.dataset.id);markDirty();render()});
 $('clear-btn').addEventListener('click',()=>{results.forEach(r=>URL.revokeObjectURL(r.url));files=[];results=[];regenNeeded=false;lastResultIdx=-1;render()});
 $('result-list').addEventListener('click',e=>{if(!e.target.classList.contains('result-remove'))return;const i=parseInt(e.target.dataset.idx,10);if(results[i]){URL.revokeObjectURL(results[i].url);results.splice(i,1);render()}});

function displayStatus(entry){if(entry.status==='error')return'error';if(entry.status==='processing')return'processing';return regenNeeded?'pending':'done'}
function render(){const hf=files.length>0,hr=results.length>0;document.body.classList.toggle('has-files',hf||hr);$('settings-panel').classList.toggle('show',hf);$('queue-panel').classList.toggle('show',hf);$('results-panel').classList.toggle('show',hr);updateQueueCount();$('file-list').innerHTML=files.map((f,i)=>{const ds=displayStatus(f);return`<div class="file-row" data-id="${f.id}" draggable="true"><span class="file-index">${p2(i+1)}</span><span class="file-name" draggable="false">${esc(fn(f))}</span><span class="file-size">${fmtSz(f.file.size)}</span><span class="file-type">${typeLbl(f.file,f.kind)}</span><span class="file-status ${ds}">${t(ds)}</span><button class="file-remove" data-id="${f.id}" draggable="false" aria-label="Удалить">×</button></div>`}).join('');$('result-list').innerHTML=results.map((r,i)=>`<div class="result-item${i===lastResultIdx?' result-new':''}"><div class="result-info"><span class="result-icon">[PDF]</span><span class="result-name">${esc(r.name)}</span><span class="result-meta">${r.pages} ${r.pages===1?t('filesS'):t('filesP')} · ${fmtSz(r.size)}</span></div><div class="result-right"><a href="${r.url}" download="${r.name}" class="result-download">${t('download')}</a><button class="result-remove" data-idx="${i}" aria-label="Удалить">×</button></div></div>`).join('');if(hr)$('result-meta').textContent=`${results.length} ${results.length===1?t('filesS'):t('filesP')}`;refreshConvertBtn();if(lastResultIdx>=0)setTimeout(()=>{lastResultIdx=-1},100)}
function setStatus(id,st){const f=files.find(x=>x.id===id);if(f)f.status=st;const row=document.querySelector(`.file-row[data-id="${id}"]`);if(row){const el=row.querySelector('.file-status');el.className=`file-status ${st}`;el.textContent=t(st)}}
function refreshConvertBtn(){$('convert-btn').disabled=!files.length||converting||!regenNeeded}

function waitJsPDF(){return new Promise((res,rej)=>{if(window.jspdf?.jsPDF)return res(window.jspdf.jsPDF);let n=0;const t=setInterval(()=>{if(window.jspdf?.jsPDF){clearInterval(t);res(window.jspdf.jsPDF)}else if(++n>50){clearInterval(t);rej(new Error('jsPDF not loaded'))}},100)})}
function setFont(d){if(appFontB64){d.addFileToVFS('DejaVu.ttf',appFontB64);d.addFont('DejaVu.ttf','DejaVu','normal');d.setFont('DejaVu')}else d.setFont('courier','normal');d.setTextColor(20,20,20)}
function wrap(text,doc,mw){const raw=text.split(/\r\n|\r|\n/),out=[];for(const l of raw){if(!l){out.push('');continue}const w=doc.splitTextToSize(l,mw);for(let i=0;i<w.length;i++)out.push(w[i])}return out}
function loadImg(f){return new Promise((res,rej)=>{const u=URL.createObjectURL(f),img=new Image();img.onload=()=>{URL.revokeObjectURL(u);res(img)};img.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('Img err'))};img.src=u})}
function imgToUrl(img){const M=4000;let w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;if(w>M||h>M){const r=Math.min(M/w,M/h);w=Math.floor(w*r);h=Math.floor(h*r)}const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(img,0,0,w,h);return c.toDataURL('image/jpeg',.92)}
async function copyPages(src,dst,name){const p=await dst.copyPages(src,src.getPageIndices());const n=[];for(const pg of p){dst.addPage(pg);n.push(name)}return n}
function mkPdf(JsPDF,w,h,ori){return new JsPDF({orientation:ori,unit:'pt',format:[w,h]})}

async function processFile(entry,JsPDF,opts){
  const{format,orientation,margin,fitMode,fontSize}=opts;const file=entry.file;
  if(entry.kind==='image'){const img=await loadImg(file);const ptW=(img.naturalWidth||img.width)*.75,ptH=(img.naturalHeight||img.height)*.75;const url=imgToUrl(img);if(format==='custom'){const d=mkPdf(JsPDF,ptW+margin*2,ptH+margin*2,orientation);setFont(d);d.addImage(url,'JPEG',margin,margin,ptW,ptH);return d}const d=mkPdf(JsPDF,S.pageW,S.pageH,orientation);setFont(d);const sc=Math.min((S.pageW-margin*2)/ptW,(S.pageH-margin*2)/ptH,1);const fW=ptW*sc,fH=ptH*sc;d.addImage(url,'JPEG',(S.pageW-fW)/2,(S.pageH-fH)/2,fW,fH);return d}
  if(entry.kind==='pdf')return{rawPdf:await file.arrayBuffer(),name:fn(entry)};
  let text=await file.text();if(!text.trim())text='[Пустой файл]';
  const refW=orientation==='landscape'?841.89:595.28;const textW=refW-margin*2;
  if(format==='custom'){const md=mkPdf(JsPDF,refW,refW*1.4,orientation);setFont(md);const MAX_H=14400,maxTH=MAX_H-margin*2;md.setFontSize(fontSize);let lines=wrap(text,md,textW),fs=fontSize,lh=fontSize*1.4;if(lines.length*lh>maxTH){let lo=.5,hi=fontSize;while(hi-lo>.05){const mid=(lo+hi)/2;md.setFontSize(mid);const l=wrap(text,md,textW);if(l.length*mid*1.4<=maxTH){fs=mid;lo=mid}else hi=mid}md.setFontSize(fs);lines=wrap(text,md,textW);lh=fs*1.4}const pH=Math.max(margin*2+lh,lines.length*lh+margin*2);const d=mkPdf(JsPDF,refW,pH,orientation);setFont(d);d.setFontSize(fs);let y=margin;for(const l of lines){d.text(l,margin,y);y+=lh}return d}
  const d=mkPdf(JsPDF,S.pageW,S.pageH,orientation);setFont(d);const maxW=S.pageW-margin*2,maxH=S.pageH-margin*2;
  if(fitMode){let fs=fontSize;d.setFontSize(fs);let lines=wrap(text,d,maxW);if(lines.length*fs*1.4>maxH){let lo=.5,hi=fontSize;while(hi-lo>.05){const mid=(lo+hi)/2;d.setFontSize(mid);const l=wrap(text,d,maxW);if(l.length*mid*1.4<=maxH){fs=mid;lo=mid}else hi=mid}d.setFontSize(fs);lines=wrap(text,d,maxW)}const lineH=lines.length>0?maxH/lines.length:fs*1.4;let y=margin;for(const l of lines){d.text(l,margin,y);y+=lineH}}
  else{d.setFontSize(fontSize);const lh=fontSize*1.4;const lines=wrap(text,d,maxW);let y=margin;for(let i=0;i<lines.length;i++){if(y+lh>S.pageH-margin){d.addPage([S.pageW,S.pageH],orientation);y=margin}d.text(lines[i],margin,y);y+=lh}}
  return d;
}

 $('convert-btn').addEventListener('click',async()=>{
  if(!files.length||converting)return;converting=true;regenNeeded=false;refreshConvertBtn();$('convert-btn').textContent=t('processing');$('clear-btn').disabled=true;
  try{
    const JsPDF=await waitJsPDF();const opts={format:S.format,orientation:S.orientation,fitMode:S.fitMode,fontSize:S.fontSize,margin:S.margin,headersEnabled:S.headersEnabled,headerText:S.headerText,footerText:S.footerText,tocEnabled:S.tocEnabled};
    const finalDoc=await PDFDocument.create();let pageSources=[],filePageRanges=[];
    if((opts.headersEnabled||opts.tocEnabled)&&appFontBuf&&window.fontkit)finalDoc.registerFontkit(window.fontkit);
    for(const entry of files){setStatus(entry.id,'processing');const startIdx=finalDoc.getPageCount();try{const result=await processFile(entry,JsPDF,opts);if(result&&result.rawPdf){const src=await PDFDocument.load(result.rawPdf);pageSources.push(...await copyPages(src,finalDoc,result.name))}else if(result){const buf=result.output('arraybuffer');const tmp=await PDFDocument.load(buf);pageSources.push(...await copyPages(tmp,finalDoc,fn(entry)))}filePageRanges.push({name:fn(entry),id:entry.id,startPage:startIdx+1});setStatus(entry.id,'done')}catch(err){console.error('Err:',fn(entry),err);setStatus(entry.id,'error')}}
    if(opts.tocEnabled&&filePageRanges.length>0&&appFontBuf){try{const tW=S.format==='custom'?(S.orientation==='landscape'?841.89:595.28):S.pageW;const tH=S.format==='custom'?(S.orientation==='landscape'?595.28:841.89):S.pageH;const tocPage=finalDoc.insertPage(0);tocPage.setSize(tW,tH);const tocFont=await finalDoc.embedFont(appFontBuf);const title=tocTitle||'СОДЕРЖАНИЕ';tocPage.drawText(title,{x:S.margin,y:tH-S.margin,size:16,font:tocFont,color:rgb(.1,.1,.1)});const titleW=tocFont.widthOfTextAtSize(title,16);tocPage.drawLine({start:{x:S.margin,y:tH-S.margin-8},end:{x:S.margin+titleW,y:tH-S.margin-8},thickness:1.5,color:rgb(.7,.55,.4)});let y=tH-S.margin-45;const entryH=28;const links=[];for(const item of filePageRanges){if(y-10<S.margin)break;const dn=tocOverrides[item.id]||item.name;const pn=String(item.startPage+1);const pnW=tocFont.widthOfTextAtSize(pn,11);const maxNW=tW-S.margin*2-pnW-30;let display=dn;while(tocFont.widthOfTextAtSize(display,11)>maxNW&&display.length>3)display=display.slice(0,-4)+'...';const dnW=tocFont.widthOfTextAtSize(display,11);const dotSpace=tW-S.margin*2-dnW-pnW-10;const dotW=tocFont.widthOfTextAtSize('.',11);const dots='.'.repeat(Math.max(1,Math.floor(dotSpace/dotW)));const lc=rgb(.55,.35,.25);tocPage.drawText(display,{x:S.margin,y,size:11,font:tocFont,color:lc});tocPage.drawText(dots,{x:S.margin+dnW+5,y,size:11,font:tocFont,color:rgb(.55,.55,.55)});tocPage.drawText(pn,{x:tW-S.margin-pnW,y,size:11,font:tocFont,color:lc});tocPage.drawLine({start:{x:S.margin,y:y-3},end:{x:tW-S.margin,y:y-3},thickness:.5,color:rgb(.85,.75,.65)});links.push({x:S.margin,y:y-entryH+4,w:tW-S.margin*2,h:entryH,pageIdx:item.startPage});y-=entryH}const allPages=finalDoc.getPages();for(const lk of links){if(lk.pageIdx>=0&&lk.pageIdx<allPages.length){const ad=finalDoc.context.obj({Type:'Annot',Subtype:'Link',Rect:[lk.x,lk.y,lk.x+lk.w,lk.y+lk.h],Dest:[allPages[lk.pageIdx].ref,'Fit'],Border:[0,0,0]});tocPage.node.addAnnot(finalDoc.context.register(ad))}}pageSources.unshift(title)}catch(e){console.warn('TOC:',e)}}
    if(opts.headersEnabled&&pageSources.length>0&&appFontBuf){try{const cf=await finalDoc.embedFont(appFontBuf);const pages=finalDoc.getPages();const total=pages.length;for(let i=0;i<total;i++){const pg=pages[i];const{width,height}=pg.getSize();const fn2=pageSources[i]||'Document';const rv=s=>s.replace(/{filename}|{n}|{total}/g,m=>({'{filename}':fn2,'{n}':i+1,'{total}':total})[m]||m);if(opts.headerText){const txt=rv(opts.headerText);pg.drawText(txt,{x:S.margin,y:height-S.margin/2,size:8,font:cf,color:rgb(.4,.4,.4)})}if(opts.footerText){const txt=rv(opts.footerText);const tw=cf.widthOfTextAtSize(txt,8);pg.drawText(txt,{x:width-S.margin-tw,y:S.margin/2,size:8,font:cf,color:rgb(.4,.4,.4)})}}}catch(e){console.warn('Headers:',e)}}
    if(finalDoc.getPageCount()>0){const bytes=await finalDoc.save();const blob=new Blob([bytes],{type:'application/pdf'});const url=URL.createObjectURL(blob);const d=new Date(),stamp=`${d.getFullYear()}${p2(d.getMonth()+1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;const name=`converted-${stamp}.pdf`;results.push({name,url,size:blob.size,pages:finalDoc.getPageCount()});lastResultIdx=results.length-1;render();setTimeout(()=>$('results-panel').scrollIntoView({behavior:'smooth',block:'start'}),150)}
  }catch(err){console.error('Critical:',err);alert('Err: '+err.message)}finally{converting=false;$('convert-btn').textContent=t('convert');$('clear-btn').disabled=false;refreshConvertBtn();render()}
});
updateI18n();render();
})();
