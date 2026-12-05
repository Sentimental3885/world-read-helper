import { aiProviders } from '../shared/ai-providers.ts';

const endpoints = {
  deepseek: 'https://api.deepseek.com/chat/completions',
  openai: 'https://api.openai.com/v1/chat/completions',
};

export function requestCompletion(fetcher, config, messages, { tokens, timeout, url }) {
  const { provider = 'deepseek', model, apiKey } = config;
  const request = { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout) };
  if (provider === 'gemini') {
    const system = messages.find(({ role }) => role === 'system');
    const contents = messages.filter(({ role }) => role === 'user').map(({ content }) => ({
      role: 'user', parts: [{ text: content }],
    }));
    return fetcher(url ?? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      ...request,
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents,
        ...(system ? { systemInstruction: { parts: [{ text: system.content }] } } : {}),
        generationConfig: { maxOutputTokens: tokens, responseMimeType: 'application/json' },
      }),
    });
  }
  const options = provider === 'deepseek'
    ? { thinking: { type: 'disabled' }, max_tokens: tokens }
    : { max_completion_tokens: tokens };
  return fetcher(url ?? endpoints[provider], {
    ...request,
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, ...options, response_format: { type: 'json_object' } }),
  });
}

export function completionText(provider, body) {
  if (provider !== 'gemini') return body?.choices?.[0]?.message?.content;
  const parts = body?.candidates?.[0]?.content?.parts;
  return Array.isArray(parts) ? parts.filter((part) => !part?.thought && typeof part?.text === 'string')
    .map(({ text }) => text).join('') : undefined;
}

export function providerError(provider, status) {
  const name = aiProviders[provider].label;
  return ({
    400: `${name} 拒绝了请求，请检查模型名称及兼容性。`,
    401: `${name} 拒绝了密钥，请检查接入设置。`,
    402: `${name} 账户余额不足。`,
    403: `${name} 拒绝访问，请检查密钥和模型权限。`,
    404: `${name} 找不到该模型，请检查模型名称及权限。`,
    429: `${name} 达到请求或配额上限，请稍后重试。`,
  })[status] ?? `${name} 暂时无法响应（HTTP ${status}）。`;
}
