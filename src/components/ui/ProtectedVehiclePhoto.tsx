import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Icon } from './Icon';

export function ProtectedVehiclePhoto({
  vehicleId,
  refreshKey = 0,
  className = '',
  alt = 'تصویر خودرو',
}: {
  vehicleId: string;
  refreshKey?: number;
  className?: string;
  alt?: string;
}) {
  const [url, setUrl] = useState('');

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setUrl('');
    api.vehiclePhoto(vehicleId)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch(() => setUrl(''));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [vehicleId, refreshKey]);

  return (
    <div className={['vehicle-photo', className].filter(Boolean).join(' ')}>
      {url ? <img src={url} alt={alt} /> : <Icon name="truck" size={26} />}
    </div>
  );
}
