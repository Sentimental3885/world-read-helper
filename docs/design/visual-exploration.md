# Editorial Marginalia · 视觉探索

**状态：待确认。** 推荐继续打磨「杂志封面式书架」与「页边批注式阅读器」。这里的推荐用来收敛下一轮验证范围，最终布局和设计系统留待确认。 [已确认的艺术方向](art-direction.md)

[打开可操作原型](../design-exploration/index.html) · [打开 34 张实拍截图的对照页](../design-exploration/screenshots/index.html)

将本地 `docs/design-exploration/index.html` 用 Chrome 打开。顶栏可切换六套原型、各页状态和深浅主题。无需启动项目服务。截图去掉了用于比稿的切换条，保留了应用界面和相应状态。

## 共同的视觉语言

全组六案使用同一套暖纸色、铅墨正文、墨绿操作色和批注黄。英文标题、正文和原句使用仓库随附的 Spectral，中文界面用 Inter 搭配 Windows 的系统中文无衬线字体。组件共享细线、浅边界、小圆角和线性图标。原刊页码用真实数字，选区同时用下划线和底色表达。深色模式使用深松墨和浅绿，PDF 原页图片保留出版物原色。

书架和文章开篇借鉴独立杂志的单一画面重心。常态阅读控制标题与正文的比例，默认英文正文为 20 px / 1.72，桌面正文上限约 64–66 `ch`。当用户主动回看原页时，页码及分栏对齐服从出处定位。书架的封面、正文的留白、工作台的密度由任务决定，三处沿用共同的字体、色彩和控件。

## 内容与数据

