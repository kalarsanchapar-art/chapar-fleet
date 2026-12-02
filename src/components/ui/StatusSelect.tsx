import type { EquipmentStatus } from '../../types';
import { EQUIPMENT_STATUS_OPTIONS } from '../../lib/schedule';

const TONE: Record<EquipmentStatus, string> = {
  ok: 'ok',
  faulty: 'danger',
  missing: 'warn',
  na: 'neutral',
};

export function StatusSelect({
  value,
  onChange,
  label,
}: {
  value: EquipmentStatus;
  onChange: (status: EquipmentStatus) => void;
  label: string;
}) {
  return (
    <div
      className={`segmented segmented--${TONE[value]} segmented--block`}
      role="radiogroup"
      aria-label={label}
    >
      {EQUIPMENT_STATUS_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={['segmented__opt', value === option.value ? 'segmented__opt--active' : '']
            .filter(Boolean)
            .join(' ')}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
