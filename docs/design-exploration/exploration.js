const sample = window.marginaliaSample;
const prototype = document.querySelector('#prototype');
const comparison = document.querySelector('#comparison');
const dialog = document.querySelector('#dialog');
const status = document.querySelector('#status');
const originalIsModal = matchMedia('(max-width: 1030px)');
const params = new URLSearchParams(location.search);
const libraryVariants = [['cover', '杂志封面'], ['directory', '编辑目录'], ['room', '个人阅读室']];
const readerVariants = [['quiet', '沉浸阅读'], ['marginal', '页边批注'], ['desk', '专业工作台']];
const states = [['read', '正常阅读'], ['lookup', '划词释义'], ['original', 'PDF 原页']];
const modes = [...libraryVariants, ...readerVariants].map(([id]) => id);
const initialMode = params.get('view');
const model = {
  mode: modes.includes(initialMode) ? initialMode : 'cover',
  library: libraryVariants.some(([id]) => id === initialMode) ? initialMode : 'cover',
  reader: readerVariants.some(([id]) => id === initialMode) ? initialMode : 'marginal',
  state: states.some(([id]) => id === params.get('state')) ? params.get('state') : 'read',
  theme: params.get('theme') === 'dark' ? 'dark' : 'light',
  empty: params.get('empty') === '1',
  saved: false,
  finished: false,
  fontSize: 20,
  leading: 1.72,
  page: params.get('state') === 'original' ? 2 : 1,
  currentPage: params.get('state') && params.get('state') !== 'read' ? 2 : 1,
  detail: 'context',
  syntaxPart: '',
};

// Taken from the original PDF. The page break stays at the source position.
const pageOne = [
  'More and more people are moving to cities, which means cities play a big role in both causing and solving climate change. Cities produce about 70% of global greenhouse gases (GHGs), so finding ways to reduce these is key to reaching climate change goals.',
  'One way to reduce GHGs is through nature-based solutions—using nature, like trees, parks, and green roofs, to make cities greener and healthier.',
  'Nature-based solutions can lower GHGs by storing carbon,',
];
const pageTwoLead = 'cooling the air, and reducing energy use. They also make cities better places to live by cleaning the air, reducing floods, and supporting biodiversity. In this study, we looked at cities in Europe to understand how much nature-based solutions can reduce GHGs.';
const pageTwo = [
  'In 2025, more than half of the people in the world live in cities. Scientists predict that nearly 70% of people will live in cities by the year 2050. According to United Nations projections, cities around the world will need to make space for up to 2.5 billion more people in the next 25 years [1].',
  'Cities are also where most of the world’s energy is used. Energy is needed to power transportation, factories, homes, offices, schools, and shops. Because of this, current cities produce about 70% of all greenhouse gases (GHGs). Examples of GHGs include carbon dioxide (CO₂) and methane (CH₄). These gases trap heat in the Earth’s atmosphere, like a giant blanket, making the planet warmer. This process is often called global warming or climate change.',
  'The Intergovernmental Panel on Climate Change (IPCC) recommends that we should try to limit global warming to 1.5–2°C above global temperatures from before humans started burning lots of coal and oil in factories and cars, about 150 years ago. To do this, many cities will need to reduce the GHGs they emit to net zero [2].',
];
const syntax = [
  ['主语', 'nature-based solutions', '指出能减少排放的措施。'],
  ['谓语与宾语', 'could cut city GHGs', '表示这些措施能够减少城市温室气体排放。'],
  ['幅度', 'by an average of 17%', 'by 引出减少的幅度。'],
];

