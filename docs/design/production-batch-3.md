# 生产改造第三批 · PDF 导入与校对

生产导入页采用 Editorial Marginalia 的文件校对工作台。选择文件后，页码、进度、正文与提交接管视觉重心。校对区沿用纸面、墨绿和中英文排版，PDF 原页和裁剪保留出版物原色。

[设计系统](design-system.md) · [生产迁移计划](production-migration-plan.md) · [导入页面](../../src/ImportPage.tsx) · [插图校对](../../src/ImportFigures.tsx)

## 文档核对

从当前设计目录、Git 各引用的文件历史、reflog、stash 和概念归档核对两份规范，均未找到可恢复的正式版本。新文档由最终概念、第一批和第二批验收报告、生产 CSS、公共控件和当前应用的键盘路径归纳，逐项区分已实施规范与后续验证。最初的独立 UI/UX 评审文件同样未在当前检出找到，本批以用户列出的评审问题及改造前实拍逐项验收。

## 评审问题与修复

| 问题 | 生产实现和实测 |
| --- | --- |
| 已选文件的上传区占据首屏 | 将拖放区改为紧凑摘要。保留真实文件名、总页数、文件大小和更换入口，拖放仍能更换。初始态保留文件限制、OCR 支持和粘贴正文入口。 |
| 校对正文出现过低 | 1440 × 900 的编辑器顶边由约 y=771 提前到 y=594，首屏可见约 306 px 的编辑区。1000 CSS px 起采用原页左栏和略宽的正文右栏，768 px 使用单栏，实测正文栏宽 691 px。 |
| 保存离正文太远 | 页码与「保存并阅读」移到正文前的同一工作栏，滚动校对时仍可访问。1440 px 样本中按钮由 y≈1651 提前到 y≈449。 |
| 过程与错误反馈远离操作 | 文件错误放在文件摘要，提取进度放在页范围旁，OCR 进度放在识别动作旁，保存错误放在工作栏。处理期间取消按钮复用原操作槽。360 px 的 OCR 测试中编辑器纵坐标保持不变。 |
| 原页、正文、图注难以对应 | 两栏标题显示同一实际页码。原页编号与候选序号一一对应，候选提供「在原页定位」，可区分保留、排除和当前活动框。插入位置、图注和移出正文选项仍在所属候选内。 |
| 保存重试时焦点不明确 | 失败消息由原操作区报告，键盘焦点返回「保存并阅读」。同一草稿可按 Enter 重试。损坏的替换文件保留原有效文件和已校对内容。 |

## 浏览器前后对照

使用同一真实参赛 PDF《How Nature Can Help Cities Breathe and Stay Cool》，基线和交付图为本地生产构建在 Chrome 中的实际页面。

| 状态 | 1440 × 900 | 360 × 800 |
| --- | --- | --- |
| 初始导入 | [前](production-batch-3/screenshots/before-empty-light-1440.png) · [后](production-batch-3/screenshots/after-empty-light-1440.png) | [前](production-batch-3/screenshots/before-empty-light-360.png) · [后](production-batch-3/screenshots/after-empty-light-360.png) |
| 已选择 PDF | [前](production-batch-3/screenshots/before-file-light-1440.png) · [后](production-batch-3/screenshots/after-file-light-1440.png) | [前](production-batch-3/screenshots/before-file-light-360.png) · [后](production-batch-3/screenshots/after-file-light-360.png) |
| 正文校对 | [前](production-batch-3/screenshots/before-review-light-1440.png) · [后](production-batch-3/screenshots/after-review-light-1440.png) | [前](production-batch-3/screenshots/before-review-light-360.png) · [后](production-batch-3/screenshots/after-review-light-360.png) |

首轮实拍中桌面页范围单独占一行，编辑器约从 y=620 开始。精修将标题、来源和页范围放入同一行的对齐网格，编辑器再提前约 26 px，鼠标提取后的截图也避免了正文编辑区被主动加上焦点边框。移动端把取消操作放进识别按钮的原位，保留进度行空间。 [首轮桌面](production-batch-3/screenshots/first-review-light-1440.png) · [精修桌面](production-batch-3/screenshots/after-review-light-1440.png) · [首轮 OCR](production-batch-3/screenshots/first-ocr-running-dark-360.png) · [精修 OCR](production-batch-3/screenshots/after-ocr-running-dark-360.png)

