import express from 'express';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { InputError, response as contract } from '../shared/contracts.ts';
import { AppError } from './errors.mjs';
import { createStore } from './store.mjs';
import { createAi } from './ai.mjs';
import { aiSettingsPath, createAiSettings } from './ai-settings.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.PORT ?? 4173);
const store = createStore({
  path: process.env.APP_DB_PATH || resolve(root, 'data/learning.sqlite'),
  dictionaryPath: resolve(root, 'assets/dictionary.sqlite'),
  timezone: process.env.APP_TIMEZONE || 'Asia/Shanghai',
});
const aiSettings = createAiSettings({ path: aiSettingsPath() });
const explain = createAi({ store, getConfig: aiSettings.getConfig });
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  const host = req.headers.host ?? '';
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return res.status(403).end();
  const origin = req.get('Origin');
  if (origin && origin !== `http://${host}`) return res.status(403).end();
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
}, express.json({ limit: '38mb' }));

function sendJson(res, matches, result, status = 200) {
  if (!matches(result)) throw new Error(`响应不符合接口契约：${res.req.method} ${res.req.path}`);
  return res.status(status).json(result);
}

app.get('/api/status', (_req, res) => res.json({ today: store.today(), aiConfigured: Boolean(aiSettings.getConfig().apiKey) }));
app.get('/api/articles', (_req, res) => sendJson(res, contract.articleList, store.listArticles()));
app.post('/api/articles', (req, res) => {
  const result = store.saveArticle(req.body);
  sendJson(res, contract.savedArticle, result, result.reused ? 200 : 201);
});
app.get('/api/articles/:id', (req, res) => sendJson(res, contract.article, store.article(req.params.id)));
app.get('/api/articles/:id/pdf', (req, res) => res.type('application/pdf').send(store.pdf(req.params.id)));
app.delete('/api/articles/:id', (req, res) => {
  store.removeArticle(req.params.id);
  res.sendStatus(204);
});
app.put('/api/articles/:id/position', (req, res) =>
  sendJson(res, contract.progress, store.savePosition(req.params.id, req.body?.position, req.body?.farthestPosition)));
app.post('/api/articles/:id/finish', (req, res) => sendJson(res, contract.completion, store.complete(req.params.id)));
app.get('/api/preferences', (_req, res) => res.json(store.prefs()));
app.put('/api/preferences', (req, res) => {
  store.savePrefs(req.body);
  res.sendStatus(204);
});
app.get('/api/dictionary', (req, res) => res.json(store.lookup(req.query.term)));
app.get('/api/words', (_req, res) => res.json(store.listWords()));
app.post('/api/words', (req, res) => sendJson(res, contract.savedWord, store.addWord(req.body)));
app.delete('/api/word-occurrences', (req, res) => {
  store.removeOccurrence(req.body);
  res.sendStatus(204);
});
app.patch('/api/words/:term', (req, res) => {
  store.setMastery(req.params.term, req.body?.mastery);
  res.sendStatus(204);
});
app.delete('/api/words/:term', (req, res) => {
  store.removeWord(req.params.term);
  res.sendStatus(204);
});
app.get('/api/calendar', (req, res) => res.json(store.calendar(req.query.month)));
app.get('/api/ai/settings', (_req, res) => res.json(aiSettings.status()));
app.put('/api/ai/settings', (req, res) => res.json(aiSettings.save(req.body)));
app.put('/api/ai/settings/active', (req, res) => res.json(aiSettings.activate(req.body?.id)));
app.delete('/api/ai/settings/profiles/:id', (req, res) => res.json(aiSettings.remove(req.params.id)));
app.post('/api/ai/settings/test', async (req, res) => res.json(await aiSettings.test(req.body?.id)));
app.get('/api/ai/consent', (_req, res) => {
  const { provider } = aiSettings.getConfig();
  sendJson(res, contract.aiConsent, { ...store.aiConsent(provider), provider });
});
app.put('/api/ai/consent', (req, res) => {
  const { provider } = aiSettings.getConfig();
  if (req.body?.provider !== undefined ? req.body.provider !== provider : provider !== 'deepseek') {
    throw new AppError(409, '当前 AI 厂商已切换，请重新读取授权状态。', 'AI_PROVIDER_CHANGED');
  }
  sendJson(res, contract.aiConsent, { ...store.saveAiConsent(req.body, provider), provider });
});
app.post('/api/ai', async (req, res) => sendJson(res, contract.explanation, await explain(req.body)));
app.use('/api', (_req, _res, next) => next(new AppError(404, '接口不存在。', 'NOT_FOUND')));
app.use(express.static(resolve(root, 'dist')));
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.too.large') return res.status(413).json({ message: '文件或正文超过大小限制。', code: 'TOO_LARGE' });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ message: '请求格式不正确。', code: 'INVALID_INPUT' });
  if (error instanceof AppError || error instanceof InputError) return res.status(error.status).json({ message: error.message, code: error.code });
  console.error(error.stack);
  res.status(500).json({ message: '本地服务遇到错误，请重试。', code: 'SERVER_ERROR' });
});

const server = app.listen(port, '127.0.0.1', () => console.log(`外刊学习助手已启动 · http://127.0.0.1:${server.address().port}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => store.close()));
}
