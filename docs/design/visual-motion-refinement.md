# 视觉与动效精修

范围涵盖书架和主导航、阅读器、查词和 AI、PDF 原页、导入校对、生词本、打卡日历、指南与设置。书架继续使用居中报头、横线和无图文章目录。报头沿用书架的尺寸，并统一到内页。页面、横线和导航内容在顶端切换时保持原位。

[设计系统](design-system.md) · [动效规范](motion-system.md) · [Chrome 实拍录屏](visual-motion/signature-and-motion.webm)

## 生产实现

| 场景 | 精修内容 |
| --- | --- |
| 全局与控件 | 主区使用可中断的页面交叉淡化。导航底线独立过渡。统一按钮、输入、分段选项、焦点和按下反馈。主题在首次绘制读取本机缓存，用户切换时仅过渡相关表面。 |
| 书架 | 难度展开时标签留在原位置。相邻文章删除后在近距离内补偿位移。标题、进度和操作沿用原有网格。 |
| 阅读与 AI | 高亮、页边线和批注就位，英文原句标出同一段选文。窄屏在句末展开，关闭批注立即释放焦点。AI 等待、失败、重试和解析结果使用实际请求状态。 |
| 原页与回跳 | 桌面停靠原页短淡入淡出，放大原页和窄屏原页使用原生模态。关闭后恢复入口焦点与阅读位置，可连续打开与关闭。原句与页码回跳继续使用原文锚点。 |
| 导入和校对 | 收紧文件摘要及原页状态。提取进度来自已经处理完的页数，OCR 进度来自当前页的识别回调，失败仍在相应操作旁显示。 |
| 生词本与日历 | 生词原句和释义可反向展开，收起后卸载详情。筛选保留匹配行的相对位置。日历翻月稳定保留星期表头，日期状态即时更新。键盘进入月表时，日期焦点和文字直接可见。 |
| 指南与设置 | 调整步骤说明的行距与行宽。原生披露、排版面板、接入设置模态用同一套过渡。 |

## 两轮 Chrome 实操

1. 先用既有生产构建实拍基线，再操作第一版精修。发现路由快照存在时立即划词可能错过选区，滚动条固定留白使 360 px 正文多换一行。第二轮让输入结束页面过渡，收短淡入至 150 ms，并恢复移动端行宽。 [首轮 360 px](visual-motion/screenshots/round1-annotation-dark-360.png) · [最终 360 px](visual-motion/screenshots/after-annotation-dark-360.png)
2. 验证快速导航、键盘和模态反向操作。回归发现子像素舍入可把段落末端附近的续读位置记到下一段，也复现了移动原页模态打开后的背景滚动变化。细化锚点容差、关闭还焦和历史恢复后重新验证。快速跳过页面快照的预期拒绝由应用处理，浏览器页面保持可交互。

## 精修前后实拍

截图来自同一 Chrome 和生产入口。实拍使用隔离学习库，经真实上传、提取、校对和保存生成文章。录像用实际鼠标和键盘执行，没有叠加应用外的动效。录制脚本仅在若干操作完成后停留，方便回看。

| 页面与状态 | 精修前 | 精修后 |
| --- | --- | --- |
| 书架与居中报头，1440 px | [精修前](visual-motion/screenshots/before-shelf-1440.png) | [精修后](visual-motion/screenshots/after-shelf-1440.png) |
| 阅读器与页边批注，1440 px | [精修前](visual-motion/screenshots/before-annotation-1440.png) | [精修后](visual-motion/screenshots/after-annotation-1440.png) |
| 深色行间批注，360 px | [精修前](visual-motion/screenshots/before-annotation-dark-360.png) | [精修后](visual-motion/screenshots/after-annotation-dark-360.png) |
| AI 未配置提示，1440 px | [精修前](visual-motion/screenshots/before-ai-1440.png) | [精修后](visual-motion/screenshots/after-ai-1440.png) |
| 原页大图，1440 px | [精修前](visual-motion/screenshots/before-pdf-1440.png) | [精修后](visual-motion/screenshots/after-pdf-1440.png) |
| 深色全屏原页，360 px | [精修前](visual-motion/screenshots/before-pdf-dark-360.png) | [精修后](visual-motion/screenshots/after-pdf-dark-360.png) |
| 导入校对，1440 px | [精修前](visual-motion/screenshots/before-proof-1440.png) | [精修后](visual-motion/screenshots/after-proof-1440.png) |
| 生词本来源展开，1440 px | [精修前](visual-motion/screenshots/before-words-1440.png) | [精修后](visual-motion/screenshots/after-words-1440.png) |
| 打卡日历，1440 px | [精修前](visual-motion/screenshots/before-calendar-1440.png) | [精修后](visual-motion/screenshots/after-calendar-1440.png) |
| 深色指南，360 px | [精修前](visual-motion/screenshots/before-guide-dark-360.png) | [精修后](visual-motion/screenshots/after-guide-dark-360.png) |
| 深色设置模态，1440 px | [精修前](visual-motion/screenshots/before-settings-dark-1440.png) | [精修后](visual-motion/screenshots/after-settings-dark-1440.png) |

