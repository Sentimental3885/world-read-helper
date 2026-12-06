import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { aiConsentVersion } from '../shared/contracts.ts';
import { createAi } from '../server/ai.mjs';
import { estimateDifficulty } from '../server/difficulty.mjs';
import { createStore } from '../server/store.mjs';
import { groupLines, reflowOcr, reflowPages } from '../src/pdf-layout.ts';

const dictionaryPath = resolve('assets/dictionary.sqlite');
const text = [
  'The cities planted trees to keep parks cool. Two cities added shade at their schools.',
  'When the shade returned, the cities could cut their use of electricity.',
  'People spend more time outdoors when streets are comfortable.',
];
const draft = { title: 'Trees in the city', paragraphs: text.map((text) => ({ text })), requestId: 'test-article-0001' };

test('首次启动、词形还原、出处去重和删除快照', (t) => {
  const store = createStore({ path: ':memory:', dictionaryPath });
  t.after(() => store.close());
  assert.deepEqual(store.listArticles().map(({ title }) => title), ['快速开始']);
  assert.deepEqual(store.listWords(), []);
  assert.deepEqual(store.calendar(store.today().slice(0, 7)).records, []);
  assert.throws(() => store.complete('quick-start'), { code: 'INVALID_INPUT' });
  assert.equal(store.lookup('“Cities,”').head, 'city');
  assert.match(store.lookup('“Cities,”').definition, /城市/);
  assert.equal(store.lookup('was').head, 'be');
  assert.equal(store.lookup('zzzzlocalword').definition, null);
  const { id } = store.saveArticle(draft);
  assert.deepEqual(store.saveArticle(draft), { id, reused: true });
  const first = { articleId: id, position: 0, start: 4, end: 10 };
  const next = text[0].lastIndexOf('cities');
  store.addWord(first);
  store.addWord(first);
  store.addWord({ ...first, start: next, end: next + 6 });
  store.setMastery('city', '已掌握');
  assert.equal(store.listWords()[0].mastery, '已掌握');
  assert.equal(store.listWords()[0].occurrences.length, 2);
  store.removeArticle(id);
  assert.ok(store.listWords()[0].occurrences.every((item) => item.articleId === null && item.sentence.includes('cities')));
});

test('重启恢复最近段落、最远位置、排版和原文件，打卡幂等', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'press-reader-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const options = { path: join(directory, 'user.sqlite'), dictionaryPath, timezone: 'Asia/Shanghai' };
  let store = createStore(options);
  const bytes = Buffer.from('%PDF-1.4\nfixture');
  const draftPdf = { ...draft, pdf: { first: 1, last: 3, total: 3, data: bytes.toString('base64') },
    paragraphs: draft.paragraphs.map((item, index) => ({ ...item, firstPage: index + 1, lastPage: index + 1 })) };
  const { id } = store.saveArticle(draftPdf);
  assert.equal(store.saveArticle({ ...draftPdf, title: 'Duplicate' }).id, id);
  assert.throws(() => store.savePosition(id, 1, 3), { code: 'INVALID_INPUT' });
  assert.throws(() => store.savePosition(id, 1, 0), { code: 'INVALID_INPUT' });
  store.savePosition(id, 1, 2);
  store.savePosition(id, 1); // An older client sends only the recent position.
  store.savePrefs({ size: 25, leading: 1.95, theme: 'dark' });
  store.saveAiConsent({ version: aiConsentVersion, granted: true });
  store.close();
  store = createStore(options);
  try {
    assert.equal(store.listArticles().filter(({ kind }) => kind === 'guide').length, 1);
    assert.equal(store.article(id).lastPosition, 1);
    assert.equal(store.article(id).farthestPosition, 2);
    assert.equal(store.article(id).paragraphs[2].firstPage, 3);
    assert.deepEqual(store.pdf(id), bytes);
    assert.deepEqual(store.prefs(), { size: 25, leading: 1.95, theme: 'dark' });
    assert.deepEqual(store.aiConsent(), { version: aiConsentVersion, granted: true });
    const record = store.complete(id);
    assert.deepEqual(store.complete(id), record);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(record.completedOn));
    assert.deepEqual(store.calendar(record.completedOn.slice(0, 7)).records.map((entry) => entry.id), [id]);
    store.removeArticle(id);
    assert.deepEqual(store.calendar(record.completedOn.slice(0, 7)).records, []);
  } finally { store.close(); }
});

