import type { Plate } from '../../types';
import { isPlateComplete } from '../../lib/plates';
import { toFaDigits } from '../../lib/digits';

/**
 * Iranian plate, laid out exactly as printed:
 * ۱۲ ب ۳۴۵ (سمت چپ) و کادر «ایران + کد» در سمت راست.
 */
export function PlateBadge({ plate, size = 'md' }: { plate: Plate; size?: 'sm' | 'md' | 'lg' }) {
  if (!plate || !isPlateComplete(plate)) {
    return <span className="muted small">پلاک ناقص</span>;
  }

  const modifier = size === 'sm' ? 'plate--sm' : size === 'lg' ? 'plate--lg' : '';

  return (
    <span className={['plate', modifier].filter(Boolean).join(' ')}>
      <span className="plate__part">{toFaDigits(plate.left)}</span>
      <span className="plate__letter">{plate.letter}</span>
      <span className="plate__part">{toFaDigits(plate.right)}</span>
      <span className="plate__region">
        <span>ایران</span>
        <span>{toFaDigits(plate.region)}</span>
      </span>
    </span>
  );
}
