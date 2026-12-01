import type { Summary } from '../shared/contracts';

export function DifficultyBadge({ difficulty }: Pick<Summary, 'difficulty'>) {
  return difficulty && <span className="difficulty-group">
    <span className="level" data-level={difficulty.level}>{difficulty.level}</span>
    <span className="muted difficulty-reason">{difficulty.reasons.join(' · ')}</span>
  </span>;
}