test('从旧版学习库迁移，跨页段落和选区保留准确原页', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'press-reader-migration-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const options = { path: join(directory, 'user.sqlite'), dictionaryPath };
  let store = createStore(options);
  const { id: oldId } = store.saveArticle(draft);
  store.savePosition(oldId, 1);
  store.addWord({ articleId: oldId, position: 0, start: 4, end: 10 });
  store.close();
  const old = new DatabaseSync(options.path);
  old.exec(`
    DROP TABLE article_figures;
    DROP INDEX occurrences_by_selection;
    DROP INDEX occurrences_by_term;
    ALTER TABLE occurrences DROP COLUMN selection_start;
    ALTER TABLE occurrences DROP COLUMN selection_end;
    CREATE UNIQUE INDEX old_occurrences ON occurrences(term, article_id, position, sentence_offset);
    ALTER TABLE paragraphs DROP COLUMN page_starts;
    ALTER TABLE paragraphs DROP COLUMN formulas;
    PRAGMA user_version = 1;
  `);
  old.close();
  store = createStore(options);
  try {
    assert.equal(store.article(oldId).lastPosition, 1);
    assert.deepEqual(store.article(oldId).paragraphs[0].pageStarts, []);
    const [legacy] = store.listWords()[0].occurrences;
    assert.equal(legacy.articleId, oldId);
    assert.equal(legacy.selectionStart, null);
    assert.equal(legacy.selectionEnd, null);
    assert.match(legacy.sentence, /cities planted trees/);
    const legacyRange = { position: 0, start: 4, end: 10 };
    assert.deepEqual(store.article(oldId).savedSelections, [legacyRange]);
    store.removeOccurrence({ articleId: oldId, ...legacyRange });
    assert.deepEqual(store.article(oldId).savedSelections, []);
    assert.deepEqual(store.listWords(), []);
    const opening = 'They walked';
    const sentence = opening + ' toward the library after class.';
    const pdf = { first: 1, last: 2, total: 2, data: Buffer.from('%PDF-1.4\nfixture').toString('base64') };
    const paragraph = { text: sentence, firstPage: 1, lastPage: 2, pageStarts: [opening.length + 1] };
    assert.throws(() => store.saveArticle({ title: 'Invalid', pdf,
      paragraphs: [{ ...paragraph, pageStarts: [200] }] }), { code: 'INVALID_INPUT' });
    const { id } = store.saveArticle({ title: 'Continued', pdf, paragraphs: [paragraph] });
    assert.deepEqual({ ...store.article(id).paragraphs[0] }, paragraph);
    const together = store.selection({ articleId: id, position: 0, start: 0, end: sentence.length });
    assert.equal(together.firstPage, 1);
    assert.equal(together.lastPage, 2);
    const start = sentence.indexOf('library');
    const original = { articleId: id, position: 0, start, end: start + 'library'.length };
    assert.equal(store.selection(original).firstPage, 2);
    store.addWord(original);
    const [occurrence] = store.listWords().find(({ term }) => term === 'library').occurrences;
    assert.equal(occurrence.sentence, sentence);
    assert.equal(occurrence.firstPage, 2);
    assert.equal(occurrence.lastPage, 2);
  } finally { store.close(); }
});

test('跨页句内重复词分别收藏，撤销只移除当前选区', (t) => {
  const store = createStore({ path: ':memory:', dictionaryPath });
  t.after(() => store.close());
  const opening = 'They cut costs, then they ';
  const text = opening + 'cut delivery time.';
  const pdf = { first: 1, last: 2, total: 2, data: Buffer.from('%PDF-1.4\nfixture').toString('base64') };
  const { id } = store.saveArticle({ title: 'Two pages', pdf,
    paragraphs: [{ text, firstPage: 1, lastPage: 2, pageStarts: [opening.length] }] });
  for (const start of [text.indexOf('cut'), text.lastIndexOf('cut'), text.indexOf('cut')]) {
    store.addWord({ articleId: id, position: 0, start, end: start + 3 });
  }
  const [word] = store.listWords();
  assert.deepEqual(word.occurrences.map(({ firstPage, lastPage, selectionStart, selectionEnd }) =>
    [firstPage, lastPage, text.slice(selectionStart, selectionEnd)]), [[2, 2, 'cut'], [1, 1, 'cut']]);
  const first = { position: 0, start: text.indexOf('cut'), end: text.indexOf('cut') + 3 };
  const second = { position: 0, start: text.lastIndexOf('cut'), end: text.lastIndexOf('cut') + 3 };
  assert.equal(store.article(id).savedSelections.length, 2);
  store.setMastery(word.term, '已掌握');
  store.removeOccurrence({ articleId: id, ...first });
  store.removeOccurrence({ articleId: id, ...first });
  assert.deepEqual(store.article(id).savedSelections, [second]);
  assert.equal(store.listWords()[0].mastery, '已掌握');
  assert.equal(store.listWords()[0].occurrences[0].firstPage, 2);
  store.removeOccurrence({ articleId: id, ...second });
  assert.deepEqual(store.listWords(), []);
});

