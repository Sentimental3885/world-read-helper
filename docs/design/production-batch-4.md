# 生产改造第四批 · 生词本

生词本采用术语索引式排版。Spectral 词头、暖纸底、墨绿控件和原句批注延续 Editorial Marginalia。桌面将检索与列表分栏，820 CSS px 及以下将检索移至列表上方。核心操作沿用现有词库、文章、词典及 PDF 原页接口。

[设计系统](design-system.md) · [迁移计划](production-migration-plan.md) · [生产实现](../../src/LearningPages.tsx) · [Chrome 回归脚本](../../test/browser-check.mjs)

## 实现与实测

| 检查点 | 实现与可观察结果 |
| --- | --- |
| 查询与筛选 | 支持沿用词头、原文词形和掌握度的组合过滤。保留大小写和全角归一化，显示实际结果数量，可清除条件。无藏词和无匹配条件有各自的后续操作。 |
| 复习密度 | 词头突出，默认展示前两行释义，剩余释义可展开。原文和完整释义在同一操作行。桌面同一组真实收藏在改造前仅露出第四个词头的边缘，精修后四个词条在 900 px 首屏完整呈现。 |
| 原句与出处 | 英文引文、词形、文章名和实际页码连在同一引用块。360 px 的引文正文宽度约由 246 px 增至 304 px。单句中词形唯一匹配时才标亮该处。跨页句中出现两个相同单词时保留两条出处，各自仍可回到对应的真实 PDF 页码。 |
| 返回复习 | 从原文链接进入正文或 PDF 后，通过浏览器后退恢复搜索、掌握度筛选、原文展开状态和触发链接焦点。从其他页面通过主导航进入生词本时使用默认筛选。 |
| 更新与删除 | 条目内报告进度、成功和失败。更新失败时保留原掌握度并可重试。更新使词条离开当前筛选时把焦点还给搜索框。删除仍需确认，成功后焦点进入相邻词条。 |
| 历史出处 | 文章删除后保留已收藏的原句、文章名和页码快照，标明「文章已删除」，撤下不可用的回跳链接。粘贴正文只提供段落回跳。 |

## 同尺寸浏览器对照

使用真实 PDF 《How Nature Can Help Cities Breathe and Stay Cool》，通过生产阅读器收藏 `cut`、`GHGs`、`cities` 和 `cooling`，包含有释义、无释义和一词多处。以下截图来自 Windows Chrome 的生产页面。

| 状态 | 1440 × 900 | 360 × 800 |
| --- | --- | --- |
| 浅色列表 | [改造前](production-batch-4/screenshots/before-list-light-1440.png) · [改造后](production-batch-4/screenshots/after-list-light-1440.png) | [改造前](production-batch-4/screenshots/before-list-light-360.png) · [改造后](production-batch-4/screenshots/after-list-light-360.png) |
| 浅色原句 | [改造前](production-batch-4/screenshots/before-source-light-1440.png) · [改造后](production-batch-4/screenshots/after-source-light-1440.png) | [改造前](production-batch-4/screenshots/before-source-light-360.png) · [改造后](production-batch-4/screenshots/after-source-light-360.png) |
| 空生词本 | [浅色改造前](production-batch-4/screenshots/before-empty-light-1440.png) · [浅色改造后](production-batch-4/screenshots/after-empty-light-1440.png) | [深色改造前](production-batch-4/screenshots/before-empty-dark-360.png) · [深色改造后](production-batch-4/screenshots/after-empty-dark-360.png) |

首轮实拍发现，窄屏释义和掌握度并排时，较长释义被挤成多行。两个展开入口也各占一行。精修将释义移至全宽，合并入口所在操作行。320 px 下首个词条比首轮少占约 52 px。桌面引用纸面根据引文行宽收窄至最大 44 rem，词条分隔线保持整列对齐。 [首轮 320 px](production-batch-4/screenshots/first-list-dark-320.png) · [精修 320 px](production-batch-4/screenshots/after-list-dark-320.png) · [首轮桌面](production-batch-4/screenshots/first-list-light-1440.png)

## 宽度与主题

| CSS 宽度 | 浅色 | 深色 |
| --- | --- | --- |
| 1440 | [列表](production-batch-4/screenshots/after-list-light-1440.png) | [列表](production-batch-4/screenshots/after-list-dark-1440.png) · [原句](production-batch-4/screenshots/after-source-dark-1440.png) |
| 1024 | [列表](production-batch-4/screenshots/after-list-light-1024.png) | [列表](production-batch-4/screenshots/after-list-dark-1024.png) |
| 768 | [列表](production-batch-4/screenshots/after-list-light-768.png) | [列表](production-batch-4/screenshots/after-list-dark-768.png) · [原句](production-batch-4/screenshots/after-source-dark-768.png) |
| 390 | [列表](production-batch-4/screenshots/after-list-light-390.png) | [列表](production-batch-4/screenshots/after-list-dark-390.png) |
| 360 | [列表](production-batch-4/screenshots/after-list-light-360.png) | [列表](production-batch-4/screenshots/after-list-dark-360.png) · [原句](production-batch-4/screenshots/after-source-dark-360.png) |
| 320 | [列表](production-batch-4/screenshots/after-list-light-320.png) | [列表](production-batch-4/screenshots/after-list-dark-320.png) · [长标题出处](production-batch-4/screenshots/after-long-source-dark-320.png) |

[加载中](production-batch-4/screenshots/after-loading-dark-360.png) · [加载失败](production-batch-4/screenshots/after-load-error-dark-360.png) · [无匹配](production-batch-4/screenshots/after-no-results-dark-360.png) · [掌握度失败](production-batch-4/screenshots/after-update-error-dark-360.png) · [回跳还焦](production-batch-4/screenshots/after-return-dark-360.png) · [文章删除后的出处](production-batch-4/screenshots/after-deleted-source-dark-360.png)

## 测试与剩余范围

- `npm run build`、`npm run typecheck`、`npm test` 通过，14 项自动测试全部通过。Chrome 全流程验证 PDF 导入、真实提取、离线 OCR、查词、收藏、原句和原页、续读、主题与打卡。增加了词形高亮、词条更新失败与重试、跨页重复词、回跳还焦、文章删除后的原句快照断言。
- Chrome 在 1440、1024、768、390、360、320 CSS px 各验证深浅主题及展开后的内容，均无横向溢出。专项覆盖全角词形检索、完整释义、筛选后更新、取消和确认删除、真实保存、长文献标题、段落和 PDF 页级回跳。
- 专项测试用局部请求延迟验证加载中状态，用 HTTP 500 验证加载和掌握度失败。解除拦截后经真实 API 重试。仓库既有 AI 回归使用测试响应。
- 旧出处接口保留段落偏移和原句快照。句中存在多个相同词形时，本页只展示原句和真实出处，回跳仍按段落或 PDF 页处理。真实手机、Safari、屏幕阅读器和大规模词库滚动性能尚待验证。
