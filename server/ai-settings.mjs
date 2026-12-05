import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { aiProviders, isAiProvider } from '../shared/ai-providers.ts';
import { completionText, providerError, requestCompletion } from './ai-provider.mjs';
import { AppError } from './errors.mjs';

const defaultConfig = { provider: 'deepseek', model: aiProviders.deepseek.models[0] };
const validModel = (model) => typeof model === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,119}$/.test(model);
const validKey = (key) => typeof key === 'string' && /^[!-~]{1,512}$/.test(key);

export function aiSettingsPath(databasePath = process.env.APP_DB_PATH) {
  if (databasePath === ':memory:') return undefined;
  if (databasePath) return resolve(dirname(databasePath), 'ai-settings.json');
  return resolve(process.env.LOCALAPPDATA || resolve(homedir(), '.config'), 'ForeignPressReader', 'ai-settings.json');
}

function readSettings(data) {
  if (Array.isArray(data?.profiles)) {
    if (data.profiles.some((profile) => !profile || typeof profile.id !== 'string' ||
      !isAiProvider(profile.provider) || !validModel(profile.model) || !validKey(profile.apiKey)) ||
      new Set(data.profiles.map(({ id }) => id)).size !== data.profiles.length ||
      (data.activeId !== null && !data.profiles.some(({ id }) => id === data.activeId))) {
      throw new Error('Invalid AI settings');
    }
    return data;
  }
  if (data && Object.hasOwn(data, 'profiles')) throw new Error('Invalid AI profiles');
  if (!validKey(data?.apiKey)) return { profiles: [], activeId: null };
  const profile = { ...defaultConfig, id: 'legacy-deepseek', apiKey: data.apiKey };
  if (validModel(data.model)) profile.model = data.model;
  return { profiles: [profile], activeId: profile.id };
}

export function createAiSettings({ path, fetcher = fetch } = {}) {
  let local = { profiles: [], activeId: null };
  let readError = false;
  if (path) {
    try { local = readSettings(JSON.parse(readFileSync(path, 'utf8'))); }
    catch (error) { readError = error.code !== 'ENOENT'; }
  }

  function getConfig() {
    return local.profiles.find(({ id }) => id === local.activeId) ?? defaultConfig;
  }

  function status() {
    if (readError) throw new AppError(500, '无法读取本机 AI 设置文件。');
    return {
      activeId: local.activeId,
      profiles: local.profiles.map(({ id, provider, model, apiKey }) => ({ id, provider, model, hasKey: Boolean(apiKey) })),
    };
  }

  function persist(next) {
    if (path) {
      const temp = path + '.' + randomUUID() + '.tmp';
      try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        writeFileSync(temp, JSON.stringify(next), { flag: 'wx', mode: 0o600 });
        renameSync(temp, path);
      } catch {
        throw new AppError(500, '无法保存本机 AI 设置，请检查目录权限。');
      } finally {
        try { rmSync(temp, { force: true }); } catch {}
      }
    }
    local = next;
    return status();
  }

  function find(id) {
    status();
    const profile = local.profiles.find((item) => item.id === id);
    if (!profile) throw new AppError(404, '找不到这套 AI 配置。');
    return profile;
  }

  function save(body) {
    status();
    const { id, provider, model, apiKey } = body ?? {};
    const previous = id === undefined ? undefined : find(id);
    if (!isAiProvider(provider) || (previous && previous.provider !== provider)) {
      throw new AppError(400, '请选择有效的 AI 厂商。');
    }
    if (!validModel(model)) throw new AppError(400, '请填写有效的模型名称。');
    const key = apiKey === undefined ? previous?.apiKey : apiKey;
    if (!validKey(key)) throw new AppError(400, '请填写有效的 API 密钥。');
    const profile = { id: previous?.id ?? randomUUID(), provider, model, apiKey: key };
    const profiles = previous
      ? local.profiles.map((item) => item.id === id ? profile : item)
      : [...local.profiles, profile];
    return persist({ profiles, activeId: local.profiles.length === 0 ? profile.id : local.activeId });
  }

  function activate(id) {
    const profile = find(id);
    return persist({ ...local, activeId: profile.id });
  }

  function remove(id) {
    const profile = find(id);
    return persist({
      profiles: local.profiles.filter((item) => item.id !== profile.id),
      activeId: local.activeId === profile.id ? null : local.activeId,
    });
  }

  async function test(id) {
    const profile = find(id);
    const name = aiProviders[profile.provider].label;
    try {
      const response = await requestCompletion(fetcher, profile, [
        { role: 'user', content: 'Reply with the JSON object {"ok":true}.' },
      ], { tokens: profile.provider === 'gemini' ? 2048 : 512, timeout: 20000 });
      if (!response.ok) throw new AppError(502, providerError(profile.provider, response.status));
      const result = await response.json();
      const content = completionText(profile.provider, result);
      if (typeof content !== 'string' || JSON.parse(content)?.ok !== true) {
        throw new AppError(502, `${name} 未返回有效的测试结果。`);
      }
      return { connected: true };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof SyntaxError) throw new AppError(502, `${name} 未返回有效的测试结果。`);
      if (error.name === 'TimeoutError') throw new AppError(504, `${name} 连接测试超时。`);
      throw new AppError(502, `${name} 连接测试失败，请检查网络后重试。`);
    }
  }
  return { getConfig, status, save, activate, remove, test };
}
