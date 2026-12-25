import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: 'owner' | 'staff';
  isActive: boolean;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// Sliding window login attempt limiter (per IP+username key)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS = 8;
const LOGIN_WINDOW_MS = 10 * 60 * 1000; // 10 min

export function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function clearLoginRateLimit(key: string): void {
  loginAttempts.delete(key);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const salt = parts[1];
  const expectedHex = parts[2];
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: number): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`
  ).run(tokenHash, userId, expiresAt);

  return { token, expiresAt };
}

export function revokeSession(tokenHash: string): void {
  db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
}

export function revokeUserSessions(userId: number): void {
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
}

export function getOwnerEnvConfig(): { username: string; password: string } | null {
  const password = process.env.OWNER_PASSWORD?.trim() ?? '';
  if (!password) {
    return null;
  }
  const username = (process.env.OWNER_USERNAME?.trim() || 'owner').toLowerCase();
  return { username, password };
}

export function syncEnvOwnerIfConfigured(): void {
  const envOwner = getOwnerEnvConfig();
  if (!envOwner) {
    return;
  }
  const existing = db
    .prepare(`SELECT id FROM users WHERE username = ?`)
    .get(envOwner.username) as { id: number } | undefined;
  const hash = hashPassword(envOwner.password);
  if (existing) {
    db.prepare(
      `UPDATE users SET password_hash = ?, role = 'owner', is_active = 1 WHERE id = ?`
    ).run(hash, existing.id);
  } else {
    db.prepare(
      `INSERT INTO users (username, full_name, role, password_hash, is_active) VALUES (?, ?, 'owner', ?, 1)`
    ).run(envOwner.username, 'Shop Owner', hash);
  }
}

export function hasAnyUser(): boolean {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM users`).get() as { count: number };
  return row.count > 0;
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return null;
  }
  const token = auth.slice(7).trim();
  return token.length >= 32 ? token : null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `
      SELECT u.id, u.username, u.full_name, u.role, u.is_active, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `
    )
    .get(tokenHash) as
    | {
        id: number;
        username: string;
        full_name: string;
        role: 'owner' | 'staff';
        is_active: number;
        expires_at: string;
      }
    | undefined;

  if (!row || row.is_active !== 1 || new Date(row.expires_at).getTime() <= Date.now()) {
    if (row) {
      db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    }
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }

  req.user = {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    isActive: row.is_active === 1,
  };
  req.sessionTokenHash = tokenHash;
  next();
}

export function requireOwner(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'owner') {
    res.status(403).json({ error: 'Only the shop owner can perform this action.' });
    return;
  }
  next();
}
