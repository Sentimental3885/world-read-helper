import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OPS } from 'pdfjs-dist';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createStore } from '../server/store.mjs';
import { assemblePdf, editDraftText, makeDraft } from '../src/import-draft.ts';
import { photosFromOperators } from '../src/pdf-photos.ts';
import { suggestFigures } from '../src/pdf-figure-layout.ts';
import { groupLines, reflowPages } from '../src/pdf-layout.ts';

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
const line = (str, x, y, width, height = 12) => ({ str, x, y, width, height });

test('图片绘制指令处理旋转页、Form 裁剪、内联图片分组及重复图片', () => {
  const ops = [
    [OPS.save], [OPS.transform, [180, 0, 0, 120, 30, 40]], [OPS.paintImageXObject, ['photo', 900, 600]], [OPS.restore],
    [OPS.paintFormXObjectBegin, [[1, 0, 0, 1, 400, 500], [0, 0, 120, 100]]],
    [OPS.paintInlineImageXObjectGroup, [{}, [{ transform: [200, 0, 0, 130, 0, 0], w: 200, h: 130 }]]],
    [OPS.paintFormXObjectEnd],
    [OPS.paintImageXObjectRepeat, ['repeat', 110, 100, new Float32Array([50, 270, 200, 300])]],
  ];
  const { photos } = photosFromOperators({
    fnArray: ops.map(([op]) => op), argsArray: ops.map(([, args]) => args),
  }, { width: 800, height: 600, transform: [0, 1, 1, 0, 0, 0] });
  assert.deepEqual(photos.map((photo) => photo.rect), [
    rect(40 / 800, 30 / 600, 160 / 800, 210 / 600),
    rect(500 / 800, 400 / 600, 600 / 800, 520 / 600),
    rect(270 / 800, 50 / 600, 370 / 800, 160 / 600),
    rect(300 / 800, 200 / 600, 400 / 800, 310 / 600),
  ]);
});

test('图注匹配遵循分栏，支持跨栏图，扫描底图和重复页边图案不默认纳入', () => {
  const columns = [100, 115, 130, 520, 535, 550].flatMap((y) => [
    line('Text belonging to the left column.', 40, y, 210),
    line('A right column paragraph continues.', 320, y, 210),
  ]);
  const twoColumns = groupLines([
    ...columns, line('Figure 1. The river.', 40, 320, 140, 10), line('Figure 2. The shore.', 320, 320, 140, 10),
  ], 600, 800);
  const wide = groupLines([...columns,
    line('Figure 3. The whole coast under clouds.', 40, 410, 480, 10)], 600, 800);
  const logo = { rect: rect(0.07, 0.02, 0.25, 0.075), pixels: '300x90' };
  const pages = [
    [{ rect: rect(0.07, 0.24, 0.44, 0.38) }, { rect: rect(0.53, 0.24, 0.90, 0.38) }, logo],
    [{ rect: rect(0.07, 0.24, 0.91, 0.49) }, logo],
    [{ rect: rect(0.01, 0.01, 0.99, 0.99) }],
  ];
  const drafts = reflowPages([twoColumns, wide, groupLines([], 600, 800)], [true, true, true]);
  const [first, second, third] = suggestFigures(drafts, pages);
  const captions = first.filter(({ caption }) => caption !== undefined);
  assert.deepEqual(captions.map(({ caption }) => drafts[0].blocks[caption].text), ['Figure 1. The river.', 'Figure 2. The shore.']);
  assert.deepEqual(captions.map(({ anchor }) => drafts[0].blocks[anchor.index].column), ['left', 'right']);
  assert.equal(first.find(({ rect: box }) => box === logo.rect).note, '可能是重复的页眉或页脚装饰');
  assert.ok(drafts[1].gutter);
  const wideFigure = second.find(({ caption }) => caption !== undefined);
  assert.equal(drafts[1].blocks[wideFigure.caption].text, 'Figure 3. The whole coast under clouds.');
  assert.equal(drafts[1].blocks[wideFigure.anchor.index].column, 'right');
  assert.equal(third[0].note, '可能是整页扫描底图');
});

