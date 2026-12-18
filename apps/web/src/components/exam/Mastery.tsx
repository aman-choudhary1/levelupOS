import { Chip, Tooltip } from '@mui/material';
import VerifiedRounded from '@mui/icons-material/VerifiedRounded';
import type { MasteryState } from '../../api/types';

export const MASTERY_META: Record<MasteryState, { label: string; color: 'default' | 'info' | 'warning' | 'error' | 'success'; help: string }> = {
  NOT_STARTED: { label: 'Not started', color: 'default', help: 'No study time or test answers yet.' },
  LEARNING: { label: 'Learning', color: 'info', help: 'You are studying it; no reliable test evidence yet.' },
  PRACTICE_PENDING: { label: 'Practice pending', color: 'warning', help: 'Coverage is recorded. Complete graded practice at your configured mastery threshold.' },
  REVISION_REQUIRED: { label: 'Revision required', color: 'error', help: 'Accuracy below 60% (5+ answers) or a spaced review is overdue.' },
  MASTERED: { label: 'Mastered', color: 'success', help: 'At least eight graded answers and two successful assessments at your configured mastery threshold.' },
};

export function MasteryChip({ state, accuracy, answered, size = 'small' }: { state: MasteryState | undefined; accuracy?: number | null; answered?: number; size?: 'small' | 'medium' }) {
  const m = MASTERY_META[state ?? 'NOT_STARTED'];
  const evidence = answered ? ` · ${accuracy ?? 0}% of ${answered} answers` : '';
  return (
    <Tooltip title={`${m.help}${evidence}`}>
      <Chip size={size} color={m.color} variant={m.color === 'default' ? 'outlined' : 'filled'} label={`${m.label}${answered ? ` · ${accuracy}%` : ''}`} sx={{ height: size === 'small' ? 22 : undefined, fontSize: 11 }} />
    </Tooltip>
  );
}

/** Where a topic comes from — never claims official status unless you verified it. */
export function SourceChip({ provenance, verified }: { provenance: string | null | undefined; verified?: boolean }) {
  if (verified)
    return (
      <Tooltip title="You confirmed this topic against the official syllabus.">
        <Chip size="small" color="success" variant="outlined" icon={<VerifiedRounded />} label="Verified by you" sx={{ height: 22, fontSize: 11 }} />
      </Tooltip>
    );
  if (provenance?.startsWith('recommended'))
    return (
      <Tooltip title="Recommended supplementary preparation — not in your source syllabus and not official.">
        <Chip size="small" color="warning" variant="outlined" label="Recommended" sx={{ height: 22, fontSize: 11 }} />
      </Tooltip>
    );
  if (provenance?.startsWith('user-prepared'))
    return (
      <Tooltip title="From the user-prepared syllabus PDF — not officially verified.">
        <Chip size="small" variant="outlined" label="Your syllabus" sx={{ height: 22, fontSize: 11 }} />
      </Tooltip>
    );
  return null;
}
