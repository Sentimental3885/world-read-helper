import { useState, type CSSProperties } from 'react';
import { TypographyPopover } from './ReadingSettings';
import type { Article, Preferences } from './api';

export function GuidePage({ article, preferences, savePreferences }: {
  article: Article; preferences: Preferences;
  savePreferences: (preferences: Preferences) => Promise<void>;
}) {
  const [overviewOpen, setOverviewOpen] = useState(() => matchMedia('(min-width: 761px)').matches);
  const textStyle = { '--guide-size': preferences.size + 'px', '--guide-leading': preferences.leading } as CSSProperties;

  return <section className="guide-page" style={textStyle}>
    <header className="row overview-heading guide-heading">
      <h1>{article.title}</h1>
      <div className="guide-toolbar">
        <a href="#shelf">返回书架</a>
        <TypographyPopover preferences={preferences} onChange={savePreferences} />
      </div>
    </header>
    <div className="overview-content guide-layout">
      <div className="guide-intro">
        <div className="guide-actions">
          <a className="button primary" href="#import">导入 PDF</a>
          <a className="guide-link" href="#import/text">粘贴正文</a>
        </div>
        <details className="guide-overview" open={overviewOpen} onToggle={(event) => setOverviewOpen(event.currentTarget.open)}>
          <summary>阅读流程概览</summary>
          {article.paragraphs.map(({ text }, index) => <p key={index}>{text}</p>)}
        </details>
      </div>
      <ol className="guide-steps" aria-label="阅读与学习步骤" role="list">
        <li>
          <div>
            <h2>导入与校对</h2>
            <p>选择要读的页码范围，提取后对照原页检查正文与插图。扫描页可以勾选英文 OCR，确认后选择「保存并阅读」。</p>
          </div>
        </li>
        <li>
          <div>
            <h2>阅读与查词</h2>
            <p>划选英文可查离线词典，也可以按 <kbd>Alt+L</kbd>。需要语境释义或长难句解析时，先在设置中启用 AI 接入并允许发送文章内容。</p>
          </div>
        </li>
        <li>
          <div>
            <h2>收藏并复习</h2>
            <p>在批注里收藏词条和原句。在生词本搜索词形、调整掌握度，或沿出处查回段落与 PDF 原页。</p>
            <a className="guide-link" href="#words">打开生词本</a>
          </div>
        </li>
        <li>
          <div>
            <h2>读完并打卡</h2>
            <p>读完后点「读完并打卡」。在日历中选择日期，可以查看当天读完的文章并重新打开。</p>
            <a className="guide-link" href="#calendar">查看打卡日历</a>
          </div>
        </li>
      </ol>
    </div>
  </section>;
}