test('难度样本分档，词频不足与短文本有明确依据', () => {
  const easy = 'A bird lives in a tree. It sings in the morning. Other birds live beside it. They find food and bring it home.';
  const medium = 'A library brings knowledge to people who cannot easily pay for books or access the internet at home. Its staff helps children and adults find trustworthy sources that speak to their needs.';
  const hard = 'Although the original estimates relied on a relatively small survey, the subsequent nationwide study showed that the policy had substantially benefited households whose access to other forms of assistance was limited. Those results suggest that a program initially adopted for pragmatic reasons can support wider social goals when local authorities are given the resources and latitude to respond to changing conditions.';
  assert.equal(estimateDifficulty([{ text: easy }], () => 500).level, '入门');
  assert.equal(estimateDifficulty([{ text: medium }], () => 500).level, '进阶');
  assert.equal(estimateDifficulty([{ text: hard }], () => 0).level, '挑战');
  assert.ok(estimateDifficulty([{ text: 'The park is open.' }], () => 0).reasons.includes('样本较少'));
});

test('PDF 按列读取，拼回断词并移除重复页眉', () => {
  const line = (str, x, y, width = 225) => ({ str, x, y, width, height: 12 });
  const page = (number) => groupLines([
    line('THE READING JOURNAL', 65, 25), line(String(number), 520, 778, 15),
    line('The public transpor\u00ad', 45, 110), line('The right column starts here.', 318, 110),
    line('tation system is changing.', 45, 124), line('Its second line follows.', 318, 124),
    line('Local people were consulted.', 45, 138), line('The closing report is public.', 318, 138),
  ], 600, 800);
  const [first, second] = reflowPages([page(1), page(2)]);
  for (const result of [first, second]) {
    assert.equal(result.flag, 'ok');
    assert.match(result.text, /The public transportation system/);
    assert.ok(result.text.indexOf('Local people were consulted.') < result.text.indexOf('The right column'));
    assert.doesNotMatch(result.text, /THE READING JOURNAL/);
  }
  assert.equal(reflowPages([groupLines([], 600, 800)])[0].flag, 'scan');
});

test('行尾连字符有歧义时保留，有软连字符信号时还原单词', () => {
  assert.deepEqual(reflowOcr('A well-\nknown fact.\n\nThe transpor\u00ad\ntation system changed.'), {
    text: 'A well-known fact.\n\nThe transportation system changed.', ambiguousHyphen: true,
  });
  const layout = groupLines([
    { str: 'It was a well-', x: 50, y: 100, width: 80, height: 12 },
    { str: 'known place, and it was easy to find using an old paper map.', x: 50, y: 114, width: 300, height: 12 },
  ], 600, 800);
  const [draft] = reflowPages([layout]);
  assert.match(draft.text, /well-known/);
  assert.equal(draft.flag, 'review');
  assert.match(draft.note, /已保留行尾连字符/);
});

test('AI 校验引文位置、复用有效缓存，并区分未配置、离线、超时、空响应与结构错误', async (t) => {
  const store = createStore({ path: ':memory:', dictionaryPath });
  t.after(() => store.close());
  const sentence = 'As they cut costs, they cut delivery time too.';
  const { id } = store.saveArticle({ title: 'Test', paragraphs: [{ text: sentence }] });
  const input = { articleId: id, position: 0, start: 8, end: 11, mode: 'context' };
  const fake = (content) => async () => Response.json({ choices: [{ message: { content } }] });
  await assert.rejects(() => createAi({ store })(input), { code: 'AI_UNCONFIGURED' });
  store.saveAiConsent({ version: aiConsentVersion, granted: true });
  const sources = [
    [async () => { throw new TypeError('offline'); }, 'AI_OFFLINE'],
    [async (_url, { signal }) => delay(2000, null, { signal }), 'AI_TIMEOUT'],
    [fake(' \t '), 'AI_EMPTY'],
    [fake(JSON.stringify({ meaning: '削减' })), 'AI_INVALID'],
    [fake(JSON.stringify({ meaning: '削减', usage: '及物动词', parts: [{ quote: 'unavailable', occurrence: 1 }] })), 'AI_INVALID'],
  ];
  for (const [fetcher, code] of sources) {
    await assert.rejects(() => createAi({ store, apiKey: 'mock', fetcher, timeout: 15 })(input), { code });
  }
  const fetcher = fake(JSON.stringify({
    meaning: '削减', usage: '及物动词',
    parts: [{ quote: 'cut', occurrence: 2, label: '重复出现的动词', explanation: '第二次表示缩短时间。' }],
  }));
  let requests = 0;
  const explain = createAi({ store, apiKey: 'mock', fetcher: async (...args) => {
    if (++requests === 1) return fake('')();
    return fetcher(...args);
  } });
  await assert.rejects(() => explain(input), { code: 'AI_EMPTY' });
  const [result, concurrent] = await Promise.all([explain(input), explain(input)]);
  assert.deepEqual(concurrent, result);
  assert.equal(requests, 2);
  assert.equal(result.parts[0].start, sentence.lastIndexOf('cut'));
  assert.equal(result.cached, false);
  assert.equal((await explain(input)).cached, true);
  assert.equal((await createAi({ store })(input)).cached, true);
});