六套原型使用同一篇 *How Nature Can Help Cities Breathe and Stay Cool*。题目、刊名、出版日期、原文和原页来自 Frontiers for Young Minds 及仓库中的参赛 PDF。正文是校对后的第 1–2 页节选，保留原文跨页处，省略作者履历与旁栏术语。原页查看直接呈现 PDF 转出的第 1 页和第 2 页。书架、文章开篇和正文全部用无配图构图。 [样文原刊](https://kids.frontiersin.org/articles/10.3389/frym.2026.1756258) · [出版方 PDF](https://www.frontiersin.org/articles/10.3389/frym.2026.1756258/pdf)

以独立内存库运行现有应用导入第 1–2 页，实际打开第 2 页包含 `cut` 的段落并收藏，记录应用返回的 **54% 阅读进度**、**进阶**难度、**生疏**掌握度、词典释义、原句及原版第 2 页。首次打开状态沿用应用内置《快速开始》。释义卡中的「减少、降低」按原句人工摘出。句子解析为人工整理的静态示例，界面注明来源。全部原型共享同一份数据，不接入个人学习库。

## 书架

| 方案 | 构图与决定 | 优势与不足 | 业务适配 |
| --- | --- | --- | --- |
| **L1 杂志封面** | 宽幅墨绿色面承载刊名、三行长标题、进度与继续阅读。窄栏承载作者、出版时间、页范围和快速开始。移动端依原顺序下叠。 | 无图时仍有一眼可见的画面重心，三行断句可读，右侧出处保留编辑层次。色面占用较多屏高，360 px 下快速开始通常要往下滑。 | 适合以一篇正在读的文章打开书架，也适合参赛演示。未来文章较多时，需要验证封面和文章索引之间的空间分配。 |
| **L2 编辑目录** | 将文章、来源难度、进度排成三列书目。标题在左，文字大小区分题目和出版信息。手机按单条记录重排，保留可扫读的刊名和进度。 | 信息最容易比较，长标题没有被卡片裁切。当前只有一篇真实文章，桌面表尾明显偏空，第一眼的独特性弱于封面。 | 更适合以多篇文章为日常、经常比较来源和进度的书架。多篇真实数据尚待验证。 |
| **L3 个人阅读室** | 首位呈现上次读到的文章、原句和进度。右侧生词索引显示已收藏的 `cut`，能回到原句和原页。原句下是续读主操作。 | 续读与回顾关系最清楚，纸面占比高，阅读气质自然。收藏栏的信息价值取决于是否已有学习记录。手机上收藏内容排在续读之后。 | 适合回访者的日常书架。首次打开时转为导入与指南，有记录后才呈现原句和收藏区域。 |

![杂志封面式书架，桌面实拍](../design-exploration/screenshots/library-cover-desktop.png)

| 方案 | 已有文章 | 首次打开 |
| --- | --- | --- |
| L1 杂志封面 | [桌面](../design-exploration/screenshots/library-cover-desktop.png) · [手机](../design-exploration/screenshots/library-cover-mobile.png) | [桌面](../design-exploration/screenshots/library-cover-empty-desktop.png) · [手机](../design-exploration/screenshots/library-cover-empty-mobile.png) |
| L2 编辑目录 | [桌面](../design-exploration/screenshots/library-directory-desktop.png) · [手机](../design-exploration/screenshots/library-directory-mobile.png) | [桌面](../design-exploration/screenshots/library-directory-empty-desktop.png) · [手机](../design-exploration/screenshots/library-directory-empty-mobile.png) |
| L3 个人阅读室 | [桌面](../design-exploration/screenshots/library-room-desktop.png) · [手机](../design-exploration/screenshots/library-room-mobile.png) | [桌面](../design-exploration/screenshots/library-room-empty-desktop.png) · [手机](../design-exploration/screenshots/library-room-empty-mobile.png) |

## 阅读器

| 方案 | 构图与决定 | 优势与不足 | 业务适配 |
| --- | --- | --- | --- |
| **R1 沉浸阅读** | 居中单列，正文周围留白。桌面释义浮层贴着词，优先显示简义、词典和收藏。原页用居中对话框，手机出现短底部面板。 | 最容易把注意力放到长文。浮层在选词附近，但会盖住之后的几行正文。原页打开时先看材料，再回到正文。 | 适合轻量阅读、低频查词和低频回看原页。持续并排校对时需要更充足的对照空间。 |
| **R2 页边批注** | 正文偏左，右边留出可容纳当前辅助内容的空间。选区所在行与右侧批注顶部通过细线对齐，卡片显示义项、原句、原版页码和收藏。主动回看时，右栏让位给同页 PDF。手机用同一顺序的底部面板。 | 最明确地把英文正文、中文解释和原版出处放在一个视野。常态右侧偏轻，但这给正文留出了阅读余量。手机底部释义仍会覆盖后续行。 | 最贴近外刊精读的高频动作。日常阅读与主动双栏对照之间切换顺畅。 |
| **R3 专业工作台** | 桌面左索引、中正文、右工具，原页打开后在右侧扩宽。手机把文内导航、查词和解析集中成一条工具行，原版从顶端工具进入。 | 原页、释义和解析入口最好找，适合频繁切换。分栏工具持续可见，首屏注意力较分散。手机工具行将首段推迟约 55 px。 | 适合作为主动精读或校对场景的空间参考。实际 PDF 导入、OCR 和逐页校对页在本阶段没有新建。 |

![页边批注式阅读器，桌面释义实拍](../design-exploration/screenshots/reader-marginal-lookup-desktop.png)

| 方案 | 正常阅读 | 划词释义 | PDF 原页 |
| --- | --- | --- | --- |
| R1 沉浸阅读 | [桌面](../design-exploration/screenshots/reader-quiet-desktop.png) · [手机](../design-exploration/screenshots/reader-quiet-mobile.png) | [桌面](../design-exploration/screenshots/reader-quiet-lookup-desktop.png) · [手机](../design-exploration/screenshots/reader-quiet-lookup-mobile.png) | [桌面](../design-exploration/screenshots/reader-quiet-original-desktop.png) · [手机](../design-exploration/screenshots/reader-quiet-original-mobile.png) |
| R2 页边批注 | [桌面](../design-exploration/screenshots/reader-marginal-desktop.png) · [手机](../design-exploration/screenshots/reader-marginal-mobile.png) | [桌面](../design-exploration/screenshots/reader-marginal-lookup-desktop.png) · [手机](../design-exploration/screenshots/reader-marginal-lookup-mobile.png) | [桌面](../design-exploration/screenshots/reader-marginal-original-desktop.png) · [手机](../design-exploration/screenshots/reader-marginal-original-mobile.png) |
| R3 专业工作台 | [桌面](../design-exploration/screenshots/reader-desk-desktop.png) · [手机](../design-exploration/screenshots/reader-desk-mobile.png) | [桌面](../design-exploration/screenshots/reader-desk-lookup-desktop.png) · [手机](../design-exploration/screenshots/reader-desk-lookup-mobile.png) | [桌面](../design-exploration/screenshots/reader-desk-original-desktop.png) · [手机](../design-exploration/screenshots/reader-desk-original-mobile.png) |

| 深色模式 | 1440 × 900 | 360 × 800 |
| --- | --- | --- |
| L1 杂志封面 | [桌面](../design-exploration/screenshots/library-cover-dark-desktop.png) | [手机](../design-exploration/screenshots/library-cover-dark-mobile.png) |
| R2 页边批注 | [桌面释义](../design-exploration/screenshots/reader-marginal-dark-desktop.png) | [手机释义](../design-exploration/screenshots/reader-marginal-dark-mobile.png) |

## 基于实拍的精修

| 第一轮发现 | 精修后与复验结果 |
| --- | --- |
| 封面标题断成四行，`Can Help` 单独成行，打散了句意。右栏又用大字重复刊名。 | 将标题按三段语义断行，保留小范围自然重排。1440 px 下标题块由 294 px 降到 218 px，360 px 下由约 159 px 降到 105 px。右栏换为作者、真实出版日期和页范围。 |
| 目录的列名与进度区重复显示「阅读进度」，手机正常状态则确实需要该标签。 | 桌面保留表头和右对齐百分比，手机恢复内联标签，保持同一数据在两端都能识读。 |
| 沉浸式和批注式查词在桌面都像右侧小卡，区别不足。手机上的三个阅读器也近似同一页。 | R1 改成锚定选词的简释浮层，手机底部面板约 245 px。R2 用细线、原句和共同页码连接正文与批注，手机面板约 318 px。R3 手机保留可操作的文内导航、查词和解析工具行。 |
| 原页状态中无法从截图看出此前关注的词，右栏容易像独立预览。 | 桌面主动对照保留正文里的 `cut` 标记。关闭原页回到打开前的释义态及入口。360 px 下原页用原生模态表层，键盘焦点抽测没有进入背景。 |

最终回看了全部 34 张截图。六案均以真实标题、排版、分隔线和任务信息建立层级。360 px 下三套释义中，所选词的中心点都在面板上方、可见且可命中。这项结果适用于所测样文和字号。

## 推荐与下一轮待确认

**书架优先验证 L1，阅读器优先验证 R2。** L1 在只有一篇文章且没有配图时，依然用标题和墨绿的主次关系建立第一印象。R2 把这一份编辑感延续进实际使用，最有辨识度的画面是学习者选中的词、原句、中文释义和原页同时可查。L3 的续读位置和真实原句有保留价值，下一轮可验证能否把这些信息并入封面旁的出处区域。R3 的共同页码和并排对照适合用于用户主动回看原版，以及后续导入校对版式。

待确认的是首屏是否采用 L1 的封面比重，以及 R2 的批注区应保留多少横向空间。若更重视每天打开后的续读速度，L3 仍是书架的有效备选。方向确认后再建立可复用规范。

## 已验证与边界

- Windows Chrome 实际渲染，桌面 **1440 × 900**、移动视口 **360 × 800**，截图均为同尺寸 PNG。六个默认原型、三个书架空态、三种阅读器的释义和原页状态，以及推荐组合的深色模式均已查看。两个视口下抽测页面没有横向溢出，Spectral 和 Inter 的本地字体文件正常加载。
- 操作抽测包含原型切换、空书架到指南、续读到第 2 页、鼠标拖选 `cut`、切换真实词典内容、预览收藏、阅读字号、句子成分高亮、翻阅原版第 1–2 页，以及关闭原页后返回释义并恢复焦点。手机视口另测了触摸模拟下的原页入口与工作台文内导航。
- 原型展示导入 PDF、粘贴正文、收藏、原页、解析与打卡等产品术语和入口。文件处理、OCR、在线 AI、持久化收藏、生产续读、完整生词本和打卡日历仍由现有应用负责。预览收藏和打卡状态仅在当前原型内生效。
- 尚未验证真实手机长按选词、iOS Safari 或其他浏览器、系统放大和屏幕阅读器、完整书架的大规模条目、其他 PDF 的极端页型、异常网络，以及实际 AI 生成、撤回授权和错误状态。PDF 原页在 360 px 以整页查看适配，小字可通过「查看大图」进一步阅读。

## 素材署名

样文由 Jessica Page、Haozhi Pan、Zipan Cai、Cong Cong、Rui Shi、Stephan Barthel、Patrik Thollander、Johan Colding 和 Zahra Kalantari 撰写，发表于 2026 年 *Frontiers for Young Minds*，DOI `10.3389/frym.2026.1756258`。版权及许可见出版方说明。原页图按原样渲染，正文节选仅调整分段和显示格式，释义为应用本地词典及人工语境整理。 [原刊署名和 CC BY 许可](https://kids.frontiersin.org/articles/10.3389/frym.2026.1756258#article-information) · [ECDICT 词典](https://github.com/skywind3000/ECDICT)

Inter 与 Spectral 沿用项目本地字体，附带各自的 SIL Open Font License。 [Inter 许可](../design-exploration/assets/OFL-Inter.txt) · [Spectral 许可](../design-exploration/assets/OFL-Spectral.txt)
