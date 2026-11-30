# 外刊学习助手

外刊学习助手是一款在 Windows 本机运行的单用户 Web 应用。它把英文 PDF 变成可校对、可划词的文章，并在本机保留生词、原文出处和阅读记录。

## 启动

使用 Windows、Node.js 24.22.3（见 [.nvmrc](./.nvmrc)）及支持 PDF.js 的 Chrome 或 Edge。首次安装 npm 依赖需要访问 npm 仓库。依赖安装后，构建和本地学习功能可以断网运行。

在项目根目录打开 PowerShell。

    npm ci
    npm run build
    npm start

打开 [外刊学习助手](http://127.0.0.1:4173)。进程只监听 127.0.0.1，学习数据库默认位于 data/learning.sqlite。

如果需要按方案运行 AI 解释，将 [.env.example](./.env.example) 复制为 .env，填入自己的 DEEPSEEK_API_KEY 后重启服务。默认模型为 deepseek-flash，可通过 DEEPSEEK_MODEL 修改，打卡时区通过 APP_TIMEZONE 修改。首次使用须确认向 DeepSeek 发送所选英文片段及其所在句。原 PDF、整篇文章和学习记录保存在本机。

已存在的同名环境变量优先于 .env。若当前 PowerShell 会话继承了旧密钥，可清除该会话的变量后启动，让服务读取项目根目录的 .env。

    Remove-Item Env:DEEPSEEK_API_KEY -ErrorAction SilentlyContinue
    npm start

## 使用

1. 打开书架的《快速开始》，或直接选择「导入 PDF」。也可以粘贴以空行分段的英文正文。
2. 选择最多 25 MiB、50 页的 PDF，设定连续页范围并提取正文。左右对照校对标题、来源和分段，跨页段落可勾选「将本页首段接到上一页末段」。扫描页可以勾选至多 10 页进行英文 OCR。窄屏用「原页」「正文」切换。
3. 保存后在暖白或深色阅读模式中调整字号和行距。划选英文查词，也可在选中后按 Alt+L。Esc 关闭释义或辅助面板。点击页码可查看对应 PDF 原页。
4. 收藏生词或短语，在生词本中按词形或掌握度筛选。展开词条可以查看原句、跳回正文或打开原页。
5. 返回书架后可从上次位置继续。文章难度显示句长及词频估算依据。读完后点击「读完并打卡」，从日历查看当天读完的文章。
6. 配置好模型密钥后，可在划词面板中解释当前语境中的义项或解析整句。点击解析项会在原文中高亮对应英文。

## 演示与验收

现场导入 *Frontiers for Young Minds* 的 *How Nature Can Help Cities Breathe and Stay Cool*，选取原件第 1–2 页。第二页可选择 cut 演示语境释义，再选择同页 IPCC 段落演示句法高亮。根据预览需要删除附带的词汇说明或修正排版。文章与许可信息及原始文件由出版社提供。[文章页面](https://kids.frontiersin.org/articles/10.3389/frym.2026.1756258) · [原始 PDF](https://www.frontiersin.org/articles/10.3389/frym.2026.1756258/pdf)

npm test 执行本地数据、难度、重排和模型响应校验。浏览器复验、真实接口抽检和演示步骤见 [开发文档](./docs/开发文档.md)。

## 技术栈与第三方资源

- React、Vite、TypeScript 和 CSS 实现前端，Express 与 node:sqlite 实现本机服务。React、Vite、Express 使用 MIT，TypeScript 使用 Apache-2.0，Node.js 和 SQLite 的许可见上游。
- PDF.js 和 Tesseract.js 负责浏览器端解析、按页渲染与扫描识别，均使用 Apache-2.0。
- ECDICT 提供英汉词义、词形及词频数据。Inter 和 Spectral 以本地网页字体打包。字体、英语词形表、OCR 模型及所有离线数据的固定来源与许可证见 [资源清单](./assets/SOURCES.md)。

## AI 工具使用声明

开发使用 OpenAI Codex，根据团队提供的参赛成品方案和 HTML、CSS、JavaScript 页面原型，辅助实现前后端、离线资源、数据校验、自动化验收脚本与文档。团队提供的产品定位、目标流程、功能范围和视觉方向记录在 [参赛成品方案](./docs/外刊学习助手-参赛成品方案.md) 和 [页面原型](./docs/页面原型/index.html)。后续成员实际完成的核心代码修改及分工以参赛仓库的 Git 提交为准。

应用内可选的 DeepSeek 服务用于语境义项和长难句解析。开发测试中的模拟模型返回用于验证解析结构、缓存与错误处理。
