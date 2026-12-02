import { useEffect, useState } from 'react';
import type { Vehicle } from '../../types';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Field, Input, Textarea } from '../../components/ui/Field';
import { PlateInput } from './PlateInput';
import { useApp } from '../../state/AppStore';
import { emptyPlate, isPlateComplete, parsePlateText } from '../../lib/plates';

interface VehicleFormModalProps {
  open: boolean;
  vehicle?: Vehicle | null;
  initialPlateText?: string;
  onClose: () => void;
  onSaved?: (vehicle: Vehicle) => void;
}

interface FormState {
  plate: Vehicle['plate'];
  driverName: string;
  ownerName: string;
  cameraAsset: string;
  gpsAsset: string;
  active: boolean;
  notes: string;
}

const EMPTY_FORM: FormState = {
  plate: emptyPlate(),
  driverName: '',
  ownerName: '',
  cameraAsset: '',
  gpsAsset: '',
  active: true,
  notes: '',
};

export function VehicleFormModal({
  open,
  vehicle,
  initialPlateText,
  onClose,
  onSaved,
}: VehicleFormModalProps) {
  const { addVehicle, updateVehicle, notify } = useApp();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    if (vehicle) {
      setForm({
        plate: vehicle.plate,
        driverName: vehicle.driverName,
        ownerName: vehicle.ownerName,
        cameraAsset: vehicle.cameraAsset,
        gpsAsset: vehicle.gpsAsset,
        active: vehicle.active,
        notes: vehicle.notes,
      });
    } else {
      setForm({
        ...EMPTY_FORM,
        plate: initialPlateText ? parsePlateText(initialPlateText) : emptyPlate(),
      });
    }
    setErrors({});
  }, [open, vehicle, initialPlateText]);

  const update = (patch: Partial<FormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const handleSubmit = () => {
    const nextErrors: Record<string, string> = {};
    if (!isPlateComplete(form.plate)) nextErrors.plate = 'پلاک خودرو باید کامل وارد شود.';
    if (!form.driverName.trim()) nextErrors.driverName = 'نام و نام خانوادگی راننده الزامی است.';
    if (!form.ownerName.trim()) nextErrors.ownerName = 'نام مالک خودرو الزامی است.';
    if (!form.cameraAsset.trim()) nextErrors.cameraAsset = 'شماره اموال دوربین الزامی است.';
    if (!form.gpsAsset.trim()) nextErrors.gpsAsset = 'شماره اموال ردیاب الزامی است.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      plate: form.plate,
      driverName: form.driverName,
      ownerName: form.ownerName,
      cameraAsset: form.cameraAsset,
      gpsAsset: form.gpsAsset,
      active: form.active,
      notes: form.notes,
    };

    if (vehicle) {
      const result = updateVehicle(vehicle.id, payload);
      if (!result.ok) {
        notify(result.message ?? 'ویرایش خودرو انجام نشد.', 'danger');
        return;
      }
      notify('اطلاعات خودرو با موفقیت به‌روزرسانی شد.', 'ok');
      onSaved?.({ ...vehicle, ...payload });
      onClose();
      return;
    }

    const result = addVehicle(payload);
    if (!result.ok) {
      notify(result.message ?? 'ثبت خودرو انجام نشد.', 'danger');
      return;
    }
    notify('خودرو جدید با موفقیت ثبت شد.', 'ok');
    if (result.vehicle) onSaved?.(result.vehicle);
    onClose();
  };

  return (
    <Modal
      open={open}
      title={vehicle ? 'ویرایش اطلاعات خودرو' : 'ثبت خودرو جدید'}
      subtitle="پلاک، راننده، مالک و شماره اموال تجهیزات ناوگان را وارد کنید."
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            انصراف
          </Button>
          <Button variant="primary" icon="check" onClick={handleSubmit}>
            {vehicle ? 'ذخیره تغییرات' : 'ثبت خودرو'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field
          label="پلاک خودرو"
          required
          error={errors.plate}
          hint="به ترتیب پلاک: ۱۲ ب ۳۴۵ — ایران ۱۱"
          className="span-2"
        >
          <PlateInput
            value={form.plate}
            onChange={(plate) => update({ plate })}
            invalid={Boolean(errors.plate)}
          />
        </Field>

        <Field label="نام و نام خانوادگی راننده" required error={errors.driverName}>
          <Input
            value={form.driverName}
            onChange={(event) => update({ driverName: event.target.value })}
            placeholder="مثال: علی رضایی"
            invalid={Boolean(errors.driverName)}
          />
        </Field>

        <Field label="نام مالک خودرو" required error={errors.ownerName}>
          <Input
            value={form.ownerName}
            onChange={(event) => update({ ownerName: event.target.value })}
            placeholder="شرکت یا مالک شخصی"
            invalid={Boolean(errors.ownerName)}
          />
        </Field>

        <Field label="شماره اموال دوربین" required error={errors.cameraAsset} hint="مثال: CAM-1402-0117">
          <Input
            value={form.cameraAsset}
            onChange={(event) => update({ cameraAsset: event.target.value })}
            placeholder="CAM-1402-0117"
            className="num"
            invalid={Boolean(errors.cameraAsset)}
          />
        </Field>

        <Field label="شماره اموال ردیاب GPS" required error={errors.gpsAsset} hint="مثال: GPS-1402-0117">
          <Input
            value={form.gpsAsset}
            onChange={(event) => update({ gpsAsset: event.target.value })}
            placeholder="GPS-1402-0117"
            className="num"
            invalid={Boolean(errors.gpsAsset)}
          />
        </Field>

        <Field label="وضعیت خودرو" className="span-2">
          <div className="segmented segmented--block" role="radiogroup" aria-label="وضعیت خودرو">
            <button
              type="button"
              role="radio"
              aria-checked={form.active}
              className={['segmented__opt', form.active ? 'segmented__opt--active' : ''].filter(Boolean).join(' ')}
              onClick={() => update({ active: true })}
            >
              فعال — در چرخه بازرسی
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={!form.active}
              className={['segmented__opt', !form.active ? 'segmented__opt--active' : ''].filter(Boolean).join(' ')}
              onClick={() => update({ active: false })}
            >
              غیرفعال — خارج از چرخه
            </button>
          </div>
        </Field>

        <Field label="توضیحات" className="span-2" hint="ثبت توضیحات اختیاری درباره خودرو یا وضعیت آن">
          <Textarea
            value={form.notes}
            onChange={(event) => update({ notes: event.target.value })}
            placeholder="مثال: خودرو در تعمیرگاه مرکزی است."
          />
        </Field>
      </div>
    </Modal>
  );
}
