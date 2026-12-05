const sample = window.marginaliaSample;
const otherArticles = window.creativeLibrary;
const app = document.querySelector('#app');
const lab = document.querySelector('#lab');
const dialog = document.querySelector('#dialog');
const message = document.querySelector('#message');
const params = new URLSearchParams(location.search);
const model = {
  concept: params.get('concept') === 'trace' ? 'trace' : 'press',
  page: params.get('page') === 'reader' ? 'reader' : 'library',
  resumed: ['resume', 'lookup', 'source', 'saved'].includes(params.get('state')),
  note: ['lookup', 'source', 'saved'].includes(params.get('state')) ? (params.get('state') === 'source' ? 'source' : 'lookup') : '',
  saved: params.get('state') === 'saved',
  empty: params.get('empty') === '1',
  single: params.get('scope') === 'single',
  tab: 'context',
  selectedSyntax: false,
  pdfPage: 2,
  size: 20,
  completed: false,
  extra: null,
};
const abstract = [
  'More and more people are moving to cities, which means cities play a big role in both causing and solving climate change. Cities produce about 70% of global greenhouse gases (GHGs), so finding ways to reduce these is key to reaching climate change goals.',
  'One way to reduce GHGs is through nature-based solutions—using nature, like trees, parks, and green roofs, to make cities greener and healthier.',
  'Nature-based solutions can lower GHGs by storing carbon,',
];
const continued = 'cooling the air, and reducing energy use. They also make cities better places to live by cleaning the air, reducing floods, and supporting biodiversity. In this study, we looked at cities in Europe to understand how much nature-based solutions can reduce GHGs.';
const nextSection = [
  'In 2025, more than half of the people in the world live in cities. Scientists predict that nearly 70% of people will live in cities by the year 2050. According to United Nations projections, cities around the world will need to make space for up to 2.5 billion more people in the next 25 years [1].',
  'Cities are also where most of the world’s energy is used. Energy is needed to power transportation, factories, homes, offices, schools, and shops. Because of this, current cities produce about 70% of all greenhouse gases (GHGs). Examples of GHGs include carbon dioxide (CO₂) and methane (CH₄). These gases trap heat in the Earth’s atmosphere, like a giant blanket, making the planet warmer.',
];
const asset = '../design-exploration/assets/';
const pdfUrl = 'https://www.frontiersin.org/articles/10.3389/frym.2026.1756258/pdf';
const title = '<span>How Nature Can</span> <span>Help Cities Breathe</span> <span>and Stay Cool</span>';
const symbols = { arrow:'M3 10h13m-5-5 5 5-5 5', back:'M17 10H4m5-5-5 5 5 5', plus:'M4 10h12M10 4v12', close:'m5 5 10 10m0-10L5 15', bookmark:'M6 3h8v14l-4-3-4 3z', check:'m4 10 4 4 8-8', page:'M5 3h7l3 3v11H5zM12 3v4h3M8 10h4m-4 3h4' };
const icon = name => `<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="${symbols[name]}"/></svg>`;
const action = (label,name,cls='',symbol='',attr='') => `<button type="button" class="action ${cls}" data-do="${name}" ${attr}>${symbol?icon(symbol):''}<span>${label}</span></button>`;
const progress = () => model.completed?100:sample.progress;

