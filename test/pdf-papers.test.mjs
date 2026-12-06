import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AnnotationMode, getDocument, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { formulaPlaceholder, validateArticleDraft } from '../shared/contracts.ts';
import { createStore } from '../server/store.mjs';
import { assemblePdf, editDraftText, makeDraft } from '../src/import-draft.ts';
import { groupLeadingDiagram, suggestFigures } from '../src/pdf-figure-layout.ts';
import { groupLines, reflowPages } from '../src/pdf-layout.ts';
import { photosFromOperators } from '../src/pdf-photos.ts';

const samplePath = (name) => new URL('../docs/外刊示例/' + name, import.meta.url);

async function extract(name, indices, choice) {
  const data = new Uint8Array(readFileSync(samplePath(name)));
  const loading = getDocument({ data, cMapUrl: 'public/pdf/cmaps/', cMapPacked: true,
    standardFontDataUrl: 'public/pdf/standard_fonts/', stopAtErrors: true });
  try {
    const document = await loading.promise;
    const pages = await Promise.all(indices.map(async (number) => {
      const page = await document.getPage(number);
      const viewport = page.getViewport({ scale: 1 });
      const [text, operators] = await Promise.all([page.getTextContent(), page.getOperatorList({ annotationMode: AnnotationMode.DISABLE })]);
      const pieces = text.items.flatMap((item) => {
        if (!item.str?.trim()) return [];
        const [, , , , x, y] = Util.transform(viewport.transform, item.transform);
        const { ascent, descent } = text.styles[item.fontName];
        return [{ str: item.str, x, y, width: item.width, height: item.height, font: item.fontName, ascent, descent }];
      });
      const layout = groupLines(pieces, viewport.width, viewport.height, false, choice);
      const photos = groupLeadingDiagram(layout, photosFromOperators(operators, viewport).photos);
      return { layout, photos };
    }));
    const photos = pages.map((page) => page.photos);
    const drafts = reflowPages(pages.map((page) => page.layout), photos.map((page) => page.length > 0));
    const figures = suggestFigures(drafts, photos);
    return drafts.map((draft, i) => ({ ...draft, figures: figures[i], pageRatio: pages[i].layout.width / pages[i].layout.height }));
  } finally {
    await loading.destroy();
  }
}

function inOrder(text, phrases) {
  let previous = -1;
  for (const phrase of phrases) {
    const position = text.indexOf(phrase);
    assert.ok(position > previous, `Expected "${phrase}" after position ${previous}, found ${position}`);
    previous = position;
  }
}

test('真实双栏论文保留标题、左栏、右栏及跨栏图注的顺序', async () => {
  const [first, second, third] = await extract('BERT.pdf', [1, 2, 3]);
  assert.ok([first, second, third].every(({ gutter }) => gutter > 0.45 && gutter < 0.55));
  inOrder(first.text, ['BERT: Pre-training', 'Jacob Devlin Ming-Wei Chang Kenton Lee Kristina Toutanova',
    'Abstract', 'We introduce a new language', '1 Introduction', 'There are two existing strategies']);
  inOrder(second.text, ['word based only on its context', '2 Related Work', '2.1 Unsupervised Feature-based Approaches',
    'These approaches have been generalized', '2.2 Unsupervised Fine-tuning Approaches']);
  inOrder(third.text, ['Figure 1: Overall pre-training', '2.3 Transfer Learning', '3 BERT', 'Model Architecture']);
  assert.doesNotMatch(third.text, /Start\/End Span|Unlabeled Sentence A and B Pair/);
  assert.ok(third.figures.some(({ caption }) => third.blocks[caption]?.text.startsWith('Figure 1')));

  const [forced] = await extract('BERT.pdf', [1], { mode: 'single' });
  assert.equal(forced.gutter, undefined);
  inOrder(forced.text, ['There are two existing strategies', '1 Introduction']);
});

test('单栏样例保持单栏且不产生公式', {
  skip: !existsSync(samplePath('What Is a Leaf.pdf')) && '需要本地样例 What Is a Leaf.pdf',
}, async () => {
  const [single] = await extract('What Is a Leaf.pdf', [1]);
  assert.equal(single.gutter, undefined);
  assert.equal(single.formulas.length, 0);
});

test('分式、根号及上下标跟随正文保存，校对和跨页合并时重新计算偏移', {
  skip: !existsSync(samplePath('Attention Is All You Need.pdf')) && '需要本地样例 Attention Is All You Need.pdf',
}, async () => {
  const [extracted] = await extract('Attention Is All You Need.pdf', [4]);
  const block = extracted.formulas.find(({ display }) => display);
  assert.match(block.fallback, /Attention.*QK.*√.*\(1\)/);
  assert.ok(extracted.blocks.some(({ text }) => text === block.token));
  const radical = extracted.formulas.find(({ fallback }) => fallback === '√ d k');
  assert.ok(radical);
  inOrder(extracted.text, ['divide each by ' + radical.token, block.token, 'The two most commonly used attention']);
  assert.doesNotMatch(extracted.text, /√/);
  const first = makeDraft({ ...extracted, text: 'At the end of the page they', formulas: [], figures: [],
    blocks: [{ ...extracted.blocks[0], text: 'At the end of the page they' }] });
  const second = makeDraft({ ...extracted, figures: [] });
  const text = 'refer to ' + radical.token + ' and continue reading.';
  Object.assign(second, editDraftText(second, text), { joinPrevious: true });
  const edited = second.formulas.find(({ token }) => token === radical.token);
  edited.latex = '\\sqrt{d_k}';
  const { paragraphs } = assemblePdf({ 3: first, 4: second }, 3, 4);
  const [paragraph] = paragraphs;
  assert.deepEqual(paragraph.pageStarts, [first.text.length + 1]);
  assert.equal(paragraph.formulas[0].offset, paragraph.text.indexOf(formulaPlaceholder));
  assert.equal(paragraph.formulas[0].page, 4);
  const draft = { title: 'Formula offsets', paragraphs,
    pdf: { first: 3, last: 4, total: 4, data: Buffer.from('%PDF-1.4\nfixture').toString('base64') } };
  const store = createStore({ path: ':memory:', dictionaryPath: 'assets/dictionary.sqlite' });
  try {
    const { id } = store.saveArticle(draft);
    assert.deepEqual(store.article(id).paragraphs[0], paragraph);
  } finally {
    store.close();
  }
  const invalid = structuredClone(draft);
  invalid.paragraphs[0].formulas[0].page = 3;
  assert.throws(() => validateArticleDraft(invalid), { code: 'INVALID_INPUT' });
  const duplicate = { ...second, ...editDraftText(second, text + ' ' + radical.token) };
  assert.equal(assemblePdf({ 4: duplicate }, 4, 4).invalidFormulaPage, 4);
});

test('保留小号数字上标公式，并让相邻的正文脚注标记留在文字中', () => {
  const piece = (str, x, y, width, height = 10, font = 'prose') => ({ str, x, y, width, height, font });
  const layout = groupLines([
    piece('The first example compares', 40, 100, 129),
    piece('x', 173, 100, 5, 10, 'math'),
    piece('2', 178, 96, 4, 7, 'script'),
    piece('with a linear approximation that is accurate here', 187, 100, 234),
    piece('4', 422, 96, 4, 7, 'prose'),
    piece('We include the complete results in the appendix.', 40, 115, 227),
  ], 600, 800);
  const [draft] = reflowPages([layout]);
  assert.deepEqual(draft.formulas.map(({ fallback }) => fallback), ['x 2']);
  assert.match(draft.text, /here\s*4/);
});
