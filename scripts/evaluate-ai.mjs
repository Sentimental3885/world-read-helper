import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { aiConsentVersion } from '../shared/contracts.ts';
import { createStore } from '../server/store.mjs';
import { createAi } from '../server/ai.mjs';
import { aiSettingsPath, createAiSettings } from '../server/ai-settings.mjs';
import { aiProviders } from '../shared/ai-providers.ts';
import { contextual, syntax } from '../test/ai-samples.mjs';

const output = resolve('test-results/ai-real.json');
const minimumCorrect = 9;
const reviewFlag = process.argv.indexOf('--check-review');
if (reviewFlag !== -1) {
  const { records } = JSON.parse(await readFile(process.argv[reviewFlag + 1] || output, 'utf8'));
  for (const [mode, expectedCount] of [['context', contextual.length], ['syntax', syntax.length]]) {
    const group = records.filter((record) => record.mode === mode);
    const verified = group.filter(({ checks }) => checks?.structureAndLocation === 'passed');
    const reviewed = verified.filter(({ checks }) => ['correct', 'incorrect'].includes(checks.meaningOrSyntax));
    const correct = reviewed.filter(({ checks }) => checks.meaningOrSyntax === 'correct').length;
    console.log(`${mode}: 结构与定位 ${verified.length}/${expectedCount}，人工正确 ${correct}/${expectedCount}，待核对 ${verified.length - reviewed.length}`);
    if (group.length !== expectedCount || new Set(group.map(({ index }) => index)).size !== expectedCount ||
      verified.length !== reviewed.length || correct < minimumCorrect) process.exitCode = 1;
  }
  process.exit(process.exitCode || 0);
}

const { provider, apiKey, model } = createAiSettings({ path: aiSettingsPath() }).getConfig();
if (!process.argv.includes('--live') || !apiKey) {
  console.error('实时评测需要 --live 参数及应用内启用的 AI 接入配置。');
  process.exit(1);
}
console.log(`评测将向 ${aiProviders[provider].label} 发送固定英文样本。`);

const store = createStore({ path: ':memory:', dictionaryPath: resolve('assets/dictionary.sqlite') });
store.saveAiConsent({ version: aiConsentVersion, granted: true }, provider);
const explain = createAi({ store, getConfig: () => ({ provider, apiKey, model }) });
const samples = [
  ...contextual.map(([term, sentence, expected, form]) => ({ mode: 'context', term: form ?? term, sentence, expected })),
  ...syntax.map(([sentence, expected]) => ({ mode: 'syntax', sentence, expected })),
];
const records = [];
try {
  for (const [index, sample] of samples.entries()) {
    const { id } = store.saveArticle({ title: 'Evaluation ' + (index + 1), paragraphs: [{ text: sample.sentence }] });
    const start = sample.term ? sample.sentence.indexOf(sample.term) : 0;
    const input = { articleId: id, mode: sample.mode, position: 0, start, end: start + (sample.term?.length ?? sample.sentence.length) };
    const began = Date.now();
    try {
      const actual = await explain(input);
      records.push({ index: index + 1, ...sample, ms: Date.now() - began, actual,
        checks: { structureAndLocation: 'passed', meaningOrSyntax: 'pending', notes: '' } });
      console.log(index + 1, sample.mode, '结构与位置校验通过，待人工复核');
    } catch (error) {
      records.push({ index: index + 1, ...sample, ms: Date.now() - began, error: { code: error.code, message: error.message },
        checks: { structureAndLocation: 'failed', meaningOrSyntax: 'not_applicable', notes: '' } });
      console.log(index + 1, sample.mode, error.code ?? 'ERROR');
    }
  }
  await mkdir(resolve('test-results'), { recursive: true });
  await writeFile(output, JSON.stringify({ provider, model, generatedAt: new Date().toISOString(), records }, null, 2) + '\n', 'utf8');
  console.log('评测结果已写入 ' + output + '，用 expected 逐条核对语义和句法。');
  if (records.some((record) => record.error)) process.exitCode = 1;
} finally {
  store.close();
}
