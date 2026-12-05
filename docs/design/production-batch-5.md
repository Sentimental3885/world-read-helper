# 生产改造第五批 · 学习日历与使用指南

日历采用月表与当日阅读目录。指南沿用「快速开始」入口，以导入、阅读、复习和打卡组织操作。两页继续使用已确认的暖纸、墨绿、Spectral、结构线及深浅主题。

[设计系统](design-system.md) · [迁移计划](production-migration-plan.md) · [日历代码](../../src/LearningPages.tsx) · [指南代码](../../src/GuidePage.tsx) · [共用排版控件](../../src/ReadingSettings.tsx)

## 修改与实测

| 检查点 | 实现和可观察结果 |
| --- | --- |
| 月表层级 | 用周分隔线代替逐格描边。今天有文字标记及 `aria-current`，选中日有单独边线及状态，打卡格显示真实篇数。月汇总显示实际读完篇数和有记录的天数。 |
| 按日期查阅 | 对照显示所选日期、星期及文章目录。英文标题完整换行，来源单独成行。窄屏按月表、当日目录的顺序排列。 |
| 键盘与回退 | Tab 进入选中日期，方向键按天或周移动，PageUp 和 PageDown 翻月，Home 和 End 到本周可见的首尾日期。回到今天、跨月移动和浏览器后退保留对应日期与焦点。日历从服务端日期判断今天。 |
| 请求状态 | 切月时保留月表和正在查阅的日期，载入与错误显示在当日目录。新请求未完成时停止显示上一月的统计与记录。失败可以就地重试。 |
| 快速开始 | PDF 导入和粘贴正文位于首屏。四个条目指向实际学习路径，原有指南正文仍可展开。排版、主题和 AI 同意沿用同一套真实设置。 |
| 打卡及重新打开 | 正文「读完并打卡」继续写入既有阅读记录。读完链接直达该日，目录文章继续沿用既有阅读位置。指南使用原内置文章入口。 |

## 浏览器前后对照

截图在隔离学习库中实拍。日历使用同一篇真实参赛 PDF 与一篇长标题的粘贴正文，通过生产阅读器完成打卡。今天由配置为 Asia/Shanghai 的服务端返回，Chrome 验证环境另设为 America/Los_Angeles。

| 状态 | 1440 × 900 | 360 × 800 |
| --- | --- | --- |
| 当日有打卡 | [改造前](production-batch-5/screenshots/before-calendar-light-1440.png) · [改造后](production-batch-5/screenshots/after-calendar-light-1440.png) | [改造前](production-batch-5/screenshots/before-calendar-light-360.png) · [改造后](production-batch-5/screenshots/after-calendar-light-360.png) |
| 空日历 | [改造前](production-batch-5/screenshots/before-empty-calendar-light-1440.png) · [改造后](production-batch-5/screenshots/after-empty-calendar-light-1440.png) | [改造前](production-batch-5/screenshots/before-empty-calendar-light-360.png) · [改造后](production-batch-5/screenshots/after-empty-calendar-light-360.png) |
| 快速开始 | [改造前](production-batch-5/screenshots/before-guide-light-1440.png) · [改造后](production-batch-5/screenshots/after-guide-light-1440.png) | [改造前](production-batch-5/screenshots/before-guide-light-360.png) · [改造后](production-batch-5/screenshots/after-guide-light-360.png) |

首轮月表的今天、日期数字和篇数在窄屏分成三行，当日目录在 360 px 下约从 y=559 开始。精修让窄屏的「今」与数字同排，保留真实篇数的独立一行，精简月表的垂直间距，复拍目录从 y≈525 开始。桌面将星期与日期数字左对齐，恢复文章链接的可见线索。 [首轮 360 px](production-batch-5/screenshots/first-calendar-light-360.png) · [精修 360 px](production-batch-5/screenshots/after-calendar-light-360.png) · [精修桌面](production-batch-5/screenshots/after-calendar-light-1440.png)

