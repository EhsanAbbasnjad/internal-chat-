'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  BookmarkMinus,
  Check,
  ChevronUp,
  CircleAlert,
  Copy,
  Ellipsis,
  FileText,
  MessageCircle,
  Mic,
  Paperclip,
  Pencil,
  Reply,
  Search,
  Smile,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  MessageMedia,
  VoiceRecorder,
  messageId,
  messagePreview,
  sendMessage,
  uploadLimit,
} from './chat-media';
import { api, Avatar, Busy, Field, IconButton, Sheet } from './ui';

const emoji = ['👍', '❤️', '😂', '👀', '🎉', '🙌'];
const dayLabel = new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' });
const clockLabel = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' });

function displayDay(value) {
  const date = new Date(value);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return 'Today';
  today.setDate(today.getDate() - 1);
  return date.toDateString() === today.toDateString() ? 'Yesterday' : dayLabel.format(date);
}

function mergeMessages(existing, incoming) {
  const byId = new Map(existing.map((message) => [message.id, message]));
  for (const message of incoming) {
    if ((message.version || 0) >= (byId.get(message.id)?.version || 0)) byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function Message({ message, previous, userId, room, quoted, saved, onAction, onReact }) {
  const mine = message.author.id === userId;
  const newDay =
    !previous || new Date(message.createdAt).toDateString() !== new Date(previous.createdAt).toDateString();
  const grouped = !newDay && message.author.id === previous.author.id;
  const reply = quoted ? { author: quoted.author.displayName, text: messagePreview(quoted) } : message.reply;
  const counts = Object.values(message.reactions || {}).reduce(
    (counts, value) => ({ ...counts, [value]: (counts[value] || 0) + 1 }),
    {},
  );

  return (
    <>
      {newDay && (
        <div className="day-line">
          <span>{displayDay(message.createdAt)}</span>
        </div>
      )}
      <article className={`message ${mine ? 'mine' : 'theirs'}${grouped ? ' grouped' : ''}`}>
        {!mine &&
          (grouped ? (
            <span className="avatar-spacer" />
          ) : (
            <Avatar name={message.author.displayName} className="message-avatar" />
          ))}
        {mine && !message.deletedAt && (
          <IconButton
            icon={Ellipsis}
            className="message-options"
            label="Message options"
            onClick={onAction}
          />
        )}
        <div className="bubble">
          {!mine && !grouped && room === 'general' && (
            <strong className="message-author" dir="auto">
              {message.author.displayName}
            </strong>
          )}
          {reply && !message.deletedAt && (
            <div className="reply-preview">
              <strong dir="auto">{reply.author}</strong>
              <small dir="auto">{reply.text}</small>
            </div>
          )}
          <MessageMedia message={message} room={room} />
          {message.deletedAt ? (
            <p className="deleted-message">Message deleted</p>
          ) : (
            message.text && <p dir="auto">{message.text}</p>
          )}
          <div className="message-time">
            {saved && !message.deletedAt && <Bookmark size={12} aria-label="Saved" />}
            {message.editedAt && <span>Edited</span>}
            <time dateTime={message.createdAt}>{clockLabel.format(new Date(message.createdAt))}</time>
            {mine && !message.deletedAt && <Check size={12} strokeWidth={2} aria-label="Sent" />}
          </div>
          {Object.keys(counts).length > 0 && (
            <div className="reaction-strip">
              {Object.entries(counts).map(([value, count]) => (
                <button
                  type="button"
                  key={value}
                  aria-label={`React ${value}, ${count} reactions`}
                  aria-pressed={message.reactions[userId] === value}
                  onClick={() => onReact(value)}
                >
                  {value} {count}
                </button>
              ))}
            </div>
          )}
        </div>
        {!mine && !message.deletedAt && (
          <IconButton
            icon={Ellipsis}
            className="message-options"
            label="Message options"
            onClick={onAction}
          />
        )}
      </article>
    </>
  );
}

function MessageSearch({ path, room, onClose, onSignOut }) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!query.trim()) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await api(`${path}?q=${encodeURIComponent(query.trim())}`, { signal: request.signal });
        if (!request.signal.aborted) setResult({ ...data, query });
      } catch (error) {
        if (request.signal.aborted) return;
        if (error.status === 401) onSignOut();
        else setResult({ query, error: 'Could not search messages.' });
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [path, query, onSignOut]);

  return (
    <Sheet title="Search messages" icon={Search} onClose={onClose}>
      <div className="sheet-body search-sheet">
        <Field
          icon={Search}
          label="Search this conversation"
          value={query}
          type="search"
          dir="auto"
          maxLength={150}
          onChange={(event) => setQuery(event.target.value)}
          autoFocus
        />
        {query.trim() &&
          (result?.query !== query ? (
            <p className="sheet-note">
              <Busy />
            </p>
          ) : result.error ? (
            <p className="error" role="alert">
              {result.error}
            </p>
          ) : result.messages.length ? (
            <>
              <div className="search-results">
                {result.messages.map((message) => (
                  <article key={message.id}>
                    <div>
                      <strong dir="auto">{message.author.displayName}</strong>
                      <time dateTime={message.createdAt}>{displayDay(message.createdAt)}</time>
                    </div>
                    {message.text && <p dir="auto">{message.text}</p>}
                    <MessageMedia message={message} room={room} compact />
                  </article>
                ))}
              </div>
              {result.hasMore && <p className="sheet-note">Showing the latest 40 matches.</p>}
            </>
          ) : (
            <p className="sheet-note">No matching messages.</p>
          ))}
      </div>
    </Sheet>
  );
}

