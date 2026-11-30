import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createStore } from '../server/store.mjs';
import { createAi } from '../server/ai.mjs';
import { contextual, syntax } from '../test/ai-samples.mjs';

if (!process.argv.includes('--live') || !process.env.DEEPSEEK_API_KEY?.trim()) {
  console.error('实时评测需要 DEEPSEEK_API_KEY 和 --live 参数，固定英文样本将发送至 DeepSeek。');
  process.exit(1);
}

const model = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash';
const store = createStore({ path: ':memory:', dictionaryPath: resolve('assets/dictionary.sqlite') });
const explain = createAi({ store, apiKey: process.env.DEEPSEEK_API_KEY.trim(), model });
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
      records.push({ index: index + 1, ...sample, ms: Date.now() - began, actual });
      console.log(index + 1, sample.mode, '结构与位置校验通过');
    } catch (error) {
      records.push({ index: index + 1, ...sample, ms: Date.now() - began, error: { code: error.code, message: error.message } });
      console.log(index + 1, sample.mode, error.code ?? 'ERROR');
    }
  }
  const output = resolve('test-results/ai-real.json');
  await mkdir(resolve('test-results'), { recursive: true });
  await writeFile(output, JSON.stringify({ model, generatedAt: new Date().toISOString(), records }, null, 2) + '\n', 'utf8');
  console.log('评测结果已写入 ' + output + '，用 expected 逐条核对语义和句法。');
  if (records.some((record) => record.error)) process.exitCode = 1;
} finally {
  store.close();
}
