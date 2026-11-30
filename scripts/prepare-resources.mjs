import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGunzip, createGzip } from 'node:zlib';

const root = fileURLToPath(new URL('../', import.meta.url));
const assets = join(root, 'assets');
const cache = join(assets, '.cache');
const ecdict = 'https://raw.githubusercontent.com/skywind3000/ECDICT/39cfb9672c0906b63569e0453c2e6abfb9ab182a';
const tessdata = 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/65727574dfcd264acbb0c3e07860e4e9e9b22185';
const dictionaryBundle = join(assets, 'ecdict.sqlite.gz');
const languageBundle = join(assets, 'eng.traineddata.gz');

async function sourceFile(base, filename, expectedHash) {
  const path = join(cache, filename);
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const cached = await readFile(path).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (cached && hash(cached) === expectedHash) return path;

  const response = await fetch(`${base}/${filename}`, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(`${filename} 下载失败（HTTP ${response.status}）`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (hash(bytes) !== expectedHash) throw new Error(`${filename} 校验失败`);
  await writeFile(path, bytes);
  return path;
}

async function transformFile(source, destination, transform) {
  const pending = `${destination}.${randomUUID()}.tmp`;
  try {
    await pipeline(createReadStream(source), transform, createWriteStream(pending));
    await rename(pending, destination);
  } finally {
    await rm(pending, { force: true });
  }
}

function normalizedWord(word) {
  return word.normalize('NFKC').toLowerCase().replace(/[‘’]/g, "'").trim().replace(/\s+/g, ' ');
}

function csvFields(line) {
  // ECDICT stores definition breaks as literal backslash-n, so each physical line is a record.
  return Array.from(line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))(?=,|$)/g),
    ([, quoted, plain]) => quoted === undefined ? plain : quoted.replaceAll('""', '"'));
}

function linesOf(path) {
  return createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity });
}

