import { Badge, type BadgeTone } from '@/components/ui';
import type { LeadRating } from '@/types/models';

import { LEAD_LABELS } from '../labels';

const TONES: Record<LeadRating, BadgeTone> = { hot: 'danger', warm: 'warning', cold: 'info' };

export function LeadBadge({ rating }: { rating: LeadRating | null }) {
  if (!rating) return null;
  return <Badge label={LEAD_LABELS[rating]} tone={TONES[rating]} />;
}
