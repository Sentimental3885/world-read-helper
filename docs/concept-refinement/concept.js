const sample = window.marginaliaSample;
const assets = '../design-exploration/assets/';
const params = new URLSearchParams(location.search);
const preview = document.querySelector('#preview');
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const announcement = document.querySelector('#announcement');
const capture = params.get('capture') === '1';
const demo = params.get('demo') === '1';
const shelfStates = [['empty','空书架'],['single','单篇文章'],['multi','多篇文章'],['long','超长标题']];
const stage = params.get('stage') || (demo ? 'resume' : 'reading');
const state = {
  page: params.get('page') === 'reader' || demo ? 'reader' : 'shelf',
  shelf: shelfStates.some(([key]) => key === params.get('shelf')) ? params.get('shelf') : 'multi',
  theme: params.get('theme') === 'dark' ? 'dark' : 'light',
  document: 'main', note: '', saved: stage === 'saved', finished: false, removed: new Set(),
  position: 1, size: 20, leading: 1.72, syntax: false, step: 0,
};
const records = [
  {...sample,id:'main',kind:'pdf',url:sample.sourceUrl},
  ...window.creativeLibrary.map((record,index) => ({...record,id:'text-'+index})),
];
const longRecord = {
  id:'long',kind:'citation',progress:0,source:'Intergovernmental Panel on Climate Change',
  title:'Climate Change 2023: Synthesis Report. Contribution of Working Groups I, II and III to the Sixth Assessment Report of the Intergovernmental Panel on Climate Change',
  url:'https://www.ipcc.ch/report/sixth-assessment-report-cycle/2023/',
};
const firstPage = [
  'More and more people are moving to cities, which means cities play a big role in both causing and solving climate change. Cities produce about 70% of global greenhouse gases (GHGs), so finding ways to reduce these is key to reaching climate change goals.',
  'One way to reduce GHGs is through nature-based solutions—using nature, like trees, parks, and green roofs, to make cities greener and healthier.',
  'Nature-based solutions can lower GHGs by storing carbon,',
];
const continuation = 'cooling the air, and reducing energy use. They also make cities better places to live by cleaning the air, reducing floods, and supporting biodiversity. In this study, we looked at cities in Europe to understand how much nature-based solutions can reduce GHGs.';
const nextPassages = [
  'In 2025, more than half of the people in the world live in cities. Scientists predict that nearly 70% of people will live in cities by the year 2050. According to United Nations projections, cities around the world will need to make space for up to 2.5 billion more people in the next 25 years [1].',
  'Cities are also where most of the world’s energy is used. Energy is needed to power transportation, factories, homes, offices, schools, and shops. Because of this, current cities produce about 70% of all greenhouse gases (GHGs). Examples of GHGs include carbon dioxide (CO₂) and methane (CH₄). These gases trap heat in the Earth’s atmosphere, like a giant blanket, making the planet warmer. This process is often called global warming or climate change.',
];
const nextSentence='Working with nature can help cities reach their climate goals faster and more sustainably.';
const pdfUrl='https://www.frontiersin.org/articles/10.3389/frym.2026.1756258/pdf';
const paths = {
  add:'M4 10h12m-6-6v12',arrow:'M4 10h12m-4-4 4 4-4 4',back:'M16 10H4m4-4-4 4 4 4',
  page:'M5 3h7l3 3v11H5zM12 3v4h3M8 10h4m-4 3h4',close:'m5 5 10 10m0-10L5 15',
  check:'m4 10 4 4 8-8',bookmark:'M6 3h8v14l-4-3-4 3z',book:'M10 5c-2-1-4-1-7-1v11c3 0 5 0 7 2 2-2 4-2 7-2V4c-3 0-5 0-7 1Zm0 0v12',
};
const icon = name => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const button = (name,action,kind='',symbol='',attrs='') => `<button type="button" data-action="${action}" class="button ${kind}" ${attrs}>${symbol?icon(symbol):''}<span>${name}</span></button>`;
const progress = () => state.finished ? 100 : sample.progress;
const focus = (selector, within=document, preventScroll=true) => within.querySelector(selector)?.focus({preventScroll});

