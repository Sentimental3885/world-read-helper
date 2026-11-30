# 本地资源来源

| 资源 | 固定来源 | 许可与说明 |
| --- | --- | --- |
| ECDICT 英汉词典 | [提交 `39cfb96` 的 `ecdict.csv`](https://github.com/skywind3000/ECDICT/blob/39cfb9672c0906b63569e0453c2e6abfb9ab182a/ecdict.csv) | [MIT](./LICENSE-ECDICT.txt)。保留词头、中文释义、词形变化和当代词频排名。 |
| 英文词形表 | [同一提交的 `lemma.en.txt`](https://github.com/skywind3000/ECDICT/blob/39cfb9672c0906b63569e0453c2e6abfb9ab182a/lemma.en.txt) | 版本 1.0.3。Lin Wei 参考 British National Corpus、NodeBox Linguistics 和 Yasumasa Someya 的词形表编译。原文件头许可研究与教育用途。 |
| Tesseract 英文模型 | [tessdata_fast 4.1.0 的 `eng.traineddata`](https://github.com/tesseract-ocr/tessdata_fast/blob/65727574dfcd264acbb0c3e07860e4e9e9b22185/eng.traineddata) | [Apache-2.0](./LICENSE-tessdata-fast.txt)。该模型使用 LSTM 识别引擎。 |
| PDF.js 与附属资源 | [PDF.js](https://github.com/mozilla/pdf.js)，准确版本见 `package-lock.json` | Apache-2.0。构建复制 PDF.js 许可，以及随包附带的字体、CMap、ICC 和 WebAssembly 许可。 |
| Tesseract.js 和浏览器核心 | [Tesseract.js](https://github.com/naptha/tesseract.js) 与 [Tesseract.js Core](https://github.com/naptha/tesseract.js-core)，准确版本见 `package-lock.json` | Apache-2.0。构建复制 Worker 与核心的随包许可文本。 |
| Inter 与 Spectral 网页字体 | [Fontsource Inter](https://fontsource.org/fonts/inter) 与 [Fontsource Spectral](https://fontsource.org/fonts/spectral)，准确版本见 `package-lock.json` | SIL Open Font License 1.1，详见 [Inter](./LICENSE-Inter.txt) 和 [Spectral](./LICENSE-Spectral.txt) 的许可文本。 |

`ecdict.sqlite.gz` 包含编译后的只读查询库，`eng.traineddata.gz` 包含压缩的英文模型。安装 npm 依赖后，`npm run prepare:resources` 在本机解压词典、复制 PDF.js 与 OCR 浏览器资源。整个步骤可以离线完成。

要从固定上游文件重新生成压缩包，运行 `npm run prepare:resources -- --rebuild-upstream`。该命令需要访问 GitHub 获取未缓存资源，并检查三个输入文件的 SHA-256。

| 随源码交付的压缩包 | SHA-256 |
| --- | --- |
| `ecdict.sqlite.gz` | `eac30856ed7ef5d29b3fdc2ddfec56cea377f0a6931388ad225be7383bb21112` |
| `eng.traineddata.gz` | `b130d16b69e3888bc099133991a50a5b50e1da0e3ff6ca31a5496fab0fb386c3` |
