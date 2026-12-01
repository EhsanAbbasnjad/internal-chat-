'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Camera,
  ChevronRight,
  CircleAlert,
  Hash,
  ImagePlus,
  LockKeyhole,
  LogOut,
  MessageCircle,
  MessagesSquare,
  Monitor,
  Moon,
  Pin,
  Search,
  Send,
  ShieldCheck,
  SquarePen,
  Sun,
  UserRound,
  UsersRound,
  Video,
  VideoOff,
} from 'lucide-react';
import { Admin } from './admin';
import { Conversation } from './conversation';
import { fileLabel, MessageMedia, messageId, sendMessage, uploadLimit, usePhotoPreview } from './chat-media';
import { api, Avatar, Brand, Busy, Field, IconButton } from './ui';

const general = { id: 'general', displayName: 'General', latest: null, unread: false, pinned: false };
const tabs = [
  ['chats', 'Chats', MessagesSquare],
  ['people', 'People', UsersRound],
  ['capture', 'Capture', Camera],
  ['saved', 'Saved', Bookmark],
  ['profile', 'Profile', UserRound],
];
const timeFormatter = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' });
const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });

const peerFor = (message, userId) =>
  message.to === null ? 'general' : message.author.id === userId ? message.to : message.author.id;

function relativeTime(value) {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? timeFormatter.format(date)
    : shortDate.format(date);
}

function Empty({ icon: Icon, children, action }) {
  return (
    <div className="screen-empty">
      <span>
        <Icon size={24} strokeWidth={1.7} aria-hidden="true" />
      </span>
      <p>{children}</p>
      {action}
    </div>
  );
}

function NavBar({ current, unread, locked, onSelect }) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {tabs.map(([id, title, Icon]) =>
        locked && id !== 'profile' ? null : (
          <button
            key={id}
            type="button"
            className={`nav-item ${id === 'capture' ? 'nav-capture' : ''}`}
            aria-current={current === id ? 'page' : undefined}
            onClick={() => onSelect(id)}
          >
            <span className="nav-icon">
              <Icon size={22} strokeWidth={1.85} aria-hidden="true" />
              {id === 'chats' && unread > 0 && <span className="nav-dot" aria-hidden="true" />}
            </span>
            <span>{title}</span>
            {id === 'chats' && unread > 0 && <span className="sr-only">{unread} unread</span>}
          </button>
        ),
      )}
    </nav>
  );
}

function RoomRow({ room, userId, onOpen, directory = false }) {
  const latest = room.latest;
  const preview =
    directory || !latest
      ? `@${room.username}`
      : latest.text ||
        (latest.attachmentType && fileLabel({ name: latest.attachmentName, type: latest.attachmentType }));
  return (
    <button
      type="button"
      className={`room-row${!directory && room.unread ? ' row-unread' : ''}`}
      onClick={() => onOpen(room.id)}
    >
      <Avatar name={room.displayName} className="list-avatar" />
      <span className="person-copy">
        <strong dir="auto">{room.displayName}</strong>
        <small dir="auto">
          {latest &&
            !directory &&
            (latest.author.id === userId ? (
              <ArrowUpRight size={13} aria-label="Sent" />
            ) : (
              <ArrowDownLeft size={13} aria-label="Received" />
            ))}
          <span>{preview}</span>
        </small>
      </span>
      {directory ? (
        <ChevronRight className="row-chevron" size={17} aria-hidden="true" />
      ) : (
        <span className="row-detail">
          {latest && <time dateTime={latest.createdAt}>{relativeTime(latest.createdAt)}</time>}
          {room.pinned && <Pin size={13} aria-label="Pinned" />}
          {room.unread && <span className="unread-dot" aria-label="Unread" />}
        </span>
      )}
    </button>
  );
}

