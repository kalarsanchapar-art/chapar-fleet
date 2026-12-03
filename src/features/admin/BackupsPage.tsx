import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import type { BackupInfo } from '../../types';
import { formatDateTime } from '../../lib/dates';
import { toFaDigits } from '../../lib/digits';
import { useApp } from '../../state/AppStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';

function formatBytes(value = 0): string {
  if (value < 1024) return `${toFaDigits(value)} بایت`;
  if (value < 1024 * 1024) return `${toFaDigits((value / 1024).toFixed(1))} کیلوبایت`;
  return `${toFaDigits((value / (1024 * 1024)).toFixed(1))} مگابایت`;
}

export function BackupsPage() {
  const { serverMode, notify, currentUser } = useApp();
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [downloading, setDownloading] = useState('');

  const refresh = useCallback(async () => {
    if (!serverMode) {
      setLoading(false);
      return;
    }
    try {
      setBackups((await api.listBackups()).backups);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'دریافت فهرست نسخه‌های پشتیبان انجام نشد.', 'danger');
    } finally {
      setLoading(false);
    }
  }, [serverMode, notify]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = async () => {
    setCreating(true);
    try {
      const response = await api.createBackup();
      setBackups((items) => [response.backup, ...items.filter((item) => item.id !== response.backup.id)]);
      notify('نسخه پشتیبان دیتابیس و تصاویر ساخته شد.', 'ok');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'ساخت نسخه پشتیبان انجام نشد.', 'danger');
    } finally {
      setCreating(false);
    }
  };

  const download = async (backup: BackupInfo) => {
    setDownloading(backup.id);
    try {
      await api.downloadBackup(backup.id);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'دریافت فایل پشتیبان انجام نشد.', 'danger');
    } finally {
      setDownloading('');
    }
  };

  return (
    <>
      <PageHeader
        title="پشتیبان‌گیری و بازیابی داده‌ها"
        subtitle={`نسخه‌های پشتیبان شامل جدول‌های MySQL و تصاویر خودرو هستند${currentUser ? ` — ${currentUser.fullName}` : ''}`}
        actions={<Button variant="primary" icon="plus" onClick={() => void create()} disabled={!serverMode || creating}>{creating ? 'در حال ساخت…' : 'ساخت نسخه پشتیبان'}</Button>}
      />

      <div className="notice notice--warn backup-warning">
        <Icon name="warning" size={17} />
        <div><strong>حفاظت از نسخه‌ها</strong><div>این فایل‌ها شامل داده‌های سازمانی و اطلاعات حساس حساب‌ها هستند. نسخه دریافتی را در محل امن دیگری نگهداری کنید؛ نگهداری نسخه پشتیبان روی همان دیسک، جایگزین پشتیبان مستقل نیست.</div></div>
      </div>

      {!serverMode ? <div className="notice">برای تهیه نسخه پشتیبان باید سرور و دیتابیس فعال باشند.</div> : null}

      <section className="card">
        <div className="card__head"><div><div className="card__title">نسخه‌های موجود</div><div className="card__sub">تصاویر از mount پایدار /app/uploads خوانده می‌شوند و در فایل آرشیو کنار خروجی دیتابیس قرار می‌گیرند.</div></div><Button size="sm" variant="outline" icon="refresh" onClick={() => void refresh()} disabled={loading}>به‌روزرسانی</Button></div>
        <div className="card__body backup-list">
          {loading ? <div className="empty__text">در حال بارگیری…</div> : null}
          {!loading && backups.length === 0 ? <div className="empty__text">هنوز نسخه پشتیبانی ساخته نشده است.</div> : null}
          {backups.map((backup) => <div className="backup-row" key={backup.id}><div className="backup-row__icon"><Icon name="file" size={20} /></div><div className="grow"><div className="backup-row__title">{backup.id}</div><div className="tiny muted">{formatDateTime(backup.createdAt)} · {formatBytes(backup.sizeBytes)} · {toFaDigits(backup.fileCount || 0)} فایل</div><div className="tiny muted">تصاویر: {toFaDigits(backup.photos?.copiedFiles || 0)} از {toFaDigits(backup.photos?.metadataRows || 0)} کپی‌شده</div></div><Badge tone={backup.photos?.missing?.length ? 'warn' : 'ok'}>{backup.photos?.missing?.length ? 'بررسی تصاویر' : 'آماده'}</Badge><Button size="sm" variant="outline" icon="download" onClick={() => void download(backup)} disabled={downloading === backup.id}>{downloading === backup.id ? 'دریافت…' : 'دریافت آرشیو'}</Button></div>)}
        </div>
      </section>
    </>
  );
}
