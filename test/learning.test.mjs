import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { createAi } from '../server/ai.mjs';
import { createStore, estimateDifficulty } from '../server/store.mjs';
import { groupLines, reflowPages } from '../src/pdf-layout.ts';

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
  store.savePosition(id, 2);
  store.savePosition(id, 1);
  store.savePrefs({ size: 25, leading: 1.95, theme: 'dark' });
  store.close();
  store = createStore(options);
  try {
    assert.equal(store.listArticles().filter(({ kind }) => kind === 'guide').length, 1);
    assert.equal(store.article(id).lastPosition, 1);
    assert.equal(store.article(id).farthestPosition, 2);
    assert.equal(store.article(id).paragraphs[2].firstPage, 3);
    assert.deepEqual(store.pdf(id), bytes);
    assert.deepEqual(store.prefs(), { size: 25, leading: 1.95, theme: 'dark' });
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
  store.close();
  const old = new DatabaseSync(options.path);
  old.exec('ALTER TABLE paragraphs DROP COLUMN page_starts; PRAGMA user_version = 1;');
  old.close();
  store = createStore(options);
  try {
    assert.equal(store.article(oldId).lastPosition, 1);
    assert.deepEqual(store.article(oldId).paragraphs[0].pageStarts, []);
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
    const [occurrence] = store.listWords()[0].occurrences;
    assert.equal(occurrence.sentence, sentence);
    assert.equal(occurrence.firstPage, 2);
    assert.equal(occurrence.lastPage, 2);
  } finally { store.close(); }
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
    line('The public transpor-', 45, 110), line('The right column starts here.', 318, 110),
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

test('AI 校验引文位置、复用有效缓存，并区分未配置、离线、超时、空响应与结构错误', async (t) => {
  const store = createStore({ path: ':memory:', dictionaryPath });
  t.after(() => store.close());
  const sentence = 'As they cut costs, they cut delivery time too.';
  const { id } = store.saveArticle({ title: 'Test', paragraphs: [{ text: sentence }] });
  const input = { articleId: id, position: 0, start: 8, end: 11, mode: 'context' };
  const fake = (content) => async () => Response.json({ choices: [{ message: { content } }] });
  await assert.rejects(() => createAi({ store })(input), { code: 'AI_UNCONFIGURED' });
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
