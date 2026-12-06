import { useState } from 'react';
import type { Vehicle } from '../../types';
import { useApp } from '../../state/AppStore';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { VehicleBarcode } from '../../components/VehicleBarcode';
import { formatPlate } from '../../lib/plates';
import {
  barcodeFileName,
  downloadVehicleBarcodePdf,
  downloadVehicleBarcodePng,
  fetchVehicleBarcodeSvg,
  printVehicleBarcodeLabel,
} from '../../lib/vehicle-barcode';

/**
 * کارت بارکد اختصاصی خودرو.
 * بارکد یک‌بار هنگام ثبت خودرو ساخته می‌شود و اینجا نمایش، چاپ و
 * دریافت PNG و PDF آن ممکن است؛ شناسه در دیتابیس نگهداری می‌شود.
 */
export function VehicleBarcodeCard({ vehicle }: { vehicle: Vehicle }) {
  const { notify } = useApp();
  const [busy, setBusy] = useState<'png' | 'pdf' | 'print' | ''>('');
  const barcode = vehicle.barcode || '';
  const plateText = formatPlate(vehicle.plate);

  const downloadPng = async () => {
    setBusy('png');
    try {
      await downloadVehicleBarcodePng(vehicle.id, barcodeFileName(vehicle.plate, barcode, 'png'));
      notify('تصویر PNG بارکد آماده شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'دریافت تصویر بارکد انجام نشد.', 'danger');
    } finally {
      setBusy('');
    }
  };

  const downloadPdf = async () => {
    setBusy('pdf');
    try {
      await downloadVehicleBarcodePdf(vehicle.id, barcodeFileName(vehicle.plate, barcode, 'pdf'));
      notify('برچسب PDF بارکد آماده چاپ شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'دریافت PDF بارکد انجام نشد.', 'danger');
    } finally {
      setBusy('');
    }
  };

  const printLabel = async () => {
    setBusy('print');
    try {
      const svg = await fetchVehicleBarcodeSvg(vehicle.id);
      printVehicleBarcodeLabel(svg, `برچسب بارکد ${plateText}`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'چاپ بارکد انجام نشد.', 'danger');
    } finally {
      setBusy('');
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(barcode);
      notify('شناسه بارکد کپی شد.', 'ok');
    } catch {
      notify('کپی شناسه بارکد در این مرورگر ممکن نشد.', 'warn');
    }
  };

  return (
    <section className="card vehicle-barcode-card" style={{ marginBottom: 16 }}>
      <div className="card__head">
        <div>
          <div className="card__title">بارکد اختصاصی خودرو</div>
          <div className="card__sub">
            این بارکد یکتاست و با اسکن آن، حراست ورود و خروج همین خودرو را ثبت می‌کند.
          </div>
        </div>
        <span className="barcode-code">{barcode || '—'}</span>
      </div>
      <div className="card__body">
        {barcode ? (
          <>
            <VehicleBarcode vehicleId={vehicle.id} />
            <div className="barcode-meta">
              <span className="barcode-meta__plate">{plateText}</span>
              <span className="tiny muted">شناسه بارکد: <span className="num">{barcode}</span></span>
            </div>
            <div className="barcode-actions">
              <Button size="sm" icon="download" onClick={() => void downloadPng()} disabled={Boolean(busy)}>
                {busy === 'png' ? 'در حال آماده‌سازی…' : 'تصویر PNG'}
              </Button>
              <Button size="sm" icon="print" onClick={() => void printLabel()} disabled={Boolean(busy)}>
                {busy === 'print' ? 'در حال آماده‌سازی…' : 'چاپ بارکد'}
              </Button>
              <Button size="sm" icon="file" onClick={() => void downloadPdf()} disabled={Boolean(busy)}>
                {busy === 'pdf' ? 'در حال آماده‌سازی…' : 'فایل PDF'}
              </Button>
              <Button size="sm" variant="ghost" icon="clipboard" onClick={() => void copyCode()}>
                کپی شناسه
              </Button>
            </div>
            <div className="tiny muted mt-8">
              <Icon name="info" size={13} /> بارکد را روی خودرو نصب کنید؛ اطلاعات پلاک از دیتابیس خوانده می‌شود و
              به محتوای بارکد وابسته نیست.
            </div>
          </>
        ) : (
          <div className="notice notice--warn">
            <Icon name="warning" size={16} />
            <div>
              بارکد اختصاصی پس از اتصال به سرور و ذخیره‌سازی خودرو در دیتابیس ساخته می‌شود؛ در حالت محلی
              (بدون سرور) بارکد صادر نمی‌شود.
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
