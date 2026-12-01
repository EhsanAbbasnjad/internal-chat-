import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const cookieName = 'internal_chat_session';
export const sessionDuration = 7 * 24 * 60 * 60 * 1000;

export function validPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt, 64);
  return `${salt}:${key.toString('hex')}`;
}

export async function verifyPassword(password, hash) {
  const [salt, key] = hash.split(':');
  return timingSafeEqual(await deriveKey(password, salt, 64), Buffer.from(key, 'hex'));
}

export function sessionKey(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function readSessionKey(req) {
  const cookie = (req.headers.cookie || '').split(';').map((part) => part.trim());
  const token = cookie.find((part) => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? sessionKey(token) : null;
}

export function setSessionCookie(res, token) {
  const options = {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.CHAT_SECURE_COOKIES === 'true',
    path: '/',
  };
  if (token) res.cookie(cookieName, token, { ...options, maxAge: sessionDuration });
  else res.clearCookie(cookieName, options);
}
