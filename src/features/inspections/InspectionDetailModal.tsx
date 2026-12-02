import { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Badge, EquipmentStatusBadge, ResultBadge, TypeBadge } from '../../components/ui/Badge';
import { PlateBadge } from '../../components/ui/PlateBadge';
import type { Inspection } from '../../types';
import {
  EQUIPMENT_KEYS,
  EQUIPMENT_LABELS,
  equipmentDefects,
  shiftLabel,
} from '../../lib/schedule';
import { formatDateKey, formatDateTime } from '../../lib/dates';
import { toLatinDigits } from '../../lib/digits';

export function InspectionDetailModal({
  inspection,
  onClose,
}: {
  inspection: Inspection | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!inspection) return null;
  const defects = equipmentDefects(inspection);

  return (
    <Modal
      open={Boolean(inspection)}
      title="جزئیات بازرسی ثبت‌شده"
      subtitle="این سابقه فقط خواندنی است و قابل ویرایش یا حذف نیست."
      onClose={onClose}
      size="lg"
      footer={
        <Button variant="outline" onClick={onClose}>
          بستن
        </Button>
      }
    >
      <div className="flex between wrap" style={{ marginBottom: 16 }}>
        <PlateBadge plate={plateFromSnapshot(inspection)} size="md" />
        <div className="flex gap-6 wrap">
          <TypeBadge type={inspection.type} />
          <ResultBadge result={inspection.result} />
          <Badge tone="neutral">{shiftLabel(inspection.shift)}</Badge>
        </div>
      </div>

      <div className="kv">
        <div className="kv__item">
          <span className="kv__label">تاریخ و ساعت بازرسی</span>
          <span className="kv__value">{formatDateTime(inspection.inspectedAt)}</span>
        </div>
        <div className="kv__item">
          <span className="kv__label">کارشناس بازرسی</span>
          <span className="kv__value">{inspection.inspectorName}</span>
        </div>
        <div className="kv__item">
          <span className="kv__label">راننده خودرو</span>
          <span className="kv__value">{inspection.driverSnapshot}</span>
        </div>
        <div className="kv__item">
          <span className="kv__label">شیفت کاری</span>
          <span className="kv__value">{shiftLabel(inspection.shift)}</span>
        </div>
        <div className="kv__item">
          <span className="kv__label">شروع بازه ضبط دوربین</span>
          <span className="kv__value">{formatDateKey(inspection.recordingStart)}</span>
        </div>
        <div className="kv__item">
          <span className="kv__label">پایان بازه ضبط دوربین</span>
          <span className="kv__value">{formatDateKey(inspection.recordingEnd)}</span>
        </div>
      </div>

      <hr className="divider" />

      <div className="section-title" style={{ marginBottom: 10 }}>
        وضعیت تجهیزات
      </div>
      <div className="equipment-grid">
        {EQUIPMENT_KEYS.map((key) => (
          <div className="equipment-item" key={key}>
            <div className="equipment-item__head">{EQUIPMENT_LABELS[key]}</div>
            <div>
              <EquipmentStatusBadge status={inspection[key]} />
            </div>
          </div>
        ))}
      </div>

      {inspection.reason ? (
        <>
          <hr className="divider" />
          <div className="kv__item">
            <span className="kv__label">دلیل بازرسی پیش از موعد / فوق‌العاده</span>
            <span className="kv__value">{inspection.reason}</span>
          </div>
        </>
      ) : null}

      {inspection.notes ? (
        <div className="mt-14 kv__item">
          <span className="kv__label">توضیحات بازرس</span>
          <span className="kv__value">{inspection.notes}</span>
        </div>
      ) : null}

      {defects.length > 0 ? (
        <div className="notice notice--danger mt-14">
          <Badge tone="danger" dot>
            {defects.length} تجهیز معیوب
          </Badge>
          <span>{defects.map((key) => EQUIPMENT_LABELS[key]).join('، ')}</span>
        </div>
      ) : null}

      <button
        type="button"
        className="btn btn--ghost btn--sm mt-14"
        onClick={() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        }}
      >
        {copied ? 'شناسه سابقه کپی شد' : `شناسه سابقه: ${inspection.id}`}
      </button>
    </Modal>
  );
}

/** Rebuilds a displayable plate object from the stored snapshot text. */
function plateFromSnapshot(inspection: Inspection) {
  const text = toLatinDigits(inspection.plateSnapshot);
  const core = text.match(/(\d{2})\s*([^\s\d—]+)\s*(\d{3})/);
  if (!core) return { left: '', letter: 'ب', right: '', region: '' };
  const region = text.match(/ایران\s*(\d{2})/) ?? text.match(/—\s*(\d{2})\s*$/);
  return {
    left: core[1],
    letter: core[2],
    right: core[3],
    region: region ? region[1] : '',
  };
}