async function copyText(text) {
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
  const host = document.querySelector('dialog[open]') || document.body;
  host.append(area);
  area.select();
  try {
    if (!document.execCommand('copy')) throw new Error('Could not copy the message.');
  } finally {
    area.remove();
  }
}

function MessageActions({ message, userId, saved, onClose, onReply, onSave, onReact, onUpdate }) {
  const [mode, setMode] = useState('options');
  const [text, setText] = useState(message.text || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function act(callback) {
    setBusy(true);
    setError('');
    try {
      await callback();
      onClose();
    } catch (error) {
      setError(error.message || 'Could not change this message.');
      setBusy(false);
    }
  }

  const mine = message.author.id === userId;
  const title = mode === 'edit' ? 'Edit message' : mode === 'delete' ? 'Delete message' : 'Message actions';
  return (
    <Sheet
      title={title}
      icon={mode === 'edit' ? Pencil : mode === 'delete' ? Trash2 : Ellipsis}
      onClose={onClose}
    >
      <div className="sheet-body message-actions-sheet">
        {mode === 'options' ? (
          <>
            <div className="emoji-row" aria-label="Reactions">
              {emoji.map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-label={`React ${value}`}
                  aria-pressed={message.reactions?.[userId] === value}
                  disabled={busy}
                  onClick={() => act(() => onReact(value))}
                >
                  {value}
                </button>
              ))}
            </div>
            <button className="menu-row" type="button" disabled={busy || !onReply} onClick={onReply}>
              <Reply size={18} />
              Reply
            </button>
            <button className="menu-row" type="button" disabled={busy} onClick={() => act(onSave)}>
              {saved ? <BookmarkMinus size={18} /> : <Bookmark size={18} />}
              {saved ? 'Remove bookmark' : 'Save message'}
            </button>
            {message.text && (
              <button
                className="menu-row"
                type="button"
                disabled={busy}
                onClick={() => act(() => copyText(message.text))}
              >
                <Copy size={18} />
                Copy text
              </button>
            )}
            {mine && (
              <button className="menu-row" type="button" disabled={busy} onClick={() => setMode('edit')}>
                <Pencil size={18} />
                Edit message
              </button>
            )}
            {mine && (
              <button
                className="menu-row danger-text"
                type="button"
                disabled={busy}
                onClick={() => setMode('delete')}
              >
                <Trash2 size={18} />
                Delete message
              </button>
            )}
          </>
        ) : mode === 'edit' ? (
          <form
            className="sheet-form"
            onSubmit={(event) => {
              event.preventDefault();
              act(() => onUpdate('PATCH', { text }));
            }}
          >
            <textarea
              className="edit-input"
              aria-label="Edit message"
              rows={3}
              dir="auto"
              maxLength={4000}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button className="primary-button" disabled={busy || (!text.trim() && !message.attachment)}>
              {busy ? <Busy /> : 'Save changes'}
            </button>
          </form>
        ) : (
          <div className="sheet-form">
            <p>Delete this message for everyone in the conversation?</p>
            <button
              type="button"
              className="primary-button danger-button"
              disabled={busy}
              onClick={() => act(() => onUpdate('DELETE'))}
            >
              {busy ? <Busy /> : 'Delete for everyone'}
            </button>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}

export function Conversation({
  room,
  user,
  events,
  connection,
  saved,
  searching,
  onSearchClose,
  onBookmark,
  onSignOut,
}) {
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState(null);
  const [file, setFile] = useState(null);
  const [voice, setVoice] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [sending, setSending] = useState(false);
  const [scrolledUp, setScrolledUp] = useState(false);
  const scroll = useRef(null);
  const attachInput = useRef(null);
  const messageInput = useRef(null);
  const requestId = useRef(null);
  const lastMessage = useRef(null);
  const readThrough = useRef(null);
  const scrollAction = useRef('bottom');
  const path = `/messages/${room.id}`;
  const maxAttachmentBytes = user.maxAttachmentBytes || uploadLimit;

  const byId = new Map(messages.map((message) => [message.id, message]));
  const savedIds = new Set(saved.map((message) => message.id));
  const selected = byId.get(selectedId);
  const replyMessage = reply && (byId.get(reply.id) || reply);

  function isNearBottom() {
    const pane = scroll.current;
    return !pane || pane.scrollHeight - pane.scrollTop - pane.clientHeight < 72;
  }

  function goToLatest() {
    const pane = scroll.current;
    if (pane) pane.scrollTop = pane.scrollHeight;
    setScrolledUp(false);
  }

  useLayoutEffect(() => {
    lastMessage.current = messages.at(-1)?.id || null;
    const pane = scroll.current;
    if (!pane || !scrollAction.current) return;
    if (scrollAction.current === 'bottom') pane.scrollTop = pane.scrollHeight;
    else {
      const { height, top } = scrollAction.current;
      pane.scrollTop = top + pane.scrollHeight - height;
    }
    scrollAction.current = null;
  }, [messages]);

  useEffect(() => {
    function markRead() {
      const latest = lastMessage.current;
      if (!latest || scrolledUp || document.hidden || !isNearBottom() || readThrough.current === latest)
        return;
      readThrough.current = latest;
      api(`/chats/${room.id}`, { method: 'PATCH', body: { readThrough: latest } }).catch((error) => {
        if (readThrough.current === latest) readThrough.current = null;
        if (error.status === 401) onSignOut();
      });
    }
    markRead();
    document.addEventListener('visibilitychange', markRead);
    events.addEventListener('refresh', markRead);
    return () => {
      document.removeEventListener('visibilitychange', markRead);
      events.removeEventListener('refresh', markRead);
    };
  }, [messages, scrolledUp, room.id, onSignOut, events]);

  useEffect(() => {
    let request;
    let initial = true;
    async function load() {
      request?.abort();
      request = new AbortController();
      const signal = request.signal;
      try {
        let after = initial ? null : lastMessage.current;
        let more;
        const catchup = Boolean(after);
        do {
          const batch = await api(after ? `${path}?after=${after}` : path, { signal });
          if (signal.aborted) return;
          if (isNearBottom()) scrollAction.current = 'bottom';
          setMessages((existing) => mergeMessages(existing, batch.messages));
          if (!after) setHasMore(batch.hasMore);
          more = Boolean(after && batch.hasMore);
          after = batch.messages.at(-1)?.id;
          initial = false;
        } while (more);
        if (catchup) {
          const batch = await api(path, { signal });
          if (signal.aborted) return;
          if (isNearBottom()) scrollAction.current = 'bottom';
          setMessages((existing) => mergeMessages(existing, batch.messages));
        }
        setError('');
      } catch (error) {
        if (signal.aborted) return;
        if (error.status === 401) onSignOut();
        else setError(error.status ? error.message : 'Could not load messages.');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    function receive({ detail: message, type }) {
      if (message.peer !== room.id) return;
      if (isNearBottom()) scrollAction.current = 'bottom';
      setMessages((existing) => {
        if (type === 'message-updated' && !existing.some((entry) => entry.id === message.id)) {
          if (!existing.some((entry) => entry.replyTo === message.id)) return existing;
          return existing.map((entry) =>
            entry.replyTo === message.id
              ? {
                  ...entry,
                  reply: { author: message.author.displayName, text: messagePreview(message) },
                }
              : entry,
          );
        }
        return mergeMessages(existing, [message]);
      });
    }
    load();
    events.addEventListener('refresh', load);
    events.addEventListener('message', receive);
    events.addEventListener('message-updated', receive);
    return () => {
      request?.abort();
      events.removeEventListener('refresh', load);
      events.removeEventListener('message', receive);
      events.removeEventListener('message-updated', receive);
    };
  }, [events, onSignOut, path, room.id]);

  async function older() {
    setLoadingOlder(true);
    setError('');
    try {
      const batch = await api(`${path}?before=${messages[0].id}`);
      const pane = scroll.current;
      if (!pane) return;
      scrollAction.current = { height: pane.scrollHeight, top: pane.scrollTop };
      setMessages((existing) => mergeMessages(existing, batch.messages));
      setHasMore(batch.hasMore);
    } catch (error) {
      if (error.status === 401) onSignOut();
      else setError(error.status ? error.message : 'Could not load older messages.');
    } finally {
      setLoadingOlder(false);
    }
  }

  function updateDraft(text) {
    requestId.current = null;
    setDraft(text);
    setSendError('');
  }

  function pickFile(event) {
    const next = event.target.files?.[0];
    event.target.value = '';
    if (!next) return;
    if (!next.size || next.size > maxAttachmentBytes) {
      return setSendError(`Choose a file up to ${maxAttachmentBytes / 1024 ** 2} MB.`);
    }
    requestId.current = null;
    setFile(next);
    setVoice(false);
    setSendError('');
  }

  async function send(event) {
    event.preventDefault();
    if ((!draft.trim() && !file) || sending || voiceBusy) return;
    const id = (requestId.current ??= messageId());
    setSending(true);
    setSendError('');
    setEmojiOpen(false);
    try {
      const { message } = await sendMessage(room.id, {
        text: draft,
        requestId: id,
        replyTo: reply?.id,
        file,
        voice,
      });
      scrollAction.current = 'bottom';
      setMessages((existing) => mergeMessages(existing, [message]));
      if (requestId.current === id) updateDraft('');
      setReply(null);
      setFile(null);
      setVoice(false);
    } catch (error) {
      if (error.status === 401) onSignOut();
      else setSendError(error.status ? error.message : 'Could not send your message. Try again.');
    } finally {
      setSending(false);
    }
  }

  async function updateMessage(message, method, body) {
    try {
      const { message: updated } = await api(`${path}/${message.id}`, { method, body });
      setMessages((existing) => mergeMessages(existing, [updated]));
    } catch (error) {
      if (error.status === 401) onSignOut();
      throw new Error(error.status ? error.message : 'Could not change this message.');
    }
  }

  function react(message, value) {
    return updateMessage(message, 'PATCH', {
      reaction: message.reactions?.[user.id] === value ? null : value,
    });
  }

  return (
    <>
      {connection === 'offline' && (
        <div className="connection-note" role="status">
          <WifiOff size={15} aria-hidden="true" /> Reconnecting…
        </div>
      )}
      <div
        className="chat-scroll"
        ref={scroll}
        aria-label="Messages"
        onScroll={() => setScrolledUp(!isNearBottom())}
      >
        {loading && !messages.length && (
          <div className="empty-chat">
            <Busy />
          </div>
        )}
        {error && (
          <div className="chat-error">
            <p className="error" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              {error}
            </p>
            <button
              type="button"
              className="text-button"
              onClick={() => events.dispatchEvent(new Event('refresh'))}
            >
              Try again
            </button>
          </div>
        )}
        {!messages.length && !loading && !error && (
          <div className="empty-chat">
            <span className="empty-icon">
              <MessageCircle size={30} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <p>No messages yet</p>
          </div>
        )}
        {!!messages.length && (
          <div className="message-stack" role="log" aria-label={`${room.displayName} conversation`}>
            {hasMore && (
              <button className="older-button" type="button" disabled={loadingOlder} onClick={older}>
                {loadingOlder ? (
                  <Busy />
                ) : (
                  <>
                    <ChevronUp size={15} /> Older messages
                  </>
                )}
              </button>
            )}
            {messages.map((message, index) => (
              <Message
                key={message.id}
                message={message}
                previous={messages[index - 1]}
                userId={user.id}
                room={room.id}
                quoted={byId.get(message.replyTo)}
                saved={savedIds.has(message.id)}
                onAction={() => setSelectedId(message.id)}
                onReact={(value) => react(message, value).catch((error) => setSendError(error.message))}
              />
            ))}
          </div>
        )}
      </div>
      <footer className="composer-area">
        {scrolledUp && (
          <IconButton
            className="latest-button"
            icon={ArrowDown}
            label="Latest messages"
            onClick={goToLatest}
          />
        )}
        {sendError && (
          <p className="error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            {sendError}
          </p>
        )}
        {replyMessage && (
          <div className="composer-chip">
            <Reply size={16} />
            <span>
              <strong dir="auto">{replyMessage.author.displayName}</strong>
              <small dir="auto">{messagePreview(replyMessage)}</small>
            </span>
            <IconButton
              icon={X}
              label="Cancel reply"
              disabled={sending}
              onClick={() => {
                requestId.current = null;
                setReply(null);
              }}
            />
          </div>
        )}
        {file && (
          <div className="composer-chip">
            {voice ? <Mic size={16} /> : <FileText size={16} />}
            <span dir="auto">{voice ? 'Voice message' : file.name}</span>
            <IconButton
              icon={X}
              label="Remove file"
              disabled={sending}
              onClick={() => {
                requestId.current = null;
                setFile(null);
                setVoice(false);
              }}
            />
          </div>
        )}
        {emojiOpen && (
          <div className="emoji-row composer-emoji" aria-label="Choose an emoji">
            {emoji.map((value) => (
              <button
                type="button"
                aria-label={`Insert ${value}`}
                key={value}
                onClick={() => {
                  updateDraft(`${draft}${value}`.slice(0, 4000));
                  setEmojiOpen(false);
                  messageInput.current.focus();
                }}
              >
                {value}
              </button>
            ))}
          </div>
        )}
        <form className="composer" onSubmit={send}>
          <input type="file" ref={attachInput} hidden onChange={pickFile} />
          <IconButton
            icon={Paperclip}
            label="Attach file"
            onClick={() => attachInput.current.click()}
            disabled={sending || voiceBusy}
          />
          <textarea
            ref={messageInput}
            name="message"
            aria-label="Message"
            placeholder="Message…"
            dir="auto"
            rows={1}
            value={draft}
            maxLength={4000}
            enterKeyHint="send"
            onChange={(event) => updateDraft(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                event.keyCode !== 229
              ) {
                event.preventDefault();
                event.currentTarget.form.requestSubmit();
              }
            }}
          />
          <IconButton
            icon={Smile}
            label="Choose emoji"
            aria-expanded={emojiOpen}
            disabled={sending}
            onClick={() => setEmojiOpen((value) => !value)}
          />
          <VoiceRecorder
            disabled={sending || Boolean(file)}
            maxAttachmentBytes={maxAttachmentBytes}
            onError={setSendError}
            onBusyChange={setVoiceBusy}
            onComplete={(recording) => {
              requestId.current = null;
              setFile(recording);
              setVoice(true);
            }}
          />
          <button
            type="submit"
            className="send-button"
            aria-label="Send message"
            disabled={(!draft.trim() && !file) || sending || voiceBusy}
            onPointerDown={(event) => {
              if (document.activeElement === messageInput.current) event.preventDefault();
            }}
          >
            {sending ? <Busy /> : <ArrowUp size={21} />}
          </button>
        </form>
      </footer>
      {searching && (
        <MessageSearch path={path} room={room.id} onClose={onSearchClose} onSignOut={onSignOut} />
      )}
      {!searching && selected && !selected.deletedAt && (
        <MessageActions
          key={selected.id}
          message={selected}
          userId={user.id}
          saved={savedIds.has(selected.id)}
          onClose={() => setSelectedId(null)}
          onReply={
            sending
              ? null
              : () => {
                  requestId.current = null;
                  setReply(selected);
                  setSelectedId(null);
                }
          }
          onSave={() => onBookmark(room.id, selected, !savedIds.has(selected.id))}
          onReact={(value) => react(selected, value)}
          onUpdate={(method, body) => updateMessage(selected, method, body)}
        />
      )}
    </>
  );
}