function previewBar(){
  if(capture)return;
  const options = shelfStates.map(([key,label]) => `<option value="${key}" ${state.shelf===key?'selected':''}>${label}</option>`).join('');
  preview.innerHTML=`<div class="preview-bar wrap"><strong>Editorial Marginalia <span>概念预览</span></strong>
    <div><label>页面 <select id="preview-page"><option value="shelf" ${state.page==='shelf'?'selected':''}>书架</option><option value="reader" ${state.page==='reader'?'selected':''}>阅读器</option></select></label>
    <label ${state.page==='reader'?'hidden':''}>书架样本 <select id="preview-shelf">${options}</select></label>
    <label>主题 <select id="preview-theme"><option value="light" ${state.theme==='light'?'selected':''}>浅色</option><option value="dark" ${state.theme==='dark'?'selected':''}>深色</option></select></label>
    <a href="?page=reader&demo=1&theme=${state.theme}">交互演示</a><a href="compare.html">前后截图</a></div></div>`;
}

function updateDemo(step=state.step){
  state.step=Math.max(state.step,step);
  const box=document.querySelector('#demo-progress');
  if(!box)return;
  const steps=['点按或划选 cut','在批注里打开 PDF 局部','查看 PDF 整页并返回','收藏词与原句','继续阅读'];
  box.innerHTML=state.step===steps.length ? '<strong>演示完成</strong><span>已收藏，可回到所在段落继续读。</span>'
    : `<strong>第 ${state.step+1} 步 / ${steps.length}</strong><span>${steps[state.step]}</span>`;
}

function nav(){
  return `<header class="masthead wrap ${state.page==='reader'?'reader-masthead':''}">
    <button class="brand" data-action="shelf">外刊学习助手</button>
    <nav aria-label="主导航">
      ${[['书架','shelf'],['导入','import'],['阅读器','open-main'],['生词本','words'],['打卡日历','calendar']].map(([text,actionName])=>button(text,actionName,'nav-link','',''+((state.page==='shelf'&&actionName==='shelf')||(state.page==='reader'&&actionName==='open-main')?'aria-current="page"':''))).join('')}
    </nav>
  </header>`;
}

function shelfRecords(){
  const list=state.shelf==='empty'?[]:state.shelf==='single'?records.slice(0,1):state.shelf==='long'?[longRecord,...records]:records;
  return list.filter(record=>!state.removed.has(record.id));
}

function articleRow(record){
  const percent=record.id==='main'?progress():record.progress;
  const done=record.id==='main'&&state.finished;
  const kind=record.kind==='pdf'?'PDF':record.kind==='text'?'粘贴正文':'书目样本';
  return `<li class="shelf-row">
    <div class="row-content"><h2 lang="en"><button data-action="open-${record.id}">${record.title}</button></h2>
      <p class="row-meta"><span lang="en">${record.source}</span><span>${kind}</span>${record.difficulty?`<span class="level">${record.difficulty.level}</span>`:''}</p>
    </div>
    <div class="row-progress"><div><span>阅读进度</span><strong>${done?'已打卡':percent?percent+'%':'未开始'}</strong></div>
      <progress aria-label="阅读进度" value="${percent}" max="100"></progress></div>
    <div class="row-actions">${button(percent?'继续阅读':record.kind==='citation'?'查看书目':'开始阅读','open-'+record.id,'outline')}
      ${button('删除','remove-'+record.id,'muted-action','',`aria-label="删除 ${record.title}"`)}</div>
  </li>`;
}

function shelfPage(){
  const list=shelfRecords();
  const citation=list.some(record=>record.kind==='citation');
  const count=list.length-Number(citation);
  return `<main id="main" tabindex="-1" class="shelf wrap">
    <header class="shelf-head"><div><h1>我的书架</h1><p>${count?count+' 篇已导入文章':'还没有导入文章'}${citation?' · 1 条书目样本':''}</p></div>
      <div class="shelf-actions">${button('导入 PDF','import','solid','add')}${button('粘贴正文','paste','text-link')}</div></header>
    ${list.length?`<ul class="shelf-list" aria-label="已导入文章">${list.map(articleRow).join('')}</ul>
    <footer class="shelf-footer">${button('使用指南','guide','text-link','book')}</footer>`:
    `<section class="empty-shelf"><h2>导入一篇外刊，开始阅读</h2><p>选中正文里的英文即可查词、收藏原句，并在有出处时核对 PDF 原页。</p>
    ${button('阅读快速开始','guide','outline','book')}</section>`}
  </main>`;
}