function labControls(){
  if(params.get('capture')==='1') return;
  lab.innerHTML=`<div class="lab-inner"><strong>Editorial Marginalia <span>创意探索</span></strong>
    <div><label>方向 <select id="concept"><option value="press" ${model.concept==='press'?'selected':''}>A · 通栏刊页</option><option value="trace" ${model.concept==='trace'?'selected':''}>B · 引文坐标</option></select></label>
    ${model.page==='library'? `<label>书架 <select id="demo"><option value="filled" ${!model.empty?'selected':''}>已有文章</option><option value="empty" ${model.empty?'selected':''}>首次打开</option></select></label>` : `<label>阅读 <select id="demo"><option value="start" ${!model.resumed?'selected':''}>正常阅读</option><option value="lookup" ${model.note==='lookup'?'selected':''}>划词</option><option value="source" ${model.note==='source'?'selected':''}>原页对照</option></select></label>`}
    <a href="compare.html">前后对照</a></div></div>`;
}
function navigation(){
  return `<header class="site-nav"><div class="wrap nav-inner">
    <button class="brand" data-do="library"><span class="brand-mark" aria-hidden="true"></span>外刊学习助手</button>
    <nav aria-label="主导航">
      ${action('书架','library','','', model.page==='library'?'aria-current="page"':'')}
      ${action('阅读器','start','','',model.page==='reader'?'aria-current="page"':'')}
      ${action('生词本','words')}
    </nav>
    ${action('导入 PDF','import','import','plus')}
  </div></header>`;
}
function queue(){
  return `<section class="wrap queue"><div class="queue-title"><h2>其余文章</h2><span>按本次导入顺序倒序</span></div>
  <ul>${otherArticles.map((row,i)=>`<li><button lang="en" data-do="article-${i}">${row.title}</button>
    <span lang="en">${row.source}</span><strong>${row.progress===0?'未开始':row.progress+'%'}</strong></li>`).join('')}</ul>
  <button class="text-link" data-do="guide">使用指南</button></section>`;
}
function library(){
  if(model.empty) return `<main id="main" tabindex="-1" class="wrap empty"><p>我的书架</p><h1>导入一篇外刊，<br>开始阅读。</h1>
    ${action('导入 PDF','import','solid','plus')} ${action('粘贴正文','paste','outline')} ${action('使用指南','guide','plain')}</main>`;
  return `<main id="main" tabindex="-1" class="library">
    <div class="library-top"><div class="wrap"><h1>我的书架</h1><span>${model.single?1:otherArticles.length+1} 篇已导入</span><button class="text-link" data-do="paste">粘贴正文</button></div></div>
    ${model.concept==='press'?pressFeature():traceFeature()}${model.single?'<div class="wrap single-guide"><button class="text-link" data-do="guide">使用指南</button></div>':queue()}</main>`;
}
function featureText(){
  return `<div class="feature-copy">
    <div class="feature-source"><span lang="en">${sample.source}</span><span>${model.completed?'已打卡':'上次阅读'}</span></div>
    <h2 lang="en"><button data-do="resume">${title}</button></h2>
    <div class="feature-bottom"><div class="progress"><span>阅读进度 <b>${progress()}%</b></span><progress max="100" value="${progress()}" aria-label="阅读进度"></progress></div>
      ${action('继续阅读','resume','resume','arrow')}</div>
  </div>`;
}
function pressFeature(){
  return `<section class="press-spread"><div class="wrap feature-grid">
    ${featureText()}
    ${params.get('art')==='none'? `<aside class="press-citation"><span>本文出处</span><strong lang="en">Jessica Page et al.</strong><p lang="en">Frontiers for Young Minds</p><p>2026 年 6 月 26 日</p>${action('查看原版第 1 页','page-1','resume','page')}</aside>`:
    `<figure class="cover-picture"><button data-do="page-1" aria-label="查看插图所在的原版第 1 页"><img src="assets/cover-illustration.webp" alt="原刊插图，人物俯瞰树木、公园和建筑交织的城市"></button>
    <figcaption><span>原刊插图</span><button class="text-link" data-do="page-1">原版第 1 页</button></figcaption></figure>`}
  </div></section>`;
}
function traceFeature(){
  return `<section class="wrap trace-spread feature-grid">
    ${featureText()}
    <aside class="shelf-note"><div class="shelf-note-heading"><span>上次划词</span><span>原版第 2 页</span></div>
      <div class="shelf-lemma"><strong lang="en">cut</strong><span>减少、降低</span></div>
      <blockquote lang="en">${quote(false)}</blockquote>
      ${action('回到原句','lookup','outline','arrow')}</aside>
  </section>`;
}
function quote(interactive){
  const selected = interactive ? `<button class="term ${model.note?'is-selected':''}" data-do="lookup" aria-label="查词 cut" aria-expanded="${Boolean(model.note)}">cut</button>` : '<mark>cut</mark>';
  const sentence=sample.bookmark.sentence.replace(/\bcut\b/,selected);
  return model.selectedSyntax&&interactive ? sentence.replace('could '+selected+' city GHGs','<mark>could '+selected+' city GHGs</mark>') : sentence;
}
function readerIntro(){
  return `<header class="reader-intro">
    <div class="reading-metadata"><span lang="en">${sample.source}</span><span>进阶</span></div>
    <h1 lang="en">${title}</h1>
    ${model.concept==='press'?'<div class="article-issue"><span>出版于 2026 年 6 月</span><span>本文导入原版第 1–2 页</span></div>':''}
  </header>`;
}
function toolbar(){
  const row = model.extra === null ? null : otherArticles[model.extra];
  return `<div class="reader-toolbar"><div class="wrap toolbar-inner">
    ${action('书架','library','plain','back')}
    <span>阅读进度 <strong>${row ? row.progress : progress()}%</strong></span>
    <div>${row?'':action('PDF 原页','page-'+(model.resumed?2:1),'plain','page')}${action('Aa','settings','plain settings','','aria-label="阅读排版"')}</div>
  </div></div>`;
}
function pageLabel(page){
  return `<button class="folio" lang="zh-CN" data-do="page-${page}">${icon('page')} 原版第 ${page} 页</button>`;
}
function sourceIndex(){
  const atPage=model.resumed?2:1;
  return `<aside class="source-index" aria-label="原版页码"><h2>原版页码</h2>
    ${[1,2].map(page=>`<button data-do="page-${page}" aria-label="查看原版第 ${page} 页" ${atPage===page?'aria-current="location"':''}>0${page}</button>`).join('')}</aside>`;
}
function reader(){
  if(model.extra!==null){
    const row=otherArticles[model.extra];
    return `<main id="main" tabindex="-1" class="reader" style="--size:${model.size}px">${toolbar()}<section class="wrap extra-reading"><p lang="en">${row.source}</p><h1 lang="en">${row.title}</h1><p class="extra-excerpt" lang="en">${row.body}</p><a href="${row.url}" target="_blank" rel="noreferrer">继续阅读原刊</a></section></main>`;
  }
  return `<main id="main" tabindex="-1" class="reader ${model.resumed?'resumed':''}" style="--size:${model.size}px">
    ${toolbar()}<div class="wrap reader-wrap">${model.concept==='trace'?sourceIndex():''}${readerIntro()}
      ${model.resumed?'':`<section class="body-col paper-one" lang="en"><div class="page-rule">${pageLabel(1)}</div><h2>Abstract</h2>${abstract.map(p=>`<p>${p}</p>`).join('')}</section>`}
      <section id="page-two" lang="en"><div class="body-col page-rule">${pageLabel(2)}</div>
        ${model.resumed?'':`<p class="body-col lead">${continued}</p>`}
        <div class="passage-layout"><div class="body-col passage" id="reading-anchor"><p>${quote(true)} Working with nature can help cities reach their climate goals faster and more sustainably.</p></div>
          ${model.note? annotation():''}
        </div>
        <div class="body-col continued"><h2>How Growing Cities Warm the World</h2>${nextSection.map(p=>`<p>${p}</p>`).join('')}</div>
      </section>
      <footer class="body-col reading-footer"><a href="${sample.sourceUrl}" target="_blank" rel="noreferrer">原刊 · Page 等，CC BY</a>
        ${action(model.completed?'已读完并打卡':'读完并打卡','complete','outline','check',model.completed?'disabled':'')}</footer>
    </div></main>`;
}
function proof(){
  return `<figure class="source-proof"><div class="proof-graphic"><img src="assets/source-excerpt.webp" alt="PDF 第 2 页上半段的真实裁切，框标位于 cut 一词">
    <span class="proof-spot" aria-hidden="true"></span></div><figcaption><span>原版第 2 页 · 局部</span>${action('查看整页','page-2','plain','page')}</figcaption></figure>`;
}
function annotation(){
  const tabs = [['context','语境'],['dictionary','词典'],['syntax','句法']];
  return `<aside class="annotation ${model.saved?'annotation-saved':''}" id="annotation" lang="zh-CN" aria-label="语境释义">
    <div class="annotation-top"><span>${model.saved?'已收藏至生词本':'原文批注'}</span><span class="annotation-folio">原版第 2 页</span>${action('关闭释义','dismiss-note','close','close','aria-label="关闭释义"')}</div>
    <div class="annotation-lemma"><h2 lang="en">cut</h2><p>减少、降低 <small>动词</small></p></div>
    <div class="annotation-tabs" aria-label="释义类别">${tabs.map(([key,label])=>action(label,'tab-'+key,'plain','','aria-pressed="'+String(model.tab===key)+'"')).join('')}</div>
    ${model.tab==='dictionary'? `<div class="definition">${sample.dictionary.definition.split('\n').map(line=>`<p>${line}</p>`).join('')}</div>` :
      model.tab==='syntax'? `<div class="definition"><p>静态句法示例</p>${action('could cut city GHGs','syntax','plain','','lang="en" aria-pressed="'+String(model.selectedSyntax)+'"')}<p>谓语与宾语说明可以削减的对象。</p></div>` :
      model.note==='source'?proof():`<blockquote lang="en">${quote(false)}</blockquote>`}
    <div class="note-actions">
      ${action(model.note==='source'?'返回原句':'核对 PDF 第 2 页','proof','plain','page')}
      ${action(model.saved?'已收藏':'收藏词与原句','save','save',model.saved?'check':'bookmark','aria-pressed="'+String(model.saved)+'"')}
    </div></aside>`;
}

