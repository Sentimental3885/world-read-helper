# Quiet Editorial Motion · 生产实施计划

用户已验收原型并授权执行全部生产批次。全局节奏以原型默认 A 为基准，桌面页边批注依据最终 C。依次实施基础设施、导航、阅读器及其余状态。生产方案沿用浏览器平台能力。[已验收原型](../motion-exploration/index.html)

[生产审查](motion-audit.md) · [参考研究](motion-references.md) · [动效规格与验收矩阵](motion-system.md)

Motion Foundation 已实施并通过本地生产回归。[第一批实施报告](motion-batch-1.md)

全局导航与转场、阅读器批注与 PDF 已接入生产代码。两批的新增文件、验收证据及回滚方式见实施报告。[第二批实施报告](motion-batch-2.md) · [第三批实施报告](motion-batch-3.md)

第 4、5 批已接入生产，第 6 批已落地长文章优化和定点回归。原生 Safari、实体 iOS／Android 触摸、VoiceOver／TalkBack 和设备端性能验收保留为待验证项。[第四至第六批实施与验收](motion-batches-4-6.md)

## 生产架构与改造入口

| 当前结构 | 生命周期与约束 | 对应实施入口 |
| --- | --- | --- |
| React 19 + TypeScript，Vite 输出静态构建，Express 同源提供应用和 API | 根 `App` 保持挂载。公共报头和 `#main-content` 在各业务页之上，路由换业务内容，文章 ID 决定 `ReaderRoute` 的重新加载和子树身份 | [main.tsx](../../src/main.tsx)、[package.json](../../package.json) |
| 原生 hash 路由与 History | 同一批更新可由 `startViewTransition` 包住 `flushSync`。通过历史条目标识和手动滚动恢复区分前进、后退与新入口；首个键盘/指针操作可跳过快照。主区焦点和生词回跳的焦点恢复由路由管理 | [main.tsx](../../src/main.tsx) |
| 全局样式与主题 | `style.css` 定义纸面、墨色、断点和布局，`motion.css` 后导入。主题由根元素 `data-theme`、`color-scheme` 与缓存驱动。用户切换才启用主题过渡，偏好持久化由现有队列处理 | [style.css](../../src/style.css)、[motion.css](../../src/motion.css)、[main.tsx](../../src/main.tsx)、[ReadingSettings.tsx](../../src/ReadingSettings.tsx) |
| 正文与注释 | Reader 内部存选区、字典、AI、保存、PDF 壳和缩放。现用 `paragraphPiece` 在原位置切片渲染高亮，移动将批注插在句末或回退到段落。段落、文本偏移、原始页号是跨布局业务身份；真实 DOM Range 要能在视觉高亮更新后存活 | [Reader.tsx](../../src/Reader.tsx)、[reader-selection.ts](../../src/reader-selection.ts) |
| 阅读进度与滚动 | 首次加载或从生词本回跳按段落锚点恢复。字体加载可能修正一次，用户已滚动即停止。阅读进度节流写入，分别保留最后位置和最远位置。面板、排版变化前用 `pinLayout` 捕获可见段并在布局提交后补偿 | [Reader.tsx](../../src/Reader.tsx)、[use-reading-progress.ts](../../src/use-reading-progress.ts) |
| 浮层与焦点 | 排版为锚定 `div`，关闭后 inert。AI 授权、接入设置与窄屏原页为原生 dialog，打开/关闭、Esc 与还焦由各业务组件拥有；退出绘制由 CSS 顶层过渡和 `afterOverlayExit` 支持。PDF 的桌面侧栏与大图存在两层入口 | [ReadingSettings.tsx](../../src/ReadingSettings.tsx)、[AiConsentDialog.tsx](../../src/AiConsentDialog.tsx)、[SettingsPage.tsx](../../src/SettingsPage.tsx)、[Reader.tsx](../../src/Reader.tsx)、[motion.ts](../../src/motion.ts) |
| PDF 与 OCR | `useRemotePdf` 按需加载 PDF.js，随 URL 或卸载销毁 loading task。画布队列先等上一帧取消释放，再绘制实际当前页，受页码和文档身份约束；OCR 各阶段已有取消信号、真实进度及候选稿。文件替换和校对切栏有独立生命周期 | [PdfView.tsx](../../src/PdfView.tsx)、[pdf.ts](../../src/pdf.ts)、[ImportPage.tsx](../../src/ImportPage.tsx)、[import-draft.ts](../../src/import-draft.ts) |
| 异步和业务反馈 | 读者路由、词典、AI、学习页和设置使用 AbortController 或当前身份校验。收藏、打卡、校对保存以服务结果更新。筛选在本地执行；词条详情保留退出外观并立即 inert；日历月表按月份键控，加载状态与记录区独立 | [api.ts](../../src/api.ts)、[LearningPages.tsx](../../src/LearningPages.tsx)、[GuidePage.tsx](../../src/GuidePage.tsx)、[Reader.tsx](../../src/Reader.tsx) |

