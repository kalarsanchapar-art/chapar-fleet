import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

interface FieldProps {
  label?: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}

export function Field({ label, hint, error, required, htmlFor, className, children }: FieldProps) {
  return (
    <div className={['field', className ?? ''].filter(Boolean).join(' ')}>
      {label ? (
        <label className="field__label" htmlFor={htmlFor}>
          {label}
          {required ? <span className="field__req">*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? <span className="field__error">{error}</span> : null}
      {!error && hint ? <span className="field__hint">{hint}</span> : null}
    </div>
  );
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function Input({ invalid, className, ...rest }: InputProps) {
  return (
    <input
      className={['input', invalid ? 'input--error' : '', className ?? ''].filter(Boolean).join(' ')}
      {...rest}
    />
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export function Select({ invalid, className, children, ...rest }: SelectProps) {
  return (
    <select
      className={['select', invalid ? 'select--error' : '', className ?? ''].filter(Boolean).join(' ')}
      {...rest}
    >
      {children}
    </select>
  );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export function Textarea({ invalid, className, ...rest }: TextareaProps) {
  return (
    <textarea
      className={['textarea', invalid ? 'textarea--error' : '', className ?? ''].filter(Boolean).join(' ')}
      {...rest}
    />
  );
}

interface SearchFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  icon?: boolean;
}

/** Input with a leading search icon, matching the toolbar styling. */
export function SearchField({ icon = true, className, id, ...rest }: SearchFieldProps) {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <div className={['input-wrap', className ?? ''].filter(Boolean).join(' ')}>
      {icon ? (
        <svg
          className="icon"
          width={16}
          height={16}
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
        </svg>
      ) : null}
      <input id={inputId} className="input" {...rest} />
    </div>
  );
}
