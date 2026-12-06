'use strict';

const root = document.documentElement;
const stage = document.querySelector('#stage');
const area = stage.querySelector('#page-area');
const masthead = stage.querySelector('#app-nav');
const navRule = stage.querySelector('#nav-rule');
const dialog = stage.querySelector('#pdf-dialog');
const pace = document.querySelector('#pace');
const size = document.querySelector('#size');
const theme = document.querySelector('#theme');
const rapid = document.querySelector('#rapid');
const connectorStyle = document.querySelector('#connector-style');
const connectorSpeed = document.querySelector('#connector-speed');
const connectorReplay = document.querySelector('#connector-replay');
const connectorAsync = document.querySelector('#connector-async');
const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
const connectorProfiles = {
  original: { line: '--line-ms', panel: '--note-ms', easing: '--settle' },
  smooth: { line: 200, panel: 220, easing: 'cubic-bezier(.22,.65,.3,1)' },
  gentle: { line: 240, panel: 220, easing: 'cubic-bezier(.22,1,.36,1)' },
};
const category = {
  navigation: ['切换书架、生词本和日历。留意报头、细横线和主区，也可快速连续切换。', '演示快速导航'],
  signature: ['双击单词或拖选正文，比较从选区到批注的连接线。', '演示快速连查'],
  inline: ['在手机画幅查词并收起批注。留意选中文本上方的阅读位置。', '演示快速反向'],
  pdf: ['打开桌面侧栏或切到手机看全屏原页。按 Esc 退出并观察焦点。', '演示快速重开'],
  micro: ['试按收藏和打卡，连续展开与收起出处，再推进导入状态。', '演示快速反向'],
};
const terms = {
  planted: 'plant 的过去式。在此指城市有计划地栽种树木。',
  energy: '能源。这里是指夏季用于降温的能源。',
  residents: '居民。这里指生活在当地并参与核查树木选址的人。',
};
const otherPages = {
  shelf: '<h2>我的书架</h2><div class="index-row"><p class="metadata">本地 PDF · 2 页</p><h3 lang="en">Trees in the City</h3><button data-go-reader type="button">继续阅读</button></div>',
  words: '<h2>生词本</h2><div class="index-row"><h3 lang="en">plant</h3><p>栽种 · Trees in the City，第 1 页</p><button data-go-reader type="button">回到原句</button></div>',
  calendar: '<h2>打卡日历</h2><div class="index-row"><h3>2026 年 12 月</h3><div class="compact-calendar" aria-label="12 月首周"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span><span></span><span>1</span><span>2</span><span>3</span><span>4</span><span>5 ✓</span><span>6</span></div></div>',
  settings: '<h2>设置</h2><div class="index-row"><h3>阅读偏好</h3><p>在阅读器中打开排版面板，试调正文字号。</p><button data-go-reader type="button">回到阅读器</button></div>',
};
const durations = {
  quiet: 'A · 主区 100/150 ms，细线 180 ms，批注 150/180 ms，原页 200/150 ms。',
  measured: 'B · 主区 100/190 ms，细线 230 ms，批注 190/230 ms，原页 250/180 ms。',
  off: '无过渡 · 同一操作即时呈现终态。',
  reduce: '减少动态效果 · 即时终态，保留焦点、选中状态和语义反馈。',
};
let activePage = 'reader';
let wantedPage = activePage;
let routeTransition;
let demoRun = 0;
let reader;
let selection;
let note;
let trigger;
let pdfTrigger;
let dialogTrigger;
let modalScroll;
let selectedAt = 0;
let selectionFrame;
let importStep = 0;
let themeTimer;
let definitionTimer;
let geometryFrame;
const saved = new Set();
const running = new Map();

function duration(token) {
  return Number.parseFloat(getComputedStyle(root).getPropertyValue(token));
}

function animate(node, frames, token, easing = '--settle', done = () => {}) {
  cancelMotion(node);
  const time = typeof token === 'number' ? token : duration(token);
  if (!time || !node.animate) { done(); return; }
  const curve = easing.startsWith('--') ? getComputedStyle(root).getPropertyValue(easing).trim() : easing;
  const animation = node.animate(frames, { duration: time, easing: curve });
  const entry = { animation, finish: done };
  running.set(node, entry);
  void animation.finished.then(() => {
    if (running.get(node) !== entry) return;
    running.delete(node);
    done();
  }, () => {});
}

