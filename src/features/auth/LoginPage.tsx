import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useApp } from '../../state/AppStore';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/Field';
import { Icon } from '../../components/ui/Icon';

export function LoginPage() {
  const { login, currentUser, notify, settings } = useApp();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (currentUser) return <Navigate to="/" replace />;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');

    if (!identifier.trim() || !password) {
      setError('ایمیل یا نام کاربری و گذرواژه را وارد کنید.');
      return;
    }

    setSubmitting(true);
    const result = await login(identifier, password);
    setSubmitting(false);

    if (!result.ok) {
      setPassword('');
      setError(result.message ?? 'ورود ناموفق بود.');
      return;
    }

    notify('خوش آمدید؛ ورود با موفقیت انجام شد.', 'ok');
    navigate('/', { replace: true });
  };

  return (
    <div className="login">
      <section className="login__brand">
        <div className="login__logo">
          <div className="login__logo-mark">
            {settings.logoDataUrl ? <img src={settings.logoDataUrl} alt="" /> : settings.logoLetter}
          </div>
          <div>
            <div className="sidebar__name">{settings.companyName}</div>
            <div className="sidebar__tag">{settings.systemName}</div>
          </div>
        </div>

        <div className="login__brand-center">
          <div className="login__company">{settings.companyName}</div>
          <div className="login__company-sub">{settings.systemName} و بازرسی خودروها</div>
        </div>

        <div className="login__foot">{settings.companyName}</div>
      </section>

      <section className="login__panel">
        <form className="login__card" onSubmit={handleSubmit} autoComplete="on">
          <h1 className="login__title">ورود به سامانه</h1>

          <div className="login__form">
            {error ? (
              <div className="notice notice--danger login__error" role="alert">
                <Icon name="warning" size={16} />
                <span>{error}</span>
              </div>
            ) : null}

            <Field
              label="ایمیل یا نام کاربری"
              required
              htmlFor="login-identifier"
              hint="ورود با ایمیل سازمانی یا نام کاربری حساب"
            >
              <Input
                id="login-identifier"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={160}
                dir="ltr"
                autoFocus
              />
            </Field>

            <Field label="گذرواژه" required htmlFor="login-password">
              <Input
                id="login-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                maxLength={128}
                dir="ltr"
              />
            </Field>

            <Button type="submit" variant="primary" icon="login" block disabled={submitting}>
              {submitting ? 'در حال ورود…' : 'ورود به سامانه'}
            </Button>
          </div>

          <Link className="login__guest-link" to="/guest-registration">
            ثبت‌نام مهمانان
          </Link>

          <div className="login__secure">
            <Icon name="shield" size={15} />
            <span>
              دسترسی فقط برای کارکنان شرکت است. پس از چند تلاش ناموفق، ورود موقتاً قفل می‌شود و
              نشست پس از ۳۰ دقیقه بی‌فعالیتی بسته می‌شود.
            </span>
          </div>
        </form>
      </section>
    </div>
  );
}