const icons = {
  mark: '<path d="M9 3H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h4M9 7h7m-7 4h5m-5 4h7"/>',
  back: '<path d="m11 4-6 6 6 6M5 10h11"/>',
  next: '<path d="m8 4 6 6-6 6"/>',
  prev: '<path d="m12 4-6 6 6 6"/>',
  plus: '<path d="M4 10h12M10 4v12"/>',
  file: '<path d="M5 2.5h7l4 4v11H5zM12 2.5v4h4M8 10h5m-5 3h5"/>',
  note: '<path d="M4 4h12v9h-6l-4 3v-3H4zM7 7h6m-6 3h4"/>',
  book: '<path d="M10 5c-2-1.5-4.5-1.5-7-1v11c2.5-.5 5 0 7 1.5 2-1.5 4.5-2 7-1.5V4c-2.5-.5-5-.5-7 1Zm0 0v11.5"/>',
  bookmark: '<path d="M6 3.5h8v13l-4-2.5-4 2.5z"/>',
  close: '<path d="m5 5 10 10M15 5 5 15"/>',
  check: '<path d="m4 10 4 4 8-8"/>',
  moon: '<path d="M15.7 13.2A6.8 6.8 0 0 1 7.2 4a6.7 6.7 0 1 0 8.5 9.2Z"/>',
  expand: '<path d="M12 4h4v4m0-4-5 5M8 16H4v-4m0 4 5-5"/>',
};
function icon(name) {
  return `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}
const isLibrary = () => libraryVariants.some(([id]) => id === model.mode);
const progress = () => model.finished ? 100 : sample.progress;
const originalUrl = 'https://www.frontiersin.org/articles/10.3389/frym.2026.1756258/pdf';
const publicationDate = new Date(sample.publicationDate+'T00:00:00Z');
const issueMonth = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long',timeZone:'UTC'}).format(publicationDate);
const issueDate = new Intl.DateTimeFormat('zh-CN',{dateStyle:'long',timeZone:'UTC'}).format(publicationDate);

function button(label, action, { shape = '', symbol = '', attributes = '' } = {}) {
  return `<button type="button" data-action="${action}" class="control ${shape}" ${attributes}>${symbol ? icon(symbol) : ''}<span>${label}</span></button>`;
}

function preview() {
  if (params.get('capture') === '1') {
    comparison.hidden = true;
    return;
  }
  const options = (variants) => variants.map(([id, label]) =>
    `<option value="${id}" ${model.mode === id ? 'selected' : ''}>${label}</option>`).join('');
  comparison.innerHTML = `
    <div class="compare-name">Editorial Marginalia <span>视觉探索</span></div>
    <div class="compare-controls">
      <label>原型<select id="variant"><optgroup label="书架">${options(libraryVariants)}</optgroup><optgroup label="阅读器">${options(readerVariants)}</optgroup></select></label>
      ${isLibrary()
        ? `<label>状态<select id="library-state"><option value="filled" ${model.empty ? '' : 'selected'}>已有文章</option><option value="empty" ${model.empty ? 'selected' : ''}>首次打开</option></select></label>`
        : `<label>状态<select id="reader-state">${states.map(([id, label]) => `<option value="${id}" ${model.state === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>`}
      <label>主题<select id="theme"><option value="light" ${model.theme === 'light' ? 'selected' : ''}>浅色</option><option value="dark" ${model.theme === 'dark' ? 'selected' : ''}>深色</option></select></label>
      <a href="screenshots/index.html">截图对照</a>
    </div>`;
}

function masthead() {
  return `<header class="masthead"><div class="masthead-inner">
    <a href="?view=${model.library}" class="wordmark" data-action="library">${icon('mark')}<span>外刊学习助手</span></a>
    <nav aria-label="主导航">
      <button data-action="library" ${isLibrary() ? 'aria-current="page"' : ''}>书架</button>
      <button data-action="reader" ${!isLibrary() ? 'aria-current="page"' : ''}>阅读器</button>
      <button data-action="words">生词本</button>
    </nav>
    <div class="masthead-end">
      ${button('导入 PDF', 'import', {shape:'solid header-import',symbol:'plus'})}
    </div>
  </div></header>`;
}

function progressBar() {
  return `<div class="progress-label"><span>阅读进度</span><strong>${progress()}%</strong></div>
    <progress aria-label="阅读进度" max="100" value="${progress()}">${progress()}%</progress>`;
}

function guideRow(detailed = true) {
  return `<button class="guide-row" data-action="guide"><span class="guide-icon">${icon('book')}</span>
    <span><strong>${sample.guide.title}</strong>${detailed ? '<small>导入、查词与阅读打卡</small>' : ''}</span><span class="guide-arrow">${icon('next')}</span></button>`;
}

function emptyShelf() {
  return `<section class="empty-layout">
    <div class="empty-main"><h2>导入一篇外刊，<br>开始阅读。</h2>
      <p>导入 PDF 或粘贴英文正文。阅读时选中英文即可查词。</p>
      <div class="actions">${button('导入 PDF', 'import', {shape:'solid',symbol:'plus'})}${button('粘贴正文','paste',{shape:'text-control'})}</div>
    </div>
    <aside class="empty-guide">${guideRow()}</aside>
  </section>`;
}

function coverShelf() {
  return `<div class="cover-grid">
    <article class="cover-feature">
      <div class="cover-meta"><span lang="en">${sample.source}</span><span>${issueMonth}</span></div>
      <h2 lang="en"><a href="?view=${model.reader}" data-action="resume"><span>How Nature Can</span> <span>Help Cities Breathe</span> <span>and Stay Cool</span></a></h2>
      <div class="cover-bottom"><div class="cover-progress">${progressBar()}</div>${button('继续阅读','resume',{shape:'cover-action',symbol:'book'})}</div>
    </article>
    <aside class="cover-aside">
      <div class="cover-source"><h2>文章出处</h2><p class="cover-citation">Jessica Page 等</p><dl>
        <div><dt>出版日期</dt><dd>${issueDate}</dd></div>
        <div><dt>导入页码</dt><dd>原版第 1–2 页</dd></div><div><dt>阅读难度</dt><dd>${sample.difficulty.level}</dd></div>
      </dl>${button('查看原版','open-original-2',{shape:'text-control',symbol:'file'})}</div>
      ${guideRow()}
    </aside>
  </div>`;
}

function directoryShelf() {
  return `<section class="directory-list" aria-label="已导入文章">
    <div class="directory-titles"><span>文章</span><span>来源与难度</span><span>阅读进度</span></div>
    <article class="directory-entry">
      <div class="directory-article"><h2 lang="en"><a href="?view=${model.reader}" data-action="resume">${sample.title}</a></h2><span class="directory-page">PDF 第 1–2 页</span></div>
      <div class="directory-source"><span lang="en">${sample.source}</span><span>${sample.difficulty.level}</span></div>
      <div class="directory-progress">${progressBar()}${button('继续阅读','resume',{shape:'text-control',symbol:'book'})}</div>
    </article>
    ${guideRow()}
  </section>`;
}

function roomShelf() {
  return `<div class="room-layout">
    <article class="room-current">
      <div class="room-label"><span>${icon('bookmark')} 上次阅读</span><button class="inline-link" data-action="open-original-2">原版第 2 页</button></div>
      <h2 lang="en"><a href="?view=${model.reader}" data-action="resume">${sample.title}</a></h2>
      <p class="room-source"><span lang="en">${sample.source}</span><span class="point-separator"></span><span>${sample.difficulty.level}</span></p>
      <blockquote lang="en">${sample.bookmark.sentence.replace(/\bcut\b/, '<mark>cut</mark>')}</blockquote>
      <div class="room-bottom"><div>${progressBar()}</div>${button('从上次位置继续','resume',{shape:'solid',symbol:'book'})}</div>
    </article>
    <aside class="room-aside"><section><div class="room-side-top"><h2>生词本</h2><button class="inline-link" data-action="words">查看</button></div>
      <div class="saved-line"><strong lang="en">cut</strong><span>${sample.bookmark.mastery}</span></div>
      <p>减少、降低</p><button class="inline-link" data-action="open-lookup">回到原句 · 第 2 页</button></section>
      ${guideRow(false)}
    </aside>
  </div>`;
}

function libraryPage() {
  const variants = {cover: coverShelf, directory: directoryShelf, room: roomShelf};
  return `<main id="main" tabindex="-1" class="frame library library-${model.mode}${model.empty ? ' is-empty' : ''}">
    <div class="library-intro"><div><h1>我的书架</h1><p>${model.empty ? '还没有导入文章' : '1 篇已导入文章'}</p></div>
      ${model.empty ? '' : button('粘贴正文','paste',{shape:'text-control paste-link'})}</div>
    ${model.empty ? emptyShelf() : variants[model.mode]()}
  </main>`;
}

function folio(page) {
  return `<button data-action="original-${page}" class="folio" title="查看 PDF 原版第 ${page} 页">${icon('file')}<span>原版第 ${page} 页</span></button>`;
}

function readingToolbar() {
  return `<div class="reading-toolbar">
    ${button('返回书架','library',{shape:'text-control toolbar-back',symbol:'back'})}
    <div class="reading-status"><span>阅读进度</span><progress max="100" value="${progress()}" aria-label="阅读进度"></progress><strong>${progress()}%</strong></div>
    <div class="toolbar-actions">
      ${button('PDF 原版', 'original-'+model.currentPage,{shape:'text-control',symbol:'file',attributes:'aria-pressed="'+String(model.state==='original')+'"'})}
      ${button('Aa', 'settings',{shape:'text-control settings-toggle',attributes:'aria-label="阅读排版" aria-expanded="false"'})}
    </div>
  </div><div class="settings-wrap" hidden></div>`;
}

function heading() {
  return `<header class="reading-head">
    <div class="reading-journal" lang="en">${sample.source}</div>
    <h1 lang="en">${sample.title}</h1>
    <div class="reading-meta"><span>PDF 第 1–2 页</span><span class="point-separator"></span>
      <details class="difficulty"><summary>${sample.difficulty.level}</summary><div>${sample.difficulty.reasons.map(reason=>`<span>${reason}</span>`).join('')}</div></details>
    </div>
  </header>`;
}

function readingIndex() {
  return `<aside class="reading-index" aria-label="原文目录"><h2>文内导航</h2>
    ${button('摘要', 'jump-1',{shape:'text-control index-link'})}
    ${button('How Growing Cities Warm the World','jump-section',{shape:'text-control index-link',attributes:'lang="en"'})}
    <div class="index-pages"><span>原版页码</span>${folio(1)}${folio(2)}</div>
  </aside>`;
}

function highlighted(sentence, interactive=false) {
  if (interactive) {
    const word = `<button type="button" data-action="lookup" class="word-trigger ${model.state!=='read' ? 'word-selected' : ''}" aria-label="查询 cut" aria-expanded="${model.state==='lookup'}">cut</button>`;
    const withWord = sentence.replace(/\bcut\b/, word);
    if (!model.syntaxPart) return withWord;
    const phrase = model.syntaxPart.replace(/\bcut\b/, word);
    return withWord.replace(phrase, `<mark>${phrase}</mark>`);
  }
  return sentence.replace(/\bcut\b/,'<mark>cut</mark>');
}

function noteContent(compact) {
  if (model.detail === 'dictionary') {
    return `<div class="dictionary-list">${sample.dictionary.definition.split('\n').map(line=>`<p>${line}</p>`).join('')}</div>`;
  }
  if (model.detail === 'syntax') {
    return `<p class="syntax-disclosure">根据原句整理的静态解析</p><div class="syntax-parts">${syntax.map(([label, phrase, meaning], i)=>`
      <button data-action="part-${i}" aria-pressed="${model.syntaxPart===phrase}"><strong>${label}</strong><span lang="en">${phrase}</span><small>${meaning}</small></button>`).join('')}</div>`;
  }
  return `<p class="meaning">减少、降低</p>
    <p class="meaning-context">这里指减少城市温室气体排放。</p>
    ${compact?'':`<blockquote lang="en">${highlighted(sample.bookmark.sentence)}</blockquote>`}`;
}

function notePanel(isDesk = false) {
  const compact = model.mode === 'quiet';
  return `<aside id="lookup-panel" class="annotation-note${isDesk?' desk-note':''}" aria-label="划词释义" lang="zh-CN">
    <div class="note-top"><span>${icon('note')} ${compact?'划词释义':isDesk?'阅读工具':'页边批注'}</span>${button('关闭','close-lookup',{shape:'icon-only note-close',symbol:'close',attributes:'aria-label="关闭释义"'})}</div>
    <div class="lemma"><h2 lang="en">${sample.dictionary.head}</h2><span>动词</span></div>
    <div class="note-tabs" aria-label="释义内容">
      ${[['context','语境释义'],['dictionary','本地词典'],['syntax','句子解析']].map(([id,label])=>button(label,'detail-'+id,{shape:'text-control',attributes:'aria-pressed="'+String(model.detail===id)+'"'})).join('')}
    </div>
    ${noteContent(compact)}
    <div class="note-actions">${button('原版第 2 页','original-2',{shape:'text-control',symbol:'file'})}
    ${button(model.saved?'已收藏':'收藏到生词本','save-word',{shape:'line',symbol:model.saved?'check':'bookmark',attributes:'aria-pressed="'+String(model.saved)+'"'})}</div>
  </aside>`;
}

function passage(showPageOne) {
  return `<article class="reading-text" id="article-body" tabindex="0" lang="en">
    ${showPageOne ? `<section id="paper-1" data-page="1"><div class="page-heading" lang="zh-CN">${folio(1)}</div>
      <h2>Abstract</h2>${pageOne.map(p=>`<p>${p}</p>`).join('')}</section>` : ''}
    <section id="paper-2" data-page="2"><div class="page-heading" lang="zh-CN">${folio(2)}</div>
      ${showPageOne ? `<p>${pageTwoLead}</p>` : ''}
      <div class="annotated-passage"><p class="source-sentence">${highlighted(sample.bookmark.sentence,true)} Working with nature can help cities reach their climate goals faster and more sustainably.</p>
      ${model.state==='lookup' && model.mode!=='desk' ? notePanel() : ''}</div>
      <h2 id="growing-cities" tabindex="-1">How Growing Cities Warm the World</h2>${pageTwo.map(p=>`<p>${p}</p>`).join('')}
    </section>
    <footer class="article-footer" lang="zh-CN"><div><a href="${sample.sourceUrl}" target="_blank" rel="noreferrer">出版来源 · Page 等，2026</a><span>PDF 第 1–2 页 · CC BY</span></div>
    ${button(model.finished?'已读完并打卡':'读完并打卡','finish',{shape:'solid',symbol:'check',attributes:model.finished?'disabled':''})}</footer>
  </article>`;
}

function originalPanel(modal = false) {
  return `<section class="original-panel" aria-label="PDF 原版">
    <div class="original-top"><div><span>PDF 原版</span><h2 id="${modal?'dialog-title':'source-title'}">原版第 ${model.page} 页</h2></div>
      ${button('关闭','close-original',{shape:'icon-only',symbol:'close',attributes:'aria-label="关闭 PDF 原版"'})}
    </div>
    <div class="pdf-controls"><div class="paging" aria-label="PDF 翻页">
      ${button('上一页','pdf-prev',{shape:'icon-only',symbol:'prev',attributes:'aria-label="原版上一页" '+(model.page===1?'disabled':'')})}
      <span>${model.page} / ${sample.lastPage}</span>
      ${button('下一页','pdf-next',{shape:'icon-only',symbol:'next',attributes:'aria-label="原版下一页" '+(model.page===sample.lastPage?'disabled':'')})}
    </div><a href="assets/original-${model.page}.webp" target="_blank" rel="noreferrer">${icon('expand')} 查看大图</a></div>
    <div class="pdf-image"><img src="assets/original-${model.page}.webp" alt="${sample.title}，PDF 原版第 ${model.page} 页" width="1019" height="1440"></div>
    <div class="pdf-foot"><span lang="en">${sample.source}</span><a href="${originalUrl}" target="_blank" rel="noreferrer">出版方 PDF</a></div>
  </section>`;
}

function workspaceRail() {
  if (model.state==='lookup') return notePanel(true);
  if (model.state==='original' && !originalIsModal.matches) return originalPanel();
  return `<aside class="workspace-rail" aria-label="阅读工具"><h2>阅读工具</h2>
    ${button('PDF 原版','original-'+model.currentPage,{shape:'tool-line',symbol:'file'})}
    ${button('划词释义','open-lookup',{shape:'tool-line',symbol:'note'})}
    ${button('长难句解析','open-syntax',{shape:'tool-line',symbol:'book'})}
    <div class="workspace-source"><h3>文章来源</h3><p lang="en">${sample.source}</p><span>导入原版第 1–2 页</span></div>
  </aside>`;
}

function mobileWorkspace() {
  return `<div class="mobile-workspace" aria-label="阅读工具">
    ${button('文内导航','index',{shape:'text-control',symbol:'book'})}
    ${button('查词','open-lookup',{shape:'text-control',symbol:'note'})}
    ${button('解析','open-syntax',{shape:'text-control',symbol:'mark'})}
  </div>`;
}

function readerPage() {
  const spread = model.state === 'original' && model.mode !== 'quiet' && !originalIsModal.matches;
  const compact = model.currentPage === 2;
  return `<main id="main" tabindex="-1" class="frame reader reader-${model.mode}${spread?' source-spread':''}${compact?' is-resumed':''}" data-state="${model.state}"
    style="--reading-size:${model.fontSize}px;--reading-leading:${model.leading}">
    ${readingToolbar()}
    <div class="reader-layout">
      ${model.mode==='desk'?readingIndex():''}
      <div class="reader-content">
        ${heading()}
        ${model.mode==='desk'?mobileWorkspace():''}
        ${passage(!compact)}
      </div>
      ${model.mode==='desk'?workspaceRail():spread?originalPanel():model.mode==='marginal'&&model.state==='read'? `<aside class="page-margin" aria-label="页边出处"><div>${folio(compact?2:1)}<p>在原页查看文字出处</p></div><button class="inline-link margin-lookup" data-action="open-lookup">${icon('note')} 继续阅读和查词</button></aside>` : ''}
    </div>
  </main>`;
}

function saveURL() {
  const url = new URL(location.href);
  url.searchParams.set('view', model.mode);
  for (const [key,value,defaultValue] of [['state',model.state,'read'],['theme',model.theme,'light'],['empty',model.empty?'1':'0','0']]) {
    if (value===defaultValue) url.searchParams.delete(key);
    else url.searchParams.set(key,value);
  }
  history.replaceState(null,'',url);
}

function positionNote() {
  const word = document.querySelector('.annotated-passage .word-selected');
  const note = document.querySelector('.annotated-passage > .annotation-note');
  if (!word || !note) return;
  const passageBounds = note.parentElement.getBoundingClientRect();
  const bounds = word.getBoundingClientRect();
  const previewWidth = note.getBoundingClientRect().width;
  const wordCenter = bounds.left + bounds.width / 2 - passageBounds.left;
  const panelStart = Math.max(0, Math.min(wordCenter - 24, passageBounds.width - previewWidth));
  note.style.setProperty('--word-offset',Math.round(bounds.top-passageBounds.top)+'px');
  note.style.setProperty('--word-inline',Math.round(panelStart)+'px');
  note.style.setProperty('--arrow-offset',Math.round(wordCenter-panelStart)+'px');
}

function render({ reset = false } = {}) {
  const top = reset ? 0 : window.scrollY;
  document.documentElement.dataset.theme = model.theme;
  document.title = (isLibrary()?'书架':'阅读器')+' · Editorial Marginalia';
  preview();
  prototype.innerHTML = masthead() + (isLibrary() ? libraryPage() : readerPage());
  saveURL();
  if (dialog.open && dialog.dataset.kind === 'original' && (model.state!=='original' || (model.mode!=='quiet'&&!originalIsModal.matches))) dismissDialog();
  if (model.state==='original' && !isLibrary() && (model.mode==='quiet'||originalIsModal.matches)) openDialog('original', originalPanel(true));
  window.scrollTo(0, top);
  positionNote();
}

let returnFocus;
let closingDialog = false;

function openDialog(kind, content) {
  if (!dialog.open) returnFocus = document.activeElement;
  dialog.className = 'dialog dialog-'+kind;
  dialog.dataset.kind = kind;
  dialog.setAttribute('aria-labelledby','dialog-title');
  dialog.innerHTML = content;
  if (!dialog.open) dialog.showModal();
}

function dismissDialog() {
  closingDialog = true;
  if (dialog.open) dialog.close();
  delete dialog.dataset.kind;
  closingDialog = false;
  if (returnFocus?.isConnected) returnFocus.focus({preventScroll:true});
}

function smallDialog(kind, title, content) {
  openDialog(kind,`<div class="small-dialog-top"><h2 id="dialog-title">${title}</h2>${button('关闭','close-dialog',{shape:'icon-only',symbol:'close',attributes:'aria-label="关闭"'} )}</div>${content}`);
}

function changeVariant(mode) {
  model.mode = mode;
  if (isLibrary()) model.library = mode;
  else model.reader = mode;
  model.state = 'read';
  model.currentPage = 1;
  if (dialog.open) dismissDialog();
  render({reset:true});
}

function changeReaderState(state, { reset = false } = {}) {
  model.state = state;
  if (reset) model.currentPage = state === 'read' ? 1 : 2;
  model.page = model.currentPage;
  render({reset});
}

function articleFocus(selector) {
  document.querySelector(selector)?.focus({preventScroll:true});
}

let originalReturn = {state:'read',selector:''};

function openOriginal(page, target) {
  const fromLookup = model.state === 'lookup';
  if (isLibrary()) {
    model.mode=model.reader;
    model.currentPage=page;
    window.scrollTo(0,0);
  }
  originalReturn = {
    state:fromLookup?'lookup':'read',
    selector:fromLookup ? '.note-actions [data-action="original-2"]'
      : target?.closest('.toolbar-actions') ? '.toolbar-actions [data-action^="original-"]'
      : `.folio[data-action="original-${page}"]`,
  };
  model.state = 'original';
  model.page = page;
  render();
  if (!dialog.open) articleFocus('.original-panel [data-action="close-original"]');
}

function closeOriginal() {
  if (dialog.open) dismissDialog();
  model.state = originalReturn.state;
  render();
  const destination = originalReturn.selector && document.querySelector(originalReturn.selector);
  if (destination) destination.focus({preventScroll:true});
  else articleFocus('.toolbar-actions [data-action^="original-"]');
}

function openLookup({ resume = false, detail = 'context' } = {}) {
  if (isLibrary()) {
    model.mode = model.reader;
    resume = true;
  }
  if (resume) model.currentPage = 2;
  model.state = 'lookup';
  model.detail = detail;
  model.syntaxPart = '';
  render({reset:resume});
  if (!resume && model.mode!=='desk' && !originalIsModal.matches) {
    const word = document.querySelector('.word-trigger');
    if (word && word.getBoundingClientRect().top > innerHeight*.58) window.scrollBy(0,word.getBoundingClientRect().top-innerHeight*.42);
  }
  articleFocus('#lookup-panel .note-close');
}

function handleAction(action, target) {
  if (action==='library' || action==='reader') changeVariant(model[action]);
  else if (action==='resume') {
    model.mode=model.reader;
    model.currentPage=2;
    model.state='read';
    render({reset:true});
  } else if (action==='open-lookup'||action==='open-syntax'||action==='lookup') {
    openLookup({resume:action!=='lookup',detail:action==='open-syntax'?'syntax':'context'});
  } else if (action==='close-lookup') {
    model.state='read';
    render();
    articleFocus('.word-trigger');
  } else if (action.startsWith('detail-')) {
    model.detail=action.slice(7);
    model.syntaxPart='';
    render();
    articleFocus(`[data-action="${action}"]`);
  } else if (action.startsWith('part-')) {
    const part=syntax[Number(action.slice(5))][1];
    model.syntaxPart=model.syntaxPart===part?'':part;
    render();
    articleFocus(`[data-action="${action}"]`);
  } else if (action.startsWith('original-')||action.startsWith('open-original-')) {
    openOriginal(Number(action.at(-1)), target);
  } else if (action==='close-original') closeOriginal();
  else if (action==='pdf-next'||action==='pdf-prev') {
    model.page += action==='pdf-next' ? 1 : -1;
    render();
    articleFocus('.original-panel [data-action="'+(model.page===1?'pdf-next':'pdf-prev')+'"]');
  } else if (action==='save-word') {
    if (model.saved) return;
    model.saved=true;
    render();
    articleFocus('[data-action="save-word"]');
    status.textContent='已收藏 cut。';
  } else if (action.startsWith('jump-')) {
    if(dialog.open) dismissDialog();
    const page=action==='jump-1'?1:2;
    if (page===1&&model.currentPage===2) {
      model.state='read';
      model.currentPage=1;
      render();
    }
    const anchor=document.querySelector(action==='jump-section'?'#growing-cities':'#paper-'+page);
    anchor?.scrollIntoView({block:'start'});
    if(action==='jump-section') anchor?.focus({preventScroll:true});
  } else if(action==='index') {
    smallDialog('index','文内导航',`<div class="reader-index-dialog">${button('摘要','jump-1',{shape:'text-control'})}${button('How Growing Cities Warm the World','jump-section',{shape:'text-control',attributes:'lang="en"'})}</div>`);
  } else if (action==='settings') {
    const wrap=document.querySelector('.settings-wrap');
    wrap.hidden=!wrap.hidden;
    target.setAttribute('aria-expanded',String(!wrap.hidden));
    if (!wrap.hidden) wrap.innerHTML=`<label>字号 <input id="font-size" type="range" min="16" max="28" value="${model.fontSize}"><output>${model.fontSize} px</output></label>
      <label>行距 <input id="leading" type="range" min="1.45" max="2.10" step=".01" value="${model.leading}"><output>${model.leading.toFixed(2)}</output></label>
      ${button(model.theme==='dark'?'浅色':'深色','toggle-theme',{shape:'line',symbol:'moon'})}`;
  } else if (action==='toggle-theme') {
    model.theme=model.theme==='dark'?'light':'dark';
    render();
  } else if (action==='words') {
    smallDialog('words','生词本',`${model.empty&&!model.saved?'<p>还没有收藏生词。阅读时选中英文即可查词和收藏。</p>':`<h3 lang="en">cut</h3><p>减少、降低　·　${sample.bookmark.mastery}</p><blockquote lang="en">${sample.bookmark.sentence}</blockquote>
      <div class="actions">${button('回到原句','modal-lookup',{shape:'solid',symbol:'book'})}${button('原版第 2 页','modal-original',{shape:'line',symbol:'file'})}</div>`}`);
  } else if (action==='modal-lookup'||action==='modal-original') {
    dismissDialog();
    if (action==='modal-lookup') openLookup({resume:true}); else openOriginal(2);
  } else if (action==='guide') {
    smallDialog('guide',sample.guide.title,`${sample.guide.paragraphs.map(p=>`<p>${p}</p>`).join('')}${button('导入 PDF','import',{shape:'solid',symbol:'plus'})}`);
  } else if (action==='import'||action==='paste') {
    smallDialog('entry',action==='import'?'导入 PDF':'粘贴正文','<p>此原型演示书架和阅读器。导入、校对及保存，请在现有应用中完成。</p>');
  } else if (action==='finish') {
    model.finished=true;
    render();
    status.textContent='已在预览中标记读完。';
  } else if (action==='close-dialog') dismissDialog();
}

document.addEventListener('click', event => {
  const target=event.target.closest('[data-action]');
  if (!target || target.disabled) return;
  event.preventDefault();
  handleAction(target.dataset.action,target);
});
comparison.addEventListener('change', ({target}) => {
  if (target.id==='variant') {changeVariant(target.value); comparison.querySelector('#variant')?.focus();}
  if (target.id==='library-state') {model.empty=target.value==='empty'; render({reset:true}); comparison.querySelector('#library-state')?.focus();}
  if (target.id==='reader-state') {changeReaderState(target.value,{reset:true}); if (!dialog.open) comparison.querySelector('#reader-state')?.focus();}
  if (target.id==='theme') {model.theme=target.value; render(); comparison.querySelector('#theme')?.focus();}
});
document.addEventListener('input', ({target}) => {
  if (target.id!=='font-size'&&target.id!=='leading') return;
  const font=target.id==='font-size';
  model[font?'fontSize':'leading']=Number(target.value);
  document.querySelector('.reader').style.setProperty(font?'--reading-size':'--reading-leading',target.value+(font?'px':''));
  target.parentElement.querySelector('output').textContent=target.value+(font?' px':'');
  positionNote();
});
document.addEventListener('pointerup', event => {
  if (event.target.closest('.source-sentence')&&getSelection()?.toString().trim().toLowerCase()==='cut') openLookup();
});
document.addEventListener('keydown', event => {
  if (event.altKey&&event.key.toLowerCase()==='l'&&!isLibrary()&&!dialog.open&&getSelection()?.toString().trim().toLowerCase()==='cut') {
    event.preventDefault();
    openLookup();
  } else if (event.key==='Escape'&&!dialog.open&&model.state==='lookup') handleAction('close-lookup');
  else if (event.key==='Escape'&&!dialog.open&&model.state==='original') closeOriginal();
});
dialog.addEventListener('cancel', event => {
  event.preventDefault();
  if(dialog.dataset.kind==='original') closeOriginal(); else dismissDialog();
});
dialog.addEventListener('close', () => {
  if (closingDialog||dialog.open) return;
  if (returnFocus?.isConnected) returnFocus.focus({preventScroll:true});
});
originalIsModal.addEventListener('change', () => {if (model.state==='original') render();});
render({reset:true});
document.fonts.ready.then(positionNote);
window.addEventListener('resize',positionNote);
