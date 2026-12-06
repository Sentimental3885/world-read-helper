import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const [playwright, chrome, reportPath] = process.argv.slice(2);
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

async function fillPdf(buffer = textPdf(), name = 'reading-edition.pdf') {
  await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer });
  await button('提取正文').click();
  await page.getByText('提取完成，可以逐页校对。').waitFor();
}

async function keyboardSelection(term = 'planted') {
  await page.locator('#article-body [data-position]').filter({ hasText: /The cities planted trees/ }).first()
    .evaluate((paragraph, term) => {
      paragraph.scrollIntoView({ block: 'center' });
      for (const piece of paragraph.querySelectorAll(':scope > [data-text-offset]')) {
        const walker = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const index = walker.currentNode.textContent.indexOf(term);
          if (index < 0) continue;
          const range = new Range();
          range.setStart(walker.currentNode, index);
          range.setEnd(walker.currentNode, index + term.length);
          getSelection().removeAllRanges();
          getSelection().addRange(range);
          paragraph.closest('#article-body').focus({ preventScroll: true });
          return;
        }
      }
      throw new Error('缺少测试选区 ' + term);
    }, term);
  await page.keyboard.press('Alt+l');
  await page.locator('.reader-annotation:not([inert]) h2').waitFor();
}

try {
  await page.goto(base + '/#import');
  await page.evaluate(() => document.fonts.ready);
  const importRail = page.locator('.import-methods .nav-line');
  await idleMotion();
  await button('粘贴正文').click();
  assert.ok(await importRail.evaluate((line) => line.getAnimations().some((animation) =>
    animation.transitionProperty === 'transform')));
  await button('导入 PDF').click();
  await idleMotion();
  assert.equal(await importRail.count(), 1);
  checks.push('导入 PDF 与粘贴正文共用一条可中途转向的页签指示线');
  await fillPdf();
  await page.getByLabel('文章标题').fill(proofTitle);
  const editor = page.getByRole('textbox', { name: '第 1 页正文' });
  await editor.fill((await editor.inputValue()) + '\n\n' + Array.from({ length: 48 }, (_, index) =>
    `Field note ${index + 1}. The study followed daily temperatures and visits to public gardens. Across a summer, children measured the shade from several kinds of trees.`).join('\n\n'));
  await button('保存并阅读').click();
  await page.getByRole('heading', { name: proofTitle }).waitFor();
  const reader = new URL(page.url()).hash;
  await keyboardSelection();
  assert.equal(await page.evaluate(() => getSelection().toString()), 'planted');
  const failOnce = (route) => route.fulfill({ status: 500, json: { message: '专项回归：请重试。' } });
  await page.route('**/api/words', failOnce, { times: 1 });
  await button('收藏原句').click();
  const retryWord = button('重试收藏');
  await retryWord.waitFor();
  assert.equal(await retryWord.evaluate((node) => document.activeElement === node), true);
  await retryWord.click();
  await button('已收藏').waitFor();

  await button('继续阅读').click();
  await page.route('**/api/articles/*/finish', failOnce, { times: 1 });
  await button('读完并打卡').click();
  const retryFinish = button('重试打卡');
  await retryFinish.waitFor();
  assert.equal(await retryFinish.evaluate((node) => document.activeElement === node), true);
  await retryFinish.click();
  await button('已读完并打卡').waitFor();
  checks.push('原生选区保留，收藏与打卡失败就地重试，焦点留在操作按钮');
  await page.goto(base + '/#shelf');
  await page.getByRole('link', { name: proofTitle, exact: true }).waitFor();
  await idleMotion();
  await page.getByRole('link', { name: proofTitle, exact: true }).click();
  const readerPage = page.locator('.reader-page');
  await readerPage.waitFor();
  assert.equal(await page.locator('#main-content').getAttribute('data-page-entry'), 'forward');
  assert.equal(await readerPage.evaluate((node) =>
    node.getAnimations().find((entry) => entry.animationName === 'page-fade')?.effect.getKeyframes()[0].translate), '0px 8px');
  await idleMotion();
  await button('Aa 排版').click();
  assert.deepEqual(await page.locator('.typography-popover').evaluate((node) => {
    const scale = node.getAnimations().find((animation) => animation.transitionProperty === 'scale');
    return [scale?.effect.getKeyframes()[0].scale, scale?.effect.getKeyframes()[1].scale,
      getComputedStyle(node).transformOrigin.split(' ')[1]];
  }), ['0.97', '1', '0px']);
  await page.keyboard.press('Escape');
  await readerPage.getByRole('link', { name: '返回书架', exact: true }).click();
  assert.equal(await page.locator('#main-content').getAttribute('data-page-entry'), 'back');
  await idleMotion();
  checks.push('书架进入文章与返回使用相反纵向入场，排版浮层从按钮方向缩放');

  const cdp = await context.newCDPSession(page);
  const trace = [];
  cdp.on('Tracing.dataCollected', ({ value }) => trace.push(...value));
  await cdp.send('Performance.enable');
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,blink.user_timing,toplevel', transferMode: 'ReportEvents' });
  await page.evaluate(() => {
    const audit = { tasks: [], shifts: [], gaps: [], interactions: [], routeMounts: [] };
    const observer = new PerformanceObserver((entries) => audit.tasks.push(...entries.getEntries().map(({ duration }) => duration)));
    const stability = new PerformanceObserver((entries) => audit.shifts.push(...entries.getEntries().map(({ value, hadRecentInput }) => [value, hadRecentInput])));
    observer.observe({ type: 'longtask' });
    stability.observe({ type: 'layout-shift' });
    const timing = new PerformanceObserver((entries) => {
      for (const { interactionId, duration } of entries.getEntries()) {
        if (interactionId) audit.interactions.push({ interactionId, duration });
      }
    });
    timing.observe({ type: 'event', durationThreshold: 16 });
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
      cancelAnimationFrame(frame);
      observer.disconnect();
      stability.disconnect();
      timing.disconnect();
      mounts.disconnect();
      performance.mark('motion-audit-end');
      return audit;
    };
    performance.mark('motion-audit-start');
  });

  const masthead = await page.locator('.masthead').boundingBox();
  await nav('生词本');
  await page.getByRole('heading', { name: '生词本' }).waitFor();
  assert.ok(await page.locator('html').evaluate((root) => root.hasAttribute('data-route-motion')));
  await page.waitForFunction(() => document.getAnimations().some((animation) => animation.animationName === 'page-crossfade'));
  const snapshot = await page.locator('#main-content').evaluate((main) => {
    const group = getComputedStyle(document.documentElement, '::view-transition-group(page-content)');
    const first = main.getBoundingClientRect();
    const width = parseFloat(group.width) || first.width;
    const height = parseFloat(group.height) || first.height;
    return { width, height, cssArea: width * height, groupSizeAvailable: group.width.endsWith('px') };
  });
  assert.equal(await page.locator('#main-content').evaluate((main) => document.activeElement === main), true);
  assert.deepEqual(await page.locator('.masthead').boundingBox(), masthead);
  await button('1 处原文').click();
  const sourceButton = button('1 处原文');
  await sourceButton.evaluate((node) => node.click());
  await sourceButton.evaluate((node) => node.click());
  await page.getByRole('link', { name: '回到原句', exact: true }).waitFor();
  await page.locator('#word-search').fill('missing');
  await page.locator('#word-search').fill('plant');
  await page.getByRole('heading', { name: 'plant', exact: true }).waitFor();
  assert.equal(await page.locator('.word-index').evaluate((node) => node.getAnimations().length), 0);
  await nav('打卡日历');
  await page.locator('.dates').waitFor();
  const monthHeading = page.locator('#calendar-month-heading');
  const originalMonth = await monthHeading.textContent();
  const previousMonth = button('上个月');
  await previousMonth.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.calendar-month').dataset.monthDirection === '-1');
  assert.equal(await previousMonth.evaluate((node) => document.activeElement === node), true);
  assert.notEqual(await monthHeading.textContent(), originalMonth);
  assert.equal(await monthHeading.evaluate((node) => node.getAnimations()[0]?.effect.getTiming().duration), 150);
  await button('下个月').evaluate((node) => node.click());
  assert.equal(await monthHeading.textContent(), originalMonth);
  assert.equal(await page.locator('.dates tbody').evaluate((node) => node.getAnimations().length), 1);
  const date = page.locator('.dates [aria-pressed=true]');
  const firstDate = await date.getAttribute('id');
  await date.focus();
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await date.getAttribute('id'), firstDate);
  assert.equal(await date.evaluate((node) => document.activeElement === node), true);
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
  const previewButton = button('查看原页大图');
  assert.equal(await previewButton.evaluate((node) => document.activeElement === node), true);
  await button('关闭 PDF 原版').click();
  await idleMotion();
  assert.equal(await button('核对 PDF 第 1 页').evaluate((node) => document.activeElement === node), true);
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
  const initialNote = await page.locator('.reader-annotation:not([inert])').elementHandle();
  await keyboardSelection('energy');
  assert.equal(await page.locator('.reader-annotation:not([inert])').getAttribute('data-quick'), 'true');
  assert.equal(await initialNote.evaluate((note) => note.isConnected), false);
  await keyboardSelection();
  await idleMotion();
  checks.push('手机同段跨句换词采用短展，旧批注节点立即让位');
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

  await page.goto(base + '/#calendar?day=2024-01-31');
  const leapDate = page.locator('#calendar-day-2024-01-31');
  await leapDate.focus();
  await page.keyboard.press('PageDown');
  assert.equal(await page.locator('#calendar-day-2024-02-29').evaluate((node) => document.activeElement === node), true);
  assert.equal(await page.locator('.dates tbody').evaluate((node) => node.getAnimations().length), 0);
  await button('下个月').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion-normal'))), 0);
  assert.equal(await page.locator('.dates tbody').evaluate((node) => node.getAnimations().length), 0);
  checks.push('月标题与日期网格同向过渡，快速反向保留最后月份，闰日键盘定位即时，运行中减少动效立即结束');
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

  await page.goto(base + '/#reader/quick-start');
  const overview = page.locator('.guide-overview');
  const guideToggle = overview.locator('summary');
  await guideToggle.focus();
  const wasOpen = await overview.evaluate((node) => node.open);
  await page.keyboard.press('Enter');
  assert.equal(await overview.evaluate((node) => node.open), !wasOpen);
  await page.keyboard.press('Space');
  assert.equal(await overview.evaluate((node) => node.open), wasOpen);
  assert.equal(await guideToggle.evaluate((node) => document.activeElement === node), true);
  checks.push('指南披露键盘快速反向，焦点留在 summary');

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
  const zoomContext = await chromium.launchPersistentContext('', {
    executablePath: chrome ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  let zoom;
  try {
    const zoomPage = zoomContext.pages()[0];
    await zoomPage.goto('chrome://settings/appearance');
    await zoomPage.locator('#zoomLevel').selectOption('2');
    await zoomPage.goto(base + '/' + reader);
    await zoomPage.locator('#article-body p').first().waitFor();
    zoom = await zoomPage.evaluate(() => ({
      devicePixelRatio, width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    }));
    assert.equal(zoom.width, 720);
    assert.equal(zoom.devicePixelRatio, 2);
    assert.ok(zoom.scrollWidth <= zoom.width + 1, JSON.stringify(zoom));
    await zoomPage.getByRole('button', { name: 'Aa 排版' }).click();
    const slider = zoomPage.getByRole('slider', { name: '字号' });
    assert.equal(await slider.evaluate((node) => document.activeElement === node), true);
    await zoomPage.keyboard.press('Escape');
    assert.equal(await zoomPage.getByRole('button', { name: 'Aa 排版' })
      .evaluate((node) => document.activeElement === node), true);
    checks.push('Chrome 原生 200% 页面缩放，阅读器无横溢，排版控件可用且 Esc 还焦');
  } finally {
    await zoomContext.close();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + '/#import');
  const fiftyPagePdf = textPdf(50);
  await fillPdf(fiftyPagePdf, 'Fifty pages.pdf');
  const longEditor = page.getByRole('textbox', { name: '第 1 页正文' });
  await longEditor.fill((await longEditor.inputValue()) + '\n\n' + Array.from({ length: 750 }, (_, index) =>
    'Field note ' + (index + 1) + '. Volunteer observers planned a walk through the local parks.').join('\n\n'));
  await button('保存并阅读').click();
  await page.getByRole('heading', { name: 'Fifty pages' }).waitFor();
  const paragraphCount = await page.locator('#article-body [data-position]').count();
  assert.ok(paragraphCount >= 750);

  await page.evaluate(() => {
    const delays = [];
    let handle;
    let previous;
    let maxCanvases = 0;
    const sample = (now) => {
      if (previous !== undefined) delays.push(now - previous);
      previous = now;
      maxCanvases = Math.max(maxCanvases, document.querySelectorAll('.reader-side canvas').length);
      handle = requestAnimationFrame(sample);
    };
    handle = requestAnimationFrame(sample);
    window.finishLargePdfSample = () => { cancelAnimationFrame(handle); return { delays, maxCanvases }; };
  });
  await page.locator('[data-source-page="50"]').click();
  await page.locator('.pdf-dock-preview canvas[aria-label="PDF 原页，第 50 页"]').waitFor();
  await button('查看原页大图').click();
  const largeView = page.locator('dialog[open]');
  await largeView.locator('canvas').waitFor();
  for (const direction of ['上一页', '上一页', '下一页', '下一页']) {
    await largeView.getByRole('button', { name: direction, exact: true }).click();
  }
  await largeView.locator('canvas[aria-label="PDF 原页，第 50 页"]').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await previewButton.evaluate((node) => document.activeElement === node), true);
  await button('关闭 PDF 原版').click();
  await idleMotion();
  assert.equal(await page.locator('[data-source-page="50"]').evaluate((node) => document.activeElement === node), true);
  assert.equal(await page.locator('.reader-side canvas').count(), 0);
  const pdfSample = await page.evaluate(() => window.finishLargePdfSample());
  const sortedDelays = pdfSample.delays.toSorted((a, b) => a - b);
  assert.equal(pdfSample.maxCanvases, 2);
  const stress = {
    fixturePages: 50, fixtureBytes: fiftyPagePdf.length, paragraphCount,
    maximumCanvases: pdfSample.maxCanvases, canvasesAfterClosing: 0,
    frames: sortedDelays.length, frameP95Ms: sortedDelays[Math.floor(sortedDelays.length * .95)],
    frameMaxMs: sortedDelays.at(-1),
  };
  checks.push('50 页 PDF 与长文连续换页，最后一页画布正确，两层还焦，关闭后画布释放');

  // Start a fresh document so the interaction count excludes the import and layout checks.
  async function startInteractionSample() {
    await page.reload();
    await page.getByRole('heading', { name: 'Fifty pages' }).waitFor();
    await idleMotion();
    await page.evaluate(() => {
      const entries = new Map();
      const costs = [];
      const collectEvents = (events) => {
        for (const { interactionId, duration } of events) {
          if (!interactionId) continue;
          entries.set(interactionId, Math.max(duration, entries.get(interactionId) ?? 0));
        }
      };
      const timing = new PerformanceObserver((list) => collectEvents(list.getEntries()));
      timing.observe({ type: 'event', durationThreshold: 16 });
      timing.observe({ type: 'first-input' });
      const tasks = new PerformanceObserver((list) => costs.push(...list.getEntries().map(({ duration }) => duration)));
      tasks.observe({ type: 'longtask' });
      const start = performance.now();
      window.finishInteractionSample = () => {
        collectEvents(timing.takeRecords());
        costs.push(...tasks.takeRecords().map(({ duration }) => duration));
        timing.disconnect();
        tasks.disconnect();
        const interactionCount = performance.interactionCount;
        const sorted = [...entries.values()].sort((a, b) => b - a);
        const candidate = sorted[Math.floor(interactionCount / 50)];
        return {
          windowMs: performance.now() - start, interactionCount, reportedInteractions: sorted.length,
          labInpMs: candidate ?? null, belowThresholdMs: candidate === undefined ? 16 : null,
          slowestReportedMs: sorted[0] ?? null, longTasksMs: costs,
        };
      };
    });
  }

  async function exerciseLargePdf() {
    await button('Aa 排版').click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Escape');
    await page.locator('[data-source-page="50"]').click();
    await page.locator('.pdf-dock-preview canvas[aria-label="PDF 原页，第 50 页"]').waitFor();
    await button('查看原页大图').click();
    await largeView.locator('canvas').waitFor();
    for (let change = 0; change < 3; change++) {
      await largeView.getByRole('button', { name: '上一页', exact: true }).click();
      await largeView.getByRole('button', { name: '下一页', exact: true }).click();
      await largeView.getByRole('button', { name: '放大', exact: true }).click();
      await largeView.getByRole('button', { name: '缩小', exact: true }).click();
    }
    await largeView.locator('canvas[aria-label="PDF 原页，第 50 页"]').waitFor();
    await page.keyboard.press('Escape');
    await button('关闭 PDF 原版').click();
    await idleMotion();
  }
  await startInteractionSample();
  for (let index = 0; index < 3; index++) await exerciseLargePdf();
  const sustained = await page.evaluate(() => window.finishInteractionSample());
  assert.ok(sustained.interactionCount >= 50, JSON.stringify(sustained));
  assert.ok((sustained.labInpMs ?? sustained.belowThresholdMs) <= 200, JSON.stringify(sustained));
  assert.equal(await page.locator('.reader-side canvas').count(), 0);
  checks.push('长文、排版、PDF 全屏翻页及缩放的 50 次以上连续交互，采集实验室 INP');

  const ocrPage = await context.newPage();
  let concurrentOcr;
  try {
    await ocrPage.goto(base + '/#import');
    await ocrPage.locator('input[type=file]').setInputFiles({
      name: 'OCR workload.pdf', mimeType: 'application/pdf', buffer: textPdf(8),
    });
    await ocrPage.getByRole('button', { name: '提取正文', exact: true }).click();
    await ocrPage.getByText('提取完成，可以逐页校对。').waitFor();
    for (let number = 1; number <= 8; number++) {
      await ocrPage.getByLabel('对此页运行英文 OCR').check();
      if (number !== 8) await ocrPage.getByRole('button', { name: '下一页', exact: true }).click();
    }

    await startInteractionSample();
    await ocrPage.getByRole('button', { name: '识别已勾选页（8）', exact: true }).click();
    await ocrPage.getByRole('progressbar', { name: /OCR 进度/ }).waitFor({ timeout: 45000 });
    await page.bringToFront();
    let overlappingCycles = 0;
    const cancelOcr = ocrPage.getByRole('button', { name: '取消识别', exact: true });
    for (let index = 0; index < 3; index++) {
      const activeBefore = await cancelOcr.isVisible();
      await exerciseLargePdf();
      if (activeBefore && await cancelOcr.isVisible()) overlappingCycles++;
    }
    concurrentOcr = {
      ...await page.evaluate(() => window.finishInteractionSample()),
      ocrPages: 8, readingCycles: 3, overlappingCycles,
    };
    assert.ok(concurrentOcr.interactionCount >= 50 && overlappingCycles >= 1, JSON.stringify(concurrentOcr));
    assert.ok((concurrentOcr.labInpMs ?? concurrentOcr.belowThresholdMs) <= 200, JSON.stringify(concurrentOcr));
    await ocrPage.getByText('OCR 已完成，请校对识别结果。').waitFor({ timeout: 45000 });
  } finally {
    await ocrPage.close();
  }
  checks.push('离线 OCR 与同一 Chrome 会话内的长文和 PDF 操作并行，采集实验室 INP');

  for (const title of ['Visible row one', 'Visible row two']) {
    await page.goto(base + '/#import/text');
    await page.getByLabel('文章标题').fill(title);
    await page.getByRole('textbox', { name: '英文正文' }).fill('This is the text for ' + title + '.');
    await button('保存并阅读').click();
    await page.getByRole('heading', { name: title }).waitFor();
  }
  await page.goto(base + '/#shelf');
  const kept = page.locator('.shelf-item').filter({ has: page.getByRole('link', { name: 'Visible row one' }) });
  const removed = page.locator('.shelf-item').filter({ has: page.getByRole('link', { name: 'Visible row two' }) });
  await removed.waitFor();
  await idleMotion();
  page.once('dialog', (dialog) => dialog.accept());
  await removed.getByRole('button', { name: '删除' }).click();
  await removed.waitFor({ state: 'detached' });
  assert.equal(await kept.evaluate((node) => node.getAnimations()[0]?.effect.getTiming().duration), 180);
  checks.push('明确删项后可见书架行以 180 ms 补位，生词键入即时更新');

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
    const sorted = readerDurations.toSorted((left, right) => left - right);
    return [name, { count: durations.length, maxMs: Math.max(0, ...durations), readerCount: readerDurations.length,
      readerP95Ms: sorted[Math.floor(sorted.length * .95)] ?? null, readerMaxMs: Math.max(0, ...readerDurations) }];
  }));
  const gaps = runtime.gaps.toSorted((a, b) => a - b);
  const report = { chrome: browser.version(), matrix, checks, zoom, stress, sustained, concurrentOcr, performance: {
    windowMs: (end - start) / 1000, readerWindowMs: (readerEnd - readerStart) / 1000,
    frames: gaps.length, medianGapMs: gaps[Math.floor(gaps.length / 2)],
    p95GapMs: gaps[Math.floor(gaps.length * .95)], maxGapMs: gaps.at(-1),
    snapshot, interactionTimingSample: runtime.interactions,
    longTasksMs: runtime.tasks, unexpectedShifts: runtime.shifts.filter(([, recent]) => !recent).map(([value]) => value),
    mainSectionMounts: runtime.routeMounts,
    devtoolsEvents: renderEvents, devtoolsMetricsSample: measure.metrics.filter(({ name }) => ['LayoutCount', 'RecalcStyleCount', 'JSHeapUsedSize'].includes(name)),
  } };
  assert.deepEqual(errors, []);
  await writeFile(reportPath ? resolve(reportPath) : new URL('./chrome-audit.json', import.meta.url),
    JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ ...report, matrix: matrix.length }, null, 2));
} finally {
  await browser.close();
  service.kill();
}
