import { setTimeout as pause } from 'node:timers/promises';

export async function waitForLocal(url, matches, description) {
  const deadline = Date.now() + 10000;
  let observed;
  do {
    const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
    if (!response.ok) throw new Error('本地验收接口返回 HTTP ' + response.status);
    observed = await response.json();
    if (matches(observed)) return observed;
    await pause(100);
  } while (Date.now() < deadline);
  throw new Error('等待超时：' + description);
}