function urlState(){
  const url=new URL(location.href);
  url.searchParams.set('concept',model.concept);
  url.searchParams.set('page',model.page);
  const state=model.note==='source'?'source':model.note&&model.saved?'saved':model.note?'lookup':model.resumed?'resume':'start';
  if(model.page==='reader'&&state!=='start') url.searchParams.set('state',state);
  else url.searchParams.delete('state');
  if(model.empty) url.searchParams.set('empty','1'); else url.searchParams.delete('empty');
  if(model.extra!==null) url.searchParams.set('article',String(model.extra+1)); else url.searchParams.delete('article');
  history.replaceState(null,'',url);
}
function render(reset=false){
  const top=reset?0:scrollY;
  document.documentElement.dataset.concept=model.concept;
  labControls();
  app.innerHTML=navigation()+(model.page==='library'?library():reader());
  urlState();
  window.scrollTo(0,top);
  alignRail();
}
function alignRail(){
  const note=document.querySelector('.annotation');
  const word=document.querySelector('.term.is-selected');
  if(!note||!word)return;
  const line=word.getBoundingClientRect();
  const row=note.parentElement.getBoundingClientRect();
  note.style.setProperty('--word-offset',Math.max(0,Math.round(line.top-row.top))+'px');
}
function focus(selector){
  document.querySelector(selector)?.focus({preventScroll:true});
}
function enterReader(resumed, note=''){
  model.page='reader';
  model.resumed=resumed;
  model.note=note;
  model.tab='context';
  model.selectedSyntax=false;
  model.extra=null;
  render(true);
  focus(note?'.annotation .close':'#main');
}
function openNote(anchor){
  if(model.page!=='reader') return enterReader(true,'lookup');
  if(model.note){focus('.annotation .close'); return;}
  const y=anchor?.getBoundingClientRect().top;
  model.note='lookup';
  model.tab='context';
  render();
  const current=document.querySelector('.term')?.getBoundingClientRect();
  if(y!==undefined&&current&&Math.abs(current.top-y)>1) window.scrollBy(0,current.top-y);
  const note=document.querySelector('.annotation')?.getBoundingClientRect();
  if(current&&note&&note.top+80>innerHeight&&current.top>95) {
    window.scrollBy(0,Math.min(note.top+128-innerHeight,current.top-95));
  }
+  focus('.annotation .close');
}
let dialogReturn;
function popup(kind, heading, content, trigger){
  if(!dialog.open) dialogReturn=trigger||document.activeElement;
  dialog.dataset.kind=kind;
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${heading}</h2>${action('关闭','close-dialog','close','close','aria-label="关闭对话框"')}</div>${content}`;
  if(!dialog.open) dialog.showModal(); else focus('#dialog .close');
}
function showPdf(page,trigger){
  model.pdfPage=page;
  popup('pdf','原版第 '+page+' 页',`<div class="pdf-tools">${action('上一页','flip-prev','outline','',''+(page===1?'disabled':''))}
    <span>${page} / 2</span>${action('下一页','flip-next','outline','',''+(page===2?'disabled':''))}
    <a href="${pdfUrl}" target="_blank" rel="noreferrer">出版方 PDF</a></div>
    <figure class="pdf-full"><img src="${asset}original-${page}.webp" alt="出版方 PDF 原版第 ${page} 页" width="1019" height="1440">
      ${page===2?'<span class="full-spot" aria-hidden="true"></span>':''}</figure>`,trigger);
}
function openAction(name,trigger){
  if(name==='library'){
    Object.assign(model,{page:'library',note:'',resumed:false,extra:null});
    render(true); focus('#main');
  } else if(name==='start'||name==='resume') enterReader(name==='resume');
  else if(name.startsWith('article-')){
    Object.assign(model,{page:'reader',extra:Number(name.slice(8)),note:'',resumed:false}); render(true); focus('#main');
  } else if(name==='lookup') openNote(trigger);
  else if(name==='dismiss-note'){
    model.note=''; model.selectedSyntax=false; render(); focus('.term');
  } else if(name==='proof'){
    model.note=model.note==='source'?'lookup':'source'; model.tab='context'; model.selectedSyntax=false; render(); focus('[data-do="proof"]');
  } else if(name.startsWith('tab-')){
    model.tab=name.slice(4);model.selectedSyntax=false;render();focus('[data-do="'+name+'"]');
  } else if(name==='syntax'){
    model.selectedSyntax=!model.selectedSyntax;render();focus('[data-do="syntax"]');
  } else if(name==='save'){
    if(!model.saved){model.saved=true; render(); focus('[data-do="save"]'); message.textContent='已收藏 cut、原句和原版第 2 页。';}
  } else if(name.startsWith('page-')) showPdf(Number(name.at(-1)),trigger);
  else if(name==='flip-prev'||name==='flip-next') showPdf(model.pdfPage+(name==='flip-prev'?-1:1));
  else if(name==='close-dialog') dialog.close();
  else if(name==='guide') popup('text','使用指南',sample.guide.paragraphs.map(p=>`<p>${p}</p>`).join(''),trigger);
  else if(name==='words') popup('text','生词本',model.saved?`<h3 lang="en">cut</h3><p>减少、降低</p><blockquote lang="en">${quote(false)}</blockquote>${action('回到原句','words-note','outline','arrow')}`:'<p>在阅读器选中 cut，收藏后可在这里看到原句。</p>',trigger);
  else if(name==='words-note'){dialog.close();enterReader(true,'lookup');}
  else if(name==='settings') popup('text','阅读排版',`<label class="font-setting">正文字号 <input id="font" type="range" min="16" max="28" value="${model.size}"><output>${model.size} px</output></label>`,trigger);
  else if(name==='import'||name==='paste') popup('text',name==='import'?'导入 PDF':'粘贴正文','<p>当前预览使用已导入的真实样文。导入、校对和持久化保存在现有应用中完成。</p>',trigger);
  else if(name==='complete'){model.completed=true;render();message.textContent='在当前预览中已读完。';}
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-do]');
  if(button&&!button.disabled)openAction(button.dataset.do,button);
});
document.addEventListener('pointerup',e=>{
  if(!e.target.closest('.passage')||getSelection()?.toString().trim().toLowerCase()!=='cut')return;
  openNote(document.querySelector('.term'));
});
document.addEventListener('keydown',e=>{
  if(dialog.open)return;
  if(e.altKey&&e.key.toLowerCase()==='l'&&getSelection()?.toString().trim().toLowerCase()==='cut'){
    e.preventDefault();openNote(document.querySelector('.term'));
  } else if(e.key==='Escape'&&model.note)openAction('dismiss-note');
});
dialog.addEventListener('close',()=>{if(dialogReturn?.isConnected)dialogReturn.focus({preventScroll:true});});
document.addEventListener('input',e=>{
  if(e.target.id!=='font')return;
  model.size=Number(e.target.value);
  document.querySelector('.reader').style.setProperty('--size',model.size+'px');
  e.target.nextElementSibling.textContent=model.size+' px';
  alignRail();
});
lab.addEventListener('change',e=>{
  if(e.target.id==='concept'){
    model.concept=e.target.value;render(true);focus('#concept');
  } else if(e.target.id==='demo'){
    if(model.page==='library'){model.empty=e.target.value==='empty';render(true);focus('#demo');}
    else {
      const state=e.target.value;enterReader(state!=='start',state==='start'?'':state);focus('#demo');
    }
  }
});
if(params.has('article')&&otherArticles[Number(params.get('article'))-1])model.extra=Number(params.get('article'))-1;
render(true);
window.addEventListener('resize',alignRail);
document.fonts.ready.then(alignRail);
