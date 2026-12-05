# Editorial Marginalia · 创意方向精修

**审美决策待确认。** 本轮建议优先选择 **B · 引文坐标（Digital Marginalia）**。A 的通栏封面有更强的开场，B 的辨识度来自外刊学习中反复发生的动作：同一个词能在正文、释义、原版和生词本中被找到。

[可操作原型](../creative-exploration/index.html) · [桌面及移动 Before / After](../creative-exploration/compare.html) · [原始六套 Baseline](../design-exploration/index.html)

用 Chrome 打开原型的本地 HTML，无需启动应用服务。顶栏可在两种方向间切换。用书架的「继续阅读」进入第 2 页，再拖选正文中的 `cut`，或直接点词进入。

## 1. 对 Baseline 的批评

重读了已交付的会话内 UI/UX Design Review、[艺术方向](art-direction.md)与[视觉探索报告](visual-exploration.md)。用 Windows Chrome 重新打开六套原型，检查了 1440 × 900 和 360 × 800 的实际画面，另复看三套阅读器的释义与原页。 [Baseline 截图目录](../design-exploration/screenshots/index.html)

| Baseline | 浏览器里的具体表现 | 对视觉上限的影响 |
| --- | --- | --- |
| 杂志封面 | 左侧绿块、右侧出处摘要、上方再叠一层「我的书架」。真实标题已经有三行节奏，绿块本身仍像被装进业务页面的大卡片。 | 封面色块与页面边界、目录和刊物内容缺少贯通关系。第一眼记住的是墨绿色块，而很难只凭构图认出产品。 |
| 编辑目录 | 真实单篇状态下，题目、来源、进度三列之间是大段横向空白，条目之后紧接低对比的指南行。 | 网格主要承担对齐，未在主次条目之间建立节奏。它的秩序适合浏览大量内容，但该状态的首屏没有形成有力的视觉动作。 |
| 个人阅读室 | 文章标题和原句构成自然的左侧顺序。右侧「生词本」显示 `cut`，但和原句引用之间没有共同标记或实际页码结构。 | 续读任务清楚。拿掉文案后，仍近似常规主内容与右栏小部件的组合。 |
| 沉浸阅读 | 桌面首段从约 y=570 开始，顶栏、来源、标题、元数据和页码分层均匀。浮层在词下打开，覆盖随后几行。 | 版式安静但力度接近，正常态与许多排得整齐的在线文章相像。释义出现时主要改变容器位置。 |
| 页边批注 | 桌面释义卡宽 274 px，细线把它与正文连起来。核对原页后能看第 2 页，仍要自行在版面找 `cut`。 | 连接线表达了「这里有辅助内容」，尚未表达「这一处就是同一句的出处」。它接近成熟阅读器里常见的注释栏。 |
| 专业工作台 | 正文两侧都布置工具。右栏由工具切到释义时，顶部固定在版心上沿，与所选词约差一个标题块。 | 像组织得很好的文献工具，视觉关系却更像三栏面板。尤其在窄屏，工具带来了更长的正文入口。 |

暖底、衬线、一个深绿矩形与几条细线这组组合，本身可在许多生成式编辑网页里复现。原稿的字号与行距已经可读。需要打破的是每一块都以相近力度出现的构图习惯，以及释义停留在看得见、但定位不到出版原件的层次。

## 2. 参考研究与转译