[损坏 PDF 错误](visual-motion/screenshots/after-file-error-1440.png) · [生词筛选空状态](visual-motion/screenshots/after-filtered-empty-1440.png) · [AI 解析成功，浏览器测试响应](visual-motion/screenshots/after-ai-syntax-fixture-1270.png)

## 生产构建与功能回归

- `npm run build`、`npm run typecheck` 和 `npm test` 通过，17 项自动测试通过。
- 仓库 Chrome 全流程通过。验证覆盖错误 PDF、加密与超限、真实多栏含图 PDF、扫描样本离线 OCR、原件缩放、正式保存、恢复阅读进度、原句与 PDF 回跳、打卡、AI 授权与错误状态。成功的外部 AI 响应走测试拦截，未配置状态走实际生产接口。 [回归脚本](../../test/browser-check.mjs)
- Chrome 158 专项验证覆盖 1440、1024、768、390、360、320 CSS px 和深浅主题。108 个页面和状态组合均未出现横向溢出。另测快速连续导航、展开反向、键盘日期、历史滚动、PDF 内焦点循环、Esc 还焦、减少动态效果、失败与重试。 [专项脚本](visual-motion/chrome-audit.mjs) · [实测数据](visual-motion/chrome-audit.json)

可在生产构建后运行 `node docs/design/visual-motion/chrome-audit.mjs`。可选的两个参数依次为 Playwright Core 入口和 Chrome 可执行文件路径。脚本以独立内存库运行，并更新同目录的实测数据。

## 性能与无障碍

Chrome DevTools Protocol 记录了路由、筛选、月表、划词、批注和 PDF 原页交互。1.56 秒采样内，`requestAnimationFrame` 帧间隔 P95 为 5.2 ms，最大 20.0 ms。主线程单次 Layout 最长 2.48 ms，阅读与原页片段内最长 2.10 ms。浏览器观察器没有记录 50 ms 以上主线程任务或无近期输入的布局偏移。长篇测试、不同刷新率和实机的表现仍需分别判断。 [DevTools 数据](visual-motion/chrome-audit.json)

DOM 记录确认快速路由连点只提交最后的目标，生词本、日历、书架及阅读器在采样序列中各挂载一次。日历的初始请求与数据加载完成共用一个页面容器。该检查覆盖主要页面根节点的重复挂载，未使用 React Profiler 统计各子组件的渲染次数。

缩短了快速切换时的页面淡入，焦点环与 `aria-current`、`aria-expanded`、`aria-pressed` 状态直接生效。关闭中的原生模态由浏览器释放焦点约束，局部披露失去交互能力，过渡画面保留到结束。阅读模态关闭后验证选文附近位置与原触发控件焦点。CSS 和脚本均受减少动态效果设置约束。

## 已知限制与验收状态

- 仓库 Chrome 全流程包含触摸模拟。低端手机实机、Safari、Firefox 和实际屏幕阅读器仍待专项验收。未测试 50 页上限内的所有复杂 PDF，也未覆盖全部 DPI 和系统缩放组合。
- 外部 AI 厂商的实时请求未在本轮发送。复杂 PDF 全流程中 Chrome 报告过 PDF.js 回退 worker 和 Canvas 读取性能提示，既有场景仍通过。专项性能窗口包含原页渲染，但不把 OCR 工作线程时间计作界面动效时间。
- 保留现有后端、存储和业务规则。当前生产精修待实际体验验收。最终独立 UI/UX Design Review 尚未开始。