function folio(number){
  return `<div id="page-${number}" class="folio" data-page="${number}" lang="zh-CN">${button('原版第 '+number+' 页','pdf-'+number,'quiet','page')}</div>`;
}
function indexRail(){
  return `<aside class="index" aria-label="原版页码索引"><h2>原版页码</h2><ol>
    <li>${button('1','jump-1','index-link','','aria-label="跳到正文原版第 1 页" aria-current="location"')}</li>
    <li>${button('2','jump-2','index-link','','aria-label="跳到正文原版第 2 页"')}</li></ol></aside>`;
}
function readingToolbar(hasPdf){
  return `<header class="reading-toolbar"><div class="reading-toolbar-inner wrap">
    ${button('返回书架','shelf','quiet','back')}
    <span class="toolbar-progress">阅读进度 <strong>${hasPdf?progress():0}%</strong></span>
    <div class="toolbar-actions">
      ${hasPdf?button('原页','current-pdf','quiet','page'):''}
      ${button('Aa','settings','quiet aa','','aria-label="阅读排版"')}
    </div></div>${demo&&!capture&&hasPdf?'<div id="demo-progress" class="demo-progress wrap" aria-live="polite"></div>':''}</header>`;
}

function readerPage(){
  const documentRecord=records.find(record=>record.id===state.document) || longRecord;
  const hasPdf=documentRecord.kind==='pdf';
  return `<main id="main" tabindex="-1" class="reader" style="--reading-size:${state.size}px;--leading:${state.leading}">
    ${readingToolbar(hasPdf)}
    <div class="wrap reader-grid ${hasPdf?'':'plain-document'}">
      ${hasPdf?indexRail():''}
      <article class="reading" aria-labelledby="article-title">
        <header class="reading-title"><h1 id="article-title" lang="en">${documentRecord.title}</h1>
        <div class="reading-meta"><span lang="en">${documentRecord.source}</span>
        ${hasPdf?'<span class="level">进阶</span><span>原版第 1–2 页</span>':''}</div></header>
        ${hasPdf? `${folio(1)}<section class="prose" lang="en"><h2>Abstract</h2>
          ${firstPage.map(text=>`<p>${text}</p>`).join('')}</section>
          ${folio(2)}<section class="prose" lang="en"><p class="lead">${continuation}</p>
            <div class="pair" id="reading-anchor">
              <p id="source-sentence">${sample.bookmark.sentence.replace('could cut city GHGs','<span class="syntax-phrase">could <button class="term" data-action="lookup" aria-controls="note" aria-expanded="false" aria-label="查词 cut">cut</button> city GHGs</span>')}</p>
              <aside id="note" class="note" lang="zh-CN" aria-label="页边批注" hidden></aside>
            </div><p>${nextSentence}</p>
            <h2>How Growing Cities Warm the World</h2>${nextPassages.map(text=>`<p>${text}</p>`).join('')}</section>`
          : documentRecord.body ? `<div class="prose" lang="en"><p>${documentRecord.body}</p></div>` : '<p class="citation-only">书目样本用于验证长标题排版，可从下方打开出版方报告。</p>'}
        <footer class="reading-footer"><a href="${documentRecord.url}" target="_blank" rel="noreferrer">出版方页面</a>
        ${hasPdf?button(state.finished?'已读完并打卡':'读完并打卡','finish','outline','check',state.finished?'disabled':''):''}</footer>
      </article>
    </div>
  </main>`;
}
function exampleQuote(){
  return sample.bookmark.sentence.replace(/\bcut\b/,'<mark>cut</mark>');
}
function noteContent(){
  if(state.note==='dictionary')return `<div class="dictionary">${sample.dictionary.definition.split('\n').map(line=>`<p>${line}</p>`).join('')}</div>`;
  if(state.note==='syntax')return `<div class="analysis"><p>静态 AI 解析示例</p>
    ${button('could cut city GHGs','syntax-part','syntax-part','','lang="en" aria-pressed="'+state.syntax+'"')}
    <p>谓语说明这些措施能够减少什么。</p></div>`;
  if(state.note==='source')return `<figure class="proof"><div class="pdf-image"><img src="../creative-exploration/assets/source-excerpt.webp" alt="原版第 2 页局部，cut city GHGs，框定位 cut"><span class="pdf-mark excerpt" aria-hidden="true"></span></div>
    <figcaption><span>PDF 局部</span>${button('查看整页','pdf-2','text-link')}</figcaption></figure>`;
  return `<p class="note-gloss">减少、降低</p><blockquote lang="en">${exampleQuote()}</blockquote>`;
}
function updateNote(){
  const note=document.querySelector('#note');
  const term=document.querySelector('.term');
  if(!note||!term)return;
  note.hidden=!state.note;
  note.classList.toggle('saved',state.saved);
  term.setAttribute('aria-expanded',String(Boolean(state.note)));
  term.classList.toggle('selected',Boolean(state.note));
  const sentence=term.closest('#source-sentence');
  sentence.classList.toggle('syntax-on',state.syntax);
  if(!state.note)return;
  const tabs=[['语境释义','context'],['词典','dictionary'],['AI 解析','syntax']];
  note.innerHTML=`<div class="note-heading"><div><span class="note-folio">原版第 2 页</span><h2 id="note-title" tabindex="-1" lang="en">cut <small lang="zh-CN">动词</small></h2></div>
    ${button('关闭批注','close-note','icon-only','close','aria-label="关闭批注"')}</div>
    <div class="note-tabs" aria-label="批注内容">${tabs.map(([label,key])=>button(label,'note-'+key,'note-tab','','aria-pressed="'+String(state.note===key||(state.note==='source'&&key==='context'))+'"')).join('')}</div>
    ${noteContent()}
    <div class="note-actions">${button(state.note==='source'?'返回原句':'核对 PDF','proof','quiet','page')}
    ${button(state.saved?'已收藏':'收藏词与原句','save','outline',state.saved?'check':'bookmark','aria-pressed="'+state.saved+'"')}</div>
    ${state.saved?button('继续阅读','continue','text-link','arrow'):''}`;
  alignNote();
}

