import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/Icon';
import { toDateKey } from '../../lib/dates';
import { toFaDigits } from '../../lib/digits';
import {
  calendarGrid,
  formatClock,
  formatGregorianLong,
  formatJalaliLong,
  formatJalaliShort,
} from '../../lib/persian-calendar';

/* ─────────────────────────────────────────────────────────────
   تاریخ و ساعت زنده: شمسی و میلادی، همیشه با تاریخ امروز سیستم.
   هر ثانیه به‌روز می‌شود و با کلیک، تقویم شمسی ماه باز می‌شود.
   ───────────────────────────────────────────────────────────── */

export function LiveDate() {
  const [now, setNow] = useState(() => new Date());
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let timer = 0;
    const tick = () => {
      setNow(new Date());
      /* هم‌ترازی با شروع ثانیه بعد تا ساعت بدون لرزش بماند */
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const todayKey = toDateKey(now);
  const grid = useMemo(() => calendarGrid(new Date(), offset), [todayKey, offset]);

  const toggle = () => {
    setOffset(0);
    setOpen((value) => !value);
  };

  return (
    <div className="live-date" ref={rootRef}>
      <button
        type="button"
        className="live-date__btn"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="تاریخ و ساعت — تقویم شمسی و میلادی"
      >
        <span className="live-date__clock num">{formatClock(now, true)}</span>
        <span className="live-date__lines">
          <span className="live-date__jalali live-date__jalali--long">{formatJalaliLong(now)}</span>
          <span className="live-date__jalali live-date__jalali--short">{formatJalaliShort(now)}</span>
          <span className="live-date__gregorian">{formatGregorianLong(now)}</span>
        </span>
        <Icon name="calendar" size={15} />
      </button>

      {open ? (
        <div className="calendar-popover" role="dialog" aria-label="تقویم شمسی">
          <div className="calendar-popover__head">
            <div className="calendar-popover__title">{grid.title}</div>
            <div className="calendar-popover__nav">
              <button
                type="button"
                className="calendar-popover__btn"
                onClick={() => setOffset((value) => value - 1)}
                aria-label="ماه قبل"
              >
                <Icon name="chevron-right" size={15} />
              </button>
              <button
                type="button"
                className="calendar-popover__btn"
                onClick={() => setOffset((value) => value + 1)}
                aria-label="ماه بعد"
              >
                <Icon name="chevron-left" size={15} />
              </button>
            </div>
          </div>

          <div className="calendar-grid">
            {grid.weekdays.map((weekday) => (
              <span className="calendar-grid__wd" key={weekday}>
                {weekday}
              </span>
            ))}
            {grid.cells.map((cell, index) =>
              cell ? (
                <span
                  key={cell.key}
                  className={[
                    'calendar-grid__day',
                    cell.isToday ? 'calendar-grid__day--today' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-current={cell.isToday ? 'date' : undefined}
                >
                  {toFaDigits(cell.day)}
                </span>
              ) : (
                <span className="calendar-grid__day calendar-grid__day--empty" key={`empty-${index}`} />
              ),
            )}
          </div>

          <div className="calendar-popover__foot">
            <div>
              <span className="strong">{formatJalaliLong(now)}</span> — {formatGregorianLong(now)}
            </div>
            <div>
              ساعت <span className="num">{formatClock(now, true)}</span> — تاریخ و ساعت از سیستم همین
              دستگاه خوانده می‌شود.
            </div>
            <div className="btn-group mt-8">
              <button
                type="button"
                className="btn btn--sm btn--soft"
                onClick={() => setOffset(0)}
                disabled={offset === 0}
              >
                ماه جاری
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