function GeneralCard({ room, onOpen }) {
  return (
    <button type="button" className="general-card" onClick={() => onOpen('general')}>
      <span className="card-art" aria-hidden="true">
        <i />
        <i />
        <i />
        <MessagesSquare size={73} strokeWidth={1.05} />
      </span>
      <span className="channel-tag">
        <Hash size={14} aria-hidden="true" /> Organization channel
      </span>
      <span className="channel-title">General</span>
      {room.latest && (
        <span className="channel-preview" dir="auto">
          {room.latest.text ||
            (room.latest.attachmentType &&
              fileLabel({ name: room.latest.attachmentName, type: room.latest.attachmentType }))}
        </span>
      )}
      <span className="channel-open">
        <ArrowUpRight size={20} aria-hidden="true" />
      </span>
      {room.unread && <span className="channel-unread" aria-label="Unread" />}
    </button>
  );
}

const match = (room, query) =>
  `${room.displayName} ${room.username || ''} ${room.latest?.text || ''}`.toLocaleLowerCase().includes(query);

function Inbox({ data, user, onOpen, onPeople }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const keyword = query.trim().toLocaleLowerCase();
  const unread = data.chats.filter((chat) => chat.unread).length;
  const visible = data.chats.filter((room) => match(room, keyword) && (filter === 'all' || room[filter]));
  const channel = visible.find((room) => room.id === 'general');
  const direct = visible
    .filter((room) => room.id !== 'general' && (room.latest || room.pinned || keyword))
    .sort(
      (a, b) => Number(b.pinned) - Number(a.pinned) || (b.latest?.id || '').localeCompare(a.latest?.id || ''),
    );

  return (
    <section className="tab-content">
      <div className="page-heading">
        <h1>Chats</h1>
        <IconButton icon={SquarePen} label="New message" className="accent-button" onClick={onPeople} />
      </div>
      <Field
        icon={Search}
        label="Search conversations"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="filter-row" aria-label="Filter conversations">
        {[
          ['all', 'All chats'],
          ['unread', 'Unread'],
          ['pinned', 'Pinned'],
        ].map(([value, name]) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {name}
            {value === 'unread' && unread > 0 && <span>{unread}</span>}
          </button>
        ))}
      </div>
      {channel && <GeneralCard room={channel} onOpen={onOpen} />}
      {data.status === 'loading' && (
        <Empty icon={MessagesSquare}>
          <Busy />
        </Empty>
      )}
      {data.status === 'error' && (
        <p className="error" role="alert">
          Could not load conversations.
        </p>
      )}
      {(filter === 'all' || direct.length > 0) && data.status !== 'loading' && (
        <section className="list-section">
          <div className="section-heading">
            <h2>Direct messages</h2>
          </div>
          {direct.map((room) => (
            <RoomRow key={room.id} room={room} userId={user.id} onOpen={onOpen} />
          ))}
          {!direct.length && filter === 'all' && !keyword && (
            <button className="discovery-row" type="button" onClick={onPeople}>
              <span className="discovery-icon">
                <MessageCircle size={20} aria-hidden="true" />
              </span>
              <span>Start a conversation</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          )}
        </section>
      )}
      {!channel && !direct.length && (keyword || filter !== 'all') && data.status === 'ready' && (
        <Empty icon={filter === 'pinned' ? Pin : Search}>
          {keyword
            ? 'No matching conversations'
            : filter === 'pinned'
              ? 'No pinned chats'
              : 'You’re all caught up'}
        </Empty>
      )}
    </section>
  );
}

function People({ data, onOpen }) {
  const [search, setSearch] = useState('');
  const people = data.chats.filter(
    (room) => room.id !== 'general' && match(room, search.trim().toLocaleLowerCase()),
  );
  return (
    <section className="tab-content">
      <div className="page-heading">
        <h1>People</h1>
      </div>
      <Field
        icon={Search}
        label="Find a colleague"
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <section className="list-section">
        {people.length > 0 && (
          <div className="section-heading">
            <h2>Directory</h2>
          </div>
        )}
        {people.map((room) => (
          <RoomRow key={room.id} room={room} onOpen={onOpen} directory />
        ))}
        {!people.length && (
          <Empty icon={UsersRound}>
            {data.status === 'loading' ? (
              <Busy />
            ) : data.status === 'error' ? (
              'Could not load people'
            ) : search ? (
              'No matching people'
            ) : (
              'No colleagues yet'
            )}
          </Empty>
        )}
      </section>
    </section>
  );
}

