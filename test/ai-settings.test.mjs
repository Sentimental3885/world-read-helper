import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createAiSettings } from '../server/ai-settings.mjs';

test('应用内 DeepSeek 配置自动带入，多配置、密钥与当前接入跨重启保留', () => {
  const folder = mkdtempSync(join(tmpdir(), 'press-ai-settings-'));
  const path = join(folder, 'ai.json');
  try {
    writeFileSync(path, JSON.stringify({ model: 'legacy-model', apiKey: 'legacy-key' }));
    const settings = createAiSettings({ path, environmentKey: 'ignored', environmentModel: 'ignored' });
    const legacy = settings.status().profiles[0];
    assert.equal(settings.getConfig().model, 'legacy-model');
    const saved = settings.save({ provider: 'openai', model: 'gpt-5.4-mini', apiKey: 'openai-key' });
    const openai = saved.profiles[1];
    assert.equal(saved.activeId, legacy.id);
    assert.equal(JSON.stringify(saved).includes('openai-key'), false);
    settings.activate(openai.id);
    settings.save({ id: openai.id, provider: 'openai', model: 'gpt-5.4' });
    const restarted = createAiSettings({ path });
    assert.equal(restarted.getConfig().apiKey, 'openai-key');
    assert.equal(restarted.getConfig().model, 'gpt-5.4');
    restarted.activate(legacy.id);
    assert.equal(restarted.getConfig().apiKey, 'legacy-key');
    assert.equal(restarted.remove(legacy.id).activeId, null);
    assert.equal(restarted.getConfig().apiKey, undefined);
    assert.equal(createAiSettings({ path }).status().profiles.length, 1);
  } finally {
    rmSync(path, { force: true });
    rmdirSync(folder);
  }
});

test('测试连接向三个官方接口发送固定 JSON 测试，失败反馈隐藏上游正文和密钥', async () => {
  const requests = [];
  const settings = createAiSettings({ fetcher: async (url, options) => {
    requests.push({ url, ...options, body: JSON.parse(options.body) });
    if (url.includes('googleapis')) {
      return Response.json({ candidates: [{ content: { parts: [{ thought: true, text: 'ignore' }, { text: '{"ok":true}' }] } }] });
    }
    if (url.includes('openai')) return new Response('openai-key', { status: 401 });
    return Response.json({ choices: [{ message: { content: '{"ok":true}' } }] });
  } });
  const profiles = [
    ['deepseek', 'deepseek-flash', 'deepseek-key'],
    ['openai', 'gpt-5.4-mini', 'openai-key'],
    ['gemini', 'gemini-3.1-flash-lite', 'gemini-key'],
  ].map(([provider, model, apiKey]) => settings.save({ provider, model, apiKey }).profiles.at(-1));
  assert.equal(requests.length, 0);
  assert.deepEqual(await settings.test(profiles[0].id), { connected: true });
  await assert.rejects(settings.test(profiles[1].id), (error) =>
    error.message.includes('OpenAI 拒绝了密钥') && !error.message.includes('openai-key'));
  assert.deepEqual(await settings.test(profiles[2].id), { connected: true });
  const [deepseek, openai, gemini] = requests;
  assert.equal(deepseek.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(deepseek.headers.Authorization, 'Bearer deepseek-key');
  assert.deepEqual(deepseek.body.thinking, { type: 'disabled' });
  assert.equal(openai.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(openai.headers.Authorization, 'Bearer openai-key');
  assert.equal(openai.body.max_completion_tokens, 512);
  assert.equal(gemini.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent');
  assert.equal(gemini.headers['x-goog-api-key'], 'gemini-key');
  assert.equal(gemini.body.generationConfig.responseMimeType, 'application/json');
  const prompt = 'Reply with the JSON object {"ok":true}.';
  assert.deepEqual(deepseek.body.messages, [{ role: 'user', content: prompt }]);
  assert.deepEqual(openai.body.messages, deepseek.body.messages);
  assert.deepEqual(gemini.body.contents, [{ role: 'user', parts: [{ text: prompt }] }]);
  assert.ok(requests.every(({ redirect }) => redirect === 'error'));
});
