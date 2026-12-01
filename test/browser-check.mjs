import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { photosPdf, scanPdf, textPdf } from './pdf-fixtures.mjs';
import { waitForLocal } from '../scripts/wait-for-local.mjs';

const [playwrightModule, chrome, realPdf, encryptedPdf] = process.argv.slice(2);
assert.ok(playwrightModule && chrome, '传入 Playwright Core 的入口文件及 Chrome 可执行文件的路径。');
const { chromium } = await import(pathToFileURL(resolve(playwrightModule)).href);
const output = resolve('test-results/browser-' + Date.now());
await mkdir(output, { recursive: true });
const dbPath = resolve(output, 'learning.sqlite');
let service;

function start() {
  service = spawn(process.execPath, ['server/index.mjs'], {
    env: { ...process.env, PORT: '0', APP_DB_PATH: dbPath, DEEPSEEK_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    service.stderr.on('data', (buffer) => process.stderr.write(buffer));
    service.once('error', reject);
    service.once('exit', (code) => reject(new Error('服务提前退出，退出码 ' + code)));
    service.stdout.on('data', (buffer) => {
      const url = String(buffer).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url) resolve(url);
    });
  });
}

function stop() {
  return new Promise((resolve) => {
    if (!service || service.exitCode !== null) { resolve(); return; }
    service.once('exit', resolve);
    service.kill();
  });
}