test('照片边上的图号可以关联侧栏的同编号完整图注', () => {
  const marker = 'Figure 1';
  const caption = 'Figure 1. A sample detail printed in the sidebar.';
  const blocks = [
    { text: marker, rect: rect(0.80, 0.48, 0.89, 0.49), column: 'main', height: 0.01 },
    { text: 'The main article continues after the photograph.', rect: rect(0.30, 0.54, 0.90, 0.60), column: 'main', height: 0.02 },
    { text: caption, rect: rect(0.09, 0.22, 0.25, 0.36), column: 'side', height: 0.01 },
  ];
  const page = { text: blocks.map(({ text }) => text).join('\n\n'), blocks, flag: 'ok', note: '', uncertain: true };
  const [[result]] = suggestFigures([page], [[{ rect: rect(0.3, 0.1, 0.92, 0.47) }]]);
  assert.equal(result.caption, 2);
  assert.equal(result.captionMarker, 0);
  assert.deepEqual(result.anchor, { index: 1, side: 'before' });
  const assembled = assemblePdf({ 1: makeDraft({ ...page, figures: [result] }) }, 1, 1);
  assert.deepEqual(assembled.paragraphs.map(({ text }) => text), [blocks[1].text]);
  assert.equal(assembled.figures[0].caption, caption);
});

test('组装插图时保留校对锚点，合并跨页段落后重算位置，缺失锚点要求重选', () => {
  const box = rect(0.1, 0.3, 0.5, 0.5);
  const block = (text) => ({ text, rect: box, column: 'main', height: 0.01 });
  const opening = 'At the end of the day they walked';
  const first = makeDraft({ text: opening, blocks: [block(opening)], flag: 'ok', note: '', figures: [] });
  const continuation = 'toward the banks of the river.';
  const caption = 'Figure 1. The river bank at night.';
  const extracted = {
    text: `${continuation}\n\n${caption}`, blocks: [block(continuation), block(caption)], flag: 'ok', note: '',
    figures: [{ rect: box, caption: 1, anchor: { index: 0, side: 'after' } }],
  };
  const second = makeDraft(extracted);
  const revised = { ...second, ...editDraftText(second, `toward the banks of the wide river.\n\n${caption}`) };
  const saved = assemblePdf({ 1: first, 2: revised }, 1, 2);
  assert.equal(saved.paragraphs.length, 1);
  assert.equal(saved.paragraphs[0].text, opening + ' toward the banks of the wide river.');
  assert.deepEqual(saved.figures, [{ page: 2, rect: box, slot: 1, caption }]);
  assert.equal(saved.movedCaptions, 1);
  const keep = { ...revised, figures: revised.figures.map((figure) => ({ ...figure, moveCaption: false })) };
  const kept = assemblePdf({ 1: first, 2: keep }, 1, 2);
  assert.equal(kept.paragraphs[1].text, caption);
  assert.equal(kept.figures[0].caption, '');
  assert.equal(kept.figures[0].slot, 1);
  const removed = { ...second, ...editDraftText(second, `An entirely different paragraph.\n\n${caption}`) };
  assert.equal(assemblePdf({ 1: first, 2: removed }, 1, 2).missingAnchorPage, 2);
});

test('v3 学习库保留旧文章；插图字段校验、重启后顺序和去重复用', (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'press-figures-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const path = join(tmp, 'user.sqlite');
  const options = { path, dictionaryPath: resolve('assets/dictionary.sqlite') };
  const old = createStore(options);
  const { id: legacy } = old.saveArticle({ title: 'Legacy', paragraphs: [{ text: 'Old reading record.' }] });
  old.savePosition(legacy, 0);
  old.close();
  const sqlite = new DatabaseSync(path);
  sqlite.exec('DROP TABLE article_figures; ALTER TABLE paragraphs DROP COLUMN formulas; PRAGMA user_version = 3;');
  sqlite.close();

  let store = createStore(options);
  const body = { title: 'A photo essay', paragraphs: [{ firstPage: 1, lastPage: 1, text: 'The photograph comes from this original page.' }],
    pdf: { first: 1, last: 1, total: 2, data: Buffer.from('%PDF-1.4\nfixture').toString('base64') } };
  const figure = { page: 1, rect: rect(0.1, 0.1, 0.4, 0.4), slot: 1, caption: 'Photo A.' };
  const figures = [figure, { ...figure, caption: 'Photo B.' }];
  for (const bad of [{ ...figure, page: 2 }, { ...figure, slot: 2 }, { ...figure, rect: rect(0, 0, 1.1, 1) }]) {
    assert.throws(() => store.saveArticle({ ...body, figures: [bad] }), { code: 'INVALID_INPUT' });
  }
  assert.throws(() => store.saveArticle({ ...body, pdf: undefined, figures }), { code: 'INVALID_INPUT' });
  const { id } = store.saveArticle({ ...body, figures });
  assert.deepEqual(store.saveArticle({ ...body, figures: [] }), { id, reused: true });
  store.close();
  store = createStore(options);
  try {
    assert.deepEqual(store.article(id).figures, figures);
    assert.deepEqual(store.article(legacy).figures, []);
    assert.equal(store.article(legacy).lastPosition, 0);
  } finally { store.close(); }
});
