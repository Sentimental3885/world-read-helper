# 生产改造第一批 · 全局布局、导航与书架

**状态：已实现并复验，待本批验收。** 实施依据为确认的 Editorial Marginalia 高保真原型、[最终概念](concept.md)和此前的 UI/UX 评审。当前检出及可见 Git 历史未找到 `design-system.md` 或 `production-migration-plan.md`，本批采用原型及最终概念中的颜色、版心、字级与排版，正式规范逐条核对待补。

## 修改

- 保留居中报头和五项原导航，套用原型的 1100 px 内容框架、深浅纸色和墨绿色。阅读器入口使用原型中较紧凑的全局报头。
- 书架继续读取现有文章 API。桌面用标题与出处、进度、操作三列排布，手机让完整标题独占一行，再排进度与按钮。真实进度、难度、打卡状态、删除及阅读位置使用现有数据与流程。零进度显示「未开始」。
- 空书架突出导入与快速开始，已有内容时指南移到列表末尾。难度依据收入可用键盘展开的标签，标题、来源和操作保持原型的视觉层次。
- Hash 切换后焦点移入主内容，保留现有阅读定位和浏览器返回行为。列表操作向辅助技术提供对应文章标题。删除后的焦点回到书架标题。

## 实拍与原型对照

截图取自 Express 托管的生产构建。单篇对照用同一份 Frontiers for Young Minds 参赛 PDF，通过实际导入、正文提取、保存与滚动获得 **54%** 进度。多篇再加入两条已核验的公开外刊节选，数据经现有保存接口写入隔离数据库，并保持 API 的导入顺序。 [参赛样文与素材来源](concept.md#5-剩余问题)

| 对照 | 高保真原型 | 生产构建 |
| --- | --- | --- |
| 1440 × 900 单篇 | [原型](../concept-refinement/screenshots/after-single-light-desktop.png) | [实拍](production-batch-1/screenshots/single-light-1440.png) |
| 360 × 800 单篇 | [原型](../concept-refinement/screenshots/after-single-light-mobile.png) | [实拍](production-batch-1/screenshots/single-light-360.png) |
| 1440 × 900 多篇深色 | [原型](../concept-refinement/screenshots/after-multi-dark-desktop.png) | [实拍](production-batch-1/screenshots/multiple-dark-1440.png) |
| 360 × 800 空书架 | [原型](../concept-refinement/screenshots/after-empty-light-mobile.png) | [实拍](production-batch-1/screenshots/empty-light-360.png) |

1440 px 与 360 px 的标准书架首行起点分别约为 y=312 和 y=215，与原型一致。生产界面的难度标签保留真实依据并加了展开标识。指南为文字入口，文章顺序取决于实际导入顺序。超长标题使用现有 API 支持的长度，因此和原型的 IPCC 完整书目示例不等长。

首轮 Chrome 实拍发现 320 px 的导入入口换到独立一行，难度的默认展开三角也与标签分开。精修后收紧控件水平间距，把箭头纳入标签。320 px 首行由约 y=267 提前至 y=213，标题和导入按钮在同一区域可见。 [精修后 320 px 深色](production-batch-1/screenshots/multiple-dark-320.png)

| CSS 宽度 | 浅色多篇 | 深色多篇 |
| --- | --- | --- |
| 1440 | [截图](production-batch-1/screenshots/multiple-light-1440.png) | [截图](production-batch-1/screenshots/multiple-dark-1440.png) |
| 1024 | [截图](production-batch-1/screenshots/multiple-light-1024.png) | [截图](production-batch-1/screenshots/multiple-dark-1024.png) |
| 768 | [截图](production-batch-1/screenshots/multiple-light-768.png) | [截图](production-batch-1/screenshots/multiple-dark-768.png) |
| 390 | [截图](production-batch-1/screenshots/multiple-light-390.png) | [截图](production-batch-1/screenshots/multiple-dark-390.png) |
| 360 | [截图](production-batch-1/screenshots/multiple-light-360.png) | [截图](production-batch-1/screenshots/multiple-dark-360.png) |
| 320 | [截图](production-batch-1/screenshots/multiple-light-320.png) | [截图](production-batch-1/screenshots/multiple-dark-320.png) |

[桌面空书架](production-batch-1/screenshots/empty-light-1440.png) · [320 px 长标题](production-batch-1/screenshots/long-light-320.png) · [请求异常与重试](production-batch-1/screenshots/load-error-light-320.png)

## 验证结果

| 检查 | 结果 |
| --- | --- |
| `npm run build`、`npm run typecheck` | 通过，使用仓库配套 Node.js 24.22.3。 |
| `npm test` | 14 项通过，0 项失败。 |
| 仓库现有 Chrome 回归脚本 | 通过，传入真实出版社 PDF 和加密 PDF。覆盖提取与校对、扫描件 OCR、插图、保存、离线词典、词条出处、续读、打卡和深浅设置。AI 异常与解析走脚本的响应模拟。 [本次回归产物](../../test-results/browser-1796369658309/) |
| 第一批专项 Chrome 实测 | Chrome 158。六档宽度的深浅主题均无横向溢出。另检查空书架、真实单篇与三篇、长标题与难度展开、主题保存、指南、粘贴入口、跳过导航、浏览器后退焦点、取消及确认删除、书架真实打卡状态。请求失败通过中断列表请求触发，解除中断后用原 API 重试成功。 |

## 待后续处理

- 第二批处理阅读器正文、移动端行间批注、Alt+L 后的操作顺序、收藏提示、原页对照宽度和全屏焦点。任意 PDF 精确词位能力届时依据现有数据评估，可使用页级定位作为可靠降级。
- PDF 导入首屏、OCR 与插图校对的布局及保存错误反馈属于第三批。生词本、学习日历和指南正文保留各自的后续批次。
- 本次浏览器使用 Chrome 视口模拟，尚未进行真实手机和屏幕阅读器走查。未调用外部 AI 服务。

改动集中在前端全局壳层、书架与共享难度标签。后端 API、数据库结构、设计文档和原型均保留，未提交或推送 Git 变更。
