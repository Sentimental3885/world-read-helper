const get = (id) => document.getElementById(id);
const sample = {
  id: 'city-trees',
  title: 'Cities Need More Trees',
  source: '原创示例文章',
  dek: 'How a little more shade makes city streets cooler.',
  paragraphs: [
    'On a summer afternoon, the difference between a street with trees and one without them can be felt in a few steps. Under a canopy of leaves, the pavement receives less direct sunlight, and walking becomes more comfortable.',
    'When cities add trees in neighborhoods that have little shade, they can cut energy use by keeping nearby buildings cooler. The effect depends on where trees are planted and how well they are maintained.',
    'Shade is especially valuable near bus stops, school entrances, and sidewalks. These are places where people may have to spend time outdoors even when the weather is hot.',
    'Planting a tree is only the beginning. Young trees need space for their roots and regular care. A city can start by finding the streets where shade is scarce and where more people would benefit from it.',
  ],
};
const dictionary = {
  cut: 'v. 切割；削减；减少',
  canopy: 'n. 树冠层；覆盖物',
  pavement: 'n. 人行道；铺筑路面',
  shade: 'n. 阴凉处；阴影',
  neighborhood: 'n. 街区；社区',
  maintain: 'v. 维护；保养',
  scarce: 'adj. 缺乏的；稀少的',
  benefit: 'v. 受益；n. 益处',
};
const masteryLevels = ['生疏', '熟悉', '已掌握'];
const storageKey = 'newspaper-study-demo-v1';
const defaults = { articles: [], progress: {}, words: {}, checkIns: {}, active: sample.id, size: '20', leading: '1.75' };
const state = { ...defaults };
try {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  if (stored) Object.assign(state, stored);
} catch {
  get('status').textContent = '浏览器存储不可用，记录将在关闭页面后清除。';
}
state.words = Object.assign(Object.create(null), state.words);

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
});
function today() {
  const parts = Object.fromEntries(dateFormat.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
let selectedDay = today();
let [year, month] = selectedDay.split('-').map(Number);
let article = sample;
let selectedText = '';
let selectedIndex = 0;
let lookup = null;
let readerActive = false;
let scrollFrame = 0;
let restoring = false;
const body = get('article-body');
const lookupPanel = get('lookup');

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    get('status').textContent = '浏览器无法保存记录，本次操作将保留在当前页面。';
  }
}
function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}
function link(label, hash, className) {
  const node = element('a', label, className);
  node.href = hash;
  return node;
}
function button(label, action) {
  const node = element('button', label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}
function allArticles() {
  return [sample, ...state.articles];
}
function readerUrl(id, index) {
  return `#reader/${id}${index === undefined ? '' : '/' + index}`;
}
function difficulty(entry) {
  const words = entry.paragraphs.join(' ').match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g) || [];
  const sentences = entry.paragraphs.flatMap((paragraph) => paragraph.split(/[.!?]+/)).filter((text) => /[A-Za-z]/.test(text));
  const average = Math.round(words.length / Math.max(1, sentences.length));
  return {
    level: average <= 14 ? '入门' : average <= 24 ? '进阶' : '挑战',
    reason: words.length < 30 ? '样本较短 · 按句长估算' : `平均句长约 ${average} 词`,
  };
}
function progressFor(entry) {
  return state.progress[entry.id] || { position: 0, furthest: 0 };
}
function percent(entry) {
  if (state.checkIns[entry.id]) return 100;
  return Math.round(100 * progressFor(entry).furthest / entry.paragraphs.length);
}
function showProgress() {
  get('progress').textContent = `已读 ${percent(article)}%`;
}
function renderShelf() {
  const items = allArticles().map((entry) => {
    const item = element('div', undefined, 'item');
    const title = element('h2');
    title.append(link(entry.title, readerUrl(entry.id)));
    const { level, reason } = difficulty(entry);
    const bar = element('progress');
    bar.max = 100;
    bar.value = percent(entry);
    bar.setAttribute('aria-label', '阅读进度');
    item.append(title, element('p', `${entry.source} · ${level} · ${reason}`, 'muted'), bar, element('p', `已读 ${bar.value}%`), link(bar.value ? '继续阅读 →' : '开始阅读 →', readerUrl(entry.id)));
    return item;
  });
  get('shelf-items').replaceChildren(...items);
}
function renderReader(index) {
  get('article-title').textContent = article.title;
  get('article-dek').textContent = article.dek || '';
  get('article-dek').hidden = !article.dek;
  const { level, reason } = difficulty(article);
  get('article-level').textContent = level;
  get('article-meta').textContent = `${article.source} · ${reason}`;
  get('selection-hint').textContent = article.id === sample.id ? '划选英文查词，也可以直接点击高亮词。' : '划选英文单词，查看演示词典释义。';
  lookupPanel.hidden = true;
  body.after(lookupPanel);
  get('ai-panel').hidden = true;
  get('finish').textContent = state.checkIns[article.id] ? '已打卡 · 查看日历' : '读完并打卡';
  selectedText = '';
  lookup = null;
  const paragraphs = article.paragraphs.map((text, paragraphIndex) => {
    const paragraph = element('p');
    paragraph.dataset.index = paragraphIndex;
    const highlighted = article.id === sample.id && text.match(/\b(canopy|cut)\b/);
    if (highlighted) {
      const term = highlighted[0];
      const action = button(term, () => openLookup(term, paragraphIndex));
      action.className = 'sample-word';
      action.setAttribute('aria-label', `查词 ${term}`);
      paragraph.append(text.slice(0, highlighted.index), action, text.slice(highlighted.index + term.length));
    } else paragraph.textContent = text;
    return paragraph;
  });
  body.replaceChildren(...paragraphs);
  showProgress();
  const position = Number.isInteger(index) ? index : progressFor(article).position;
  restoring = true;
  requestAnimationFrame(() => {
    if (!readerActive) return;
    if (position > 0) paragraphs[position]?.scrollIntoView({ block: 'start' });
    else window.scrollTo(0, 0);
    requestAnimationFrame(() => { restoring = false; });
  });
}
function recordPosition() {
  if (!readerActive || restoring) return;
  const paragraphs = [...body.querySelectorAll(':scope > p')];
  const position = paragraphs.findLastIndex((paragraph) => paragraph.getBoundingClientRect().top <= innerHeight * 0.4);
  if (position < 0) return;
  const previous = progressFor(article);
  const furthest = Math.max(previous.furthest, position + 1);
  if (position === previous.position && furthest === previous.furthest) return;
  state.progress[article.id] = { position, furthest };
  showProgress();
  persist();
}
function rememberSelection() {
  const selection = window.getSelection();
  if (!selection?.anchorNode || !selection.focusNode) return;
  if (!body.contains(selection.anchorNode) || !body.contains(selection.focusNode)) return;
  const text = selection.toString().trim();
  if (!text) return;
  const paragraph = selection.anchorNode.parentElement.closest('[data-index]');
  selectedText = text;
  selectedIndex = Number(paragraph?.dataset.index || 0);
  if (/^[A-Za-z]+(?:['-][A-Za-z]+)*$/.test(text)) openLookup(text, selectedIndex);
}
function definitionFor(term) {
  if (Object.hasOwn(dictionary, term)) return dictionary[term];
  if (term.endsWith('s') && Object.hasOwn(dictionary, term.slice(0, -1))) return dictionary[term.slice(0, -1)];
  if (term === 'maintained') return dictionary.maintain;
  return '演示词典未收录，可收藏原词与原句。';
}
function sentenceAt(text, phrase) {
  const sentences = text.match(/[^.!?]+[.!?]*/g) || [text];
  return (sentences.find((sentence) => sentence.toLowerCase().includes(phrase.toLowerCase())) || sentences[0]).trim();
}
function openLookup(value, index) {
  const term = value.toLowerCase().match(/[a-z]+(?:['-][a-z]+)*/)?.[0];
  if (!term) return;
  const paragraph = body.querySelector(`[data-index="${index}"]`);
  if (!paragraph) return;
  lookup = { term, index, sentence: sentenceAt(article.paragraphs[index], term) };
  get('lookup-term').textContent = term;
  get('lookup-definition').textContent = definitionFor(term);
  get('save-word').textContent = state.words[term]?.sources.some((source) => source.id === article.id && source.sentence === lookup.sentence) ? '已收藏' : '＋ 收进生词本';
  paragraph.after(lookupPanel);
  lookupPanel.hidden = false;
}
function showAI(mode, index, term = '') {
  const content = get('ai-content');
  get('ai-title').textContent = mode === 'context' ? 'AI 语境释义 · 示例' : '长难句解析 · 示例';
  if (article.id !== sample.id || index !== 1 || (mode === 'context' && term !== 'cut')) {
    content.replaceChildren(element('p', '此 Demo 提供内置示例。请在示例文章第二段选择 cut 或包含它的句子。'));
  } else if (mode === 'context') {
    content.replaceChildren(element('h3', 'cut · 减少'), element('blockquote', 'cut energy use'), element('p', '宾语 energy use 指能源消耗，因此这里的 cut 表示减少用量。'));
  } else {
    content.replaceChildren(
      element('p', '时间从句'),
      element('blockquote', 'When cities add trees in neighborhoods that have little shade'),
      element('p', '主句与方式说明'),
      element('blockquote', 'they can cut energy use / by keeping nearby buildings cooler'),
      element('p', '当城市在缺乏树荫的街区种树时，附近的建筑会更凉爽，从而减少能耗。'),
    );
  }
  get('ai-panel').hidden = false;
}
function renderWords() {
  const query = get('word-search').value.trim().toLowerCase();
  const filter = get('mastery-filter').value;
  const items = Object.entries(state.words).filter(([term, entry]) => term.includes(query) && (filter === '全部' || filter === entry.mastery));
  get('word-items').replaceChildren(...items.map(([term, entry]) => {
    const item = element('div', undefined, 'item');
    const row = element('div', undefined, 'row');
    const label = element('label', '掌握度 ');
    const select = element('select');
    select.setAttribute('aria-label', `${term} 的掌握度`);
    select.append(...masteryLevels.map((level) => element('option', level)));
    select.value = entry.mastery;
    select.addEventListener('change', () => { entry.mastery = select.value; persist(); renderWords(); });
    label.append(select);
    row.append(element('h2', term), label, button('删除', () => { delete state.words[term]; persist(); renderWords(); }));
    item.append(row, element('p', definitionFor(term)));
    for (const source of entry.sources) {
      item.append(element('p', source.sentence), link(`回到《${source.title}》→`, readerUrl(source.id, source.index)));
    }
    return item;
  }));
  if (!items.length) get('word-items').append(element('p', Object.keys(state.words).length ? '没有符合条件的单词。' : '在阅读器里收藏单词后，就可以在这里回顾。', 'item muted'));
}
function renderCalendar() {
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  get('month').textContent = `${year} 年 ${month} 月`;
  const dates = [...'日一二三四五六'].map((day) => element('small', day));
  const first = new Date(year, month - 1, 1).getDay();
  for (let i = 0; i < first; i++) dates.push(element('span'));
  const recorded = Object.values(state.checkIns);
  for (let day = 1; day <= new Date(year, month, 0).getDate(); day++) {
    const key = `${prefix}-${String(day).padStart(2, '0')}`;
    const count = recorded.filter((date) => date === key).length;
    const date = button(count ? `${day} ✓` : String(day), () => { selectedDay = key; renderCalendar(); });
    date.setAttribute('aria-pressed', String(key === selectedDay));
    date.setAttribute('aria-label', count ? `${day} 日，读完 ${count} 篇` : `${day} 日`);
    dates.push(date);
  }
  get('dates').replaceChildren(...dates);
  const finished = allArticles().filter((entry) => state.checkIns[entry.id] === selectedDay);
  const nodes = [element('h2', selectedDay)];
  if (!finished.length) nodes.push(element('p', '当天暂无完成记录。', 'muted'));
  for (const entry of finished) {
    const item = element('p');
    item.append(link(entry.title, readerUrl(entry.id)));
    nodes.push(item);
  }
  get('day-records').replaceChildren(...nodes);
}
function changeMonth(delta) {
  const date = new Date(year, month - 1 + delta, 1);
  year = date.getFullYear();
  month = date.getMonth() + 1;
  selectedDay = `${year}-${String(month).padStart(2, '0')}-01`;
  renderCalendar();
}
function navigate() {
  recordPosition();
  const [name = 'reader', id, index] = (location.hash.slice(1) || 'reader').split('/');
  const page = ['shelf', 'import', 'reader', 'words', 'calendar'].includes(name) ? name : 'reader';
  readerActive = page === 'reader';
  for (const section of document.querySelectorAll('[data-page]')) section.hidden = section.id !== page;
  for (const item of document.querySelectorAll('nav a')) {
    if (item.hash === '#' + page) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  if (readerActive) {
    article = allArticles().find((entry) => entry.id === (id || state.active)) || sample;
    state.active = article.id;
    persist();
    renderReader(index === undefined ? undefined : Number(index));
  } else {
    window.scrollTo(0, 0);
    if (page === 'shelf') renderShelf();
    if (page === 'words') renderWords();
    if (page === 'calendar') renderCalendar();
  }
}
get('import-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const fields = new FormData(event.currentTarget);
  const title = fields.get('title').trim();
  const paragraphs = fields.get('body').split(/\r?\n\s*\r?\n/).map((text) => text.trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (!title || !paragraphs.some((text) => /[A-Za-z]+/.test(text))) {
    get('status').textContent = '请输入标题，以及至少一段英文正文。';
    return;
  }
  const id = globalThis.crypto?.randomUUID?.() || 'article-' + Date.now();
  state.articles.push({ id, title, source: fields.get('source').trim() || '粘贴导入', paragraphs });
  persist();
  event.currentTarget.reset();
  get('status').textContent = '';
  location.hash = readerUrl(id);
});
get('article-body').addEventListener('pointerup', rememberSelection);
get('article-body').addEventListener('keyup', rememberSelection);
get('lookup-selection').addEventListener('click', () => {
  rememberSelection();
  if (selectedText) openLookup(selectedText, selectedIndex);
  else get('selection-hint').textContent = '请先在正文里选一处英文。';
});
get('explain-selection').addEventListener('click', () => {
  rememberSelection();
  if (selectedText) showAI('sentence', selectedIndex);
  else get('selection-hint').textContent = '请先在正文里选一句英文。';
});
get('close-lookup').addEventListener('click', () => { get('lookup').hidden = true; });
get('close-ai').addEventListener('click', () => { get('ai-panel').hidden = true; });
get('explain-context').addEventListener('click', () => showAI('context', lookup.index, lookup.term));
get('explain-sentence').addEventListener('click', () => showAI('sentence', lookup.index));
get('save-word').addEventListener('click', () => {
  const { term, index, sentence } = lookup;
  const entry = state.words[term] ||= { mastery: '生疏', sources: [] };
  if (!entry.sources.some((source) => source.id === article.id && source.sentence === sentence)) {
    entry.sources.push({ id: article.id, title: article.title, index, sentence });
    persist();
  }
  get('save-word').textContent = '已收藏';
});
get('finish').addEventListener('click', () => {
  state.checkIns[article.id] ||= today();
  selectedDay = state.checkIns[article.id];
  [year, month] = selectedDay.split('-').map(Number);
  persist();
  location.hash = '#calendar';
});
get('settings-toggle').addEventListener('click', () => {
  const settings = get('settings');
  settings.hidden = !settings.hidden;
  get('settings-toggle').setAttribute('aria-expanded', String(!settings.hidden));
});
for (const [id, field, property, unit] of [
  ['font-size', 'size', '--article-size', 'px'], ['line-height', 'leading', '--article-leading', ''],
]) {
  const control = get(id);
  control.value = state[field];
  const apply = () => get('article-body').style.setProperty(property, control.value + unit);
  apply();
  control.addEventListener('change', () => { state[field] = control.value; apply(); persist(); });
}
get('word-search').addEventListener('input', renderWords);
get('mastery-filter').addEventListener('change', renderWords);
get('previous-month').addEventListener('click', () => changeMonth(-1));
get('next-month').addEventListener('click', () => changeMonth(1));
window.addEventListener('hashchange', navigate);
window.addEventListener('pagehide', recordPosition);
window.addEventListener('scroll', () => {
  if (scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; recordPosition(); });
}, { passive: true });
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !readerActive) return;
  if (!get('ai-panel').hidden) get('ai-panel').hidden = true;
  else get('lookup').hidden = true;
});
navigate();
