import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { toFaDigits } from '../../lib/digits';

interface StatCardProps {
  label: string;
  value: number | string;
  hint?: ReactNode;
  icon: IconName;
  tone?: 'info' | 'ok' | 'warn' | 'danger';
  to?: string;
}

export function StatCard({ label, value, hint, icon, tone = 'info', to }: StatCardProps) {
  const display = typeof value === 'number' ? toFaDigits(value) : value;
  const content = (
    <>
      <div className="stat__icon">
        <Icon name={icon} size={20} />
      </div>
      <div className="grow">
        <div className="stat__label">{label}</div>
        <div className="stat__value">{display}</div>
        {hint ? <div className="stat__hint">{hint}</div> : null}
      </div>
    </>
  );

  const className = ['stat', `stat--${tone}`, to ? 'stat--link' : ''].filter(Boolean).join(' ');

  if (to) {
    return (
      <Link to={to} className={className}>
        {content}
      </Link>
    );
  }

  return <div className={className}>{content}</div>;
}