| 参考 | 观察的手法 | 对本产品的转译 |
| --- | --- | --- |
| **The Gentlewoman Library** | 主选人物故事突出，随后进入可浏览的长目录。编辑选择与归档用两种阅读速度组织。 | 书架只给一篇真实续读文章封面权重，已导入的其余文章保持目录密度。书架项少时也保留导入与指南的清楚入口。 [独立杂志资料库](https://thegentlewoman.co.uk/library/) |
| **Niccolò Miranda 的 The Paper Portfolio** | Awwwards 案例展示了巨型排字与小号栏文在同一版面形成尺度冲突，纸刊主题贯穿画面。 | A 把尺寸差放在正文标题与整齐的目录之间。以真正的原刊图承担第二焦点。交互使用正常纵向阅读和按需显示。 [Awwwards 年鉴案例](https://assets.awwwards.com/awards/gallery/2023/07/HOT-RIGHT-NOW-BOOK-2023.pdf#page=117) |
| **Josef Müller-Brockmann 的 Musica Viva 系列** | 海报在秩序内部调整网格比例与色面。构成张力来自模块位置和比例，信息按清楚的层级出现。 | B 的左侧页码只对应实际页序，正文、页码和批注在功能轴上对齐。C 把这种逻辑推进为密度可变的文献目录。 [大阪中之岛美术馆展览](https://nakka-art.jp/en/exhibition-post/sib-2024-en/) · [Poster House 馆藏研究](https://posterhouse.org/blog/collecting-swiss-posters/) |
| **Readwise Reader** | 重排文本、原 PDF 和 Notebook 分担阅读、核对和归档，原件版面与文本流各自保留。 | 阅读正文保持字级和栏宽。对照时先在同一位置看真实局部，再自主展开整页，收藏保留重排句和原版位置。 [Readwise PDF 文档](https://docs.readwise.io/reader/docs/faqs/pdfs) |

## 3. 三个创意方向

### A · 通栏刊页 / Award-Winning Editorial

剧场感集中在书架的一次开场。大字从出版物内部的引用变成组织整个页面的标题。深底横贯视口，真实首刊插图伸到右缘，下面直接转入浅纸目录。桌面标题约 88 px，三行按语义断开。原刊图是查看 PDF 原版第 1 页的入口。没有图时，原位置由作者、刊名、时间与原版链接构成可用的引文页。

阅读器保留夸张的封面式标题进入正文的节奏。释义出现时插入一段深绿宽幅刊页，左为词头，右为原句或原版证据。打开时不覆盖正文，代价是将后续正文向下推。颜色以深林墨 `#102E25`、纸白 `#F4F1E9`、铅墨 `#1D2A23`、刊页绿 `#153A2E` 和青黄 `#E4EB92` 组织。英文沿用 Spectral，界面沿用 Inter 和系统中文字体。

```text
书架   ━ 全宽刊页  [大标题 × 真实原刊图] ━   其余文章
阅读   左对齐正文   [原句] / [通栏词头、溯源、收藏] / 继续读
```

[A 书架](../creative-exploration/index.html?concept=press&page=library) · [A 阅读器](../creative-exploration/index.html?concept=press&page=reader&state=lookup) · [A 无配图验证](../creative-exploration/screenshots/press-library-no-art-mobile.png)

### B · 引文坐标 / Digital Marginalia

把阅读痕迹做成产品自己的图形。书架右侧摆的是实际读过的词、原句和原版页码。阅读器用真实页序、文章行和证据边签建立空间关系。正文的黄色标记、批注边签和原版里同一个词的实测框保持视觉连续。收藏后边签由黄变绿，和「已收藏至生词本」文字共同确认状态。

标题和词头之间形成两个明确尺度。正文限制在 630 px，默认 Spectral 20 px / 34 px。中文释义贴在词头基线附近，标签和工具靠 Inter 与系统中文字体维持识读。暖纸 `#F7F3E7`、正文铅墨 `#192A21`、深图书绿 `#193C2F`、证据纸 `#EEE8D7`、标注黄 `#E9C95E` 承担明确的阅读角色。

```text
书架   [续读标题和进度]  ─┐ [上次划词 / 原句]   余下文章
阅读   [真实页序] [语句中的 cut] ─┐ [释义 → PDF 实框 → 已收藏]
```

[B 书架](../creative-exploration/index.html?concept=trace&page=library) · [B 阅读器](../creative-exploration/index.html?concept=trace&page=reader&state=lookup)

### C · 不等栏文献谱 / Contemporary Swiss Editorial

以非对称 12 列网格做一期文献索引。左上用醒目的中文编目标题建立入口，英文长标题横跨相邻列，右侧用一条较窄的行进度和共同页码组织档案。阅读时正文仍用 Spectral，界面和等宽数字使用 Inter。候选颜色是冷纸 `#F2F2E9`、墨黑 `#232824`、档案绿 `#274438`、表面灰绿 `#D9DED4`、标引红 `#90372A`。红色只标明确的待处理或定位，搭配文字与形状。

```text
书架   [页眉/筛选]      [篇目跨列]       [来源/状态]
阅读   [页序轴]        [正文固定栏宽]   [同基线原件索引]
```

C 在多篇归档与逐页校对中有潜力。书架首屏辨识度更依赖真实条目密度，且与既有专业工作台相邻。此次制作 A 和 B，用两条更不相似的路径检验艺术上限和产品识别。C 的高密度共用页码可用于后续校对研究。

## 4. Signature Experience · 从一个词找到证据

1. **确认选区。** 拖选或点按正文中的 `cut`。黄色和下划线标记原位，键盘焦点进入批注关闭键，原段保持可见。
2. **解释与还原语境。** 放大的词头和中文义项同时出现，下方带回原句，同一个词再次标记。词典和句法按需切换。
3. **核对原版。** 点「核对 PDF 第 2 页」将同一面板内容换成真实原页局部。矩形框用原 PDF 字词坐标定位，画面可读到目标词及相邻文本。展开整页后，同一个词仍被框出。原页关闭回到「查看整页」入口。
4. **收藏。** 原位出现勾选和「已收藏」。生词本中可回到同一原句，保留第 2 页证据。B 的黄边签转为墨绿，让保存更像文档状态变化。

A 把解释插入正文流，动作强、节奏明显。B 把关系放在页边，桌面可同时读原句与 PDF。手机上的 B 改到所选段下方，保留批注的边签与词框，面板随正文流动。过渡限于用户触发后的 150 ms 淡入，系统减少动效时即时显示。

[B 释义](../creative-exploration/screenshots/trace-reader-lookup-desktop.png) · [B 原版局部](../creative-exploration/screenshots/trace-reader-source-desktop.png) · [B 完整原页](../creative-exploration/screenshots/trace-reader-pdf-mobile.png) · [B 已收藏](../creative-exploration/screenshots/trace-reader-saved-desktop.png)

## 5. 两轮实拍精修

| 轮次 | 实拍发现 | 处理与复验 |
| --- | --- | --- |
| **第一轮** | A 的真实原刊图与标题之间隔着开阔空白，更像两个平齐的小模块。B 右边签的连线只取面板顶端。两案手机原件状态的收藏键底缘约在 y=806。 [A 首轮封面](../creative-exploration/screenshots/process-1-cover-desktop.png) · [B 首轮手机原版](../creative-exploration/screenshots/process-1-source-mobile.png) | A 调大插图，把裁切推到窗口右缘。B 按所选词实际行高定位连线并加可辨的第 2 页标签。收紧续读态标题和页码，手机原件状态的收藏键进入 y≈787。 |
| **第二轮** | B 的 PDF 局部仍包含过多上下行，360 px 下框中的 `cut` 太小。B 常态阅读和 A 的开篇过于接近。 [B 第二轮手机原版](../creative-exploration/screenshots/process-2-source-mobile.png) · [B 第二轮开篇](../creative-exploration/screenshots/process-2-reader-desktop.png) | 聚焦到目标词附近的真实 PDF 片段，原页上下文由整页补足。B 宽屏加可操作的真实原版页序。终稿 B 手机源图高约 101 px，收藏按钮底缘约 y=756。 [终稿手机原版](../creative-exploration/screenshots/trace-reader-source-mobile.png) · [终稿 B 开篇](../creative-exploration/screenshots/trace-reader-start-desktop.png) |

## 6. 设计评估

| 维度 | A · 通栏刊页 | B · 引文坐标 |
| --- | --- | --- |
| **Visual Impact** | 两者中开场最强。墨绿从 Baseline 的 849 px 内嵌宽度扩大到整幅 1440 px，标题和出版者插图共享画幅。 | 首屏更安静。右侧深绿、黄词头和光学基线对齐，形成标题与阅读痕迹的第二视点。 |
| **Design Originality** | 全宽色面和书目分隔来自出版逻辑，仍能认出其杂志封面的通用语汇。 | 原文、词头、逐字框和保存的链路由一份真实文档驱动。把它替换成普通资讯内容时，这个构图会失去理由。 |
| **Editorial Sophistication** | 大字号开篇、实物裁切、出版署名与目录形成编辑节奏。高表现力依赖原刊图质感，无图版本的张力相对较少。 | 左轴页码和右侧批注提供明确的出处秩序，正文自始至终保留相同字号、栏宽和基线。 |
| **Brand Recognition** | 封面跨页和暗色插页容易被辨认。其他出版物也可能使用相似手法。 | 相同页码、黄边签与同词框出现在书架、正文、原件和收藏路径里，识别点来自产品行为。 |
| **Typography Craftsmanship** | 三行书架标题依短语主动断句。桌面字号约 88 px，正文保持 20 px。可调字号实测到 24 px。 | 词头和中文释义互相借基线，目录与正文使用稳定的字级比例。正式书库中的任意长标题换行仍需抽样。 |
| **Composition Quality** | 目录第一条在 1440 × 900 从 y=680 出现，360 × 800 从 y=589 出现。版面能容纳开篇和真实目录。 | 多篇书架的目录第一条桌面 y=610，手机 y=641。桌面 385 px 批注位于正文旁，与文本没有交叠。中等宽度改用流内网格，屏宽再减小时顺序阅读。 |
| **Signature Experience** | 面板近似翻开一段刊文。阅读位置留在原词，后文整体后移。 | 在两种方向的实测里，从划词到看 PDF 局部词的 y 位置保持不变。B 同时保留后文面貌，证据区优先用于定位。 |
| **Functional Usability** | 三篇书架、目录进入、续读、词典、出处、字号及收藏可操作。正常开篇桌面首段 y≈509。 | 具备相同主路径，左页序能直接打开原版。正常开篇桌面首段 y≈501，手机两案 y≈376。原页可用 Esc 关闭并恢复焦点。 |

同内容比较采用 Baseline 的「杂志封面」与「页边批注」，新书架用单篇模式、同一主读稿、同一进度。另提供三篇书架验证目录。原页对照使用同一 PDF 第 2 页。在 [Before / After 图库](../creative-exploration/compare.html) 选择桌面 1440 × 900 或移动 360 × 800 查看原图。图库解码验证了每个尺寸的全部 20 个图位。

## 7. 推荐与边界

**推荐完整采用 B 作为下一轮审美候选。** 优先确认三处：书架右侧是否让「上次划词」拥有现有的强调度，正文与批注之间是否需要更短的距离，以及原版局部的放大比例。A 可以作为更强的展示开场候选。即使选择 A 作书架，建议把真实词坐标和收藏闭环保留为阅读决策。

浏览器抽测了 320、360、768、1024 和 1440 px 的整体溢出。两方向在桌面真实拖选、360 px 触摸模拟点词、词典、静态句法定位、局部到整页、翻页、Tab 焦点范围、Esc 恢复、字号和收藏回查均已通过。四条签名交互测试中，选词打开与原版局部切换的测试样词坐标偏移均为 0 CSS px。测试为单词、单份原件和 Chrome 环境，仍需真实手机长按、屏幕阅读器、其他浏览器和不同 PDF 样本验证。

关键文字色值抽测中，A 正文／纸面为 13.22∶1，A 封面为 13.09∶1，B 正文／纸面为 13.57∶1，B 释义／证据纸为 12.31∶1。该抽测覆盖这四组色值，全组件及辅助技术仍待验证。 [W3C 文字对比度说明](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

本轮保留现有六套 Baseline 与生产界面。原型的收藏和完成状态只在预览中运行，语境与句法使用静态结果。导入、OCR、学习数据持久化、在线 AI、深色全套与任意词定位留在现有业务或后续验证范围。整页和裁切统一使用同一份 PDF 的实测词坐标，本轮没有实现通用的坐标映射。

### 内容与素材

主读文章由 Jessica Page、Haozhi Pan、Zipan Cai、Cong Cong、Rui Shi、Stephan Barthel、Patrik Thollander、Johan Colding 和 Zahra Kalantari 撰写。沿用 Baseline 在现有应用中测出的 54% 进度和真实词条。A 的原刊插图来自同一 PDF 第 1 页，可点回整页。两案定位框来自第 2 页 `cut` 的字词边界，局部图片经过裁切，原 PDF 未被修改。 [原刊及 CC BY 许可](https://kids.frontiersin.org/articles/10.3389/frym.2026.1756258) · [出版方 PDF](https://www.frontiersin.org/articles/10.3389/frym.2026.1756258/pdf)

书架的另外两条使用 Frontiers for Young Minds 的真实文本节选，在隔离的现有服务实例里按粘贴正文导入并读取实际 0% 进度。它们的原刊入口对应 Alzahrani、Ullah 与 Al-Ghamdi（2025），以及 Kullberg 与 Feeley（2026）。字号实拍沿用项目的 Spectral 与 Inter。 [Alzahrani 等原刊及 CC BY](https://kids.frontiersin.org/articles/10.3389/frym.2025.1395250) · [Kullberg 与 Feeley 原刊及 CC BY](https://kids.frontiersin.org/articles/10.3389/frym.2025.1531442) · [现有字体许可](../design-exploration/assets/)
