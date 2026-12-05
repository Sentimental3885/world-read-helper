# Editorial Marginalia · 最终概念精修

**状态：待审美确认。** 全局延续 Editorial Marginalia，以 Quiet Sophistication 为准。书架沿用原版应用的报头、导入入口和文章行。阅读器保留 Trace 的页码、出处和批注连线，把视觉重心交还给长期阅读中的正文。 [艺术方向](art-direction.md) · [视觉探索](visual-exploration.md) · [创意探索](creative-direction.md)

[打开可操作原型](../concept-refinement/index.html) · [标志性交互演示](../concept-refinement/index.html?page=reader&demo=1) · [查看浏览器实拍对照](../concept-refinement/compare.html)

用 Chrome 打开本地原型，顶栏可切换页面、书架样本和主题。「交互演示」会直接定位到参赛样文第 2 页。无需启动服务。截图隐藏预览顶栏，以便同尺寸对比。

## 1. 设计决策

| 决策 | 定向精修 |
| --- | --- |
| 书架沿用原版的信息组织 | 保留居中报头和原有主导航。保留「我的书架」、篇数、导入 PDF、粘贴正文和逐篇操作的顺序。报头收紧，内容仍在原有的 1100 px 框架中。 |
| 标题优先，阅读状态紧随其后 | 文章标题使用 Spectral 600，桌面约 29 px，360 px 下为 22 px。英文自然换行，标题保持完整。刊名、PDF 或粘贴正文类型与难度放在同一元信息行。进度列和操作列在桌面对齐，手机按标题、元信息、进度和操作的顺序重排。 |
| 有图、无图共享结构 | 空书架突出导入和《快速开始》。已有文章时，指南退到列表之后。单篇使用同一行式结构，多篇纵向增行。超长书目也独立成行，进度与操作保有空间。书架各状态都无需加载图片。 |
| 正文与批注的视觉重量 | 正文默认 Spectral 20 px，行距 1.72，桌面正文栏宽 600 px。标题在大屏上限 48 px。页码索引作为小尺度入口，按当前阅读位置更新。批注词头从原 Trace 的 76 px 收到 34 px，批注带一条 2 px 墨绿边线，淡底与正文保持接近。 |
| 同一处进行释义、解析和原页定位 | 三个视图共享词头、页码、内容区和操作区。选择句法成分只标亮对应短语。核对原页先在同一位置看实测词位的局部，随后可展开整页。收藏在同一处显示确认。 |
| 深浅主题都以阅读为先 | 浅色沿用暖纸 #F8F5ED、墨绿 #295C4D、浅批注纸 #EFEDE3 和定位黄 #EAD9A8。深色用深松墨 #222922、浅绿 #B2D2BD、深批注纸 #2C382F 和定位黄 #D4BB73。PDF 原页图像沿用出版物原色。 |

