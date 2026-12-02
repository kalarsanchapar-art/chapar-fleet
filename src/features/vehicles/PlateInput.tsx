import type { Plate } from '../../types';
import { PLATE_LETTERS, PLATE_REGIONS } from '../../lib/plates';
import { onlyDigits, toFaDigits } from '../../lib/digits';

/**
 * ورودی پلاک با همان چیدمان پلاک واقعی:
 * ۱۲ ب ۳۴۵ — ایران ۱۱
 */
export function PlateInput({
  value,
  onChange,
  invalid = false,
}: {
  value: Plate;
  onChange: (plate: Plate) => void;
  invalid?: boolean;
}) {
  const update = (patch: Partial<Plate>) => onChange({ ...value, ...patch });

  return (
    <div className="plate-input">
      <input
        className={['input', 'plate-input__left', invalid ? 'input--error' : ''].filter(Boolean).join(' ')}
        value={toFaDigits(value.left)}
        onChange={(event) => update({ left: onlyDigits(event.target.value, 2) })}
        placeholder="۱۲"
        inputMode="numeric"
        aria-label="دو رقم اول پلاک"
      />
      <select
        className="select plate-input__letter"
        value={value.letter}
        onChange={(event) => update({ letter: event.target.value })}
        aria-label="حرف پلاک"
      >
        {PLATE_LETTERS.map((item) => (
          <option key={item.letter} value={item.letter}>
            {item.letter}
          </option>
        ))}
      </select>
      <input
        className={['input', 'plate-input__right', invalid ? 'input--error' : ''].filter(Boolean).join(' ')}
        value={toFaDigits(value.right)}
        onChange={(event) => update({ right: onlyDigits(event.target.value, 3) })}
        placeholder="۳۴۵"
        inputMode="numeric"
        aria-label="سه رقم پلاک"
      />
      <span className="plate-input__sep">—</span>
      <select
        className="select plate-input__region"
        value={value.region}
        onChange={(event) => update({ region: event.target.value })}
        aria-label="کد ایران"
      >
        <option value="">کد</option>
        {PLATE_REGIONS.map((region) => (
          <option key={region} value={region}>
            {toFaDigits(region)}
          </option>
        ))}
      </select>
    </div>
  );
}