test('服务端强制校验外发同意和版本，撤回后保留本机缓存', async (t) => {
  const store = createStore({ path: ':memory:', dictionaryPath });
  t.after(() => store.close());
  const sentence = 'They cut costs.';
  const { id } = store.saveArticle({ title: 'Consent', paragraphs: [{ text: sentence }] });
  const input = { articleId: id, position: 0, start: 5, end: 8, mode: 'context' };
  let requests = 0;
  const explain = createAi({ store, apiKey: 'mock', fetcher: async () => {
    requests++;
    return Response.json({
      choices: [{ message: { content: JSON.stringify({
        meaning: '削减', usage: '动词', parts: [{ quote: 'cut', occurrence: 1, label: '动词', explanation: '削减成本' }],
      }) } }],
    });
  } });
  assert.deepEqual(store.aiConsent(), { version: aiConsentVersion, granted: false });
  assert.throws(() => store.saveAiConsent({ version: aiConsentVersion - 1, granted: true }), { code: 'INVALID_INPUT' });
  await assert.rejects(() => explain(input), { code: 'AI_CONSENT_REQUIRED' });
  assert.equal(requests, 0);
  store.saveAiConsent({ version: aiConsentVersion, granted: true });
  assert.equal((await explain(input)).cached, false);
  store.saveAiConsent({ version: aiConsentVersion, granted: false });
  await assert.rejects(() => explain({ ...input, mode: 'syntax' }), { code: 'AI_CONSENT_REQUIRED' });
  assert.equal((await explain(input)).cached, true);
  assert.equal(requests, 1);
});

test('AI 切换厂商后使用对应密钥和授权，并分别缓存解释', async (t) => {
  const store = createStore({ path: ':memory:', dictionaryPath });
  t.after(() => store.close());
  const sentence = 'They cut costs.';
  const { id } = store.saveArticle({ title: 'Providers', paragraphs: [{ text: sentence }] });
  const input = { articleId: id, position: 0, start: 5, end: 8, mode: 'context' };
  const approved = { version: aiConsentVersion, granted: true };
  const expected = {
    deepseek: ['https://api.deepseek.com/chat/completions', 'Bearer deepseek-key'],
    openai: ['https://api.openai.com/v1/chat/completions', 'Bearer openai-key'],
    gemini: ['https://generativelanguage.googleapis.com/v1beta/models/same-model:generateContent', 'gemini-key'],
  };
  let provider = 'deepseek';
  let requests = 0;
  const explain = createAi({
    store,
    getConfig: () => ({ provider, model: 'same-model', apiKey: `${provider}-key` }),
    fetcher: async (url, { headers, body }) => {
      requests++;
      const payload = JSON.parse(body);
      const requestText = provider === 'gemini' ? payload.contents[0].parts[0].text : payload.messages[1].content;
      assert.deepEqual([url, headers.Authorization ?? headers['x-goog-api-key']], expected[provider]);
      assert.equal(JSON.parse(requestText).sentence, sentence);
      const content = JSON.stringify({
        meaning: '削减', usage: '动词',
        parts: [{ quote: 'cut', occurrence: 1, label: '动词', explanation: '削减成本' }],
      });
      return Response.json(provider === 'gemini'
        ? { candidates: [{ content: { parts: [{ text: content }] } }] }
        : { choices: [{ message: { content } }] });
    },
  });
  store.saveAiConsent(approved);
  assert.equal((await explain(input)).cached, false);
  for (provider of ['openai', 'gemini']) {
    await assert.rejects(explain(input), { code: 'AI_CONSENT_REQUIRED' });
    store.saveAiConsent(approved, provider);
    assert.equal((await explain(input)).cached, false);
    store.saveAiConsent({ ...approved, granted: false }, provider);
    assert.equal((await explain(input)).cached, true);
  }
  provider = 'deepseek';
  assert.equal((await explain(input)).cached, true);
  assert.equal(requests, 3);
});
