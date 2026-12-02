import type { ReactNode } from 'react';
import type { EquipmentStatus } from '../../types';
import { STATUS_LABELS, VEHICLE_STATUS_META, type VehicleStatus } from '../../lib/schedule';

export type BadgeTone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

const TONE_FALLBACK: Record<string, BadgeTone> = {
  ok: 'ok',
  warn: 'warn',
  danger: 'danger',
  info: 'info',
  neutral: 'neutral',
};

export function Badge({
  tone = 'neutral',
  dot = false,
  children,
  className,
}: {
  tone?: BadgeTone | string;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const safeTone = TONE_FALLBACK[tone] ?? 'neutral';
  return (
    <span
      className={['badge', `badge--${safeTone}`, dot ? 'badge--dot' : '', className ?? '']
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </span>
  );
}

const EQUIPMENT_TONE: Record<EquipmentStatus, BadgeTone> = {
  ok: 'ok',
  faulty: 'danger',
  missing: 'warn',
  na: 'neutral',
};

export function EquipmentStatusBadge({ status }: { status: EquipmentStatus }) {
  return <Badge tone={EQUIPMENT_TONE[status]}>{STATUS_LABELS[status]}</Badge>;
}

export function VehicleStatusBadge({ status }: { status: VehicleStatus }) {
  const meta = VEHICLE_STATUS_META[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function ResultBadge({ result }: { result: 'passed' | 'failed' }) {
  return result === 'passed' ? (
    <Badge tone="ok" dot>
      قبول
    </Badge>
  ) : (
    <Badge tone="danger" dot>
      دارای نقص
    </Badge>
  );
}

export function TypeBadge({ type }: { type: 'regular' | 'early' }) {
  return type === 'regular' ? (
    <Badge tone="info">دوره‌ای</Badge>
  ) : (
    <Badge tone="warn">فوق‌العاده</Badge>
  );
}
