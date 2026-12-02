import { useApp } from '../../state/AppStore';
import { Icon } from './Icon';

export function ToastHost() {
  const { toast } = useApp();
  if (!toast) return null;

  const icon = toast.tone === 'danger' ? 'warning' : toast.tone === 'ok' ? 'check' : 'info';

  return (
    <div className="toast-host" role="status" aria-live="polite">
      <div className={`toast toast--${toast.tone}`}>
        <Icon name={icon} size={16} />
        <span>{toast.text}</span>
      </div>
    </div>
  );
}
