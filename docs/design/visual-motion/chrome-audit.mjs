import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const [playwright, chrome] = process.argv.slice(2);
const { chromium } = await import(playwright ? pathToFileURL(resolve(playwright)).href :
  new URL('../../../.tools/browser-check/node_modules/playwright-core/index.mjs', import.meta.url).href);
import { textPdf } from '../../../test/pdf-fixtures.mjs';

const service = spawn(process.execPath, ['server/index.mjs'], {
  cwd: fileURLToPath(new URL('../../../', import.meta.url)), env: { ...process.env, PORT: '0', APP_DB_PATH: ':memory:' }, stdio: ['ignore', 'pipe', 'inherit'],
});
const base = String((await once(service.stdout, 'data'))[0]).match(/http:\/\/127\.0\.0\.1:\d+/)[0];
const browser = await chromium.launch({ executablePath: chrome ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.setDefaultTimeout(7000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const button = (name) => page.getByRole('button', { name, exact: true });
const mainNav = page.getByRole('navigation', { name: '主导航' });
const nav = (name) => mainNav.getByRole('link', { name, exact: true }).click();
const idleMotion = () => page.waitForFunction(() => !document.documentElement.hasAttribute('data-route-motion') &&
  document.getAnimations().every((animation) => animation.playState !== 'running'));
const matrix = [];
const checks = [];
const proofTitle = 'Trees with a long editorial headline about street planting and summer shade';

async function fillPdf() {
  await page.locator('input[type=file]').setInputFiles({ name: 'reading-edition.pdf', mimeType: 'application/pdf', buffer: textPdf() });
  await button('提取正文').click();
  await page.getByText('提取完成，可以逐页校对。').waitFor();
}

async function keyboardSelection() {
  await page.locator('#article-body [data-text-offset]').filter({ hasText: /The cities planted trees/ }).first().evaluate((p) => {
    p.scrollIntoView({ block: 'center' });
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const index = walker.currentNode.textContent.indexOf('planted');
      if (index < 0) continue;
      const range = new Range();
      range.setStart(walker.currentNode, index);
      range.setEnd(walker.currentNode, index + 7);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      break;
    }
    p.closest('#article-body').focus({ preventScroll: true });
  });
  await page.keyboard.press('Alt+l');
  await page.locator('.reader-annotation:not([inert]) h2').waitFor();
}

try {
  await page.goto(base + '/#import');
  await fillPdf();
  await page.getByLabel('文章标题').fill(proofTitle);
  const editor = page.getByRole('textbox', { name: '第 1 页正文' });
  await editor.fill((await editor.inputValue()) + '\n\n' + Array.from({ length: 48 }, (_, index) =>
    `Field note ${index + 1}. The study followed daily temperatures and visits to public gardens. Across a summer, children measured the shade from several kinds of trees.`).join('\n\n'));
  await button('保存并阅读').click();
  await page.getByRole('heading', { name: proofTitle }).waitFor();
  const reader = new URL(page.url()).hash;
  await keyboardSelection();
  await button('收藏到生词本').click();
  await button('已收藏').waitFor();
  await button('继续阅读').click();
  await button('读完并打卡').click();
  await button('已读完并打卡').waitFor();
  await page.goto(base + '/#shelf');
  await page.getByRole('link', { name: proofTitle, exact: true }).waitFor();
  await idleMotion();

  const cdp = await context.newCDPSession(page);
  const trace = [];
  cdp.on('Tracing.dataCollected', ({ value }) => trace.push(...value));
  await cdp.send('Performance.enable');
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,blink.user_timing,toplevel', transferMode: 'ReportEvents' });
  await page.evaluate(() => {
    const audit = { tasks: [], shifts: [], gaps: [], routeMounts: [] };
    const observer = new PerformanceObserver((entries) => audit.tasks.push(...entries.getEntries().map(({ duration }) => duration)));
    const stability = new PerformanceObserver((entries) => audit.shifts.push(...entries.getEntries().map(({ value, hadRecentInput }) => [value, hadRecentInput])));
    observer.observe({ type: 'longtask' });
    stability.observe({ type: 'layout-shift' });
    const mounts = new MutationObserver((changes) => {
      for (const change of changes) {
        for (const node of change.addedNodes) if (node instanceof Element && node.matches('section')) audit.routeMounts.push(node.className);
      }
    });
    mounts.observe(document.querySelector('.page-content'), { childList: true });
    let previous;
    let frame;
    const tick = (now) => {
      if (previous !== undefined) audit.gaps.push(now - previous);
      previous = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    window.endMotionAudit = () => {
      cancelAnimationFrame(frame); observer.disconnect(); stability.disconnect(); mounts.disconnect();
      performance.mark('motion-audit-end');
      return audit;
    };
    performance.mark('motion-audit-start');
  });

  const masthead = await page.locator('.masthead').boundingBox();
  await nav('生词本');
  await page.getByRole('heading', { name: '生词本' }).waitFor();
  assert.ok(await page.locator('html').evaluate((root) => root.hasAttribute('data-route-motion')));
  assert.equal(await page.locator('#main-content').evaluate((main) => document.activeElement === main), true);
  assert.deepEqual(await page.locator('.masthead').boundingBox(), masthead);
  await button('1 处原文').click();
  const sourceButton = button('1 处原文');
  await sourceButton.evaluate((node) => node.click());
  await sourceButton.evaluate((node) => node.click());
  await page.getByRole('link', { name: '回到段落', exact: true }).waitFor();
  await page.locator('#word-search').fill('missing');
  await page.locator('#word-search').fill('plant');
  await page.getByRole('heading', { name: 'plant', exact: true }).waitFor();
  await nav('打卡日历');
  await page.locator('.dates').waitFor();
  await button('上个月').evaluate((node) => node.click());
  await button('下个月').evaluate((node) => node.click());
  const date = page.locator('.dates [aria-pressed=true]');
  const firstDate = await date.getAttribute('id');
  await date.focus();
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await date.getAttribute('id'), firstDate);
  await mainNav.evaluate((nav) => {
    for (const hash of ['#settings', '#shelf', '#words', '#shelf']) nav.querySelector(`[href="${hash}"]`).click();
  });
  await page.getByRole('heading', { name: '我的书架' }).waitFor();
  assert.equal(new URL(page.url()).hash, '#shelf');
  await idleMotion();
  await page.evaluate(() => performance.mark('motion-audit-reader-start'));
  await page.getByRole('link', { name: proofTitle, exact: true }).click();
  await keyboardSelection();
  await button('核对 PDF 第 1 页').click();
  await page.locator('.pdf-dock-preview canvas').waitFor();
  await button('查看原页大图').click();
  await page.locator('dialog[open] canvas').waitFor();
  await page.keyboard.press('Escape');
  await button('查看原页大图').waitFor();
  await button('关闭 PDF 原版').click();
  await idleMotion();
  await page.evaluate(() => performance.mark('motion-audit-reader-end'));
  const runtime = await page.evaluate(() => window.endMotionAudit());
  assert.equal(runtime.routeMounts.filter((name) => name === 'words-page').length, 1);
  assert.equal(runtime.routeMounts.filter((name) => name === 'calendar-page').length, 1);
  const measure = await cdp.send('Performance.getMetrics');
  const finishTrace = new Promise((ready) => cdp.once('Tracing.tracingComplete', ready));
  await cdp.send('Tracing.end');
  await finishTrace;
  checks.push('报头位置、路由启动与主区焦点，连续导航以最后一个地址为准，展开反向，生词搜索，键盘日期');

  await page.setViewportSize({ width: 390, height: 520 });
  await page.goto(base + '/#settings');
  await button('新增配置').waitFor();
  const restore = await page.evaluate(() => { scrollTo(0, 180); return scrollY; });
  assert.ok(restore > 0);
  await page.evaluate(() => { location.hash = '#calendar'; });
  await page.locator('.dates').waitFor();
  await page.goBack();
  await button('新增配置').waitFor();
  assert.equal(await page.evaluate(() => scrollY), restore);
  await page.goto(base + '/' + reader);
  await keyboardSelection();
  await idleMotion();
  assert.equal(await page.locator('.note-sentence mark').textContent(), 'planted');
  const selectionTop = () => page.locator('#article-body [data-text-offset]').filter({ hasText: /The cities planted trees/ }).first()
    .evaluate((node) => node.getBoundingClientRect().top);
  const pdfTrigger = button('核对 PDF 第 1 页');
  await pdfTrigger.focus();
  const topBeforePdf = await selectionTop();
  const scrollBeforePdf = await page.evaluate(() => scrollY);
  await page.keyboard.press('Enter');
  const dialog = page.locator('dialog.reader-pdf-dialog');
  await page.locator('dialog[open] canvas').waitFor();
  const scrollDuringPdf = await page.evaluate(() => scrollY);
  await page.keyboard.press('Shift+Tab');
  assert.equal(await dialog.evaluate((node) => node.contains(document.activeElement)), true);
  await page.keyboard.press('Escape');
  assert.equal(await dialog.evaluate((node) => node.open), false);
  assert.equal(await pdfTrigger.evaluate((node) => node === document.activeElement), true);
  const topAfterPdf = await selectionTop();
  const scrollAfterPdf = await page.evaluate(() => scrollY);
  assert.ok(Math.abs(topAfterPdf - topBeforePdf) < 2, JSON.stringify({ topBeforePdf, topAfterPdf, scrollBeforePdf, scrollDuringPdf, scrollAfterPdf }));
  await page.keyboard.press('Enter');
  await page.locator('dialog[open] canvas').waitFor();
  await page.keyboard.press('Escape');
  await button('关闭释义').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Alt+l');
  await page.locator('.reader-annotation:not([inert])').waitFor();
  assert.equal(await page.locator('.reader-annotation:not([inert])').count(), 1);
  checks.push('浏览器后退恢复滚动、移动阅读键盘划词、原句高亮、PDF 焦点循环及 Esc 还焦、批注与原页快速反向、阅读区位置');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion-normal'))), 0);
  await nav('设置');
  await button('新增配置').click();
  assert.equal(await page.locator('dialog[open]').evaluate((node) => node.getAnimations().some((animation) => animation.playState === 'running')), false);
  await page.keyboard.press('Escape');
  assert.equal(await button('新增配置').evaluate((node) => node === document.activeElement), true);
  await idleMotion();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  checks.push('减少动态效果下即时导航、即时模态关闭、焦点回到入口');

  const failCalendar = (route) => route.fulfill({ status: 500, json: { message: '本次打卡请求测试失败。' } });
  await page.route('**/api/calendar?month=*', failCalendar);
  await nav('打卡日历');
  await page.getByRole('alert').filter({ hasText: '本次打卡请求测试失败。' }).waitFor();
  await page.unroute('**/api/calendar?month=*', failCalendar);
  await button('重试').click();
  await page.getByRole('link', { name: proofTitle }).waitFor();
  checks.push('月表接口失败、提示、重试恢复既有记录');

  async function noOverflow(name, width, theme) {
    const dimensions = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(dimensions[0] <= dimensions[1] + 1, `${name} ${theme} ${width}: horizontal overflow ${dimensions}`);
    matrix.push({ name, width, theme });
  }

  for (const theme of ['light', 'dark']) {
    await page.goto(base + '/#settings');
    await page.getByLabel('主题').selectOption(theme);
    await page.getByText('已保存', { exact: true }).waitFor();
    for (const width of [1440, 1024, 768, 390, 360, 320]) {
      await page.setViewportSize({ width, height: width > 800 ? 900 : 800 });
      for (const [name, hash, ready] of [
        ['书架', '#shelf', '.shelf-item'], ['使用指南', '#reader/quick-start', '.guide-overview summary'],
        ['生词本', '#words', '.word-item'], ['打卡日历', '#calendar', '.dates button[aria-current]'],
        ['设置', '#settings', '#reading-settings-heading'], ['阅读器', reader, '#article-body p'],
      ]) {
        await page.goto(base + '/' + hash);
        await page.locator(ready).first().waitFor();
        assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
        await noOverflow(name, width, theme);
      }
      await keyboardSelection();
      await noOverflow('批注', width, theme);
      await button('核对 PDF 第 1 页').click();
      await page.locator('.reader-side canvas').first().waitFor();
      await noOverflow('PDF 原页', width, theme);
      await page.goto(base + '/#import');
      await fillPdf();
      await noOverflow('PDF 校对', width, theme);
      console.log('视口通过', theme, width);
    }
  }
  const mark = (name) => trace.find((event) => event.name === 'motion-audit-' + name);
  const initial = mark('start');
  const start = initial?.ts;
  const end = mark('end')?.ts;
  assert.ok(start < end);
  const readerStart = mark('reader-start')?.ts;
  const readerEnd = mark('reader-end')?.ts;
  const timeline = trace.filter((event) => event.pid === initial.pid && event.tid === initial.tid &&
    event.ts >= start && event.ts <= end && event.ph === 'X');
  const renderEvents = Object.fromEntries(['Layout', 'UpdateLayoutTree', 'Paint', 'RunTask'].map((name) => {
    const durations = timeline.filter((event) => event.name === name).map((event) => event.dur / 1000);
    const readerDurations = timeline.filter((event) => event.name === name && event.ts >= readerStart && event.ts <= readerEnd)
      .map((event) => event.dur / 1000);
    return [name, { count: durations.length, maxMs: Math.max(0, ...durations), readerCount: readerDurations.length,
      readerMaxMs: Math.max(0, ...readerDurations) }];
  }));
  const gaps = runtime.gaps.toSorted((a, b) => a - b);
  const report = { chrome: browser.version(), matrix, checks, performance: {
    windowMs: (end - start) / 1000, readerWindowMs: (readerEnd - readerStart) / 1000,
    frames: gaps.length, medianGapMs: gaps[Math.floor(gaps.length / 2)],
    p95GapMs: gaps[Math.floor(gaps.length * .95)], maxGapMs: gaps.at(-1),
    longTasksMs: runtime.tasks, unexpectedShifts: runtime.shifts.filter(([, recent]) => !recent).map(([value]) => value),
    mainSectionMounts: runtime.routeMounts,
    devtoolsEvents: renderEvents, devtoolsMetricsSample: measure.metrics.filter(({ name }) => ['LayoutCount', 'RecalcStyleCount', 'JSHeapUsedSize'].includes(name)),
  } };
  assert.deepEqual(errors, []);
  await writeFile(new URL('./chrome-audit.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ ...report, matrix: matrix.length }, null, 2));
} finally {
  await browser.close();
  service.kill();
}