function alignNote(){
  const note=document.querySelector('#note:not([hidden])');
  const term=document.querySelector('.term');
  if(!note||!term)return;
  const source=term.getBoundingClientRect();
  const base=note.parentElement.getBoundingClientRect();
  note.style.setProperty('--pin', Math.max(0, source.top+source.height/2-base.top)+'px');
}
function updateTheme(){
  document.documentElement.dataset.theme=state.theme;
  const url=new URL(location.href);
  url.searchParams.set('theme',state.theme);
  history.replaceState(null,'',url);
}
function render(){
  previewBar();
  updateTheme();
  app.innerHTML=nav()+(state.page==='shelf'?shelfPage():readerPage());
  if(state.page==='reader')updateNote();
  updateDemo();
}
function syncPage(){
  const toolbar=document.querySelector('.reading-toolbar');
  const second=document.querySelector('#page-2');
  if(!toolbar||!second)return;
  state.position=second.getBoundingClientRect().top<=toolbar.getBoundingClientRect().bottom+34?2:1;
  for(const link of document.querySelectorAll('.index-link')){
    if(link.dataset.action==='jump-'+state.position)link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
}
function readingPosition(){
  const anchor=document.querySelector('#reading-anchor');
  if(!anchor)return;
  anchor.scrollIntoView({block:'start'});
  syncPage();
}
function openDocument(id, resume){
  Object.assign(state,{page:'reader',document:id,note:'',syntax:false});
  render();
  if(resume)readingPosition();else window.scrollTo(0,0);
  if(resume)focus('.term');else focus('#main');
}
function showNote(){
  if(!state.note){
    state.note='context';
    updateNote();
    updateDemo(1);
  }
  const panel=document.querySelector('#note').getBoundingClientRect();
  const term=document.querySelector('.term').getBoundingClientRect();
  const toolbar=document.querySelector('.reading-toolbar').getBoundingClientRect();
  if(panel.top+65>innerHeight&&term.top>toolbar.bottom+16)window.scrollBy(0,Math.min(panel.top+85-innerHeight,term.top-toolbar.bottom-16));
  focus('#note-title');
}
function closeNote(){
  state.note='';
  state.syntax=false;
  updateNote();
  const term=document.querySelector('.term');
  if(term && (term.getBoundingClientRect().bottom<100||term.getBoundingClientRect().top>innerHeight))term.scrollIntoView({block:'center'});
  term?.focus({preventScroll:true});
}

let returnFocus;
let pdfPage=2;
function showDialog(kind,title,content,trigger){
  if(!dialog.open)returnFocus=trigger||document.activeElement;
  dialog.dataset.kind=kind;
  dialog.innerHTML=`<div class="dialog-heading"><h2 id="dialog-title">${title}</h2>${button('关闭','close-dialog','icon-only','close','aria-label="关闭对话框"')}</div>${content}`;
  if(!dialog.open)dialog.showModal();else focus('.dialog-heading .icon-only',dialog);
  dialog.scrollTop=0;
}
function showPdf(page,trigger){
  pdfPage=page;
  showDialog('pdf','PDF 原版第 '+page+' 页',`<div class="pdf-controls">${button('上一页','pdf-prev','outline','',page===1?'disabled':'')}
  <span>${page} / 2</span>${button('下一页','pdf-next','outline','',page===2?'disabled':'')}
  <a href="${pdfUrl}" target="_blank" rel="noreferrer">出版方 PDF</a></div>
  <figure class="pdf-image"><img src="${assets}original-${page}.webp" width="1019" height="1440" alt="出版方 PDF 原版第 ${page} 页">${page===2&&state.note?'<span class="pdf-mark full" aria-hidden="true"></span>':''}</figure>`,trigger);
  if(state.note==='source'&&page===2)updateDemo(3);
}

function act(action,trigger){
  if(action==='shelf'){
    state.page='shelf';
    render();window.scrollTo(0,0);focus('#main');
  }else if(action==='lookup')showNote();
  else if(action==='close-note'||action==='continue'){
    if(action==='continue'&&state.saved)updateDemo(5);
    closeNote();
  }else if(action.startsWith('note-')){
    state.note=action.slice(5);state.syntax=false;updateNote();focus('[data-action="'+action+'"]');
  }else if(action==='syntax-part'){
    state.syntax=!state.syntax;updateNote();focus('[data-action="syntax-part"]');
  }else if(action==='proof'){
    state.note=state.note==='source'?'context':'source';state.syntax=false;updateNote();
    if(state.note==='source')updateDemo(2);
    focus('[data-action="proof"]');
  }else if(action==='save'){
    if(state.saved)return;
    state.saved=true;updateNote();focus('[data-action="save"]');updateDemo(4);
    announcement.textContent='已收藏 cut、英文原句与原版第 2 页。';
  }else if(action==='current-pdf')showPdf(state.position,trigger);
  else if(action==='pdf-prev'||action==='pdf-next')showPdf(pdfPage+(action==='pdf-prev'?-1:1));
  else if(action.startsWith('pdf-'))showPdf(Number(action.at(-1)),trigger);
  else if(action.startsWith('jump-')){
    const target=document.querySelector('#page-'+action.at(-1));
    target?.scrollIntoView({block:'start'});syncPage();
    target?.querySelector('button').focus({preventScroll:true});
  }else if(action==='close-dialog')dialog.close();
  else if(action==='open-main'&&trigger?.classList.contains('nav-link'))openDocument('main',false);
  else if(action.startsWith('open-')){
    const id=action.slice(5);
    openDocument(id,id==='main'&&progress()>0&&!state.finished);
  }else if(action==='guide'){
    showDialog('guide','快速开始',sample.guide.paragraphs.map(p=>`<p>${p}</p>`).join(''),trigger);
  }else if(action==='words'){
    showDialog('words','生词本',state.saved?`<h3 lang="en">cut</h3><p>减少、降低 · 原版第 2 页</p>
    <blockquote lang="en">${exampleQuote()}</blockquote>${button('回到原句','word-resume','outline','arrow')}`:'<p>收藏词条后，可从这里回到原句。</p>',trigger);
  }else if(action==='word-resume'){
    dialog.close();openDocument('main',true);showNote();
  }else if(action==='settings'){
    showDialog('settings','阅读排版',`<div class="settings"><label>字号 <input id="font-size" type="range" min="16" max="28" value="${state.size}"><output>${state.size} px</output></label>
      <label>行距 <input id="line-height" type="range" min="1.45" max="2.1" step=".01" value="${state.leading}"><output>${state.leading}</output></label>
      ${button(state.theme==='light'?'切换深色':'切换浅色','toggle-theme','outline')}</div>`,trigger);
  }else if(action==='toggle-theme'){
    state.theme=state.theme==='light'?'dark':'light';updateTheme();
    const control=dialog.querySelector('[data-action="toggle-theme"] span');
    if(control)control.textContent=state.theme==='light'?'切换深色':'切换浅色';
    const select=document.querySelector('#preview-theme');if(select)select.value=state.theme;
  }else if(action==='finish'){
    state.finished=true;
    trigger.disabled=true;trigger.querySelector('span').textContent='已读完并打卡';
    document.querySelector('.toolbar-progress strong').textContent='100%';
    announcement.textContent='已在预览中标记读完。';
  }else if(action==='calendar'||action==='import'||action==='paste'){
    const title=action==='calendar'?'打卡日历':action==='import'?'导入 PDF':'粘贴正文';
    showDialog('entry',title,action==='calendar'&&state.finished?'<p>本次预览已标记读完。</p>':'<p>此预览用于评审书架和阅读器。完整功能可在现有应用中使用。</p>',trigger);
  }else if(action.startsWith('remove-')){
    const id=action.slice(7);
    showDialog('remove','移除这篇预览文章？',`<p>此操作仅影响当前预览。</p>${button('移除','confirm-'+id,'outline')}`,trigger);
  }else if(action.startsWith('confirm-')){
    state.removed.add(action.slice(8));dialog.close();render();focus('#main');
  }
}

document.addEventListener('click',event=>{
  const trigger=event.target.closest('[data-action]');
  if(trigger&&!trigger.disabled)act(trigger.dataset.action,trigger);
});
function selectedWord(){
  const selection=getSelection();
  const sentence=document.querySelector('#source-sentence');
  return Boolean(sentence&&selection?.rangeCount&&selection.toString().trim().toLowerCase()==='cut'
    &&sentence.contains(selection.getRangeAt(0).commonAncestorContainer));
}
document.addEventListener('pointerup',event=>{
  if(event.target.closest('#source-sentence')&&selectedWord())showNote();
});
document.addEventListener('keydown',event=>{
  if(dialog.open)return;
  if(event.altKey&&event.key.toLowerCase()==='l'&&selectedWord()){event.preventDefault();showNote();}
  else if(event.key==='Escape'&&state.note)closeNote();
});
dialog.addEventListener('close',()=>{if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});});
document.addEventListener('input',event=>{
  const {target}=event;
  if(target.id!=='font-size'&&target.id!=='line-height')return;
  const font=target.id==='font-size';
  state[font?'size':'leading']=Number(target.value);
  const unit=font?' px':'';
  document.querySelector('.reader').style.setProperty(font?'--reading-size':'--leading',font?target.value+'px':target.value);
  target.nextElementSibling.textContent=target.value+unit;
  alignNote();
});
preview.addEventListener('change',({target})=>{
  if(target.id==='preview-theme'){state.theme=target.value;updateTheme();}
  if(target.id==='preview-page'){act(target.value==='shelf'?'shelf':'open-main',target);focus('#preview-page');}
  if(target.id==='preview-shelf'){state.shelf=target.value;state.removed.clear();render();focus('#preview-shelf');}
});
window.addEventListener('scroll',syncPage,{passive:true});
window.addEventListener('resize',()=>{alignNote();syncPage();});
render();
document.fonts.ready.then(()=>{
  if(state.page==='reader'&&stage!=='reading'){
    if(['lookup','saved','syntax','source','pdf'].includes(stage)) {
      state.note=stage==='source'||stage==='pdf'?'source':stage==='syntax'?'syntax':'context';
      state.syntax=stage==='syntax';
      updateNote();
    }
    readingPosition();
    if(stage==='pdf')showPdf(2);
  }
  alignNote();
  document.documentElement.dataset.ready='true';
});
