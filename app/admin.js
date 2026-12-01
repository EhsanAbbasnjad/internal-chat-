'use client';

import { useEffect, useState } from 'react';
import {
  AtSign,
  Check,
  ChevronLeft,
  CircleAlert,
  KeyRound,
  MessageCircle,
  Pencil,
  ShieldCheck,
  UserPlus,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { api, Avatar, Busy, Field, IconButton, Sheet } from './ui';

function Toggle({ icon: Icon, label, name, checked, disabled }) {
  return (
    <label className={`setting${disabled ? ' setting-disabled' : ''}`}>
      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
      <span>{label}</span>
      <input type="checkbox" role="switch" name={name} defaultChecked={checked} disabled={disabled} />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

function AccountForm({ currentUser, account, mode, onSave, onBack, onSignOut }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const creating = mode === 'new';
  const resetting = mode === 'password';

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = resetting ? { password: form.get('password') } : { displayName: form.get('displayName') };
    if (creating) {
      body.username = form.get('username');
      body.password = form.get('password');
    }
    if (!resetting) {
      body.role = account?.isOwner || form.has('admin') ? 'admin' : 'member';
      body.canChat = account?.isOwner || form.has('canChat');
      if (!creating) body.active = account.isOwner || form.has('active');
    }

    setBusy(true);
    setError('');
    try {
      const { user } = await api(creating ? '/admin/users' : `/admin/users/${account.id}`, {
        method: creating ? 'POST' : 'PATCH',
        body,
      });
      if (resetting && account.id === currentUser.id) onSignOut();
      else onSave(user, resetting ? 'Password reset.' : creating ? 'User added.' : 'Changes saved.');
    } catch (error) {
      if (error.status === 401) onSignOut();
      else setError(error.status ? error.message : 'Could not save your changes. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="sheet-body admin-form" onSubmit={submit}>
      {!creating && (
        <div className="editing-account">
          <IconButton icon={ChevronLeft} label="Back to users" onClick={onBack} />
          <bdi>{account.displayName}</bdi>
          <small>@{account.username}</small>
        </div>
      )}
      {!resetting && (
        <Field
          icon={UserRound}
          label="Display name"
          name="displayName"
          dir="auto"
          defaultValue={account?.displayName}
          maxLength={60}
          autoComplete="off"
          required
        />
      )}
      {creating && (
        <Field
          icon={AtSign}
          label="Username"
          name="username"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          minLength={3}
          maxLength={32}
          required
        />
      )}
      {(creating || resetting) && (
        <Field
          icon={KeyRound}
          label={resetting ? 'New password' : 'Password'}
          type="password"
          name="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
        />
      )}
      {!resetting && (
        <div className="access-settings">
          {currentUser.isOwner && (
            <Toggle
              icon={ShieldCheck}
              label="Administrator"
              name="admin"
              checked={account?.role === 'admin'}
              disabled={account?.isOwner}
            />
          )}
          <Toggle
            icon={MessageCircle}
            label="Chat access"
            name="canChat"
            checked={account?.canChat ?? true}
            disabled={account?.isOwner}
          />
          {!creating && (
            <Toggle
              icon={UserRound}
              label="Account active"
              name="active"
              checked={account.active}
              disabled={account.isOwner}
            />
          )}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          {error}
        </p>
      )}
      <button className="primary-button" disabled={busy}>
        {busy ? (
          <Busy />
        ) : (
          <>
            <Check size={18} aria-hidden="true" />
            {creating ? 'Add user' : resetting ? 'Reset password' : 'Save changes'}
          </>
        )}
      </button>
    </form>
  );
}

export function Admin({ user, onClose, onSignOut }) {
  const [accounts, setAccounts] = useState([]);
  const [form, setForm] = useState(null);
  const [status, setStatus] = useState('loading');
  const [feedback, setFeedback] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api('/admin/users', { signal: controller.signal })
      .then(({ users }) => {
        setAccounts(users);
        setStatus('ready');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.status === 401) onSignOut();
        else setStatus('error');
      });
    return () => controller.abort();
  }, [onSignOut, version]);

  function saved(account, text) {
    setAccounts((previous) =>
      previous.some((item) => item.id === account.id)
        ? previous.map((item) => (item.id === account.id ? account : item))
        : [...previous, account],
    );
    setFeedback(text);
    setForm(null);
    setVersion((previous) => previous + 1);
  }

  const title =
    form?.mode === 'new'
      ? 'Add user'
      : form?.mode === 'edit'
        ? 'Edit access'
        : form
          ? 'Reset password'
          : 'Users';
  const icon =
    form?.mode === 'new' ? UserPlus : form?.mode === 'edit' ? Pencil : form ? KeyRound : UsersRound;

  return (
    <Sheet
      title={title}
      icon={icon}
      onClose={onClose}
      action={
        form ? (
          form.mode === 'new' ? (
            <IconButton icon={ChevronLeft} label="Back to users" onClick={() => setForm(null)} />
          ) : null
        ) : (
          <IconButton
            icon={UserPlus}
            label="Add user"
            className="accent-button"
            onClick={() => setForm({ mode: 'new' })}
          />
        )
      }
    >
      {form ? (
        <AccountForm
          key={`${form.mode}:${form.account?.id || ''}`}
          mode={form.mode}
          account={form.account}
          currentUser={user}
          onSave={saved}
          onBack={() => setForm(null)}
          onSignOut={onSignOut}
        />
      ) : (
        <div className="sheet-body people-list admin-list">
          {feedback && (
            <p className="saved-note" role="status">
              <Check size={15} aria-hidden="true" />
              {feedback}
            </p>
          )}
          {status === 'loading' && (
            <div className="sheet-note">
              <Busy />
            </div>
          )}
          {status === 'error' && (
            <p className="sheet-note" role="alert">
              Could not load users.{' '}
              <button className="text-button" onClick={() => setVersion(version + 1)}>
                Try again
              </button>
            </p>
          )}
          {accounts.map((account) => (
            <div className="person-row admin-row" key={account.id}>
              <Avatar name={account.displayName} />
              <div className="person-copy">
                <strong dir="auto">{account.displayName}</strong>
                <small>
                  @{account.username}
                  {account.role === 'admin' && <ShieldCheck size={14} aria-label="Administrator" />}
                </small>
                {!account.active && <small className="account-status">Suspended</small>}
                {account.active && !account.canChat && (
                  <small className="account-status">Chat disabled</small>
                )}
              </div>
              {(user.isOwner || account.role !== 'admin') && (
                <div className="row-actions">
                  <IconButton
                    icon={Pencil}
                    label={`Edit access for ${account.username}`}
                    onClick={() => setForm({ mode: 'edit', account })}
                  />
                  <IconButton
                    icon={KeyRound}
                    label={`Reset password for ${account.username}`}
                    onClick={() => setForm({ mode: 'password', account })}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