最后一轮将 320 px 的 OCR 选项和操作收回同一行。最终 320 px 下正文从约 y=640 开始，编辑器宽 286 px，保存入口仍在 y≈427。 [320 px 深色复拍](production-batch-3/screenshots/after-review-dark-320.png)

## 宽度与主题

| CSS 宽度 | 校对布局 | 浅色 | 深色 |
| --- | --- | --- | --- |
| 1440 | 双栏 | [校对](production-batch-3/screenshots/after-review-light-1440.png) | [校对](production-batch-3/screenshots/after-review-dark-1440.png) |
| 1024 | 双栏 | [校对](production-batch-3/screenshots/after-review-light-1024.png) | [校对](production-batch-3/screenshots/after-review-dark-1024.png) |
| 768 | 单栏 | [正文](production-batch-3/screenshots/after-review-light-768.png) | [正文](production-batch-3/screenshots/after-review-dark-768.png) · [原页](production-batch-3/screenshots/after-source-dark-768.png) |
| 390 | 单栏 | [正文](production-batch-3/screenshots/after-review-light-390.png) | [正文](production-batch-3/screenshots/after-review-dark-390.png) |
| 360 | 单栏 | [正文](production-batch-3/screenshots/after-review-light-360.png) | [正文](production-batch-3/screenshots/after-review-dark-360.png) · [原页](production-batch-3/screenshots/after-source-dark-360.png) |
| 320 | 单栏 | [正文](production-batch-3/screenshots/after-review-light-320.png) | [正文](production-batch-3/screenshots/after-review-dark-320.png) |

## 关键状态

- **提取**　[真实 PDF 提取中](production-batch-3/screenshots/after-extract-running-light-1440.png) · [取消提取与草稿保留](production-batch-3/screenshots/after-extract-cancel-light-1440.png)
- **OCR**　[扫描页](production-batch-3/screenshots/after-scanned-dark-360.png) · [离线识别中](production-batch-3/screenshots/after-ocr-running-dark-360.png) · [真实识别结果](production-batch-3/screenshots/after-ocr-complete-dark-360.png)
- **插图**　[真实原页框与候选对应](production-batch-3/screenshots/after-figures-light-1440.png)
- **异常与保存**　[损坏 PDF](production-batch-3/screenshots/after-damaged-dark-360.png) · [替换失败保留校对](production-batch-3/screenshots/after-failed-replacement-dark-360.png) · [保存失败与恢复焦点](production-batch-3/screenshots/after-save-error-dark-360.png) · [真实重试后进入阅读器](production-batch-3/screenshots/after-saved-reader-dark-360.png)

## 测试结果

- **构建与检查**　`npm run build`、`npm run typecheck`、`npm test` 通过，14 项自动测试全部通过。
- **Chrome 全流程**　现有脚本通过，验证真实出版社 PDF、加密 PDF、损坏文件、分栏提取、OCR 取消和候选草稿保护、插图裁剪与排序、保存进入阅读器及前两批功能。新增针对性断言覆盖键盘提取后聚焦编辑器、切换原页再返回后的文本选区、插图原页定位、方向键框选及 Esc 取消还焦。 [回归脚本](../../test/browser-check.mjs)
- **专项实测**　在生产构建的本地服务运行六宽度双主题，验证提取实文、保存按钮与校对首屏、视图切换、页码同步及无横向溢出。使用真实离线 OCR 引擎从栅格扫描测试页识别文本。保存失败由单个 POST 的 HTTP 500 拦截触发，解除后走真实 API；损坏 PDF 使用实际无效文件字节。仓库回归中的 AI 测试沿用已声明的测试响应。

## 已知限制与范围

- 正文提取和 OCR 的准确性仍受原 PDF 文字层、分栏及扫描质量影响。测试包括真实出版物、图文和扫描页夹具，复杂多语言 OCR 和极端大尺寸扫描件待验证。
- 草稿保护覆盖处理取消、损坏文件替换和保存重试。关闭或重新加载页面后的草稿恢复仍属于后续能力。
- 响应式在桌面 Chrome 的指定 CSS 视口验证。实机拖动裁剪、Safari、实际屏幕阅读器及长时间 OCR 的性能尚未验证。
- 本批代码范围是导入、校对及相关回归测试。前两批既有修改和设计原型留在当前工作区，等待第三批验收。