const browser = await chromium.launch({ executablePath: chrome, headless: true });
try {
  let base = await start();
  const context = await browser.newContext({ viewport: { width: 1270, height: 850 }, reducedMotion: 'reduce' });
  const external = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('http://127.0.0.1:')) return route.continue();
    external.push(url);
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (event) => { if (event.type() === 'warning') console.log('Browser:', event.text()); });
  const nav = (name) => page.getByRole('navigation').getByRole('link', { name, exact: true }).click();
  const button = (name) => page.getByRole('button', { name, exact: true });
  async function select(target, term, action = 'pointerup', occurrence = 1) {
    await target.scrollIntoViewIfNeeded();
    await target.evaluate((element, { term, action, occurrence }) => {
      const node = element.firstChild;
      let start = -1;
      for (let index = 0; index < occurrence; index++) {
        start = node.textContent.indexOf(term, start + 1);
        if (start < 0) break;
      }
      if (start < 0) throw new Error('缺少所选文字：' + term);
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + term.length);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      if (action === 'pointerup') {
        element.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      } else {
        element.closest('#article-body').focus({ preventScroll: true });
      }
    }, { term, action, occurrence });
    if (action !== 'pointerup') await page.keyboard.press('Alt+l');
  }

  await page.goto(base);
  await page.getByRole('link', { name: '阅读指南' }).waitFor();
  assert.equal(await page.locator('.shelf-item').count(), 1);
  await page.screenshot({ path: resolve(output, 'desktop-shelf.png') });
  await nav('生词本');
  await page.getByText('还没有收藏生词', { exact: false }).waitFor();
  await nav('打卡日历');
  await page.getByText('这一天还没有完成记录。').waitFor();
  await nav('书架');
  await page.getByRole('link', { name: /导入 PDF/ }).click();
  const upload = (name, buffer) => page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer });
  await upload('broken.pdf', Buffer.from('not a pdf'));
  await page.getByText('PDF 文件损坏或格式不正确', { exact: false }).waitFor();
  if (encryptedPdf) {
    await page.locator('input[type=file]').setInputFiles(resolve(encryptedPdf));
    await page.getByText('这个 PDF 已加密', { exact: false }).waitFor();
  }
  await upload('too-long.pdf', textPdf(51));
  await page.getByText('这个 PDF 超过 50 页', { exact: false }).waitFor();
  await upload('too-large.pdf', Buffer.alloc(25 * 1024 * 1024 + 1));
  await page.getByText('文件超过 25 MiB', { exact: false }).waitFor();
  await upload('trees.pdf', textPdf());
  await page.locator('.original-preview canvas').waitFor();
  await button('提取正文').click();
  await page.getByText('提取完成，可以逐页校对。').waitFor();
  const first = page.getByRole('textbox', { name: '第 1 页正文' });
  assert.match(await first.inputValue(), /The cities planted trees/);
  assert.doesNotMatch(await first.inputValue(), /A READING JOURNAL/);
  const readingNotes = Array.from({ length: 6 }, (_, index) =>
    'Field note ' + (index + 1) + '. Each school kept a record of the trees near the street throughout the summer. The pupils also wrote down how much cooler it felt in the shade and discussed why walking routes matter.');
  await first.fill([await first.inputValue(), 'The final edit was saved before reading.', ...readingNotes].join('\n\n'));
  await button('下一页').click();
  const second = await page.getByRole('textbox', { name: '第 2 页正文' }).inputValue();
  assert.ok(second.indexOf('without using a car') < second.indexOf('The right column describes'));
  await page.getByLabel('文章标题').fill('Trees in the City');
  await page.getByLabel('来源（选填）').fill('Reading Journal');
  await page.screenshot({ path: resolve(output, 'desktop-import.png') });
  const importEndpoint = '**/api/articles';
  const failSave = (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 500, json: { message: '测试保存失败，可重试。' } })
    : route.fallback();
  await page.route(importEndpoint, failSave);
  await button('保存并阅读').click();
  await page.getByText('测试保存失败，可重试。').waitFor();
  await button('上一页').click();
  assert.match(await first.inputValue(), /The final edit/);
  assert.equal((await (await fetch(base + '/api/articles')).json()).length, 1);
  await page.unroute(importEndpoint, failSave);
  const incompatibleSave = (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 200, json: { id: 'missing-reused-field' } }) : route.fallback();
  await page.route(importEndpoint, incompatibleSave);
  await button('保存并阅读').click();
  await page.getByText('本地服务返回了不兼容的数据，请刷新页面后重试。').waitFor();
  assert.match(await first.inputValue(), /The final edit/);
  await page.unroute(importEndpoint, incompatibleSave);
  await button('保存并阅读').click();
  await page.getByRole('heading', { name: 'Trees in the City' }).waitFor();
  const id = new URL(page.url()).hash.split('/')[1];
  await page.getByText('The final edit was saved before reading.', { exact: true }).waitFor();
  const positionEndpoint = '**/api/articles/' + id + '/position';
  let positionAttempts = 0;
  const failPosition = (route) => ++positionAttempts === 1
    ? route.fulfill({ status: 500, json: { message: '位置保存失败' } }) : route.continue();
  await page.route(positionEndpoint, failPosition);
  await page.evaluate(() => {
    const paragraphs = document.querySelectorAll('#article-body p');
    for (const position of [6, 3]) {
      window.scrollBy(0, paragraphs[position].getBoundingClientRect().top - 145);
      window.dispatchEvent(new Event('scroll'));
    }
  });
  await waitForLocal(base + '/api/articles/' + id, ({ lastPosition, farthestPosition }) =>
    lastPosition === 3 && farthestPosition === 6, '防抖后分别保存最近和最远位置，并在失败后重试');
  assert.ok(positionAttempts >= 2);
  await page.unroute(positionEndpoint, failPosition);

  let pdfRequests = 0;
  const trackPdf = (request) => { if (request.url() === base + '/api/articles/' + id + '/pdf') pdfRequests++; };
  page.on('request', trackPdf);
  await button('原版第 2 页').click();
  await page.locator('.reader-side canvas').waitFor();
  await page.getByText('原件第 2 页', { exact: true }).waitFor();
  assert.equal(pdfRequests, 1);
  await button('上一页').click();
  await button('下一页').click();
  await button('上一页').click();
  await page.locator('.reader-side canvas[aria-label="PDF 原页，第 1 页"]').waitFor();
  assert.equal(pdfRequests, 1);
  await button('关闭 PDF 原版').click();
  page.off('request', trackPdf);
  const paragraph = page.locator('#article-body p').filter({ hasText: 'The cities planted trees' });
  await select(paragraph, 'cities');
  await page.locator('.lookup strong').getByText('city', { exact: true }).waitFor();
  await button('收藏到生词本').click();
  await button('已收藏').waitFor();
  await button('关闭释义').click();
  await select(paragraph, 'cut', 'keyboard');
  await page.locator('.lookup').getByText(/减少/).first().waitFor();
  await button('解释这句里的意思').click();
  await page.getByText('尚未配置 DeepSeek 密钥', { exact: false }).waitFor();
  await button('重试').click();
  await page.getByText('尚未配置 DeepSeek 密钥', { exact: false }).waitFor();
  await button('关闭 AI 解释').click();
  const mockAi = '**/api/ai';
  const aiFailures = [
    [502, '无法连接 DeepSeek，请检查网络后重试。'],
    [504, 'AI 响应超时，请重试。'],
    [502, 'AI 返回了空内容，请重试。'],
    [502, '模型返回的结构不完整，请重试。'],
  ];
  const pendingAiFailures = [...aiFailures];
  await page.route(mockAi, async (route) => {
    const consent = await (await fetch(base + '/api/ai/consent')).json();
    if (!consent.granted) {
      await route.fulfill({ status: 403, json: { message: '生成前请确认向 DeepSeek 发送的内容。', code: 'AI_CONSENT_REQUIRED' } });
      return;
    }
    const failure = pendingAiFailures.shift();
    if (failure) {
      const [status, message] = failure;
      await route.fulfill({ status, json: { message } });
      return;
    }
    const { mode, position } = route.request().postDataJSON();
    const { paragraphs } = await (await fetch(base + '/api/articles/' + id)).json();
    const sentence = 'Trees can also cut energy use on hot summer days.';
    const offset = paragraphs[position].text.indexOf(sentence);
    assert.ok(offset >= 0);
    const quote = mode === 'syntax' ? 'Trees can also cut energy use' : 'cut energy use';
    const start = offset + sentence.indexOf(quote);
    const testResult = mode === 'syntax' ? { core: 'Trees 作主语，can cut 作谓语。', translation: '树木也能在炎热的夏日减少能耗。' }
      : { meaning: '减少', usage: '此处指减少能源消耗。' };
    await route.fulfill({ json: {
      mode, ...testResult, sentence, sentenceOffset: offset, cached: mode === 'syntax',
      parts: [{ quote, label: '可定位的解释', explanation: '点击后应高亮对应英文。', start, end: start + quote.length }],
    } });
  });
  await select(paragraph, 'cut');
  await button('解释这句里的意思').click();
  await page.getByRole('dialog').getByText(/会发送所选词/).waitFor();
  await button('同意并生成').click();
  for (const [, message] of aiFailures) {
    await page.getByText(message, { exact: true }).waitFor();
    await button('重试').click();
  }
  await page.getByRole('heading', { name: '减少' }).waitFor();
  await page.getByRole('button', { name: /可定位的解释/ }).click();
  assert.equal(await page.locator('#article-body mark').innerText(), 'cut energy use');
  await button('关闭 AI 解释').click();
  await select(paragraph, 'cut');
  await button('解析这个句子').click();
  await page.getByText('树木也能在炎热的夏日减少能耗。', { exact: false }).waitFor();
  await page.getByText('来自本机缓存', { exact: true }).waitFor();
  await page.getByRole('button', { name: /可定位的解释/ }).click();
  assert.equal(await page.locator('#article-body mark').innerText(), 'Trees can also cut energy use');
  await page.screenshot({ path: resolve(output, 'desktop-syntax-mock.png') });
  await button('关闭 AI 解释').click();
  await page.unroute(mockAi);
  await button('Aa 排版').click();
  await button('管理 AI 同意').click();
  await button('撤回同意').click();
  await page.getByText('已撤回 AI 外发同意。').waitFor();
  assert.equal((await (await fetch(base + '/api/ai/consent')).json()).granted, false);
  await page.getByRole('slider', { name: '字号' }).fill('24');
  await page.getByRole('slider', { name: '行距' }).fill('1.95');
  await page.getByLabel('主题').selectOption('dark');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await page.locator('#article-body p').last().scrollIntoViewIfNeeded();
  await waitForLocal(base + '/api/articles/' + id, (article) => article.lastPosition > 0, '保存滚动后的段落');
  await button('读完并打卡').click();
  await button('已读完并打卡').waitFor();
  const completed = await (await fetch(base + '/api/articles/' + id)).json();
  await nav('打卡日历');
  await page.locator('.day-records').getByRole('link', { name: 'Trees in the City' }).waitFor();
  await nav('生词本');
  await page.getByRole('heading', { name: 'city' }).waitFor();
  await page.getByRole('searchbox').fill('cities');
  await page.getByLabel('city的掌握度').selectOption('熟悉');
  await waitForLocal(base + '/api/words', (words) => words[0]?.mastery === '熟悉', '保存掌握度');
  await page.getByText('1 处原文').click();
  await page.getByRole('link', { name: 'PDF 第 1 页' }).click();
  await page.locator('.reader-side canvas').waitFor();
  await button('关闭 PDF 原版').click();
  await page.getByRole('link', { name: '返回书架' }).click();
  await page.getByRole('link', { name: '继续阅读' }).waitFor();

  await stop();
  base = await start();
  await page.goto(base + '/#reader/' + id);
  await page.getByRole('heading', { name: 'Trees in the City' }).waitFor();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  const restored = await (await fetch(base + '/api/articles/' + id)).json();
  assert.equal(restored.completedOn, completed.completedOn);
  assert.ok(restored.farthestPosition >= completed.farthestPosition);
  assert.equal((await (await fetch(base + '/api/preferences')).json()).size, 24);
  await nav('导入');
  const image = await page.evaluate(async () => {
    await document.fonts.ready;
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 320;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.font = '36px Arial';
    context.fillStyle = '#000';
    context.fillText('Offline reading works for students.', 30, 80);
    context.fillText('Read the page and check each word.', 30, 150);
    context.fillText('Then save the article to your library.', 30, 220);
    const bytes = context.getImageData(0, 0, canvas.width, canvas.height).data;
    return { width: canvas.width, height: canvas.height, pixels: Array.from(bytes.filter((_, index) => index % 4 === 0)) };
  });
  await upload('scanned-page.pdf', scanPdf(image));
  await button('提取正文').click();
  await page.getByText('文字层缺失或很少', { exact: false }).waitFor();
  const scannedDraft = page.getByRole('textbox', { name: '第 1 页正文' });
  const corrected = 'This is the original manual correction.';
  await scannedDraft.fill(corrected);
  await button('识别已勾选页（1）').click();
  await button('取消识别').click();
  await page.getByText('OCR 已取消', { exact: false }).waitFor();
  assert.equal(await scannedDraft.inputValue(), corrected);
  await button('识别已勾选页（1）').click();
  await page.getByText('OCR 已完成，请校对识别结果。').waitFor({ timeout: 45000 });
  assert.equal(await scannedDraft.inputValue(), corrected);
  await page.getByText('查看 OCR 候选', { exact: true }).click();
  assert.match(await page.getByRole('textbox', { name: 'OCR 候选正文' }).inputValue(), /Offline reading works for students/i);
  await button('保留校对稿').click();
  assert.equal(await scannedDraft.inputValue(), corrected);
  await page.getByLabel('对此页运行英文 OCR').check();
  await button('识别已勾选页（1）').click();
  await page.getByText('查看 OCR 候选', { exact: true }).click({ timeout: 45000 });
  await button('采用 OCR 候选').click();
  assert.match(await scannedDraft.inputValue(), /Offline reading works for students/i);
  await button('保存并阅读').click();
  await page.getByRole('heading', { name: 'scanned-page' }).waitFor();
  await button('读完并打卡').click();
  await button('已读完并打卡').waitFor();

  if (realPdf) {
    await nav('导入');
    await page.locator('input[type=file]').setInputFiles(resolve(realPdf));
    await page.getByLabel('结束页').fill('2');
    await button('提取正文').click();
    await page.getByText('提取完成，可以逐页校对。').waitFor();
    await button('下一页').click();
    const actual = await page.getByRole('textbox', { name: '第 2 页正文' }).inputValue();
    assert.match(actual, /could cut city GHGs/i);
    assert.match(actual, /IPCC\) recommends that we should try to limit global warming/i);
    await writeFile(resolve(output, 'frontiers-page-2.txt'), actual);
    await button('保存并阅读').click();
    await page.locator('#article-body').getByText(/could cut city GHGs/i).first().waitFor();
    const reportId = new URL(page.url()).hash.split('/')[1];
    const reportParagraphs = page.locator('#article-body p');
    const location = Math.floor(await reportParagraphs.count() / 2);
    const moveTo = (position) => reportParagraphs.nth(position).evaluate((element) =>
      window.scrollBy(0, element.getBoundingClientRect().top - 145));
    await moveTo(location + 1);
    await waitForLocal(base + '/api/articles/' + reportId, (article) => article.farthestPosition >= location + 1, '保存最远位置');
    await moveTo(location);
    await waitForLocal(base + '/api/articles/' + reportId, (article) => article.lastPosition === location, '保存回退后的最近段落');
    await page.getByRole('link', { name: '返回书架' }).click();
    await stop();
    base = await start();
    await page.goto(base);
    const persisted = await (await fetch(base + '/api/articles/' + reportId)).json();
    assert.equal(persisted.lastPosition, location);
    const continueReading = page.locator('.shelf-item-actions a[href="#reader/' + reportId + '"]');
    await continueReading.waitFor();
    assert.equal(await continueReading.innerText(), '继续阅读');
    await continueReading.click();
    await reportParagraphs.nth(location).waitFor();
    await page.waitForFunction((position) => {
      const paragraphs = Array.from(document.querySelectorAll('#article-body p'));
      const candidate = paragraphs.find((paragraph) => paragraph.getBoundingClientRect().bottom >= 180);
      return Number(candidate?.dataset.position) === position && scrollY > 0;
    }, location);
    const after = await (await fetch(base + '/api/articles/' + reportId)).json();
    assert.equal(after.lastPosition, location);
    assert.ok(after.farthestPosition >= location + 1);
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(base);
  await page.locator('.shelf-item').first().waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  await page.screenshot({ path: resolve(output, 'mobile-shelf.png') });
  await page.goto(base + '/#reader/' + id);
  await page.getByRole('heading', { name: 'Trees in the City' }).waitFor();
  await select(paragraph, 'cities');
  await page.locator('.lookup').getByText('词典词头').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  const panel = await page.locator('.lookup').boundingBox();
  assert.ok(panel.y >= 0 && panel.y + panel.height <= 801);
  await page.screenshot({ path: resolve(output, 'mobile-lookup.png') });
  await button('关闭释义').click();
  await button('原版第 2 页').click();
  await page.locator('.reader-side canvas').waitFor();
  const original = await page.locator('.reader-side').boundingBox();
  assert.equal(original.width, 360);
  assert.equal(original.height, 800);
  await button('关闭 PDF 原版').click();
  await nav('导入');
  await upload('mobile-preview.pdf', textPdf());
  await page.locator('.original-preview canvas').waitFor();
  await button('提取正文').click();
  await page.getByRole('textbox', { name: '第 1 页正文' }).waitFor();
  await button('原页').click();
  await page.locator('.original-preview canvas').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  await page.screenshot({ path: resolve(output, 'mobile-import.png') });
  await button('正文').click();
  await page.getByLabel('文章标题').fill('Should reuse the original');
  await button('保存并阅读').click();
  await page.getByRole('heading', { name: 'Trees in the City' }).waitFor();
  assert.equal(new URL(page.url()).hash.split('/')[1], id);
  await nav('打卡日历');
  await page.locator('.day-records').getByRole('link', { name: 'Trees in the City' }).waitFor();
  assert.equal(await page.locator('.day-records li').count(), 2);
  assert.deepEqual(await page.evaluate(() => {
    const root = document.documentElement;
    const failures = [];
    const luminance = (hex) => hex.match(/[\da-f]{2}/gi).map((digit) => parseInt(digit, 16) / 255)
      .reduce((sum, channel, index) => sum + [0.2126, 0.7152, 0.0722][index] *
        (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4), 0);
    const original = root.dataset.theme;
    for (const theme of ['light', 'dark']) {
      root.dataset.theme = theme;
      const css = getComputedStyle(root);
      for (const [foreground, background] of [
        ['ink', 'paper'], ['muted', 'paper'], ['accent', 'paper'], ['warning', 'paper'],
        ['ink', 'wash'], ['accent', 'wash'], ['button-ink', 'button-bg'], ['highlight-ink', 'highlight'],
      ]) {
        const [dark, light] = [foreground, background].map((name) => luminance(css.getPropertyValue('--' + name))).sort((a, b) => a - b);
        if ((light + 0.05) / (dark + 0.05) < 4.5) failures.push([theme, foreground, background]);
      }
    }
    root.dataset.theme = original;
    return failures;
  }), []);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(external, []);
  await nav('生词本');
  await page.getByRole('heading', { name: 'city' }).waitFor();
  await page.getByText('1 处原文').click();
  await page.getByRole('link', { name: '回到段落' }).click();
  await page.getByRole('heading', { name: 'Trees in the City' }).waitFor();
  await nav('书架');
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('.shelf-item').filter({ hasText: 'Trees in the City' }).getByRole('button', { name: '删除' }).click();
  await page.locator('.shelf-item').filter({ hasText: 'Trees in the City' }).waitFor({ state: 'detached' });
  await nav('阅读器');
  await page.getByRole('heading', { name: '快速开始' }).waitFor();
  await nav('生词本');
  await page.getByText('1 处原文').click();
  await page.getByText('Trees in the City（文章已删除）').waitFor();
  await nav('书架');
  await page.getByRole('link', { name: '粘贴正文' }).click();
  await page.getByLabel('文章标题').fill('Field Notes');
  await page.getByRole('textbox', { name: '英文正文' }).fill('A robin crossed the road.\n\nIt landed in the park.');
  await button('保存并阅读').click();
  await page.getByRole('heading', { name: 'Field Notes' }).waitFor();
  await page.getByText(/样本较少/).waitFor();
  const pastedId = new URL(page.url()).hash.split('/')[1];
  const touch = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  try {
    const touchPage = await touch.newPage();
    await touchPage.goto(base + '/#reader/' + pastedId);
    const firstLine = touchPage.locator('#article-body p').first();
    await firstLine.evaluate((element) => {
      const range = document.createRange();
      range.setStart(element.firstChild, 2);
      range.setEnd(element.firstChild, 7);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await touchPage.getByRole('complementary', { name: '划词释义' }).getByText('robin', { exact: true }).waitFor();
    await touchPage.getByRole('button', { name: '关闭释义' }).tap();
    await touchPage.getByRole('complementary', { name: '划词释义' }).waitFor({ state: 'hidden' });
  } finally { await touch.close(); }
  await page.setViewportSize({ width: 1270, height: 850 });
  await nav('导入');
  await upload('continued.pdf', textPdf(3));
  await button('提取正文').click();
  await page.getByRole('textbox', { name: '第 1 页正文' }).waitFor();
  const previewPage = page.locator('.page-control select');
  await previewPage.selectOption('3');
  await page.getByRole('textbox', { name: '第 3 页正文' }).fill('A correction to keep outside the active range.');
  await page.getByLabel('对此页运行英文 OCR').check();
  await page.getByLabel('结束页').fill('2');
  await button('应用页范围').click();
  await button('识别已勾选页（0）').waitFor();
  await page.getByLabel('结束页').fill('3');
  await button('应用页范围').click();
  await button('识别已勾选页（1）').waitFor();
  await previewPage.selectOption('3');
  assert.equal(await page.getByRole('textbox', { name: '第 3 页正文' }).inputValue(), 'A correction to keep outside the active range.');
  await page.getByLabel('结束页').fill('2');
  await button('应用页范围').click();
  await page.getByRole('textbox', { name: '第 1 页正文' }).fill('Students opened the book.\n\nThey cut costs, then they');
  await button('下一页').click();
  await page.getByRole('textbox', { name: '第 2 页正文' }).fill('cut delivery time.\n\nThe librarian found a place to read.');
  await page.getByLabel('将本页首段接到上一页末段').check();
  await button('保存并阅读').click();
  const joined = page.locator('#article-body p').getByText('They cut costs, then they cut delivery time.', { exact: true });
  await joined.waitFor();
  for (const occurrence of [1, 2]) {
    await select(joined, 'cut', 'pointerup', occurrence);
    await button('收藏到生词本').click();
    await button('已收藏').waitFor();
    await button('关闭释义').click();
  }
  await nav('生词本');
  const cut = page.locator('.word-item').filter({ has: page.getByRole('heading', { name: 'cut', exact: true }) });
  await cut.getByText('2 处原文').click();
  await cut.getByRole('link', { name: 'PDF 第 1 页' }).waitFor();
  await cut.getByRole('link', { name: 'PDF 第 2 页' }).click();
  await page.locator('.reader-side canvas').waitFor();
  await page.getByText('原件第 2 页', { exact: true }).waitFor();

  await nav('导入');
  await upload('Photo essay.pdf', photosPdf());
  await button('提取正文').click();
  const firstPhoto = page.getByRole('group', { name: '插图 1', exact: true });
  const captionOf = (photo) => photo.getByRole('textbox', { name: '图注', exact: true });
  await captionOf(firstPhoto).waitFor();
  assert.equal(await captionOf(firstPhoto).inputValue(), 'Figure 1. The marsh at dawn.');
  assert.equal(await firstPhoto.getByRole('checkbox', { name: '保留插图 1' }).isChecked(), true);
  const editor = page.getByRole('textbox', { name: '第 1 页正文' });
  const originalText = await editor.inputValue();
  await editor.fill(originalText.replace(/^.+\n\n/, 'An unrelated opening paragraph.\n\n'));
  await button('保存并阅读').click();
  await page.getByText(/有插图的正文锚点已改变/).waitFor();
  await editor.fill(originalText);
  await firstPhoto.getByRole('combobox', { name: '插入位置' }).selectOption({ label: '本页正文前' });

  await button('框选插图').click();
  const drawing = page.locator('.figure-overlay.drawing');
  await drawing.scrollIntoViewIfNeeded();
  const overlay = await drawing.boundingBox();
  assert.ok(overlay);
  await page.mouse.move(overlay.x + overlay.width * 0.52, overlay.y + overlay.height * 0.56);
  await page.mouse.down();
  await page.mouse.move(overlay.x + overlay.width * 0.83, overlay.y + overlay.height * 0.69, { steps: 6 });
  await page.mouse.up();
  const manual = page.getByRole('group', { name: '插图 2', exact: true });
  await captionOf(manual).fill('A manually selected graphic.');
  await captionOf(firstPhoto).fill('Figure 1. A misty marsh at dawn.');

  await page.getByLabel('结束页').fill('1');
  await button('应用页范围').click();
  await page.getByText('提取完成，可以逐页校对。').waitFor();
  await page.getByLabel('结束页').fill('2');
  await button('应用页范围').click();
  await button('下一页').click();
  assert.equal(await captionOf(firstPhoto).inputValue(), 'Figure 2. A stream on the left.');
  assert.equal(await captionOf(manual).inputValue(), 'Figure 3. The shore on the right.');
  await button('上一页').click();
  assert.equal(await captionOf(firstPhoto).inputValue(), 'Figure 1. A misty marsh at dawn.');
  assert.equal(await captionOf(manual).inputValue(), 'A manually selected graphic.');

  page.once('dialog', (dialog) => dialog.accept());
  await button('保存并阅读').click();
  await page.getByRole('heading', { name: 'Photo essay', exact: true }).waitFor();
  const photoRoute = new URL(page.url()).hash;
  const photoId = photoRoute.split('/')[1];
  const article = await (await fetch(base + '/api/articles/' + photoId)).json();
  assert.equal(article.figures.length, 4);
  assert.equal(article.figures[0].slot, 0);
  assert.equal(article.paragraphs.some(({ text }) => text.includes('Figure 1. The marsh at dawn.')), false);
  await stop();
  base = await start();
  let figurePdfRequests = 0;
  page.on('request', (request) => { if (request.url() === base + '/api/articles/' + photoId + '/pdf') figurePdfRequests++; });
  await page.goto(base + '/' + photoRoute);
  const firstCrop = page.getByRole('img', { name: 'Figure 1. A misty marsh at dawn.' });
  await firstCrop.waitFor();
  const [dark, light] = await firstCrop.evaluate((canvas) => {
    const ctx = canvas.getContext('2d');
    return [0.25, 0.75].map((ratio) => ctx.getImageData(Math.floor(canvas.width * ratio), Math.floor(canvas.height / 2), 1, 1).data[0]);
  });
  assert.ok(light > dark + 70, 'the crop shows both halves of the actual source photograph');
  await button('查看插图原页，第 1 页').first().click();
  await page.locator('.reader-side canvas').waitFor();
  assert.equal(figurePdfRequests, 1);
  await button('关闭 PDF 原版').click();
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(external, []);
  console.log('浏览器验收通过。截图与实际 PDF 提取样本保存于 ' + output);
} finally {
  await browser.close();
  await stop();
  for (const suffix of ['', '-shm', '-wal']) await rm(dbPath + suffix, { force: true });
}
