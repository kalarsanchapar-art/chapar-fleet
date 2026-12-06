import { useEffect, useState } from 'react';
import { api } from '../lib/api';

/** تصویر بارکد اختصاصی خودرو؛ از سرور با احراز هویت خوانده می‌شود. */
export function VehicleBarcode({ vehicleId, className }: { vehicleId: string; className?: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!vehicleId) return undefined;
    let active = true;
    let objectUrl = '';

    setError('');
    setUrl('');
    api
      .vehicleBarcode(vehicleId)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : 'دریافت بارکد انجام نشد.');
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [vehicleId]);

  if (error) {
    return <div className={['barcode-image', 'barcode-image--empty', className ?? ''].filter(Boolean).join(' ')}>{error}</div>;
  }

  if (!url) {
    return (
      <div className={['barcode-image', 'barcode-image--empty', className ?? ''].filter(Boolean).join(' ')}>
        در حال آماده‌سازی بارکد…
      </div>
    );
  }

  return (
    <div className={['barcode-image', className ?? ''].filter(Boolean).join(' ')}>
      <img src={url} alt="بارکد اختصاصی خودرو" />
    </div>
  );
}