function cancelMotion(node) {
  running.get(node)?.animation.cancel();
  running.delete(node);
}

function stopAnimations(settle) {
  routeTransition?.skipTransition();
  for (const { animation, finish } of running.values()) {
    animation.cancel();
    if (settle) finish();
  }
  running.clear();
}

function applyPace() {
  const mode = pace.value === 'off' ? 'off' : systemMotion.matches ? 'reduce' : pace.value;
  root.dataset.motion = mode;
  stopAnimations(true);
  document.querySelector('#parameters').textContent = durations[mode];
  updateConnectorControls();
}

function slideRule(snap = false) {
  const item = masthead.querySelector('[aria-current]');
  if (!item) return;
  const rightPosition = item.getBoundingClientRect();
  const origin = masthead.getBoundingClientRect();
  navRule.toggleAttribute('data-snap', snap);
  navRule.style.setProperty('--nav-x', (rightPosition.left - origin.left) + 'px');
  navRule.style.setProperty('--nav-w', rightPosition.width);
  navRule.setAttribute('data-ready', '');
  if (snap) { navRule.getBoundingClientRect(); navRule.removeAttribute('data-snap'); }
}

function clearSelectionPaint() {
  if (CSS.highlights) CSS.highlights.delete('lookup');
}

function mountPage(page, moveFocus = true) {
  const previousReader = reader;
  connectorObserver.disconnect();
  cancelAnimationFrame(geometryFrame);
  clearTimeout(definitionTimer);
  stopLocalMotion();
  activePage = page;
  clearSelectionPaint();
  reader = undefined;
  selection = undefined;
  note = undefined;
  trigger = undefined;
  selectedAt = 0;
  if (stage.dataset.demo === 'micro') {
    area.replaceChildren(document.querySelector('#micro-template').content.cloneNode(true));
    importStep = 0;
  } else if (page === 'reader') {
    area.replaceChildren(document.querySelector('#reader-template').content.cloneNode(true));
    reader = area.querySelector('.reader-page');
    if (previousReader) {
      for (const property of ['--reading-size', '--reading-leading']) {
        reader.style.setProperty(property, previousReader.style.getPropertyValue(property));
      }
    }
    connectorObserver.observe(readerCopy());
  } else {
    const content = document.createElement('section');
    content.className = 'index-page';
    content.innerHTML = otherPages[page];
    area.replaceChildren(content);
  }
  for (const item of masthead.querySelectorAll('[data-page]')) {
    if (item.dataset.page === page) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  slideRule(!moveFocus);
  updateConnectorControls();
  if (moveFocus) area.focus({ preventScroll: true });
}

function stopLocalMotion() {
  for (const [node, { animation }] of running) {
    animation.cancel();
    running.delete(node);
  }
}

function navigate(page) {
  if (wantedPage === page && stage.dataset.demo !== 'micro') return;
  if (stage.dataset.demo === 'micro') {
    openDemo('navigation', page);
    return;
  }
  wantedPage = page;
  routeTransition?.skipTransition();
  const direction = Number([...masthead.querySelectorAll('button')].findIndex(button => button.dataset.page === page)) -
    Number([...masthead.querySelectorAll('button')].findIndex(button => button.dataset.page === activePage));
  const shift = pace.value === 'measured' ? 6 * Math.sign(direction) : 0;
  if (!document.startViewTransition || !duration('--route-ms') || scrollY > 32 || dialog.open) {
    mountPage(page);
    if (!document.startViewTransition && !dialog.open && scrollY <= 32) {
      animate(area, [{ opacity: .78, translate: shift + 'px 0' }, { opacity: 1, translate: 'none' }], '--route-ms');
    }
    return;
  }
  root.dataset.route = '';
  root.style.setProperty('--page-x', shift + 'px');
  const next = document.startViewTransition(() => { if (wantedPage === page && activePage !== page) mountPage(page); });
  routeTransition = next;
  void next.ready.catch(() => {});
  const release = () => {
    if (routeTransition !== next) return;
    delete root.dataset.route;
    routeTransition = undefined;
  };
  void next.finished.then(release, release);
}

function openDemo(name, page = name === 'navigation' ? 'shelf' : 'reader') {
  demoRun++;
  stopAnimations(true);
  if (dialog.open) closeDialog();
  stage.dataset.demo = name;
  size.value = name === 'inline' ? 'phone' : name === 'signature' || name === 'pdf' ? 'desktop' : size.value;
  stage.dataset.size = size.value;
  document.querySelector('#instructions').textContent = category[name][0];
  rapid.textContent = category[name][1];
  for (const button of document.querySelectorAll('[data-demo]:is(button)')) {
    button.toggleAttribute('aria-current', button.dataset.demo === name);
    if (button.hasAttribute('aria-current')) button.setAttribute('aria-current', 'true');
  }
  wantedPage = page;
  mountPage(page, false);
}

const narrow = () => stage.clientWidth <= 750;
const readerCopy = () => reader?.querySelector('#reading-copy');

function prepareNote() {
  const element = document.querySelector('#note-template').content.firstElementChild.cloneNode(true);
  const card = element.firstElementChild;
  const inside = document.createElement('div');
  inside.className = 'note-inner';
  inside.append(...card.childNodes);
  card.append(inside);
  connectorObserver.observe(card);
  return element;
}

function fold(element, open, token) {
  const display = !element.hidden;
  const style = getComputedStyle(element);
  const current = display ? style.gridTemplateRows : '0px';
  const currentOpacity = display ? style.opacity : '.55';
  const margin = display ? style.marginBlockEnd : '0px';
  element.hidden = false;
  element.inert = !open;
  element.style.gridTemplateRows = open ? '1fr' : '0fr';
  element.style.marginBlockEnd = open && element.classList.contains('note-reveal') ? '12px' : '0px';
  const previous = running.get(element);
  previous?.animation.cancel();
  const target = getComputedStyle(element);
  animate(element, [
    { gridTemplateRows: current, opacity: currentOpacity, marginBlockEnd: margin },
    { gridTemplateRows: target.gridTemplateRows, opacity: open ? 1 : .55, marginBlockEnd: target.marginBlockEnd },
  ], token, open ? '--settle' : '--leave', () => { element.hidden = !open; });
}

const connectorPath = () => reader?.querySelector('.connector path');
const connectorProfile = () => stage.dataset.connector ?? 'original';
const reducedMotion = () => ['off', 'reduce'].includes(root.dataset.motion);
const milliseconds = token => typeof token === 'number' ? token : duration(token);

function updateConnectorControls() {
  if (stage.dataset.demo !== 'signature') {
    delete stage.dataset.connector;
    return;
  }
  stage.dataset.connector = connectorStyle.value;
  connectorReplay.disabled = !reader || narrow();
  connectorAsync.disabled = !reader;
  const profile = connectorProfiles[connectorProfile()];
  const scale = Number(connectorSpeed.value);
  const describe = token => {
    const time = milliseconds(token);
    return reducedMotion() ? '0 ms' : scale === 1 ? time + ' ms' : time + ' → ' + time * scale + ' ms';
  };
  const curve = profile.easing.startsWith('--') ? getComputedStyle(root).getPropertyValue(profile.easing).trim() : profile.easing;
  const panel = reducedMotion() ? ' · 面板即时就位' :
    connectorProfile() === 'original' ? ' · 面板从右侧就位' : ' · 面板从左侧 4 px 就位';
  document.querySelector('#connector-parameters').textContent =
    narrow() ? '窄屏使用行间批注。切换到桌面画幅可预览连线。' :
      '高亮即时 · 连线 ' + describe(profile.line) + ' · 面板 ' + describe(profile.panel) + ' · 连线缓动 ' + curve + panel;
}

function bezierConnector(x0, y0, x1, y1, gutterStart) {
  const dx = x1 - x0;
  if (dx <= 0) return '';
  const bendWidth = Math.min(dx, x1 - gutterStart, Math.max(48, Math.min(120, Math.abs(y1 - y0) * 2 + 24)));
  if (bendWidth <= 0) return '';
  const xb = x1 - bendWidth;
  const c1x = xb + bendWidth * .45;
  const c2x = x1 - bendWidth * .45;
  return `M ${x0} ${y0} H ${xb} C ${c1x} ${y0} ${c2x} ${y1} ${x1} ${y1}`;
}

function connectorAnchor(fragment, textEnd, original) {
  const selected = Array.from(fragment.getClientRects()).filter(rect => rect.width > 0).at(-1);
  if (!selected) return;
  const x = Math.min(textEnd, selected.right + (original ? 0 : 2));
  const candidates = [selected.bottom + (original ? 4 : 2), selected.top - 2];
  const occupied = [];
  const range = new Range();
  for (const paragraph of readerCopy().querySelectorAll('.paragraph')) {
    for (const sentence of paragraph.querySelectorAll(':scope > span')) {
      range.selectNodeContents(sentence);
      occupied.push(...range.getClientRects());
    }
  }
  const y = candidates.find(lane => !occupied.some(rect =>
    rect.right + 1 > x && lane > rect.top - 1 && lane < rect.bottom + 1));
  return y === undefined
    ? { x: textEnd + 2, y: (selected.top + selected.bottom) / 2 }
    : { x, y };
}

function positionNote() {
  const path = connectorPath();
  if (!path) return;
  if (!selection || !note || note.hidden || note.inert || narrow()) {
    path.setAttribute('visibility', 'hidden');
    cancelMotion(path);
    return;
  }
  const original = connectorProfile() === 'original';
  const fragment = selection.fragments.at(-1);
  const column = reader.querySelector('[data-note-column]');
  const box = path.ownerSVGElement.getBoundingClientRect();
  const textEnd = readerCopy().getBoundingClientRect().right;
  const anchor = connectorAnchor(fragment, textEnd, original);
  if (!anchor) { path.setAttribute('visibility', 'hidden'); return; }
  const columnBox = column.getBoundingClientRect();
  const x = anchor.x - box.left;
  const y = anchor.y - box.top;
  const edge = textEnd - box.left + 7;
  const end = columnBox.left - box.left;
  const noteTop = Math.max(8, anchor.y - columnBox.top - 16);
  const endY = columnBox.top - box.top + noteTop;
  const d = original ? `M ${x} ${y} H ${edge - 5} Q ${edge} ${y} ${edge + 5} ${y - 3} L ${end} ${endY}`
    : bezierConnector(x, y, end, endY, Math.max(x, edge - 5));
  if (column.style.getPropertyValue('--note-top') !== noteTop + 'px') column.style.setProperty('--note-top', noteTop + 'px');
  if (path.getAttribute('d') !== d) path.setAttribute('d', d);
  path.setAttribute('visibility', d ? 'visible' : 'hidden');
}

function scheduleConnector() {
  cancelAnimationFrame(geometryFrame);
  geometryFrame = requestAnimationFrame(positionNote);
}

const connectorObserver = new ResizeObserver(scheduleConnector);

function playConnector(first, quick = false) {
  positionNote();
  const path = connectorPath();
  const original = connectorProfile() === 'original';
  const profile = connectorProfiles[connectorProfile()];
  const scale = stage.dataset.demo === 'signature' ? Number(connectorSpeed.value) : 1;
  const time = token => reducedMotion() ? 0 : milliseconds(token) * scale;
  const content = note.querySelector('.note-inner');
  if (first) cancelMotion(content);
  if (path.getAttribute('visibility') === 'visible') {
    if (first || (original && !quick)) {
      animate(path, [
        { strokeDasharray: '1', strokeDashoffset: '1' },
        { strokeDasharray: '1', strokeDashoffset: '0' },
      ], time(profile.line), profile.easing);
    } else {
      animate(path, [{ opacity: original ? .35 : .48 }, { opacity: .72 }], time('--feedback-ms'));
    }
  }
  if (first) {
    animate(note, [
      { opacity: .62, translate: original ? 'var(--shift) 0' : '-4px 0' },
      { opacity: 1, translate: 'none' },
    ], time(profile.panel), profile.easing);
  } else if (quick || !original) {
    if (!original && running.has(note)) {
      const style = getComputedStyle(note);
      animate(note, [{ opacity: style.opacity, translate: style.translate }, { opacity: 1, translate: 'none' }],
        time('--feedback-ms'), profile.easing);
    }
    animate(content, [{ opacity: .78 }, { opacity: 1 }], time('--feedback-ms'));
  }
}

function choose(term, source, focusNote = false) {
  const sentence = reader?.querySelector('[data-term="' + term + '"]');
  if (!sentence) return;
  const index = sentence.textContent.toLowerCase().indexOf(term);
  const range = new Range();
  range.setStart(sentence.firstChild, index);
  range.setEnd(sentence.firstChild, index + term.length);
  showLookup([range], source, focusNote);
}

function showLookup(fragments, source, focusNote) {
  const firstRange = fragments[0];
  const lastRange = fragments.at(-1);
  const sameSelection = selection && fragments.length === selection.fragments.length &&
    fragments.every((range, index) =>
      range.compareBoundaryPoints(Range.START_TO_START, selection.fragments[index]) === 0 &&
      range.compareBoundaryPoints(Range.END_TO_END, selection.fragments[index]) === 0);
  if (sameSelection && note && !note.inert) {
    if (focusNote) {
      trigger = source;
      note.querySelector('h3').focus({ preventScroll: true });
    }
    return;
  }
  clearTimeout(definitionTimer);
  const quick = Boolean(selection && performance.now() - selectedAt < 500);
  selectedAt = performance.now();
  const text = fragments.map(range => range.toString()).join(' ').trim();
  const term = text.replace(/\s+/g, ' ').toLowerCase();
  const sentence = lastRange.endContainer.parentElement;
  if (CSS.highlights && window.Highlight) CSS.highlights.set('lookup', new Highlight(...fragments));
  else if (!getSelection()?.toString().trim()) getSelection()?.addRange(firstRange);
  trigger = source;
  const first = !note || note.hidden || note.inert;
  if (!note) note = prepareNote();
  selection = { term, sentence, fragments };
  const known = Object.hasOwn(terms, term);
  const title = known ? term : text.length > 62 ? text.slice(0, 62).trimEnd() + '…' : text;
  note.querySelector('h3').textContent = title;
  note.querySelector('.definition').textContent = known ? terms[term] : '所选片段的原文语境如下。';
  const quote = note.querySelector('blockquote');
  quote.replaceChildren();
  for (const range of fragments) {
    const raw = range.startContainer.textContent;
    const mark = document.createElement('mark');
    mark.textContent = range.toString();
    quote.append(raw.slice(0, range.startOffset), mark, raw.slice(range.endOffset), ' ');
  }
  const save = note.querySelector('.save-word');
  save.textContent = saved.has(term) ? '已收藏' : '收藏到生词本';
  save.setAttribute('aria-pressed', String(saved.has(term)));
  placeNote(first, quick);
  if (focusNote) note.querySelector('h3').focus({ preventScroll: true });
  reader.querySelector('.reader-status').textContent = '已打开 ' + title + ' 的语境批注';
}

function placeNote(first, quick = false, layoutOnly = false) {
  const { sentence } = selection;
  const inline = narrow();
  const host = inline ? sentence.nextElementSibling : reader.querySelector('[data-note-column]');
  const before = sentence.getBoundingClientRect().top;
  const moved = note.parentElement !== host;
  if (moved) {
    cancelMotion(note);
    host.append(note);
  }
  if (inline) {
    if (first || moved) fold(note, true, layoutOnly ? 0 : quick && moved ? '--feedback-ms' : '--fold-ms');
    positionNote();
    if (moved && before > 0 && before < innerHeight) scrollBy(0, sentence.getBoundingClientRect().top - before);
  } else {
    note.hidden = false;
    note.inert = false;
    note.style.removeProperty('grid-template-rows');
    note.style.removeProperty('margin-block-end');
    if (layoutOnly) positionNote();
    else playConnector(first, quick);
  }
}

function dismissNote() {
  const element = note;
  if (!element || element.inert) return;
  clearTimeout(definitionTimer);
  (trigger?.isConnected ? trigger : readerCopy()).focus({ preventScroll: true });
  element.inert = true;
  clearSelectionPaint();
  positionNote();
  if (narrow()) fold(element, false, '--fold-ms');
  else {
    const style = getComputedStyle(element);
    animate(element, [{ opacity: style.opacity, translate: style.translate }, { opacity: 0, translate: 'var(--shift) 0' }],
      '--feedback-ms', '--leave', () => { element.hidden = true; });
  }
}

function selectFromText(focusNote = false) {
  const native = getSelection();
  if (!native?.rangeCount || native.isCollapsed || !readerCopy()?.contains(native.anchorNode) || !readerCopy().contains(native.focusNode)) return;
  const range = native.getRangeAt(0);
  const fragments = [];
  for (const sentence of readerCopy().querySelectorAll('.paragraph > span')) {
    const node = sentence.firstChild;
    if (!range.intersectsNode(node)) continue;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    const raw = node.data.slice(start, end);
    if (!raw.trim()) continue;
    const fragment = new Range();
    fragment.setStart(node, start + raw.length - raw.trimStart().length);
    fragment.setEnd(node, start + raw.trimEnd().length);
    fragments.push(fragment);
  }
  if (!fragments.some(fragment => /[a-z]/i.test(fragment.toString()))) return;
  routeTransition?.skipTransition();
  showLookup(fragments, readerCopy(), focusNote);
  return true;
}

function replayConnector() {
  if (!reader) return;
  if (note && !note.inert) {
    if (!narrow()) playConnector(true);
    return;
  }
  choose('planted', connectorReplay);
}

function previewLongDefinition() {
  if (!reader) return;
  if (!note || note.inert) choose('residents', connectorAsync);
  clearTimeout(definitionTimer);
  const current = selection;
  const definition = note.querySelector('.definition');
  definition.textContent = '正在加载示例释义…';
  definitionTimer = setTimeout(() => {
    if (current !== selection || note.inert) return;
    definition.textContent = '示例解析：这段文字描述的是城市树木种植计划。分析行动主体、实施地点和目标，可以把它放回段落语境：议会确定公共公园等地点，种植树木以缓解夏季高温。阅读原句时，可以留意哪些词说明了行动，哪些词解释了目的。后文的能源消耗则补充了这项行动带来的另一种变化。';
    reader.querySelector('.reader-status').textContent = '示例长释义已加载';
    animate(definition, [{ opacity: .78 }, { opacity: 1 }], '--feedback-ms');
    scheduleConnector();
  }, 450);
}

function showDialog(source) {
  if (dialog.open) return;
  dialogTrigger = source;
  modalScroll = scrollY;
  dialog.toggleAttribute('data-phone', narrow());
  dialog.inert = false;
  dialog.removeAttribute('aria-hidden');
  dialog.showModal();
  root.style.overflow = 'hidden';
}

function closeDialog() {
  if (!dialog.open) return;
  dialog.close();
  dialog.inert = true;
  root.style.removeProperty('overflow');
  const fallback = reader?.querySelector('.reader-controls [data-pdf]');
  (dialogTrigger?.isConnected ? dialogTrigger : fallback)?.focus({ preventScroll: true });
  dialog.setAttribute('aria-hidden', 'true');
  scrollTo(0, modalScroll);
}

function openPdf(source) {
  if (narrow()) { showDialog(source); return; }
  const dock = reader.querySelector('.pdf-dock');
  if (!dock.hidden && !dock.inert) { dock.querySelector('[data-close-pdf]').focus({ preventScroll: true }); return; }
  pdfTrigger = source;
  const current = dock.hidden ? { opacity: .5, translate: 'var(--dock-shift) 0' } : getComputedStyle(dock);
  const frame = { opacity: current.opacity, translate: current.translate };
  dock.hidden = false;
  dock.inert = false;
  if (note && !note.inert) {
    note.dataset.covered = '';
    note.inert = true;
    note.parentElement.dataset.covered = '';
    positionNote();
  }
  reader.querySelector('.reader-controls [data-pdf]').setAttribute('aria-expanded', 'true');
  dock.querySelector('[data-close-pdf]').focus({ preventScroll: true });
  animate(dock, [frame, { opacity: 1, translate: 'none' }], '--overlay-ms');
}

function closeDock() {
  const dock = reader?.querySelector('.pdf-dock');
  if (!dock || dock.inert) return;
  if (note?.hasAttribute('data-covered')) {
    delete note.dataset.covered;
    delete note.parentElement.dataset.covered;
    note.inert = false;
    positionNote();
  }
  const toolbar = reader.querySelector('.reader-controls [data-pdf]');
  (pdfTrigger?.isConnected ? pdfTrigger : toolbar).focus({ preventScroll: true });
  toolbar.setAttribute('aria-expanded', 'false');
  dock.inert = true;
  const current = getComputedStyle(dock);
  animate(dock, [{ opacity: current.opacity, translate: current.translate }, { opacity: 0, translate: 'var(--dock-shift) 0' }],
    '--exit-ms', '--leave', () => { dock.hidden = true; });
}

function toggleType(button, open) {
  const panel = reader.querySelector('.typography');
  const style = getComputedStyle(panel);
  const frame = panel.hidden ? { opacity: .55, translate: '0 calc(-1 * var(--shift))' } : { opacity: style.opacity, translate: style.translate };
  panel.hidden = false;
  panel.inert = !open;
  button.setAttribute('aria-expanded', String(open));
  if (!open && panel.contains(document.activeElement)) button.focus({ preventScroll: true });
  animate(panel, [frame, open ? { opacity: 1, translate: 'none' } : { opacity: 0, translate: '0 calc(-1 * var(--shift))' }],
    open ? '--overlay-ms' : '--exit-ms', open ? '--settle' : '--leave', () => { panel.hidden = !open; });
}

function confirm(button, on, label, fallback) {
  button.setAttribute('aria-pressed', String(on));
  button.textContent = on ? label : fallback;
  if (on) animate(button, [{ boxShadow: 'inset 0 0 0 1px currentColor' }, { boxShadow: 'none' }], '--feedback-ms', '--control');
}

function updateImport(action) {
  const track = area.querySelector('.progress-track');
  const error = area.querySelector('.import-error');
  const labels = ['已选择 PDF', '已提取第 1 页，共 2 页', '提取完成，可以逐页校对。'];
  if (action === 'fail') { error.hidden = false; return; }
  if (error.hidden || action === 'reset') importStep = action === 'reset' ? 0 : (importStep + 1) % labels.length;
  error.hidden = true;
  area.querySelector('.import-label').textContent = labels[importStep];
  track.querySelector('progress').value = importStep;
  track.style.setProperty('--progress', importStep / 2);
}

function handleAction(event) {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-go-reader')) navigate('reader');
  if (button.dataset.lookup) choose(button.dataset.lookup, button, event.detail === 0);
  if (button.hasAttribute('data-pdf')) openPdf(button);
  if (button.hasAttribute('data-close-pdf')) closeDock();
  if (button.matches('.enlarge')) showDialog(button);
  if (button.matches('.typography-toggle')) toggleType(button, button.getAttribute('aria-expanded') === 'false');
  if (button.matches('.note-close,.continue')) dismissNote();
  if (button.matches('.return-sentence')) {
    readerCopy().focus({ preventScroll: true });
    if (selection.sentence.getBoundingClientRect().top < 0) selection.sentence.scrollIntoView({ block: 'center' });
  }
  if (button.matches('.save-word') && selection) {
    const on = !saved.has(selection.term);
    if (on) saved.add(selection.term);
    else saved.delete(selection.term);
    confirm(button, on, '已收藏', '收藏到生词本');
  }
  if (button.hasAttribute('data-disclose')) {
    const open = button.getAttribute('aria-expanded') === 'false';
    button.setAttribute('aria-expanded', String(open));
    fold(document.getElementById(button.getAttribute('aria-controls')), open, '--fold-ms');
  }
  const action = button.dataset.micro;
  if (action === 'save' || action === 'finish') {
    const on = button.getAttribute('aria-pressed') === 'false';
    const isSave = action === 'save';
    const label = isSave ? '已收藏' : '已读完并打卡';
    confirm(button, on, label, isSave ? '收藏到生词本' : '读完并打卡');
    area.querySelector('.micro-result').textContent = on ? label : '已重置状态';
  } else if (action) updateImport(action);
}

document.querySelector('.lab-index').addEventListener('click', event => {
  const button = event.target.closest('[data-demo]');
  if (button) openDemo(button.dataset.demo);
});
masthead.addEventListener('click', event => {
  const button = event.target.closest('[data-page]');
  if (button) navigate(button.dataset.page);
});
rapid.addEventListener('click', () => {
  const run = ++demoRun;
  const demo = stage.dataset.demo;
  const readerButton = term => area.querySelector('[data-lookup="' + term + '"]');
  const pdfButton = () => area.querySelector('.reader-controls [data-pdf]');
  const steps = {
    navigation: ['words', 'calendar', 'shelf'].map(page => () => navigate(page)),
    signature: ['planted', 'energy', 'residents'].map(term => () => choose(term, readerButton(term))),
    inline: [() => choose('planted', readerButton('planted')), dismissNote, () => choose('energy', readerButton('energy'))],
    pdf: [() => openPdf(pdfButton()), () => dialog.open ? closeDialog() : closeDock(), () => openPdf(pdfButton())],
    micro: Array.from({ length: 3 }, () => () => area.querySelector('[data-disclose]')?.click()),
  };
  if (['signature', 'inline', 'pdf'].includes(demo) && !reader) {
    wantedPage = 'reader';
    mountPage(wantedPage, false);
  }
  steps[demo].forEach((step, index) => setTimeout(() => { if (run === demoRun) step(); }, index * 75));
});
area.addEventListener('click', handleAction);
area.addEventListener('pointerup', event => { if (event.target.closest('.reading-copy')) selectFromText(); });
document.addEventListener('selectionchange', () => {
  if (!matchMedia('(pointer: coarse)').matches) return;
  cancelAnimationFrame(selectionFrame);
  selectionFrame = requestAnimationFrame(() => selectFromText());
});
area.addEventListener('keydown', event => {
  if (event.key.toLowerCase() === 'l' && event.altKey && event.target.closest('.reading-copy')) {
    if (selectFromText(true)) event.preventDefault();
  }
  if (event.key !== 'Escape' || !reader) return;
  const typography = reader.querySelector('.typography-toggle');
  if (typography.getAttribute('aria-expanded') === 'true') toggleType(typography, false);
  else if (!reader.querySelector('.pdf-dock').inert) closeDock();
  else dismissNote();
});
area.addEventListener('input', event => {
  if (!event.target.matches('.typography input')) return;
  const fontSize = event.target.hasAttribute('data-font-size');
  reader.style.setProperty(fontSize ? '--reading-size' : '--reading-leading', event.target.value + (fontSize ? 'px' : ''));
  scheduleConnector();
});
document.addEventListener('pointerdown', event => {
  if (!event.target.closest('#app-nav')) routeTransition?.skipTransition();
  const control = reader?.querySelector('.typography-toggle[aria-expanded="true"]');
  if (control && !event.target.closest('.typography,.typography-toggle')) toggleType(control, false);
});
dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
dialog.querySelector('#close-dialog').addEventListener('click', closeDialog);
pace.addEventListener('change', applyPace);
systemMotion.addEventListener('change', applyPace);
for (const control of [connectorStyle, connectorSpeed]) {
  control.addEventListener('change', () => {
    updateConnectorControls();
    if (note && !note.inert && !narrow()) playConnector(true);
  });
}
connectorReplay.addEventListener('click', replayConnector);
connectorAsync.addEventListener('click', previewLongDefinition);
size.addEventListener('change', () => { stage.dataset.size = size.value; });
theme.addEventListener('click', () => {
  const dark = root.dataset.theme !== 'dark';
  clearTimeout(themeTimer);
  root.dataset.themeChanging = '';
  root.dataset.theme = dark ? 'dark' : 'light';
  theme.setAttribute('aria-pressed', String(dark));
  theme.textContent = dark ? '浅色' : '深色';
  themeTimer = setTimeout(() => { delete root.dataset.themeChanging; }, duration('--overlay-ms') + 20);
});
let wasNarrow = narrow();
let previousWidth = stage.clientWidth;
new ResizeObserver(() => {
  if (stage.clientWidth !== previousWidth) {
    slideRule(true);
    previousWidth = stage.clientWidth;
  }
  const inline = narrow();
  if (inline !== wasNarrow && reader) {
    closeDock();
    if (dialog.open) dialog.toggleAttribute('data-phone', inline);
    if (note && selection && !note.inert) placeNote(false, false, true);
    updateConnectorControls();
  }
  wasNarrow = inline;
  scheduleConnector();
}).observe(stage);
document.fonts.ready.then(() => { slideRule(true); scheduleConnector(); });
mountPage(activePage, false);
applyPace();