参考 Readwise Reader 把字号、间距和主题留给按需调整，也参考 iA Writer 将注意力集中于当前句段。这里保留窄屏完整正文流。释义插入所选句之后，原版整页才使用模态层。 [Readwise Reader 外观文档](https://docs.readwise.io/reader/docs/faqs/appearance) · [iA Writer Focus Mode](https://ia.net/writer/support/editor/focus-mode?tab=mac)

## 2. Signature Experience

1. **划选或点按 `cut`。** 正文中的词保留在原位，细连线从正文栏边缘连接批注，键盘焦点进入词头。移动端批注在原句下方展开，正文保持可滚动。
2. **看语境和原句。** 面板解释「减少、降低」，下方重现英文原句。可以切到同框的本地词典或静态 AI 解析。选择解析短语时，只在正文相应位置标记该短语。
3. **核对 PDF。** 在同一批注里查看真实原版局部。局部与整页都框出原 PDF 第 2 页的 `cut`。整页支持翻回第 1 页，关闭后恢复「查看整页」的键盘焦点。
4. **收藏，并继续阅读。** 收藏按钮就地变成「已收藏」。选择「继续阅读」关闭批注并将焦点还给所选词。预览生词本保存词条、原句和第 2 页出处，可再回到原段。

![定位原句与 PDF 局部的桌面实拍](../concept-refinement/screenshots/after-source-light-desktop.png)

## 3. 同尺寸实拍

| 状态 | 1440 × 900 | 360 × 800 |
| --- | --- | --- |
| 原版书架 → 精修单篇 | [前](../concept-refinement/screenshots/before-shelf-desktop.png) · [后](../concept-refinement/screenshots/after-single-light-desktop.png) | [前](../concept-refinement/screenshots/before-shelf-mobile.png) · [后](../concept-refinement/screenshots/after-single-light-mobile.png) |
| 前期 L1 → 精修单篇 | [前](../concept-refinement/screenshots/before-l1-desktop.png) · [后](../concept-refinement/screenshots/after-single-light-desktop.png) | [前](../concept-refinement/screenshots/before-l1-mobile.png) · [后](../concept-refinement/screenshots/after-single-light-mobile.png) |
| Trace → 精修开篇 | [前](../concept-refinement/screenshots/before-reading-desktop.png) · [后](../concept-refinement/screenshots/after-reading-light-desktop.png) | [前](../concept-refinement/screenshots/before-reading-mobile.png) · [后](../concept-refinement/screenshots/after-reading-light-mobile.png) |
| Trace → 精修释义 | [前](../concept-refinement/screenshots/before-lookup-desktop.png) · [后](../concept-refinement/screenshots/after-lookup-light-desktop.png) | [前](../concept-refinement/screenshots/before-lookup-mobile.png) · [后](../concept-refinement/screenshots/after-lookup-light-mobile.png) |
| Trace → 精修原版局部 | [前](../concept-refinement/screenshots/before-source-desktop.png) · [后](../concept-refinement/screenshots/after-source-light-desktop.png) | [前](../concept-refinement/screenshots/before-source-mobile.png) · [后](../concept-refinement/screenshots/after-source-light-mobile.png) |
| 深色书架 | [多篇](../concept-refinement/screenshots/after-multi-dark-desktop.png) · [超长标题](../concept-refinement/screenshots/after-long-dark-desktop.png) | [多篇](../concept-refinement/screenshots/after-multi-dark-mobile.png) · [超长标题](../concept-refinement/screenshots/after-long-dark-mobile.png) |
| 深色阅读 | [正常](../concept-refinement/screenshots/after-reading-dark-desktop.png) · [释义](../concept-refinement/screenshots/after-lookup-dark-desktop.png) · [原页](../concept-refinement/screenshots/after-pdf-dark-desktop.png) | [正常](../concept-refinement/screenshots/after-reading-dark-mobile.png) · [释义](../concept-refinement/screenshots/after-lookup-dark-mobile.png) · [原页](../concept-refinement/screenshots/after-pdf-dark-mobile.png) |

单篇对照使用同一篇文章及 54% 进度。原版应用通过隔离的内存库重新导入参赛 PDF 取景。前期 L1 一并保留作参照。开篇对照均从第 1 页开始，释义和来源对照均使用第 2 页同一原句。精修图采用实际续读滚动位置，因此活动状态的视口起点和原 Trace 的开篇式构图有所不同。完整图库另含空书架、浅色多篇、超长标题和收藏状态。 [打开对照图库](../concept-refinement/compare.html)

## 4. 实拍精修与验证

- **首轮开篇。** 阅读器沿用书架报头高度，读到首段的起点约 y=531，晚于 Trace 的 y=501。精修后单独缩小阅读器报头，标题从三行收为两行，正文仍为 20 px。复拍桌面首段约从 y=429 开始，360 px 的开篇约从 y=376 开始。 [首轮桌面](../concept-refinement/screenshots/refine-first-reading-desktop.png) · [复拍桌面](../concept-refinement/screenshots/after-reading-light-desktop.png)
- **首轮窄屏续读。** 顶栏下面切到上一段的半行，抢占选词上下文。调整锚点与顶栏的间距后，360 px 下原句从顶栏下方完整起读，批注始于所选句下方。深色原版局部下，收藏按钮底缘从约 y=527 提前到约 y=463，下一段仍在视口内。 [首轮深色手机](../concept-refinement/screenshots/refine-first-source-mobile.png) · [复拍深色手机](../concept-refinement/screenshots/after-source-dark-mobile.png)
- **书架后验。** 1440 px 下精修篇目列表从约 y=310 开始，原版约为 y=396。用实际三篇文章和一条超长出版物书目检查行高。320、360、768、1024、1060、1440 px 的空、单篇、多篇、长标题及原页局部状态无横向溢出，书架无图片元素。 [空书架](../concept-refinement/screenshots/after-empty-light-mobile.png) · [长标题](../concept-refinement/screenshots/after-long-light-mobile.png)
- **完整流程。** Windows Chrome 在桌面浅色、桌面深色、移动视口浅色、移动视口深色各跑通一次。桌面实测鼠标拖选，移动为触摸模拟点词。四组测试从选词到局部对照、整页返回、收藏后继续阅读，记录的词位纵坐标变动均为 0 CSS px。Tab 焦点未进入整页模态的背景。字号可调到 24 px，行距可调到 1.85。
- **文字对比度抽测。** 浅色正文／纸面 13.28∶1，次要文字 6.31∶1，主按钮文字 7.56∶1。深色分别为 12.40∶1、8.20∶1、9.17∶1。深浅批注正文对辅助背景分别为 12.33∶1、10.19∶1。数值覆盖这几组颜色，控件全量与辅助技术仍待验证。

## 5. 剩余问题

- 该原型固定使用参赛稿的两页、词典记录和已测的 `cut` 坐标。任意 PDF 的词位匹配、扫描件、跨栏句与长释义、真实手机长按选词、Safari 和真实屏幕阅读器仍待验证。
- AI 解析为静态示例，收藏、删除和打卡只影响当前预览。生产的导入、OCR、在线解释和学习库保持原有路径。预览续读回到已验证的样文位置，连续阅读中的跨会话进度仍由现有应用承担。
- 书架补充真实公开外刊的粘贴节选。长标题状态额外加入真实 IPCC 书目信息作为排版测试，它与已导入文章区分计数。后续还需抽样更大规模的书库、带长链接和中英混排标题的用户文档。 [参赛样文及许可](https://kids.frontiersin.org/articles/10.3389/frym.2026.1756258) · [原版素材与两条补充文本来源](creative-direction.md#内容与素材) · [IPCC 报告页面](https://www.ipcc.ch/report/sixth-assessment-report-cycle/2023/)

本轮新增独立原型和截图，沿用前期的真实样本与原页素材。此前全部原型和生产页面保留原状。确认这版概念后再进入 Design System 阶段。
