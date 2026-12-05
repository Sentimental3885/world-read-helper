import type { Summary } from '../shared/contracts';

export function DifficultyBadge({ difficulty, disclose = false }: Pick<Summary, 'difficulty'> & { disclose?: boolean }) {
  if (!difficulty) return null;
  const badge = <span className="level" data-level={difficulty.level}>{difficulty.level}</span>;
  const reason = <span className="muted difficulty-reason">{difficulty.reasons.join(' · ')}</span>;
  if (disclose && difficulty.reasons.length) return <details className="shelf-difficulty">
    <summary aria-label={difficulty.level + '，难度依据'}>{badge}</summary>
    {reason}
  </details>;
  return <span className="difficulty-group">{badge}{reason}</span>;
}
