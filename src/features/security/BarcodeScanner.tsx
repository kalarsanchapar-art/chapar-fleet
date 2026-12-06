import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/Field';
import { Icon } from '../../components/ui/Icon';

/* ─────────────────────────────────────────────────────────────
   اسکن بارکد خودرو با دوربین موبایل
   بارکد Code 128 روی خودرو نصب می‌شود؛ اگر مرورگر از تشخیص
   بارکد پشتیبانی نکند، همان شناسه به‌صورت دستی وارد می‌شود.
   ───────────────────────────────────────────────────────────── */

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
}

type BarcodeDetectorConstructor = new (options: { formats: string[] }) => BarcodeDetectorLike;

function detectorSupport(): BarcodeDetectorConstructor | null {
  const candidate = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
  return typeof candidate === 'function' ? candidate : null;
}

export function BarcodeScanner({
  onDetected,
  onClose,
}: {
  onDetected: (code: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [manual, setManual] = useState('');

  const submitManual = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = manual.trim();
    if (!code) {
      setError('شناسه بارکد را وارد کنید.');
      return;
    }
    onDetected(code);
  };

  const handleDetected = useCallback(
    (code: string) => {
      const clean = code.trim();
      if (clean) onDetected(clean);
    },
    [onDetected],
  );

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let stopped = false;

    const Detector = detectorSupport();
    if (!Detector) {
      setError('اسکن خودکار دوربین در این مرورگر پشتیبانی نمی‌شود؛ شناسه بارکد را دستی وارد کنید.');
      return undefined;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('این دستگاه دوربین قابل استفاده برای مرورگر ندارد؛ شناسه بارکد را دستی وارد کنید.');
      return undefined;
    }

    (async () => {
      let media: MediaStream;
      try {
        media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        stream = media;
      } catch {
        setError('دسترسی به دوربین ممکن نشد؛ اجازه دوربین را در مرورگر بدهید یا شناسه را دستی وارد کنید.');
        return;
      }

      if (stopped) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = media;
      try {
        await video.play();
      } catch {
        /* برخی مرورگرها پس از لمس دوباره پخش می‌کنند */
      }
      if (stopped) return;
      setReady(true);

      const detector = new Detector({ formats: ['code_128', 'qr_code'] });
      timer = window.setInterval(() => {
        if (stopped || video.readyState < 2) return;
        detector
          .detect(video)
          .then((codes) => {
            const value = codes.find((item) => item.rawValue)?.rawValue || '';
            if (!value || stopped) return;
            stopped = true;
            handleDetected(value);
          })
          .catch(() => {
            /* فریم بدون بارکد؛ دور بعدی بررسی می‌شود */
          });
      }, 320);
    })();

    return () => {
      stopped = true;
      if (timer) window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [handleDetected]);

  return (
    <div className="scan-panel">
      <div className="scan-panel__head">
        <div>
          <div className="card__title">اسکن بارکد خودرو</div>
          <div className="card__sub">بارکد نصب‌شده روی خودرو را داخل کادر روبه‌روی دوربین بگیرید.</div>
        </div>
        <Button size="sm" variant="ghost" icon="close" onClick={onClose}>
          بستن
        </Button>
      </div>

      {error ? (
        <div className="notice notice--warn">
          <Icon name="warning" size={16} />
          <div>{error}</div>
        </div>
      ) : null}

      <div className="scan-video">
        <video ref={videoRef} playsInline muted aria-label="دوربین اسکن بارکد" />
        <div className="scan-frame" aria-hidden="true" />
        {!ready && !error ? <div className="scan-hint">در حال روشن‌کردن دوربین…</div> : null}
        {ready ? <div className="scan-hint">کادر را روی بارکد تنظیم کنید</div> : null}
      </div>

      <form className="scan-manual" onSubmit={submitManual}>
        <Field label="ورود دستی شناسه بارکد" hint="اگر دوربین در دسترس نیست، شناسه چاپ‌شده زیر بارکد را وارد کنید.">
          <Input
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            placeholder="CHP…"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
          />
        </Field>
        <Button type="submit" size="sm" icon="search">
          شناسایی خودرو
        </Button>
      </form>
    </div>
  );
}