指南首轮在移动端完整展开原说明，首个操作步骤随之偏低。精修把原说明做成可展开概览，360 px 下「导入 PDF」从原版约 y=517 提前至 y≈181，首个步骤约从 y=293 开始。 [首轮指南](production-batch-5/screenshots/first-guide-dark-360.png) · [精修指南](production-batch-5/screenshots/after-guide-dark-360.png)

## 宽度与主题

| CSS 宽度 | 日历 | 指南 |
| --- | --- | --- |
| 1440 | [浅色](production-batch-5/screenshots/after-calendar-light-1440.png) · [深色](production-batch-5/screenshots/after-calendar-dark-1440.png) | [浅色](production-batch-5/screenshots/after-guide-light-1440.png) · [深色](production-batch-5/screenshots/after-guide-dark-1440.png) |
| 1024 | [浅色](production-batch-5/screenshots/after-calendar-light-1024.png) · [深色](production-batch-5/screenshots/after-calendar-dark-1024.png) | [浅色](production-batch-5/screenshots/after-guide-light-1024.png) · [深色](production-batch-5/screenshots/after-guide-dark-1024.png) |
| 768 | [浅色](production-batch-5/screenshots/after-calendar-light-768.png) · [深色](production-batch-5/screenshots/after-calendar-dark-768.png) | [浅色](production-batch-5/screenshots/after-guide-light-768.png) · [深色](production-batch-5/screenshots/after-guide-dark-768.png) |
| 390 | [浅色](production-batch-5/screenshots/after-calendar-light-390.png) · [深色](production-batch-5/screenshots/after-calendar-dark-390.png) | [浅色](production-batch-5/screenshots/after-guide-light-390.png) · [深色](production-batch-5/screenshots/after-guide-dark-390.png) |
| 360 | [浅色](production-batch-5/screenshots/after-calendar-light-360.png) · [深色](production-batch-5/screenshots/after-calendar-dark-360.png) | [浅色](production-batch-5/screenshots/after-guide-light-360.png) · [深色](production-batch-5/screenshots/after-guide-dark-360.png) |
| 320 | [浅色](production-batch-5/screenshots/after-calendar-light-320.png) · [深色](production-batch-5/screenshots/after-calendar-dark-320.png) | [浅色](production-batch-5/screenshots/after-guide-light-320.png) · [深色](production-batch-5/screenshots/after-guide-dark-320.png) |

[跨月键盘状态](production-batch-5/screenshots/after-keyboard-dark-360.png) · [从阅读器后退还焦](production-batch-5/screenshots/after-return-dark-360.png) · [切月加载](production-batch-5/screenshots/after-loading-dark-320.png) · [切月失败](production-batch-5/screenshots/after-error-dark-320.png) · [指南排版](production-batch-5/screenshots/after-guide-settings-light-360.png)

## 测试结果

- `npm run build`、`npm run typecheck`、`npm test` 通过，14 项自动测试全部通过。
- 仓库 Chrome 全流程回归通过。新增当前日期标记、方向键移动、真实打卡文章回跳还焦，以及指南入口、主题与 AI 设置断言。此前批次的导入、离线 OCR、PDF、收藏、续读与打卡也通过。 [浏览器测试](../../test/browser-check.mjs)
- 专项验证覆盖 1440、1024、768、390、360、320 CSS px 和深浅主题，两页均无横向溢出。检查了空记录、长标题、闰日跨月、非法日期回退、回到今天、附带日期的深链接、指南入口和排版偏好保存。
- 月份请求延迟与 HTTP 500 由浏览器拦截注入，解除拦截后使用生产接口加载。打卡数据、日期归属、指南正文及设置走真实业务路径。

## 已知限制

- 日历按现有规则展示已读完的文章。后台跨午夜时长期停留在同一页面的情况还需专项验证。
- 本轮使用 Chrome 的 CSS 视口与键盘。真实移动设备、Safari 和实际屏幕阅读器仍待验证。

第五批实现、实拍和回归均已完成，待最终验收。