async function buildDictionary(csv, lemmaFile, path) {
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA user_version = 1;
      CREATE TABLE entry (
        word TEXT PRIMARY KEY,
        translation TEXT NOT NULL,
        exchange TEXT NOT NULL,
        frq INTEGER NOT NULL
      ) WITHOUT ROWID;
      CREATE TABLE lemma (
        form TEXT NOT NULL,
        word TEXT NOT NULL,
        PRIMARY KEY (form, word)
      ) WITHOUT ROWID;
      BEGIN;
    `);
    const entry = db.prepare(`
      INSERT INTO entry VALUES (?, ?, ?, ?)
      ON CONFLICT(word) DO UPDATE SET
        translation = excluded.translation, exchange = excluded.exchange, frq = excluded.frq
      WHERE (entry.translation = '' AND excluded.translation <> '')
        OR (excluded.frq > 0 AND (entry.frq = 0 OR excluded.frq < entry.frq))
    `);
    const mapping = db.prepare('INSERT OR IGNORE INTO lemma VALUES (?, ?)');

    let row = 0;
    for await (const line of linesOf(csv)) {
      row += 1;
      if (row === 1 || !line) continue;
      const fields = csvFields(line);
      if (fields.length !== 13) throw new Error(`ECDICT CSV 第 ${row} 行无法读取`);
      const [rawWord, , , translation, , , , , , rank, exchange] = fields;
      const word = normalizedWord(rawWord);
      if (!word) continue;
      const readable = translation.replace(/\\r\\n|\\[rn]/g, '\n');
      entry.run(word, readable, exchange, Number.parseInt(rank, 10) || 0);

      for (const part of exchange.split('/')) {
        const [kind, rawForm] = part.split(':', 2);
        if (!rawForm || kind === '1') continue;
        const form = normalizedWord(rawForm);
        if (!form || form === word) continue;
        if (kind === '0') mapping.run(word, form);
        else mapping.run(form, word);
      }
    }

    for await (const line of linesOf(lemmaFile)) {
      if (!line || line.startsWith(';')) continue;
      const [root, forms] = line.split(' -> ');
      if (!forms) continue;
      const word = normalizedWord(root.split('/')[0]);
      for (const variant of forms.split(',')) {
        const form = normalizedWord(variant);
        if (word && form && form !== word) mapping.run(form, word);
      }
    }
    db.exec('COMMIT; VACUUM;');
    console.log(`词典包含 ${db.prepare('SELECT count(*) AS count FROM entry').get().count} 条词条。`);
  } finally {
    db.close();
  }
}

async function rebuildBundles() {
  await mkdir(cache, { recursive: true });
  const [dictionarySource, lemmaSource, languageSource] = await Promise.all([
    sourceFile(ecdict, 'ecdict.csv', 'd1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc'),
    sourceFile(ecdict, 'lemma.en.txt', 'e255b097404e3e0052060e2ddf6e15a1414f577071d63d51d2ca0ce9dacee0fc'),
    sourceFile(tessdata, 'eng.traineddata', '7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2'),
  ]);
  const database = join(cache, `${randomUUID()}.sqlite`);
  try {
    await buildDictionary(dictionarySource, lemmaSource, database);
    await Promise.all([
      transformFile(database, dictionaryBundle, createGzip({ level: 9 })),
      transformFile(languageSource, languageBundle, createGzip({ level: 9 })),
    ]);
  } finally {
    await rm(database, { force: true });
  }
}

async function unpackDictionary() {
  const target = join(assets, 'dictionary.sqlite');
  const bundle = await stat(dictionaryBundle);
  const existing = await stat(target).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (!existing || existing.mtimeMs < bundle.mtimeMs) {
    await transformFile(dictionaryBundle, target, createGunzip());
  }
}

async function prepareBrowserAssets() {
  const modules = join(root, 'node_modules');
  const publicDir = join(root, 'public');
  const pdfSource = join(modules, 'pdfjs-dist');
  const pdfTarget = join(publicDir, 'pdf');
  const ocrSource = join(modules, 'tesseract.js');
  const ocrCore = join(modules, 'tesseract.js-core');
  const ocrTarget = join(publicDir, 'ocr');
  const coreTarget = join(ocrTarget, 'core');
  await Promise.all([mkdir(pdfTarget, { recursive: true }), mkdir(coreTarget, { recursive: true })]);
  const coreFiles = (await readdir(ocrCore)).filter((file) => /^tesseract-core.*\.wasm(?:\.js)?$/.test(file));
  if (coreFiles.filter((file) => file.endsWith('.wasm.js')).length !== 4) {
    throw new Error('Tesseract 的四种浏览器核心文件不完整');
  }

  await Promise.all([
    ...['cmaps', 'iccs', 'standard_fonts', 'wasm'].map((file) => cp(join(pdfSource, file), join(pdfTarget, file), { recursive: true })),
    copyFile(join(pdfSource, 'LICENSE'), join(pdfTarget, 'LICENSE.txt')),
    ...coreFiles.map((file) => copyFile(join(ocrCore, file), join(coreTarget, file))),
    copyFile(join(ocrCore, 'LICENSE'), join(coreTarget, 'LICENSE.txt')),
    ...['worker.min.js', 'worker.min.js.LICENSE.txt'].map((file) => copyFile(join(ocrSource, 'dist', file), join(ocrTarget, file))),
    copyFile(join(ocrSource, 'LICENSE.md'), join(ocrTarget, 'LICENSE-tesseract-js.txt')),
    copyFile(languageBundle, join(ocrTarget, 'eng.traineddata.gz')),
    copyFile(join(assets, 'LICENSE-tessdata-fast.txt'), join(ocrTarget, 'LICENSE-tessdata-fast.txt')),
  ]);
}

if (process.argv.includes('--rebuild-upstream')) await rebuildBundles();
await Promise.all([unpackDictionary(), prepareBrowserAssets()]);
console.log('离线词典、PDF.js 和英文 OCR 资源已就绪。');
