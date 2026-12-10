import { Badge, type BadgeTone } from '@/components/ui';
import type { LeadRating } from '@/types/models';

import { LEAD_LABELS } from '../labels';

const TONES: Record<LeadRating, BadgeTone> = { hot: 'danger', warm: 'warning', cold: 'info' };

/** Priority badge. `compact` drops the word "priority" for tight rows. */
export function LeadBadge({ rating, compact }: { rating: LeadRating | null; compact?: boolean }) {
  if (!rating) return null;
  return <Badge label={compact ? LEAD_LABELS[rating] : `${LEAD_LABELS[rating]} priority`} tone={TONES[rating]} />;
}
