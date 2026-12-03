import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../state/AppStore';
import { Icon } from '../ui/Icon';
import { roleLabel } from '../../lib/permissions';
import { toFaDigits } from '../../lib/digits';
import { LiveDate } from './LiveDate';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0].charAt(0)}${parts[1].charAt(0)}`;
}

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { currentUser, logout, settings, can, mail } = useApp();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    navigate(`/plate-search?q=${encodeURIComponent(value)}`);
    setQuery('');
  };

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="topbar">
      <button type="button" className="topbar__menu" onClick={onOpenMenu} aria-label="نمایش منو">
        <Icon name="menu" size={22} />
      </button>

      <div className="topbar__intro">
        <div className="topbar__title">
          {settings.systemName} {settings.companyName}
        </div>
      </div>

      <form className="topbar__search" onSubmit={submitSearch} role="search">
        <Icon name="search" size={16} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="جستجوی سریع پلاک یا نام راننده…"
          aria-label="جستجوی سریع پلاک"
          maxLength={40}
        />
      </form>

      <div className="topbar__spacer" />

      <LiveDate />

      <div className="topbar__user-wrap">
        <button
          type="button"
          className="topbar__user"
          onClick={() => setMenuOpen((value) => !value)}
          aria-expanded={menuOpen}
        >
          <div className="avatar avatar--navy">{currentUser ? initials(currentUser.fullName) : '—'}</div>
          <div>
            <div className="topbar__user-name">{currentUser?.fullName ?? 'کاربر'}</div>
            <div className="topbar__user-role">
              {currentUser ? roleLabel(currentUser.roleId) : 'مهمان'}
            </div>
          </div>
        </button>

        {menuOpen ? (
          <>
            <div className="topbar__scrim" onClick={() => setMenuOpen(false)} />
            <div className="user-menu">
              <div className="user-menu__head">
                <div className="avatar avatar--navy">{currentUser ? initials(currentUser.fullName) : '—'}</div>
                <div>
                  <div className="user-menu__name">{currentUser?.fullName}</div>
                  <div className="user-menu__role">
                    {currentUser ? roleLabel(currentUser.roleId) : ''}
                  </div>
                </div>
              </div>
              <div className="user-menu__meta">
                <span>نام کاربری: </span>
                <span className="num">{currentUser?.username}</span>
              </div>
              {currentUser?.email ? (
                <div className="user-menu__meta">
                  <span>ایمیل: </span>
                  <span className="num">{currentUser.email}</span>
                </div>
              ) : null}
              {currentUser?.phone ? <div className="user-menu__meta">{currentUser.phone}</div> : null}
              <hr className="divider" />
              {can('mail.view') ? (
                <button
                  type="button"
                  className="user-menu__item user-menu__item--link"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate('/mail');
                  }}
                >
                  <Icon name="mail" size={16} />
                  صندوق ایمیل سازمانی
                  {mail.unreadCount > 0 ? (
                    <span className="user-menu__badge">{toFaDigits(mail.unreadCount)}</span>
                  ) : null}
                </button>
              ) : null}
              <button type="button" className="user-menu__item" onClick={handleLogout}>
                <Icon name="logout" size={16} />
                خروج از حساب کاربری
              </button>
            </div>
          </>
        ) : null}
      </div>
    </header>
  );
}
