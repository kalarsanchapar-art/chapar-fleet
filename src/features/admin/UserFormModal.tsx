import { useEffect, useState } from 'react';
import type { RoleId, User } from '../../types';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select } from '../../components/ui/Field';
import { useApp } from '../../state/AppStore';
import { ROLES } from '../../lib/permissions';

interface FormState {
  fullName: string;
  username: string;
  password: string;
  roleId: RoleId;
  phone: string;
  active: boolean;
}

const EMPTY: FormState = {
  fullName: '',
  username: '',
  password: '',
  roleId: 'inspector',
  phone: '',
  active: true,
};

export function UserFormModal({
  open,
  user,
  onClose,
}: {
  open: boolean;
  user?: User | null;
  onClose: () => void;
}) {
  const { addUser, updateUser, notify, currentUser } = useApp();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    if (user) {
      setForm({
        fullName: user.fullName,
        username: user.username,
        password: '',
        roleId: user.roleId,
        phone: user.phone,
        active: user.active,
      });
    } else {
      setForm(EMPTY);
    }
    setErrors({});
  }, [open, user]);

  const update = (patch: Partial<FormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const handleSubmit = () => {
    const nextErrors: Record<string, string> = {};
    if (!form.fullName.trim()) nextErrors.fullName = 'نام و نام خانوادگی الزامی است.';
    if (!form.username.trim()) nextErrors.username = 'نام کاربری الزامی است.';
    if (!user && !form.password.trim()) nextErrors.password = 'گذرواژه الزامی است.';
    if (form.password && form.password.length < 6) nextErrors.password = 'گذرواژه باید حداقل ۶ نویسه باشد.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (user) {
      const result = updateUser(user.id, form);
      if (!result.ok) {
        notify(result.message ?? 'ویرایش کاربر انجام نشد.', 'danger');
        return;
      }
      notify('اطلاعات کاربر به‌روزرسانی شد.', 'ok');
      onClose();
      return;
    }

    const result = addUser(form);
    if (!result.ok) {
      notify(result.message ?? 'ایجاد کاربر انجام نشد.', 'danger');
      return;
    }
    notify('حساب کاربری جدید ایجاد شد.', 'ok');
    onClose();
  };

  return (
    <Modal
      open={open}
      title={user ? 'ویرایش حساب کاربری' : 'ایجاد حساب کاربری کارمند'}
      subtitle="دسترسی هر کاربر بر اساس نقش تعیین‌شده اعمال می‌شود."
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            انصراف
          </Button>
          <Button variant="primary" icon="check" onClick={handleSubmit}>
            {user ? 'ذخیره تغییرات' : 'ایجاد کاربر'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="نام و نام خانوادگی" required error={errors.fullName}>
          <Input
            value={form.fullName}
            onChange={(event) => update({ fullName: event.target.value })}
            placeholder="مثال: میلاد فراهانی"
            invalid={Boolean(errors.fullName)}
          />
        </Field>
        <Field label="نام کاربری" required error={errors.username} hint="با حروف انگلیسی">
          <Input
            value={form.username}
            onChange={(event) => update({ username: event.target.value })}
            placeholder="m.farahani"
            dir="ltr"
            invalid={Boolean(errors.username)}
          />
        </Field>
        <Field
          label={user ? 'گذرواژه جدید' : 'گذرواژه'}
          required={!user}
          error={errors.password}
          hint={user ? 'برای عدم تغییر، خالی بگذارید' : 'حداقل ۶ نویسه'}
        >
          <Input
            type="password"
            value={form.password}
            onChange={(event) => update({ password: event.target.value })}
            placeholder="••••••••"
            dir="ltr"
            invalid={Boolean(errors.password)}
          />
        </Field>
        <Field label="نقش کاربر" required>
          <Select
            value={form.roleId}
            onChange={(event) => update({ roleId: event.target.value as RoleId })}
            disabled={Boolean(user && currentUser && user.id === currentUser.id)}
          >
            {ROLES.map((role) => (
              <option key={role.id} value={role.id}>
                {role.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="شماره تماس">
          <Input
            value={form.phone}
            onChange={(event) => update({ phone: event.target.value })}
            placeholder="۰۹۱۲ ۰۰۰ ۰۰۰۰"
          />
        </Field>
        <Field label="وضعیت حساب">
          <div className="segmented segmented--block" role="radiogroup" aria-label="وضعیت حساب">
            <button
              type="button"
              role="radio"
              aria-checked={form.active}
              className={['segmented__opt', form.active ? 'segmented__opt--active' : ''].filter(Boolean).join(' ')}
              onClick={() => update({ active: true })}
              disabled={Boolean(user && currentUser && user.id === currentUser.id)}
            >
              فعال
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={!form.active}
              className={['segmented__opt', !form.active ? 'segmented__opt--active' : ''].filter(Boolean).join(' ')}
              onClick={() => update({ active: false })}
              disabled={Boolean(user && currentUser && user.id === currentUser.id)}
            >
              غیرفعال
            </button>
          </div>
        </Field>
      </div>
    </Modal>
  );
}
