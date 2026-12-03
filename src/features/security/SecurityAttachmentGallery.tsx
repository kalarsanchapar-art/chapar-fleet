import { useEffect, useState } from 'react';
import type { SecurityAttachment } from '../../types';
import { api } from '../../lib/api';

interface LoadedAttachment extends SecurityAttachment {
  url: string;
}

export function SecurityAttachmentGallery({
  attachments,
  compact = false,
}: {
  attachments: SecurityAttachment[];
  compact?: boolean;
}) {
  const attachmentKey = attachments.map((item) => item.id).join(',');
  const [loaded, setLoaded] = useState<LoadedAttachment[]>([]);

  useEffect(() => {
    let active = true;
    const objectUrls: string[] = [];
    setLoaded([]);
    Promise.all(attachments.map(async (attachment) => {
      try {
        const blob = await api.securityAttachment(attachment.id);
        const url = URL.createObjectURL(blob);
        objectUrls.push(url);
        return { ...attachment, url };
      } catch {
        return null;
      }
    })).then((items) => {
      if (active) setLoaded(items.filter((item): item is LoadedAttachment => item !== null));
      else objectUrls.forEach((url) => URL.revokeObjectURL(url));
    });
    return () => {
      active = false;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [attachmentKey]);

  if (attachments.length === 0) return null;

  return (
    <div className={['security-attachment-gallery', compact ? 'security-attachment-gallery--compact' : ''].filter(Boolean).join(' ')} aria-label="تصاویر پیوست‌شده">
      {loaded.map((item) => (
        <a key={item.id} href={item.url} target="_blank" rel="noreferrer" title={`تصویر ثبت‌شده توسط ${item.uploadedByName}`}>
          <img src={item.url} alt="پیوست تصویری حراست" loading="lazy" />
        </a>
      ))}
      {loaded.length < attachments.length ? <span className="tiny muted">{attachments.length - loaded.length} تصویر</span> : null}
    </div>
  );
}
