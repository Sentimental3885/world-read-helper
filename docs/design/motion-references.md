# Quiet Editorial Motion · 参考研究

2026-12-05。浏览器实操包括点击、键盘反向、检查运行时样式和查看播放中的多个画面。条目中的「文档」「目录」「受限」只记录实际访问得到的资料和限制。时长只有在标明来源时才是参考端的公开或运行时参数，其他数值见本项目[规格提案](motion-system.md)。

## 原则与选例

| 编号与来源 | 浏览器实际所见与手法 | 借鉴、舍弃与适配 |
| --- | --- | --- |
| R01 [Good vs Great Animations](https://emilkowal.ski/ui/good-vs-great-animations) | 操作 Options 的减速模式，打开菜单后的运行时样式为 `popoverEnterLong`、`1s`、变换原点 `112px 258px`。面板入口在下方，原点在面板底缘；文章另提供无来源模式和缓动对照。1 s 是演示慢放。 | 借面板随实际碰撞翻向变化的来源感，舍弃慢放、轨道和 3D 示例。用于排版与原页入口。 |
| R02 [7 Practical Animation Tips](https://emilkowal.ski/ui/7-practical-animation-tips) | 核对两个可操作的 Paste 按钮。普通版只切换颜色，另一版还对 `transform` 做过渡，按下样式为 `scale(.97)`。这里的 .97 是示例样式。 | 借按下即响应的先后关系，采用项目原有内描边和局部底色。保留控件尺寸和行内文字位置。 |
| R03 [You Don't Need Animations](https://emilkowal.ski/ui/you-dont-need-animations) | 操作 Open Application 对照，按钮展开为含搜索项的应用选择内容。页面把高频、等待感和信息增益分别讨论。文中营销片段未用于参数比较。 | 缩短高频查词与搜索的视觉反馈，低频的原页打开可提供空间过渡。省略整块形变和无业务含义的等待。 |
| R04 [Agents with Taste](https://emilkowal.ski/ui/agents-with-taste) | 页面显示 Options 对照与播放控件，操作 Options。页面公开对比了较高的初始缩放值，未捕获该组菜单及 Linear 徽标的完整动画过程。 | 借成对对照和逐帧评审方法，用原型的 A/B 与即时模式审查项目参数。徽标形变无适配任务。 |
| R05 [animations.dev Gallery](https://animations.dev/gallery) | 公开图库可操作。点击 Add toast，控制保有活动焦点，图库同时展示 Drawer、分段和其他可试控件。本轮未捕获 Toast 完整出入帧，课程内容未进入。 | 借单控件上下文测试法。提示只服务于跨区域确认，其余优先在原操作旁显示；舍弃叠层堆栈。 |
| R06 [60fps](https://60fps.design/) | 首页样片可播放，操作播放按钮后观察到媒体时间前进，独立实拍见 R17、R18。图库标签用于定位素材。 | 来源为成片，推断只能到可见行为。借方向提示，舍弃以展示为目的的循环播放。 |
| R07 [Design Spells](https://designspells.com/) | 首次浏览出现 Vercel 验证页，随后公开目录可读，显示 Mobile、Desktop、Interaction 等筛选。两个指定详情实际播放，见 R15、R16。 | 关注显示结果与上游状态的同步，忽略节庆或复活节彩蛋类装饰。 |
| R08 [Motion Examples](https://motion.dev/examples) | 可浏览、筛选；列表视频多在屏外未加载。实际操作公开的 Shared Layout 和 Accordion 独立示例，见 R11、R13。 | 借共享布局、退出状态的实现思路。库集锦中其他动画的成本与必要性逐项评估。 |
| R09 [Codrops](https://tympanus.net/codrops/) | 可访问编辑目录。首页当时未呈现可用于本产品对照的动效录像，本轮只用于目录筛选。 | 暂无直接移植项。镜头、滚动编排、全屏编舞超出阅读工具需要。 |

## 页面与组件

| 编号与来源 | 浏览器实际所见与手法 | 借鉴、舍弃与适配 |
| --- | --- | --- |
| R10 [Chrome · Same-document View Transitions](https://developer.chrome.com/docs/web-platform/view-transitions/same-document) | 实操[分页](https://view-transitions.chrome.dev/pagination/spa-types/)前进和返回。向前点击后，中间过程的运行时样式为旧页 `slide-out-to-left`、新页 `slide-in-from-right`。实操[卡片演示](https://view-transitions.chrome.dev/cards/spa/)，点击删除后由四张变三张。文档还讲解默认交叉淡化、独立命名元素和固定报头处理。 | 同级主导航用主区交叉淡化；Shared Axis 只用于真实顺序（前后月、校对视图的有序操作经验证后再启用）；共享元素优先只给细横线。报头保持活 DOM，频繁划词时解除快照。跳过把整篇正文、所有卡片或画布一起移动。 |
| R10b [Chrome · View Transition Case Studies](https://developer.chrome.com/blog/view-transitions-case-studies) | 首条 redBus 录像控制可用，操作后播放位置改变。文章中的 CyberAgent 共享首图与 The Economic Times 分段淡入、分离命名内容属于公开实装说明。两条视频完整时序未测量。 | 借只为变化部分命名的范围控制，以及移动端和宽屏分别决策。正文与列表之间没有等价的大图共享面；不做标题跨页形变。 |
| R11 [Motion · Shared Layout](https://motion.dev/examples/react-shared-layout-animation) | 点击 Tomato → Lettuce → Cheese。Lettuce 提交时，指示元素已在新的列表项下，测到中间样式 `translate(-155.781px, 0px)`，仍落在旧项附近；内容区域另换。该像素值只是一次运行时中间值。 | 把五条各自淡化的底线替换为一个连续线段，当前位置可追到新目标。舍弃示例彩底、图标切换和弹性外观。该示例的 `li` 点击结构不照搬，保留项目真实链接。 |
| R12 [Motion · Tab Select](https://motion.dev/examples/react-tab-select) | 点入页面与内嵌示例后出现登录和注册门槛，未进入可操作的实例。公开教程展示布局 ID 和键盘说明，手感、参数、按键行为未验证。 | 以 R11 的公开演示作为浏览器依据，语义沿用现有导航 `aria-current`。 |
| R13 [Motion · Accordion](https://motion.dev/examples/react-accordion) | 在[独立公开示例](https://examples.motion.dev/react/accordion)按 Enter，再按 Space。焦点保留在按钮，`aria-expanded` 在两次操作后为 true、false。过程内联样式显示高度从 0 起并带渐隐遮罩。公开示例代码配置 `duration: 0.3` s，属于代码参数。 | 借自然高度、短淡化、立刻更新语义；使用本项目更短的候选节奏，省去遮罩和长退出。用于指南、OCR 候选、生词出处和手机批注。 |
| R14a [Origin-aware Animations](https://emilkowal.ski/ui/origin-aware-animations) | 点击 Options，运行时样式 `popoverEnter`、变换原点 `112px 0px`，菜单从按钮边缘打开；与 R01 上翻示例形成实操对照。 | 排版面板记录触发器所在角，向下与向上翻转时重算。小幅平移和淡入已可表达来源；省去整体缩放。 |
| R14b [Building a Drawer Component](https://emilkowal.ski/ui/building-a-drawer-component) | 操作 Try it out，底部出现 Options 抽屉，运行时样式对 `transform` 做过渡，720 px 视窗下抽屉底缘在 704 px。Esc 可用于退出。文章讨论指针跟随、滚动竞争和速度。 | 原页从阅读位置旁边进入桌面侧栏，手机只从下方短移；模态对话框接管焦点。舍弃抽屉大行程、拖动关闭、背景缩放。 |
| R15 [Things · Progress Indicator](https://designspells.com/spells/progress-indicator-animation-in-things) | 浏览器查看前后画面：Sugar 打勾时 Project X 左侧圆环部分完成，三项全勾后该圆环随完成状态改变。确认集中在被勾项目与标题侧的小指示。 | 收藏、保存、打卡在原控件立即反馈，对应进度由真实结果驱动。保留文字反馈，舍弃圆环图案及额外庆祝。 |
| R16 [Linear · Import Assistant](https://designspells.com/spells/animated-progress-indicator-when-using-linears-import-assistant) | 录像中的 Select workspace、Select teams、Map users 横线位置稳定；Map users 节点在过程中显示未完成记号，后续画面变为勾。没有读取该产品真实进度计算。 | 横线和操作标签稳定，已提取页数与当前 OCR 页分别展示。舍弃无真实数据的插值百分比和人为阶段停顿。 |
| R17 [60fps · BurnBar](https://60fps.design/shots/burnbar-streak-flame-animation) | 录像播放并查看了火焰、计数和进度条画面；本轮未从可见画面确认其日历网格和月份过渡。 | 借数字和可见状态就近放置。火焰、弹跳、连续燃烧及游戏符号均不适合作学习反馈，月份方向以 R10 和 R18 为依据。 |
| R18 [60fps · uCal](https://60fps.design/shots/ucal-swipe-to-switch-time-day-week-month-year-interaction) | 录像播放，画面可见上方日期标签与随浏览方向移动的时间刻度、选中圆点。取得的帧不足以逐阶段确认每种网格或标题的出场曲线。 | 借稳定日期标识和方向语义。保留项目平面月份网格，省去四层时间形变、刻度走廊和滑动手势依赖。 |

## 规格证据

- 交叉淡化容纳同级内容变化，Shared Axis 表示已知顺序，Shared Element 表示同一个可识别对象跨布局移动。应用中唯一默认共享移动物是导航细线；批注和原页使用来源坐标、局部过渡和真实业务身份。[Chrome 同文档转场示例](https://developer.chrome.com/docs/web-platform/view-transitions/same-document)
- 入场减速、离场收短；可反向的披露与导航线优先从当前视觉值追到最新目标。页面快照的提交、可见性及跳过行为由 API 单独处理。[MDN · startViewTransition](https://developer.mozilla.org/en-US/docs/Web/API/Document/startViewTransition)
- 系统减少动态效果时提供完整即时终态。以 WAI 的交互动效成功准则作为设计目标，实际辅助技术验收由实施批次覆盖。[W3C · Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions)
