import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import express from 'express';
import { ObjectId } from 'mongodb';
import { registerChat } from './chat.mjs';
import {
  hashPassword,
  readSessionKey,
  sessionDuration,
  sessionKey,
  setSessionCookie,
  validPassword,
  verifyPassword,
} from './auth.mjs';

const usernamePattern = /^[a-zA-Z0-9._-]{3,32}$/;
const objectIdPattern = /^[a-f0-9]{24}$/;
const loginWindow = 5 * 60 * 1000;

export class SetupError extends Error {}

function profile(user) {
  return {
    id: user._id.toHexString(),
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    active: user.active,
    canChat: user.canChat,
    isOwner: Boolean(user.isOwner),
  };
}

function person(user) {
  return { id: user._id.toHexString(), username: user.username, displayName: user.displayName };
}

function problem(res, status, error) {
  return res.status(status).json({ error });
}

function sendEvent(res, type, data) {
  if (res.writableLength > 65536) return res.end();
  res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
}

function readableName(input) {
  const name = typeof input === 'string' ? input.trim() : '';
  return name.length > 0 && name.length <= 60 ? name : null;
}

export async function createApi(db, { hosted = false } = {}) {
  const users = db.collection('users');
  const sessions = db.collection('sessions');
  const attempts = db.collection('login_attempts');
  const maxAttachmentBytes = (hosted ? 3 : 5) * 1024 * 1024;
  const secureCookies = hosted || process.env.CHAT_SECURE_COOKIES === 'true';
  const sessionProfile = (user) => ({
    ...profile(user),
    liveUpdates: hosted ? 'poll' : 'stream',
    maxAttachmentBytes,
  });
  await Promise.all([
    users.createIndex({ usernameKey: 1 }, { unique: true }),
    users.createIndex({ isOwner: 1 }, { unique: true, partialFilterExpression: { isOwner: true } }),
    sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    attempts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);

  const rootUsername = (process.env.CHAT_ADMIN_USERNAME || 'AdminEA').trim();
  const rootKey = rootUsername.toLowerCase();
  const owner = await users.findOne({ isOwner: true });
  if (owner && owner.usernameKey !== rootKey) {
    throw new SetupError('CHAT_ADMIN_USERNAME must match the existing owner.');
  }
  if (!owner) {
    const password = process.env.CHAT_ADMIN_PASSWORD;
    if (!usernamePattern.test(rootUsername) || !validPassword(password)) {
      throw new SetupError(
        'Set a valid administrator username and an 8–128 character CHAT_ADMIN_PASSWORD before first startup.',
      );
    }
    try {
      await users.insertOne({
        username: rootUsername,
        usernameKey: rootKey,
        displayName: rootUsername,
        role: 'admin',
        active: true,
        canChat: true,
        isOwner: true,
        authVersion: 0,
        passwordHash: await hashPassword(password),
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      if (!(await users.findOne({ usernameKey: rootKey, isOwner: true }))) {
        throw new SetupError('The configured owner conflicts with an existing account.');
      }
    }
  }

  const dummyHash = await hashPassword(randomBytes(24).toString('hex'));
  const streams = new Set();
  const api = express.Router();

  api.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    const { origin, host } = req.headers;
    if (
      !['GET', 'HEAD'].includes(req.method) &&
      origin &&
      origin !== `http://${host}` &&
      origin !== `https://${host}`
    ) {
      return problem(res, 403, 'This request is not allowed.');
    }
    next();
  });
  const parseJson = express.json({ limit: '32kb' });
  api.use((req, res, next) => {
    if (req.method === 'POST' && /^\/messages\/[^/]+\/?$/i.test(req.path)) return next();
    parseJson(req, res, next);
  });

  async function identify(req, res, next) {
    const key = readSessionKey(req);
    const session = key && (await sessions.findOne({ _id: key, expiresAt: { $gt: new Date() } }));
    const user =
      session &&
      (await users.findOne({ _id: session.userId, active: true, authVersion: session.authVersion }));
    if (!user) return problem(res, 401, 'Please sign in.');
    req.session = session;
    req.account = user;
    next();
  }

  function adminOnly(req, res, next) {
    if (req.account.role !== 'admin') return problem(res, 403, 'Administrator access is required.');
    next();
  }

  function chatOnly(req, res, next) {
    if (!req.account.canChat) return problem(res, 403, 'Chat access is disabled.');
    next();
  }

  function publishDirectory() {
    for (const stream of streams) sendEvent(stream.res, 'directory', null);
  }

  function publishMessage(event, message) {
    for (const stream of streams) {
      if (!stream.account?.canChat) continue;
      if (!message.to || message.author.id === stream.userId || message.to === stream.userId) {
        sendEvent(stream.res, event, message);
      }
    }
  }

  function publishPersonal(userId, event) {
    const id = userId.toHexString();
    for (const stream of streams) if (stream.userId === id) sendEvent(stream.res, event, null);
  }

  function closeStream(stream) {
    sendEvent(stream.res, 'signed-out', null);
    stream.res.end();
  }

  function updateStreams(user, invalidateSessions) {
    const account = sessionProfile(user);
    for (const stream of streams) {
      if (stream.userId !== account.id) continue;
      if (invalidateSessions) {
        closeStream(stream);
      } else {
        stream.account = account;
        sendEvent(stream.res, 'account', account);
      }
    }
  }

  async function revokeSession(key) {
    if (!key) return;
    await sessions.deleteOne({ _id: key });
    for (const stream of streams) if (stream.key === key) closeStream(stream);
  }

  api.get('/session', identify, (req, res) => res.json({ user: sessionProfile(req.account) }));

  api.post('/session', async (req, res) => {
    const forwarded = hosted && process.env.VERCEL === '1' ? req.headers['x-vercel-forwarded-for'] : null;
    const ip = typeof forwarded === 'string' && isIP(forwarded) ? forwarded : req.ip || 'unknown';
    const window = Math.floor(Date.now() / loginWindow);
    const key = createHash('sha256').update(`${window}:${ip}`).digest('hex');
    const bucket = await attempts.findOneAndUpdate(
      { _id: key },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 1) * loginWindow) } },
      { upsert: true, returnDocument: 'after' },
    );
    if (bucket.count > 20) {
      return problem(res, 429, 'Too many sign-in attempts. Try again in a few minutes.');
    }

    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const { password } = req.body || {};
    const user =
      usernamePattern.test(username) && (await users.findOne({ usernameKey: username.toLowerCase() }));
    const matches =
      validPassword(password) && (await verifyPassword(password, user?.passwordHash || dummyHash));
    if (!matches || !user?.active) return problem(res, 401, 'The username or password is incorrect.');

    await revokeSession(readSessionKey(req));
    const token = randomBytes(32).toString('hex');
    await sessions.insertOne({
      _id: sessionKey(token),
      userId: user._id,
      authVersion: user.authVersion,
      expiresAt: new Date(Date.now() + sessionDuration),
    });
    setSessionCookie(res, token, secureCookies);
    res.json({ user: sessionProfile(user) });
  });

  api.delete('/session', async (req, res) => {
    await revokeSession(readSessionKey(req));
    setSessionCookie(res, null, secureCookies);
    res.sendStatus(204);
  });

  api.get('/events', identify, async (req, res) => {
    if (hosted) return res.sendStatus(204);
    res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    const stream = {
      res,
      key: req.session._id,
      userId: req.account._id.toHexString(),
      account: null,
      expiresAt: req.session.expiresAt,
    };
    streams.add(stream);
    res.on('close', () => streams.delete(stream));
    res.write('retry: 2000\n\n');
    // Recheck after registering so an account change during the handshake is also observed.
    const [user, session] = await Promise.all([
      users.findOne({ _id: req.account._id, active: true, authVersion: req.session.authVersion }),
      sessions.findOne({ _id: stream.key, expiresAt: { $gt: new Date() } }),
    ]);
    if (res.writableEnded || res.destroyed) return;
    if (!user || !session) return closeStream(stream);
    stream.account ??= sessionProfile(user);
    sendEvent(res, 'account', stream.account);
    sendEvent(res, 'ready', null);
  });

  if (!hosted) {
    const heartbeat = setInterval(() => {
      const now = Date.now();
      for (const stream of streams) {
        if (stream.expiresAt.getTime() <= now) {
          closeStream(stream);
        } else if (stream.res.writableLength > 65536) {
          stream.res.end();
        } else {
          stream.res.write(': heartbeat\n\n');
        }
      }
    }, 15000);
    heartbeat.unref();
  }

  api.get('/people', identify, chatOnly, async (req, res) => {
    const people = await users
      .find({ _id: { $ne: req.account._id }, active: true, canChat: true })
      .sort({ displayName: 1, usernameKey: 1 })
      .map(person)
      .toArray();
    res.json({ people });
  });

  await registerChat(api, db, { identify, chatOnly, publishMessage, publishPersonal, maxAttachmentBytes });

  api.get('/admin/users', identify, adminOnly, async (_req, res) => {
    const accounts = await users
      .find()
      .sort({ isOwner: -1, displayName: 1, usernameKey: 1 })
      .map(profile)
      .toArray();
    res.json({ users: accounts });
  });

  api.post('/admin/users', identify, adminOnly, async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const displayName = readableName(req.body?.displayName);
    const { password, role, canChat } = req.body || {};
    if (!usernamePattern.test(username))
      return problem(res, 400, 'Use 3–32 letters, numbers, dots, underscores or hyphens for the username.');
    if (!displayName) return problem(res, 400, 'Enter a display name up to 60 characters.');
    if (!validPassword(password)) return problem(res, 400, 'Use a password with 8–128 characters.');
    if (!['member', 'admin'].includes(role) || typeof canChat !== 'boolean')
      return problem(res, 400, 'Choose valid access settings.');
    if (role === 'admin' && !req.account.isOwner)
      return problem(res, 403, 'Only the owner can add administrators.');

    const user = {
      username,
      usernameKey: username.toLowerCase(),
      displayName,
      role,
      canChat,
      active: true,
      isOwner: false,
      authVersion: 0,
      passwordHash: await hashPassword(password),
    };
    try {
      const { insertedId } = await users.insertOne(user);
      user._id = insertedId;
    } catch (error) {
      if (error.code === 11000) return problem(res, 409, 'That username is already in use.');
      throw error;
    }
    publishDirectory();
    res.status(201).json({ user: profile(user) });
  });

  api.patch('/admin/users/:id', identify, adminOnly, async (req, res) => {
    if (!objectIdPattern.test(req.params.id)) return problem(res, 404, 'The account could not be found.');
    const target = await users.findOne({ _id: new ObjectId(req.params.id) });
    if (!target) return problem(res, 404, 'The account could not be found.');
    if (!req.account.isOwner && target.role === 'admin')
      return problem(res, 403, 'Only the owner can manage administrators.');

    const { displayName, role, canChat, active, password } = req.body || {};
    const changes = {};
    if (displayName !== undefined) {
      changes.displayName = readableName(displayName);
      if (!changes.displayName) return problem(res, 400, 'Enter a display name up to 60 characters.');
    }
    if (role !== undefined) {
      if (!['member', 'admin'].includes(role)) return problem(res, 400, 'Choose a valid role.');
      if (role === 'admin' && !req.account.isOwner)
        return problem(res, 403, 'Only the owner can grant the administrator role.');
      changes.role = role;
    }
    if (canChat !== undefined) changes.canChat = canChat;
    if (active !== undefined) changes.active = active;
    if (
      (canChat !== undefined && typeof canChat !== 'boolean') ||
      (active !== undefined && typeof active !== 'boolean')
    ) {
      return problem(res, 400, 'Choose valid access settings.');
    }
    if (target.isOwner && (role === 'member' || canChat === false || active === false)) {
      return problem(res, 403, 'The owner must keep administrator and chat access.');
    }
    if (password !== undefined) {
      if (!validPassword(password)) return problem(res, 400, 'Use a password with 8–128 characters.');
      changes.passwordHash = await hashPassword(password);
    }
    if (Object.keys(changes).length === 0) return problem(res, 400, 'Choose a change to save.');

    const invalidateSessions = password !== undefined || active === false;
    const query = { _id: target._id };
    if (!req.account.isOwner) query.role = 'member';
    const update = { $set: changes };
    if (invalidateSessions) update.$inc = { authVersion: 1 };
    const updated = await users.findOneAndUpdate(query, update, { returnDocument: 'after' });
    if (!updated) return problem(res, 409, 'This account changed. Refresh and try again.');
    updateStreams(updated, invalidateSessions);
    publishDirectory();
    if (invalidateSessions && updated._id.equals(req.account._id)) setSessionCookie(res, null, secureCookies);
    res.json({ user: profile(updated) });
  });

  api.use((_req, res) => problem(res, 404, 'This endpoint could not be found.'));
  api.use((error, _req, res, _next) => {
    if (res.headersSent) return res.end();
    if (error.type === 'entity.parse.failed') return problem(res, 400, 'The request could not be read.');
    if (error.type === 'entity.too.large') return problem(res, 413, 'The request is too large.');
    console.error('Internal Chat API:', error.message);
    return problem(res, 500, 'Something went wrong. Try again.');
  });
  return api;
}
