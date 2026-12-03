import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Badge, EquipmentStatusBadge, ResultBadge, TypeBadge, VehicleStatusBadge } from '../../components/ui/Badge';
import { PlateBadge } from '../../components/ui/PlateBadge';
import { ProtectedVehiclePhoto } from '../../components/ui/ProtectedVehiclePhoto';
import { Icon } from '../../components/ui/Icon';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { InspectionDetailModal } from '../inspections/InspectionDetailModal';
import { searchVehicles } from '../../lib/plates';
import { formatDateKey, formatDateTime, dateKeyOfIso, relativeDayLabel } from '../../lib/dates';
import {
  EQUIPMENT_KEYS,
  EQUIPMENT_LABELS,
  inspectionsOfVehicle,
  shiftLabel,
} from '../../lib/schedule';
import { toFaDigits } from '../../lib/digits';
import type { Inspection, Vehicle } from '../../types';

export function PlateSearchPage() {
  const { vehicles, inspections, today, can, eligibilityFor, summaryFor } = useApp();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Inspection | null>(null);

  useEffect(() => {
    const incoming = params.get('q');
    if (incoming) {
      setQuery(incoming);
      setSelectedId(null);
    }
  }, [params]);

  const results = useMemo(() => (query.trim() ? searchVehicles(vehicles, query) : []), [vehicles, query]);
  const selected: Vehicle | null = useMemo(() => {
    if (selectedId) return vehicles.find((vehicle) => vehicle.id === selectedId) ?? null;
    return results.length === 1 ? results[0] : null;
  }, [selectedId, vehicles, results]);

  const summary = selected ? summaryFor(selected.id) : null;
  const eligibility = selected ? eligibilityFor(selected.id) : null;
  const history = selected ? inspectionsOfVehicle(inspections, selected.id) : [];

  const columns: Column<Inspection>[] = [
    {
      key: 'date',
      header: 'تاریخ و ساعت',
      render: (item) => <span className="small nowrap">{formatDateTime(item.inspectedAt)}</span>,
    },
    {
      key: 'shift',
      header: 'شیفت',
      render: (item) => <Badge tone="neutral">{shiftLabel(item.shift)}</Badge>,
    },
    {
      key: 'equipment',
      header: 'وضعیت تجهیزات',
      render: (item) => (
        <div className="status-row">
          {EQUIPMENT_KEYS.map((key) => (
            <span key={key} title={EQUIPMENT_LABELS[key]}>
              <EquipmentStatusBadge status={item[key]} />
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'result',
      header: 'نتیجه',
      render: (item) => <ResultBadge result={item.result} />,
    },
    {
      key: 'type',
      header: 'نوع',
      render: (item) => <TypeBadge type={item.type} />,
    },
    {
      key: 'inspector',
      header: 'بازرس',
      render: (item) => <span className="small">{item.inspectorName}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (item) => (
        <Button size="sm" variant="ghost" icon="eye" onClick={() => setDetail(item)}>
          جزئیات
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="جستجوی پلاک و شناسایی خودرو"
        subtitle="با وارد کردن پلاک، سابقه خودرو و امکان ثبت بازرسی را بررسی کنید"
      />

      <section className="plate-search" style={{ marginBottom: 16 }}>
        <div className="plate-search__title">پلاک خودرو را وارد کنید</div>
        <div className="plate-search__sub">
          جستجو با بخشی از پلاک، حرف، نام راننده یا شماره اموال تجهیزات نیز انجام می‌شود؛ اعداد فارسی و
          انگلیسی هر دو پذیرفته می‌شوند.
        </div>
        <div className="plate-search__box">
          <Icon name="search" size={20} className="plate-search__icon" />
          <input
            className="input"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedId(null);
              const next = new URLSearchParams(params);
              if (event.target.value) next.set('q', event.target.value);
              else next.delete('q');
              setParams(next, { replace: true });
            }}
            placeholder="مثال: ۱۲ ب ۳۴۵ یا 12ب345 یا 345"
            aria-label="جستجوی پلاک"
            autoFocus
          />
          {query ? (
            <button
              type="button"
              className="plate-search__clear"
              onClick={() => {
                setQuery('');
                setSelectedId(null);
                const next = new URLSearchParams(params);
                next.delete('q');
                setParams(next, { replace: true });
              }}
              aria-label="پاک کردن جستجو"
            >
              <Icon name="close" size={16} />
            </button>
          ) : null}
        </div>

        {results.length > 0 ? (
          <div className="plate-results">
            {results.map((vehicle) => (
              <button
                key={vehicle.id}
                type="button"
                className={['plate-result', selected?.id === vehicle.id ? 'plate-result--active' : '']
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setSelectedId(vehicle.id)}
              >
                <PlateBadge plate={vehicle.plate} size="sm" />
                <div className="plate-result__main">
                  <div className="plate-result__name">{vehicle.driverName}</div>
                  <div className="plate-result__meta">
                    مالک: {vehicle.ownerName} — دوربین {vehicle.cameraAsset} — ردیاب {vehicle.gpsAsset || 'ثبت نشده'}
                  </div>
                </div>
                <Icon name="chevron-left" size={16} />
              </button>
            ))}
          </div>
        ) : null}

        {query.trim().length >= 3 && results.length === 0 ? (
          <div className="notice notice--warn mt-14">
            <Icon name="warning" size={16} />
            <div>
              <div className="notice__title">این پلاک در سامانه ثبت نشده است</div>
              <div>پلاک شناسایی نشد. اگر خودرو جدید به ناوگان اضافه شده، ابتدا اطلاعات آن را ثبت کنید.</div>
              <Link
                to={`/vehicles?register=1&plate=${encodeURIComponent(query)}`}
                className="btn btn--primary btn--sm mt-8"
              >
                <Icon name="plus" size={14} />
                ثبت خودروی جدید با این پلاک
              </Link>
            </div>
          </div>
        ) : null}

        {!query ? (
          <div className="tiny muted mt-14">
            راهنما: برای مشاهده سابقه، حداقل سه رقم از پلاک یا نام راننده را وارد کنید.
          </div>
        ) : null}
      </section>

      {selected && summary && eligibility ? (
        <>
          <section className="card" style={{ marginBottom: 16 }}>
            <div className="card__body">
              <div className="vehicle-head">
                <ProtectedVehiclePhoto vehicleId={selected.id} />
                <PlateBadge plate={selected.plate} size="lg" />
                <div className="grow">
                  <div className="vehicle-head__title">{selected.driverName}</div>
                  <div className="small muted">
                    مالک: {selected.ownerName} — شماره اموال: {selected.cameraAsset} / {selected.gpsAsset || 'ثبت نشده'}
                  </div>
                </div>
                <div className="flex gap-6 wrap">
                  <VehicleStatusBadge status={summary.status} />
                  <Badge tone={selected.active ? 'ok' : 'neutral'}>
                    {selected.active ? 'فعال' : 'غیرفعال'}
                  </Badge>
                </div>
              </div>

              <hr className="divider" />

              <div className="grid-4">
                <div className="kv__item">
                  <span className="kv__label">آخرین بازرسی</span>
                  <span className="kv__value">
                    {summary.lastInspectionDateKey ? formatDateKey(summary.lastInspectionDateKey) : 'بدون سابقه'}
                  </span>
                </div>
                <div className="kv__item">
                  <span className="kv__label">آخرین بازرسی موفق</span>
                  <span className="kv__value">
                    {summary.lastSuccessful ? formatDateKey(dateKeyOfIso(summary.lastSuccessful.inspectedAt)) : '—'}
                  </span>
                </div>
                <div className="kv__item">
                  <span className="kv__label">موعد مجاز بازرسی بعدی</span>
                  <span className="kv__value">
                    {summary.nextDueDate
                      ? `${formatDateKey(summary.nextDueDate)} (${relativeDayLabel(summary.nextDueDate)})`
                      : '—'}
                  </span>
                </div>
                <div className="kv__item">
                  <span className="kv__label">تعداد کل بازرسی‌ها</span>
                  <span className="kv__value">{toFaDigits(summary.totalInspections)} سابقه</span>
                </div>
              </div>

              <div className={`notice notice--${eligibility.tone} mt-14`}>
                <Icon
                  name={eligibility.kind === 'duplicate' ? 'warning' : eligibility.kind === 'early' ? 'clock' : 'info'}
                  size={16}
                />
                <div>
                  <div className="notice__title">
                    {eligibility.kind === 'duplicate'
                      ? 'بازرسی امروز ثبت شده است'
                      : eligibility.kind === 'early'
                        ? 'بازرسی پیش از موعد'
                        : eligibility.kind === 'first'
                          ? 'نخستین بازرسی'
                          : 'مجاز به ثبت بازرسی دوره‌ای'}
                  </div>
                  <div>{eligibility.message}</div>
                </div>
              </div>

              <div className="btn-group mt-14">
                {can('inspections.create') ? (
                  <Link to={`/inspections/new?vehicle=${selected.id}`} className="btn btn--primary btn--sm">
                    <Icon name="clipboard" size={15} />
                    ثبت بازرسی برای این خودرو
                  </Link>
                ) : null}
                {can('vehicles.view') ? (
                  <Link to={`/vehicles/${selected.id}`} className="btn btn--outline btn--sm">
                    <Icon name="eye" size={15} />
                    پرونده کامل خودرو
                  </Link>
                ) : null}
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <div>
                <div className="card__title">تاریخچه کامل بازرسی‌ها</div>
                <div className="card__sub">{toFaDigits(history.length)} سابقه ثبت‌شده برای این خودرو</div>
              </div>
            </div>
            <div className="card__body card__body--tight">
              <DataTable
                columns={columns}
                rows={history}
                keyOf={(item) => item.id}
                compact
                empty={
                  <EmptyState
                    icon="clipboard"
                    title="بازرسی‌ای برای این خودرو ثبت نشده است"
                    text="این خودرو تازه به ناوگان اضافه شده یا هنوز بازرسی نشده است."
                  />
                }
              />
            </div>
          </section>
        </>
      ) : query.trim().length >= 3 && results.length === 0 ? null : (
        <div className="card">
          <EmptyState
            icon="search"
            title="پلاک خودرو را جستجو کنید"
            text="پس از انتخاب خودرو، مشخصات کامل، تاریخچه بازرسی‌ها، آخرین بازرسی و موعد مجاز بازرسی بعدی نمایش داده می‌شود."
          />
        </div>
      )}

      <InspectionDetailModal inspection={detail} onClose={() => setDetail(null)} />
    </>
  );
}