## 技术选型

| 方案 | 采用范围 | 兼容性、成本与后备 |
| --- | --- | --- |
| CSS Transitions | 导航细线、短状态、颜色、现有披露与原生顶层面板。声明明确的属性；反向利用浏览器插值 | 基础过渡受广泛支持；`@starting-style`、`overlay`、`allow-discrete` 和内在尺寸支持各自检测，不支持时使用直接显示/关闭。模态语义由原生 dialog 保证 |
| CSS Animations | 新结果局部淡化、一段命名快照的入退和简单 SVG 笔划 | 可移植，无需运行时；避免对每个 state 更新重新挂 keyframe，退出清理由业务身份核对 |
| View Transition API | 保留当前同文档方案，主区快照限制在非阅读敏感路径的短淡化；有序变化先验证独立应用可行性 | 通过 `document.startViewTransition` 运行时检测。隐藏页面、开放模态、快照失败、已滚动或浏览器能力不足走直接提交。支持同文档 API 无法推出可使用所有伪元素或元素级 API。[MDN](https://developer.mozilla.org/en-US/docs/Web/API/Document/startViewTransition) |
| Web Animations API | 可中断的 SVG 线和局部需要从当前值重新定向的补位；复用当前 `Element.animate` 滤选行的实现 | 检测 `Element.animate`，同一元素最多一个相关句柄，取消妥善捕获 `finished` 拒绝，操作最终值写入 CSS/DOM。可直接落位 |
| SVG Animations | 一条装饰线，`pathLength=1` 后局部控制 dash 和 opacity；SVG `aria-hidden`，指针穿透 | SVG 路径可即时绘制。避免往返逐帧计算路径；正文重排后只重新获取可见目标坐标 |
| FLIP Layout Animation | 保持现有可见行补位，导航线可用两个目标几何值实现同等效果 | 这是前后几何算法，可借 CSS/WAAPI 表现，不引入库；先批量读取再集中写，长位移、筛选键入、跨列或段落重排直接切换 |
| Motion for React | 当前不引入。适合广泛且相互嵌套的共享布局、跨树退出管理和复杂手势 | 当前用例集中，CSS、WAAPI 和两阶段生命周期已经覆盖。引入库会增加 JS、包锁与 React 渲染集成成本，还需保障 PDF 按需分包、树摇、减少动态效果和现有 `dialog`。以后只有多个共享布局无法用现有机制维护且实测预算允许才重评 |

Chrome/Edge 实行完整路径。Safari/iOS、Firefox、移动 Chrome 和无增强的旧版本均纳入功能验收，分别测试原生 dialog/inert、内在尺寸、CSS Custom Highlight 与快照能力。支持范围随实际目标版本确认，分支以能力检测为准。[CSS Custom Highlight](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API) · [interpolate-size](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/interpolate-size)

## 共享机制

- 沿用 `motion.css` 与 `motion.ts`，先为已有 token 增补交互语义别名。CSS 负责终态和通用过渡，JS 负责能力检测、注册取消、读取锚点和业务提交。视觉关闭仅可取消动画，真实状态与请求继续走既有所有者。
- 把已关闭但尚有退出画面的区域立即置为不可点、不可聚焦。支持重开的区域按 `open → closing → closed` 维护当前身份。复用已有清理入口，对已中断的旧完成回调核对目标和组件存活状态；无时长时同一提交释放。
- 报头指标用一个稳定装饰节点；一次读活动链接几何，写 CSS 变量。更新入口为路由提交、尺寸变化和字体就绪，滚动只在确有坐标变化的阅读器局部监听。正文和 PDF canvas 离开大面积快照。几何读取/写入合并在一次布局提交，避免把每帧坐标抬升为 `App` React 状态。
- 阅读器优先留下可重复测试的选区—原句—页码身份。局部高亮、线和显示壳在已知几何后并行。PDF 和词典/AI 请求照业务需要即时启动，保留原有 lazy import、销毁、排队和防过期逻辑。无新增统一动画调度包。
- 兼容性按浏览器能力降级。QA 在浏览器环境中分别模拟无 VTA、无内在尺寸和系统 reduced-motion。生产以用户系统偏好为准。

## 分批实施与回滚点

保留六批。基础设施和导航先验证全局提交，Reader 高风险的范围、焦点和画布集中一批；共用组件及业务状态在阅读器接口稳定后复用；日历、主题、指南最后收敛。

| 批次与依赖 | 文件、组件与方案 | 回归、性能风险和批次验收 | 回滚 |
| --- | --- | --- | --- |
| 1 · Motion Foundation | `motion.css`、`motion.ts`。语义时长、缓动、位移、现有浮层进退、CSS 时间单位换算、退出所有权与动态减少动效。设置配置框、既有披露及原版页码提示提供验证入口 | 检查深浅主题、模态和非模态关闭、披露反向、重复关闭及卸载。运行中切系统偏好后立即落到终态，焦点和控件语义正确 | 撤回共用机制及其组件接入。回退无需数据变更 |
| 2 · Global Navigation & Page Transitions，依赖 1 | `main.tsx`、`motion.css`。稳定细线、统一 route commit、快照仅在安全路径使用 | 连续点击、同 hash、历史返回、深链接、加载转内容和第一次选词；报头不动，活动线误差 ≤1 px，路由真实提交不重复 | 可分别恢复当前下划线和即时提交分支，无需改变 hash/历史结构 |
| 3 · Reader Signature Motion & PDF，依赖 1、2 的导航和滚动约束 | `Reader.tsx`、`reader-selection.ts`、`PdfView.tsx`、`use-reading-progress.ts`、两份 CSS。先 Range/锚点，再接入单个 SVG Bézier 路径及 C 方案的 240/220 ms、−4 px 与 100 ms 更新，然后迁移移动批注和 PDF 壳 | 字符偏移、跨行选择、原句、长释义、页码、窄屏、快速连查、AI 竞态、嵌套 PDF 还焦。几何变化不重播，真实 PDF 多栏、扫描页、慢画布及滚动位置验收优先 | 选区呈现、连接线、行间高度、PDF 壳可单独退回到基线。回滚无需更改文章数据、页码或业务请求 |
| 4 · Shared Components & Business States，依赖 1，读者相关部分依赖 3 | `ReadingSettings.tsx`、`AiConsentDialog.tsx`、`SettingsPage.tsx`、`LearningPages.tsx`、`ImportPage.tsx`。披露及浮层、收藏、保存、打卡、导入/OCR 状态 | 键盘反向、快速关开、并行请求、OCR 取消/恢复、失败重试、导入保存继续阅读。焦点先移与提示不重复，真实状态可在首帧操作 | 逐组件关视觉分支；沿用原生披露、现有进度和请求结果 |
| 5 · Remaining Pages & Global Polish，依赖 2、4 | `LearningPages.tsx`、`GuidePage.tsx`、`main.tsx`、两份 CSS。日历前后月、筛选补位、主题与指南 | 双向快速翻月、键盘日期、跨年闰月、长筛选与空态；主题切换不覆盖正在退出的面板。日历方向效果作为独立增强 | 月表退回原地淡化，主题/筛选增强可分别取消 |
| 6 · Motion Performance & Accessibility Refinement，依赖 1–5 | `test/browser-check.mjs`、`docs/design/visual-motion/chrome-audit.mjs` 与受影响前端文件。收紧动画覆盖范围和实现成本，补定点回归 | 真机、代表大 PDF、键盘和读屏，各浏览器降级回归；按下节预算验收 | 独立关闭超预算增强；若公共机制回归，逆依赖顺序撤回对应批，保留业务兼容 |

## 测试与上线门槛

1. 使用项目已有的 `npm run typecheck`、`npm test`、`npm run build`，编译产物验证后运行仓库 Chrome 全流程与现有动效专项脚本。业务写入测试库。补充有特定回归价值的自动检查：快速相反动作、旧动画结束回调、原生选区存活、原页两层还焦、锚点稳定和媒体偏好动态切换。
2. Chrome/Edge 桌面覆盖 1280/1440、深浅主题、长文、滑轮与键盘。移动至少覆盖 320/360/390、断点附近及 200% 放大；复验手机原页全屏和排版输入。Safari/iOS 与 Firefox 专门检验缺少增强时的完整交互；用 NVDA 或等价桌面读屏、VoiceOver、TalkBack 实测朗读、Tab/Shift+Tab、Esc、状态去重和触摸切换。
3. 与[当前生产短窗](motion-audit-chrome.json)使用相同文章、视口和流程做 A/B profile。分别记录快照总面积、主线程 Layout/Paint、长任务、交互响应、取消时残留节点和 PDF 画布数量。目标为动画自身无 ≥50 ms Long Task，桌面单次文字/连线重排的 Layout P95 ≤4 ms，60 Hz 实机的动效片段帧间隔 P95 ≤20 ms。应用交互下一帧可见反馈，代表性场景 INP 目标 ≤200 ms。结果注明刷新率、节流、输入以及 PDF/OCR 同时运行条件。
4. 任何 P0 锚点、焦点、语义、可用性问题先切对应增强，复用回退后才能通过该批。全部验收同时检查减少动态效果、失败、快速反向和读屏结果。保留分批独立变更与原有业务数据契约，回滚通过撤回该批或切回具体视觉分支执行。

## 设计基准与后续集成验证

| 决策 | 当前提案 | 对照体验 |
| --- | --- | --- |
| 全局与页边批注 | 原型全局默认 A，页边连接线单独采用最终 C | Demo 01、02、04 默认模式与实际生产实现对照 |
| 页边连线范围 | 首查从真实选区的行间空白起笔，空间不足时贴齐该行的正文边界 | Demo 02 跨行选词、快速连查、调整字号与异步长释义 |
| 手机跨句的展开节奏 | 同句 180 ms；跨句直接回收旧区，保持新句并短展。若触屏实测首轮仍有跳动，跨句整体即时换位 | Demo 03 连续选词与反向操作 |
| 原页进入方向 | 桌面右侧 12 px，手机底缘 16 px；触发边明确时按实际位置。大图保留原生模态 | Demo 04 两种画幅、Esc 和快速重开 |
| 月份方向与主题 | 月份由方向型短移试用，键盘定位即时。主题仅纸面颜色过渡，若存在短时对比度或退出冲突则直接切换 | 生产 Batch 5 预验收，原型用于比较同轴路线和颜色手感 |

真实异步响应与辅助技术依各批验收计划覆盖。参考库受限项与审查范围见既有记录。[审查](motion-audit.md) · [参考](motion-references.md)