function Capture({ chats, roomId, maxAttachmentBytes, onOpen, onSignOut }) {
  const [file, setFile] = useState(null);
  const [destination, setDestination] = useState(roomId || 'general');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(null);
  const [openingCamera, setOpeningCamera] = useState(false);
  const [error, setError] = useState('');
  const camera = useRef(null);
  const gallery = useRef(null);
  const video = useRef(null);
  const cameraState = useRef({ active: false, stream: null, pending: false });
  const request = useRef(null);
  const preview = usePhotoPreview(file);
  const target = chats.some((chat) => chat.id === destination) ? destination : 'general';

  useEffect(() => {
    const state = cameraState.current;
    state.active = true;
    return () => {
      state.active = false;
      state.stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (live && video.current) video.current.srcObject = live;
  }, [live]);

  function closeCamera() {
    cameraState.current.stream?.getTracks().forEach((track) => track.stop());
    cameraState.current.stream = null;
    setLive(null);
  }

  async function toggleCamera() {
    if (live) {
      closeCamera();
      return;
    }
    const state = cameraState.current;
    if (state.pending) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Live camera requires localhost or HTTPS. You can still take or choose a photo.');
      return;
    }
    setError('');
    setOpeningCamera(true);
    state.pending = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (!state.active) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      state.stream = stream;
      setFile(null);
      setLive(stream);
    } catch {
      if (state.active) setError('Could not access the camera.');
    } finally {
      state.pending = false;
      if (state.active) setOpeningCamera(false);
    }
  }

  function acceptPhoto(next) {
    if (!next.size || next.size > maxAttachmentBytes) {
      return setError(`Choose a photo up to ${maxAttachmentBytes / 1024 ** 2} MB.`);
    }
    closeCamera();
    request.current = null;
    setFile(next);
    setError('');
  }

  function chooseFile(event) {
    const next = event.target.files?.[0];
    event.target.value = '';
    if (next) acceptPhoto(next);
  }

  function takePhoto() {
    if (!live) {
      camera.current.click();
      return;
    }
    const player = video.current;
    if (!player?.videoWidth || !player.videoHeight) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(player.videoWidth, player.videoHeight));
    canvas.width = Math.round(player.videoWidth * scale);
    canvas.height = Math.round(player.videoHeight * scale);
    canvas.getContext('2d').drawImage(player, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (blob && cameraState.current.active)
          acceptPhoto(new File([blob], 'camera.jpg', { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.88,
    );
  }

  async function submit(event) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      await sendMessage(target, { text: caption, requestId: (request.current ??= messageId()), file });
      onOpen(target);
    } catch (error) {
      if (error.status === 401) onSignOut();
      else setError(error.status ? error.message : 'Could not send this photo. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tab-content">
      <div className="page-heading">
        <h1>Capture</h1>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={chooseFile} />
      <input ref={gallery} type="file" accept="image/*" hidden onChange={chooseFile} />
      <div className="capture-card">
        {live ? (
          <video ref={video} aria-label="Live camera preview" autoPlay muted playsInline />
        ) : preview ? (
          <img src={preview} alt="Photo preview" />
        ) : (
          <div className="capture-viewfinder">
            <Camera size={49} strokeWidth={1.25} aria-hidden="true" />
          </div>
        )}
        <IconButton
          className="live-camera-button"
          icon={live ? VideoOff : Video}
          label={live ? 'Close live camera' : 'Open live camera'}
          onClick={toggleCamera}
          disabled={busy || openingCamera}
        />
        <div className="capture-controls">
          <IconButton
            icon={ImagePlus}
            label="Choose from gallery"
            onClick={() => gallery.current.click()}
            disabled={busy || openingCamera}
          />
          <IconButton
            icon={Camera}
            label="Take photo"
            className="shutter-button"
            onClick={takePhoto}
            disabled={busy || openingCamera}
          />
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {file && (
        <form className="capture-form" onSubmit={submit}>
          <Field
            icon={MessageCircle}
            label="Add a caption"
            dir="auto"
            value={caption}
            maxLength={4000}
            disabled={busy}
            onChange={(event) => {
              request.current = null;
              setCaption(event.target.value);
            }}
          />
          <label className="destination">
            <span>Send to</span>
            <select
              value={target}
              disabled={busy}
              onChange={(event) => {
                request.current = null;
                setDestination(event.target.value);
              }}
            >
              {chats.map((chat) => (
                <option value={chat.id} key={chat.id}>
                  {chat.displayName}
                </option>
              ))}
            </select>
          </label>
          <button className="primary-button" disabled={busy}>
            {busy ? (
              <Busy />
            ) : (
              <>
                Send photo <Send size={17} aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      )}
    </section>
  );
}

function Saved({ saved, chats, user, onOpen, onBookmark }) {
  const [error, setError] = useState('');
  return (
    <section className="tab-content">
      <div className="page-heading">
        <h1>Saved</h1>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!saved.messages.length && (
        <Empty icon={Bookmark}>
          {saved.status === 'loading' ? (
            <Busy />
          ) : saved.status === 'error' ? (
            'Could not load saved messages'
          ) : (
            'No saved messages'
          )}
        </Empty>
      )}
      <div className="saved-list">
        {saved.messages.map((message) => {
          const peer = peerFor(message, user.id);
          const room = chats.find((chat) => chat.id === peer);
          if (!room) return null;
          return (
            <article className="saved-card" key={message.id}>
              <div className="saved-header">
                <Avatar name={message.author.displayName} />
                <div className="person-copy">
                  <strong dir="auto">{message.author.displayName}</strong>
                  <small>
                    {room.displayName} · {relativeTime(message.createdAt)}
                  </small>
                </div>
                <IconButton
                  icon={Bookmark}
                  label="Remove bookmark"
                  className="is-pinned"
                  onClick={() => onBookmark(peer, message, false).catch((error) => setError(error.message))}
                />
              </div>
              {message.text && <p dir="auto">{message.text}</p>}
              <MessageMedia message={message} room={peer} compact />
              <button className="text-button" type="button" onClick={() => onOpen(peer)}>
                Open conversation <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Profile({ user, theme, onTheme, onAdmin, onSignOut }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    try {
      await api('/session', { method: 'DELETE' });
      onSignOut();
    } catch {
      setError('Could not sign out. Try again.');
      setBusy(false);
    }
  }
  return (
    <section className="tab-content">
      <div className="page-heading">
        <h1>Profile</h1>
      </div>
      <div className="profile-card">
        <Avatar name={user.displayName} />
        <div className="person-copy">
          <strong dir="auto">{user.displayName}</strong>
          <small>@{user.username}</small>
        </div>
        {user.role === 'admin' && <ShieldCheck size={20} aria-label="Administrator" />}
      </div>
      <section className="list-section">
        <div className="section-heading">
          <h2>Appearance</h2>
        </div>
        <div className="appearance-options" aria-label="Appearance">
          {[
            ['light', 'Light', Sun],
            ['dark', 'Dark', Moon],
            ['system', 'System', Monitor],
          ].map(([id, label, Icon]) => (
            <button type="button" key={id} aria-pressed={theme === id} onClick={() => onTheme(id)}>
              <Icon size={18} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </section>
      <section className="list-section profile-actions">
        {user.role === 'admin' && (
          <button type="button" className="menu-row" onClick={onAdmin}>
            <UsersRound size={20} />
            Manage users
            <ChevronRight size={17} />
          </button>
        )}
        <button type="button" className="menu-row" disabled={busy} onClick={signOut}>
          <LogOut size={19} />
          Sign out
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
    </section>
  );
}

export function Workspace({ user, onAccount, onSignOut, theme, onTheme }) {
  const [tab, setTab] = useState('chats');
  const [roomId, setRoomId] = useState(null);
  const [panel, setPanel] = useState(null);
  const [searchRoom, setSearchRoom] = useState(null);
  const [connection, setConnection] = useState('connecting');
  const [inbox, setInbox] = useState({ chats: [general], status: 'loading' });
  const [saved, setSaved] = useState({ messages: [], status: 'loading' });
  const [actionError, setActionError] = useState('');
  const events = useMemo(() => new EventTarget(), []);
  const canChat = user.canChat;
  const liveUpdates = user.liveUpdates;
  const room = canChat && tab === 'chats' && inbox.chats.find((chat) => chat.id === roomId);
  const activeTab = canChat ? tab : 'profile';

  useEffect(() => {
    if (liveUpdates === 'poll') {
      let request;
      async function refresh() {
        if (document.hidden || request) return;
        request = new AbortController();
        const signal = request.signal;
        try {
          const { user: account } = await api('/session', { signal });
          if (signal.aborted) return;
          onAccount(account);
          setConnection('online');
          events.dispatchEvent(new Event('refresh'));
        } catch (error) {
          if (signal.aborted) return;
          if (error.status === 401) onSignOut();
          else setConnection('offline');
        } finally {
          request = undefined;
        }
      }
      const interval = setInterval(refresh, 4000);
      document.addEventListener('visibilitychange', refresh);
      refresh();
      return () => {
        clearInterval(interval);
        document.removeEventListener('visibilitychange', refresh);
        request?.abort();
      };
    }

    const stream = new EventSource('/api/events');
    let active = true;
    stream.addEventListener('ready', () => {
      setConnection('online');
      events.dispatchEvent(new Event('refresh'));
    });
    stream.onerror = async () => {
      setConnection('offline');
      try {
        const { user } = await api('/session');
        if (active) onAccount(user);
      } catch (error) {
        if (active && error.status === 401) onSignOut();
      }
    };
    stream.addEventListener('account', (event) => onAccount(JSON.parse(event.data)));
    stream.addEventListener('signed-out', onSignOut);
    for (const type of ['directory', 'inbox', 'saved'])
      stream.addEventListener(type, () => events.dispatchEvent(new Event(type)));
    for (const type of ['message', 'message-updated'])
      stream.addEventListener(type, (event) => {
        const message = JSON.parse(event.data);
        events.dispatchEvent(
          new CustomEvent(type, { detail: { ...message, peer: peerFor(message, user.id) } }),
        );
      });
    return () => {
      active = false;
      stream.close();
    };
  }, [events, onAccount, onSignOut, liveUpdates, user.id]);

  useEffect(() => {
    if (!canChat) return;
    const subscriptions = [];
    function subscribe(path, set, types) {
      let request;
      let timer;
      function refresh() {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          request?.abort();
          request = new AbortController();
          const signal = request.signal;
          try {
            const data = await api(path, { signal });
            if (!signal.aborted) set({ ...data, status: 'ready' });
          } catch (error) {
            if (signal.aborted) return;
            if (error.status === 401) onSignOut();
            else if (error.status !== 403) set((previous) => ({ ...previous, status: 'error' }));
          }
        }, 60);
      }
      refresh();
      types.forEach((type) => events.addEventListener(type, refresh));
      subscriptions.push(() => {
        clearTimeout(timer);
        request?.abort();
        types.forEach((type) => events.removeEventListener(type, refresh));
      });
    }
    subscribe('/inbox', setInbox, ['refresh', 'directory', 'inbox', 'message', 'message-updated']);
    subscribe('/saved', setSaved, ['refresh', 'directory', 'saved', 'message-updated']);
    return () => subscriptions.forEach((close) => close());
  }, [canChat, events, onSignOut]);

  function chooseRoom(id) {
    setActionError('');
    setSearchRoom(null);
    setRoomId(id);
    setTab('chats');
  }

  function chooseTab(next) {
    setActionError('');
    setSearchRoom(null);
    setTab(next);
    if (next === 'chats') setRoomId(null);
  }

  async function pinChat() {
    if (!room) return;
    setActionError('');
    try {
      const pinned = !room.pinned;
      await api(`/chats/${room.id}`, { method: 'PATCH', body: { pinned } });
      events.dispatchEvent(new Event('inbox'));
    } catch (error) {
      if (error.status === 401) onSignOut();
      else setActionError(error.status ? error.message : 'Could not update this conversation.');
    }
  }

  async function bookmark(peer, message, value) {
    try {
      await api(`/messages/${peer}/${message.id}/saved`, { method: 'PATCH', body: { saved: value } });
      setSaved((previous) => ({
        ...previous,
        messages: [
          ...(value ? [message] : []),
          ...previous.messages.filter((entry) => entry.id !== message.id),
        ],
      }));
      events.dispatchEvent(new Event('saved'));
    } catch (error) {
      if (error.status === 401) onSignOut();
      throw new Error(error.status ? error.message : 'Could not update the bookmark.');
    }
  }

  return (
    <section className="workspace">
      {room ? (
        <header className="chat-header">
          <IconButton icon={ArrowLeft} label="Back to chats" onClick={() => chooseTab('chats')} />
          <div className="room-heading">
            <Avatar name={room.displayName} icon={room.id === 'general' ? Hash : undefined} />
            <div className="room-name">
              <h1 dir="auto">{room.displayName}</h1>
              <small>{room.username ? `@${room.username}` : 'Organization channel'}</small>
            </div>
          </div>
          <div className="chat-header-actions">
            <IconButton icon={Search} label="Search messages" onClick={() => setSearchRoom(room.id)} />
            <IconButton
              icon={Pin}
              label={room.pinned ? 'Unpin conversation' : 'Pin conversation'}
              className={room.pinned ? 'is-pinned' : ''}
              onClick={pinChat}
            />
          </div>
        </header>
      ) : (
        <header className="app-bar">
          <Brand />
          <button
            type="button"
            className="profile-shortcut"
            aria-label="Open profile"
            onClick={() => chooseTab('profile')}
          >
            <Avatar name={user.displayName} />
          </button>
        </header>
      )}
      {actionError && (
        <p className="error" role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          {actionError}
        </p>
      )}
      {room ? (
        <Conversation
          key={room.id}
          room={room}
          user={user}
          events={events}
          connection={connection}
          saved={saved.messages}
          searching={searchRoom === room.id}
          onSearchClose={() => setSearchRoom(null)}
          onBookmark={bookmark}
          onSignOut={onSignOut}
        />
      ) : (
        <div className="workspace-scroll">
          {activeTab === 'chats' && (
            <Inbox data={inbox} user={user} onOpen={chooseRoom} onPeople={() => chooseTab('people')} />
          )}
          {activeTab === 'people' && <People data={inbox} onOpen={chooseRoom} />}
          {activeTab === 'capture' && (
            <Capture
              chats={inbox.chats}
              roomId={roomId}
              maxAttachmentBytes={user.maxAttachmentBytes || uploadLimit}
              onOpen={chooseRoom}
              onSignOut={onSignOut}
            />
          )}
          {activeTab === 'saved' && (
            <Saved saved={saved} chats={inbox.chats} user={user} onOpen={chooseRoom} onBookmark={bookmark} />
          )}
          {!canChat && (
            <p className="connection-note">
              <LockKeyhole size={15} aria-hidden="true" /> Chat access is disabled.
            </p>
          )}
          {activeTab === 'profile' && (
            <Profile
              user={user}
              theme={theme}
              onTheme={onTheme}
              onAdmin={() => setPanel('admin')}
              onSignOut={onSignOut}
            />
          )}
        </div>
      )}
      <NavBar
        current={activeTab}
        unread={inbox.chats.filter((chat) => chat.unread).length}
        locked={!canChat}
        onSelect={chooseTab}
      />
      {panel === 'admin' && user.role === 'admin' && (
        <Admin user={user} onClose={() => setPanel(null)} onSignOut={onSignOut} />
      )}
    </section>
  );
}
