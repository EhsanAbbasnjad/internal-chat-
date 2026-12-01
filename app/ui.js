'use client';

import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, LoaderCircle, MessagesSquare, X } from 'lucide-react';

export async function api(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`/api${path}`, {
    method,
    signal,
    cache: 'no-store',
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: response.status });
  return data;
}

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <MessagesSquare size={19} aria-hidden="true" />
      </span>
      Internal Chat
    </div>
  );
}

export function IconButton({ icon: Icon, label, className = '', ...props }) {
  return (
    <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} {...props}>
      <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

export function Avatar({ name, icon: Icon, className = '' }) {
  const initials = name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toLocaleUpperCase();
  const tone = name ? Array.from(name).reduce((sum, char) => sum + char.codePointAt(0), 0) % 4 : 0;
  return (
    <span className={`avatar tone-${tone} ${className}`} aria-hidden="true">
      {Icon ? <Icon size={19} strokeWidth={1.75} /> : <bdi>{initials}</bdi>}
    </span>
  );
}

export function Busy() {
  return <LoaderCircle className="spinner" size={19} aria-label="Loading" role="status" />;
}

export function Field({ icon: Icon, label, type, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
      <input
        type={type === 'password' && visible ? 'text' : type}
        aria-label={label}
        placeholder={label}
        {...props}
      />
      {type === 'password' && (
        <IconButton
          icon={visible ? EyeOff : Eye}
          label={visible ? 'Hide password' : 'Show password'}
          className="field-action"
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        />
      )}
    </div>
  );
}

export function Sheet({ title, icon: Icon, children, onClose, action }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="sheet-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="sheet-panel">
        <header className="sheet-header">
          <div className="sheet-heading">
            <Icon size={19} strokeWidth={1.75} aria-hidden="true" />
            <h2 id="sheet-title">{title}</h2>
          </div>
          <div className="sheet-actions">
            {action}
            <IconButton icon={X} label="Close" onClick={onClose} />
          </div>
        </header>
        {children}
      </section>
    </dialog>
  );
}
