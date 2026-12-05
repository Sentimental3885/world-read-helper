import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { waitForLocal } from './wait-for-local.mjs';
import { aiSettingsPath, createAiSettings } from '../server/ai-settings.mjs';
import { aiProviders } from '../shared/ai-providers.ts';

const [mode, playwrightModule, chrome, pdf] = process.argv.slice(2);
assert.ok(['--offline', '--live'].includes(mode) && playwrightModule && chrome && pdf,
  '用法：node scripts/record-demo.mjs --offline|--live <Playwright Core 入口> <Chrome> <演示 PDF>');
const live = mode === '--live';
const config = live ? createAiSettings({ path: aiSettingsPath() }).getConfig() : undefined;
assert.ok(!live || config?.apiKey, '实时录制需要在设置中启用 AI 接入。');
const { chromium } = await import(pathToFileURL(resolve(playwrightModule)).href);
const output = resolve('test-results/demo-' + Date.now());
await mkdir(output, { recursive: true });
const service = spawn(process.execPath, ['server/index.mjs'], {
  env: { ...process.env, PORT: '0', APP_DB_PATH: ':memory:' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
let browser;
let context;
try {
  const base = await new Promise((ready, failed) => {
    service.once('error', failed);
    service.once('exit', (code) => failed(new Error('本地服务提前退出，退出码 ' + code)));
    service.stdout.on('data', (chunk) => {
      const url = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url) ready(url);
    });
  });
  if (config) {
    const { provider, model, apiKey } = config;
    const response = await fetch(base + '/api/ai/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, model, apiKey }),
    });
    assert.ok(response.ok, '无法初始化本次录制的 AI 接入。');
  }
  const viewport = { width: 1280, height: 900 };
  browser = await chromium.launch({
    executablePath: chrome, headless: true,
    args: ['--window-size=' + viewport.width + ',' + viewport.height, '--force-device-scale-factor=1'],
  });
  context = await browser.newContext({
    viewport, screen: viewport, deviceScaleFactor: 1, reducedMotion: 'reduce',
    recordVideo: { dir: output, size: viewport },
  });
  await context.route('**/*', (route) => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
  const page = await context.newPage();
  const video = page.video();
  page.setDefaultTimeout(10000);
  const title = 'How Nature Can Help Cities Breathe and Stay Cool';
  const button = (name) => page.getByRole('button', { name, exact: true });
  const nav = (name) => page.getByRole('navigation').getByRole('link', { name, exact: true }).click();
  async function caption(text, duration = 1800) {
    console.log(text);
    await page.evaluate(({ text, live }) => {
      let label = document.getElementById('demo-caption');
      if (!label) {
        label = document.createElement('div');
        label.id = 'demo-caption';
        label.style.cssText = 'position:fixed;z-index:9999;bottom:14px;left:14px;padding:9px 14px;' +
          'border-radius:3px;pointer-events:none;background:#213c31;color:#fffdf7;font:600 17px Microsoft YaHei,sans-serif';
        document.body.append(label);
      }
      label.textContent = (live ? '' : '离线演练 · ') + text;
    }, { text, live });
    await pause(duration);
  }

  async function select(part) {
    const paragraph = page.locator('#article-body p').filter({
      hasText: part === 'word' ? /could cut city GHGs/i : /IPCC\) recommends/i,
    }).first();
    await paragraph.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - 145));
    await paragraph.evaluate((element, part) => {
      const node = element.firstChild;
      const paragraph = node.textContent;
      const selected = part === 'word' ? 'cut' : [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(paragraph)]
        .find(({ segment }) => /IPCC\) recommends/i.test(segment))?.segment.trim();
      const index = part === 'word' ? paragraph.indexOf('could cut city GHGs') + 'could '.length : paragraph.indexOf(selected);
      if (!selected || index < 0 || (part === 'word' && paragraph.slice(index, index + 3) !== 'cut')) {
        throw new Error('未找到参赛方案中的 PDF 选区。');
      }
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + selected.length);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      element.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    }, part);
    await page.getByRole('complementary', { name: '划词释义' }).waitFor();
  }

  await page.goto(base);
  await page.getByRole('link', { name: '阅读指南' }).waitFor();
  assert.equal(await page.locator('.shelf-item').count(), 1);
  await caption('空白书架中只有《快速开始》');
  await page.getByRole('link', { name: '阅读指南' }).click();
  await page.getByRole('link', { name: '导入 PDF' }).click();
  await page.locator('input[type=file]').setInputFiles(resolve(pdf));
  await page.getByLabel('文章标题').fill(title);
  await page.getByLabel('来源（选填）').fill('Frontiers for Young Minds');
  await page.getByLabel('结束页').fill('2');
  await button('提取正文').click();
  await page.getByText('提取完成，可以逐页校对。').waitFor();
  await button('下一页').click();
  const editor = page.getByRole('textbox', { name: '第 2 页正文' });
  const extracted = await editor.inputValue();
  assert.match(extracted, /could cut city GHGs/);
  await editor.fill(extracted.replace(/^Page et al\.\s+/i, '').split(/\n\nMATIAS\b/)[0]);
  await page.locator('.original-preview canvas').waitFor();
  await page.locator('.preview-toolbar').evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - 32));
  await caption('对照第 2 页原件校对正文', 2600);
  await button('保存并阅读').click();
  await page.getByRole('heading', { name: title }).waitFor();
  const readerUrl = page.url();
  const articleApi = base + '/api/articles/' + new URL(readerUrl).hash.split('/')[1];
  await button('Aa 排版').click();
  await page.getByRole('slider', { name: '行距' }).fill('1.95');
  await caption('调大行距，阅读重排后的原文');
  await select('word');
  await page.locator('.lookup').getByText(/减少/).first().waitFor();
  await caption('划词 cut 查询本地英汉释义');

  if (live) {
    await button('解释这句里的意思').click();
    await button('同意并生成').click();
    const contextPanel = page.getByRole('complementary', { name: 'AI 解释' });
    await contextPanel.locator('.review-parts button').first().waitFor({ timeout: 30000 });
    assert.match(await contextPanel.locator('h3').innerText(), /减少|降低|减排|削减/);
    await contextPanel.locator('.review-parts button').first().click();
    await caption(`${aiProviders[config.provider].label} 结合原句解释 cut，点击线索查看原文`, 3300);
    await button('关闭 AI 解释').click();
    await select('sentence');
    await button('解析这个句子').click();
    const syntaxPanel = page.getByRole('complementary', { name: 'AI 解释' });
    await syntaxPanel.getByText('参考译文').waitFor({ timeout: 30000 });
    for (const component of [/主句|主干/, /宾语|that we should/i, /时间|before humans/i]) {
      const explanation = syntaxPanel.locator('.review-parts button').filter({ hasText: component }).first();
      await explanation.click();
      assert.ok(await page.locator('#article-body mark').innerText());
      await caption('长难句解析与原文高亮', 2300);
    }
    await button('关闭 AI 解释').click();
    await select('word');
  }

  await button('收藏到生词本').click();
  await button('已收藏').waitFor();
  await button('关闭释义').click();
  const before = await waitForLocal(articleApi, (article) => article.lastPosition > 1, '保存正文阅读位置');
  await page.getByRole('link', { name: '返回书架' }).click();
  await page.getByRole('link', { name: '继续阅读' }).click();
  const resumed = page.locator('#article-body [data-position="' + before.lastPosition + '"]');
  await resumed.waitFor();
  await page.waitForFunction((position) => {
    const element = document.querySelector('#article-body [data-position="' + position + '"]');
    const top = element?.getBoundingClientRect().top;
    return top !== undefined && top >= -20 && top < 230;
  }, before.lastPosition);
  await caption('从书架回到上次阅读段落');
  await button('读完并打卡').click();
  await button('已读完并打卡').waitFor();
  await nav('打卡日历');
  await page.locator('.day-records').getByRole('link', { name: title }).waitFor();
  await caption('打卡日历记录当天读完的文章');
  await nav('生词本');
  await page.getByText('1 处原文').click();
  await page.getByRole('link', { name: 'PDF 第 2 页' }).click();
  await page.locator('.reader-side canvas').waitFor();
  await caption('从生词本回看所收藏词的 PDF 原页', 2800);
  await context.close();
  const path = resolve(output, live ? '外刊学习助手-参赛演示.webm' : '外刊学习助手-离线演练.webm');
  await video.saveAs(path);
  const raw = await video.path();
  if (raw !== path) await rm(raw);
  console.log('录制完成：' + path);
} finally {
  await context?.close().catch(() => {});
  await browser?.close().catch(() => {});
  if (service.exitCode === null && service.signalCode === null) {
    const exited = new Promise((resolve) => service.once('exit', resolve));
    service.kill();
    await exited;
  }
}
