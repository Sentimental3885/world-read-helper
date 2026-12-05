# 生产重构第二批 · 阅读器

本批将 Editorial Marginalia 落实到生产阅读器。桌面使用页码栏、600 px 正文栏和页边批注。窄屏把批注放入正文流，在选词所在句结束后展开。标题、字号、行距和深浅主题沿用最终概念及真实用户设置。

## 实现

- **阅读与页码** · 标题最大 48 px，超过 90 字符使用较小的排版档位，长标题完整换行。难度依据按需展开。页码索引按阅读位置标示当前页，正文页码入口打开对应 PDF 原页。
- **标志性交互** · 选择原文后，正文保留选区，桌面连线对准选词所在行。批注显示真实离线词典、英文原句及来源页。窄屏批注之后接续同一段余下正文，词条收藏仍使用原段落及选区偏移。跨句选区没有单句上下文时，批注放在段末。
- **AI 与收藏** · 语境释义和长难句解析共用批注区及 PDF 入口，沿用现有同意流程。未配置密钥时显示具体原因，暂时性服务失败可重试。收藏确认及失败反馈留在批注内。
- **PDF 与键盘** · 1080 CSS px 起显示分栏对照，中等宽度使用宽版模态，760 px 及以下使用全屏原页。模态内 Tab 循环，关闭按钮和 Esc 返回触发按钮。Alt+L 将焦点移入词头，随后可用 Tab 到达批注操作。

## 最终原型与生产对比

| 状态 | 尺寸 | 已确认原型 | 生产实拍 |
| --- | --- | --- | --- |
| 浅色阅读 | 1440 × 900 | [原型](../concept-refinement/screenshots/after-reading-light-desktop.png) | [生产](production-batch-2/screenshots/reading-light-1440.png) |
| 浅色查词 | 1440 × 900 | [原型](../concept-refinement/screenshots/after-lookup-light-desktop.png) | [生产](production-batch-2/screenshots/lookup-light-1440.png) |
| 浅色 PDF 原页 | 1440 × 900 | [原型](../concept-refinement/screenshots/after-pdf-light-desktop.png) | [生产](production-batch-2/screenshots/pdf-light-1440.png) |
| 浅色阅读 | 360 × 800 | [原型](../concept-refinement/screenshots/after-reading-light-mobile.png) | [生产](production-batch-2/screenshots/reading-light-360.png) |
| 深色阅读 | 360 × 800 | [原型](../concept-refinement/screenshots/after-reading-dark-mobile.png) | [生产](production-batch-2/screenshots/reading-dark-360.png) |
| 深色查词 | 360 × 800 | [原型](../concept-refinement/screenshots/after-lookup-dark-mobile.png) | [生产](production-batch-2/screenshots/lookup-dark-360.png) · [收藏成功](production-batch-2/screenshots/saved-dark-360.png) |
| 深色 PDF 原页 | 360 × 800 | [原型](../concept-refinement/screenshots/after-pdf-dark-mobile.png) | [生产](production-batch-2/screenshots/pdf-dark-360.png) |

生产截图通过实际导入《How Nature Can Help Cities Breathe and Stay Cool》的前两页获取。在页边批注选择同一处 `cut`。生产页面按导入内容保留出版信息、插图和完整词典条目，因此开篇正文顺序、批注密度与原型节选有差异。生产的 PDF 回看使用真实页码和整页渲染，任意 PDF 的词框坐标仍待支持。

## 实拍精修

| 检查 | 首次渲染 | 精修 |
| --- | --- | --- |
| 桌面开篇 | 首段约从 y=544 开始 | 收紧阅读工具区及元信息，原版页码移入栏边。复拍约从 y=420 开始。 [首次](production-batch-2/screenshots/first-reading-light-1440.png) · [精修](production-batch-2/screenshots/reading-light-1440.png) |
| 桌面查词 | 连线指向段首，距 `cut` 所在行约 140 px | 连接线按选区首行位置计算，对接所在行。 [首次](production-batch-2/screenshots/first-lookup-light-1440.png) · [精修](production-batch-2/screenshots/lookup-light-1440.png) |
| 手机查词 | 批注在整段结束后，词头在较靠下的位置 | 批注嵌入句尾，360 px 截图中批注顶边由 y≈636 提至 y≈531，余句跟在批注后。 [首次](production-batch-2/screenshots/first-lookup-light-360.png) · [精修](production-batch-2/screenshots/lookup-light-360.png) |

## 验证结果

- **构建与单元／集成测试** · `npm run build`、`npm run typecheck`、`npm test` 通过。现有测试 14 项通过，覆盖旧库迁移、跨页出处、PDF 提取与插图、AI 结构与外发同意等场景。
- **Chrome 回归** · 仓库原有浏览器脚本通过，覆盖 PDF 导入、分栏提取、扫描件 OCR、插图校对、保存、离线查词、AI 状态、收藏回跳、重启续读、阅读打卡及深浅主题。新增检查批注后继续划词时能否关联同一段内的正确原句。AI 成功和网络异常通过测试拦截验证，未配置密钥使用真实服务器响应。 [浏览器脚本](../../test/browser-check.mjs) · [AI 成功状态，测试响应](production-batch-2/screenshots/ai-syntax-browser-test.png)
- **真实样文验证** · Windows Chrome 在 1440、1024、768、390、360、320 CSS px 下分别检查深浅主题，覆盖开篇、查词、原句、返回原页、焦点恢复和横向溢出。截图样本从可见的页内按钮打开和关闭 PDF 后，选词纵坐标在 12 组中保持一致。1024 px 下原页画布宽约 720 px，768 px 下约 682 px。
- **辅助状态** · [1024 px PDF 对照](production-batch-2/screenshots/pdf-light-1024.png) · [768 px PDF 对照](production-batch-2/screenshots/pdf-dark-768.png) · [320 px PDF 对照](production-batch-2/screenshots/pdf-dark-320.png) · [收藏错误](production-batch-2/screenshots/save-error-dark-360.png) · [AI 未配置](production-batch-2/screenshots/ai-unconfigured-light-1440.png) · [长标题](production-batch-2/screenshots/long-title-dark-320.png) · [文章不可用](production-batch-2/screenshots/article-missing-dark-320.png) · [默认使用指南](production-batch-2/screenshots/guide-dark-320.png)

## 剩余问题

- PDF 的精确词框缺少通用坐标数据。文本保有分页偏移时，以选区确定来源页。旧数据缺少跨页偏移时，以真实段落页范围提供出处。
- 真机长按选择、Safari、实际屏幕阅读器和真实有密钥的 AI 联网服务仍待验证。窄屏原页清晰度受 PDF 原始尺寸和扫描质量影响。
- 当前检出缺少 `docs/design/design-system.md` 和 `docs/design/production-migration-plan.md`。本批样式依据可访问的最终概念、原型以及已验收的全局配色和排版，正式文档逐项核对待文档可访问后补做。 [最终概念](concept.md)
