import crypto from 'node:crypto';

const SESSION_SECRET: Buffer = process.env.SESSION_SECRET
  ? crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest()
  : crypto.randomBytes(32);

const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_CAPTCHA_STORE = 1500;
const LOCKOUT_MAX_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 5 * 60 * 1000;

interface CaptchaEntry {
  answerHash: string;
  expiresAt: number;
}

const captchaStore = new Map<string, CaptchaEntry>();

interface AttemptEntry {
  count: number;
  resetAt: number;
  lockedUntil: number;
}

const attemptStore = new Map<string, AttemptEntry>();

export interface AuthSessionPayload {
  accountId: string;
  institutionId: string;
  ra: string;
  rg: string;
  role: 'institution_admin' | 'professor' | 'student';
  iat: number;
  exp: number;
}

function purgeExpiredCaptchas(now: number) {
  if (captchaStore.size <= MAX_CAPTCHA_STORE) return;
  for (const [k, v] of captchaStore.entries()) {
    if (v.expiresAt <= now) {
      captchaStore.delete(k);
    }
  }
  while (captchaStore.size > MAX_CAPTCHA_STORE) {
    const firstKey = captchaStore.keys().next().value;
    if (!firstKey) break;
    captchaStore.delete(firstKey);
  }
}

export function generateSvgCaptcha(): { captchaToken: string; svgDataUri: string } {
  const now = Date.now();
  purgeExpiredCaptchas(now);

  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }

  const nonce = crypto.randomBytes(16).toString('hex');
  const answerHash = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${nonce}:${code}`)
    .digest('hex');

  captchaStore.set(nonce, {
    answerHash,
    expiresAt: now + CAPTCHA_TTL_MS,
  });

  const palette = ['#1B1136', '#047857', '#C23013', '#6D28D9', '#BE185D'];
  const bgLines: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const x1 = crypto.randomInt(0, 40);
    const y1 = crypto.randomInt(8, 60);
    const cx = crypto.randomInt(70, 170);
    const cy = crypto.randomInt(4, 64);
    const x2 = crypto.randomInt(185, 220);
    const y2 = crypto.randomInt(8, 60);
    const color = palette[crypto.randomInt(0, palette.length)];
    bgLines.push(
      `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" stroke="${color}" stroke-opacity="0.28" stroke-width="1.6" fill="none" />`
    );
  }

  const dots: string[] = [];
  for (let i = 0; i < 24; i += 1) {
    const cx = crypto.randomInt(6, 214);
    const cy = crypto.randomInt(6, 62);
    const r = (crypto.randomInt(10, 24) / 10).toFixed(1);
    const color = palette[crypto.randomInt(0, palette.length)];
    dots.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="0.26" />`);
  }

  const chars = code.split('').map((ch, idx) => {
    const x = 22 + idx * 31 + crypto.randomInt(-3, 4);
    const y = 44 + crypto.randomInt(-5, 6);
    const rot = crypto.randomInt(-18, 19);
    const size = crypto.randomInt(25, 31);
    const color = palette[(idx + crypto.randomInt(0, palette.length)) % palette.length];
    return `<text x="${x}" y="${y}" transform="rotate(${rot} ${x} ${y})" font-family="monospace" font-weight="800" font-size="${size}" fill="${color}">${ch}</text>`;
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="68" viewBox="0 0 220 68"><rect width="220" height="68" rx="14" fill="#F5F4EC"/>${dots.join('')}${bgLines.join('')}${chars.join('')}</svg>`;
  const svgDataUri = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;

  return { captchaToken: nonce, svgDataUri };
}

export function verifyCaptchaChallenge(token: unknown, answer: unknown): boolean {
  if (typeof token !== 'string' || typeof answer !== 'string') return false;
  const nonce = token.trim();
  const normalized = answer.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!nonce || normalized.length !== 6) return false;

  const entry = captchaStore.get(nonce);
  // Single-use: burn challenge immediately regardless of success or failure
  captchaStore.delete(nonce);

  if (!entry || entry.expiresAt < Date.now()) {
    return false;
  }

  const expected = Buffer.from(entry.answerHash, 'hex');
  const actual = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${nonce}:${normalized}`)
    .digest();

  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function checkRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = attemptStore.get(key);
  if (!entry) return { allowed: true, retryAfterSec: 0 };

  if (entry.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000),
    };
  }
  if (entry.resetAt <= now) {
    attemptStore.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedAttempt(key: string): void {
  const now = Date.now();
  const existing = attemptStore.get(key);
  if (!existing || existing.resetAt <= now) {
    attemptStore.set(key, {
      count: 1,
      resetAt: now + LOCKOUT_WINDOW_MS,
      lockedUntil: 0,
    });
    return;
  }
  const nextCount = existing.count + 1;
  attemptStore.set(key, {
    count: nextCount,
    resetAt: now + LOCKOUT_WINDOW_MS,
    lockedUntil: nextCount >= LOCKOUT_MAX_ATTEMPTS ? now + LOCKOUT_WINDOW_MS : 0,
  });
}

export function clearRateLimit(key: string): void {
  attemptStore.delete(key);
}

export function validateStrongPassword(password: unknown, confirmPassword: unknown): string | null {
  if (typeof password !== 'string' || typeof confirmPassword !== 'string') {
    return 'Informe a senha e a confirmação da senha.';
  }
  if (password !== confirmPassword) {
    return 'As senhas digitadas não conferem. Repita exatamente a mesma senha.';
  }
  if (password.length < 8 || password.length > 128) {
    return 'A senha deve ter entre 8 e 128 caracteres.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'A senha precisa incluir ao menos 1 letra maiúscula.';
  }
  if (!/[a-z]/.test(password)) {
    return 'A senha precisa incluir ao menos 1 letra minúscula.';
  }
  if (!/[0-9]/.test(password)) {
    return 'A senha precisa incluir ao menos 1 número.';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'A senha precisa incluir ao menos 1 caractere especial (ex: ! @ # $ % & *).';
  }
  return null;
}

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return { salt, hash: derived.toString('hex') };
}

export function verifyPasswordHash(password: string, salt: string, expectedHex: string): boolean {
  if (!password || !salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function signSessionToken(
  claims: Omit<AuthSessionPayload, 'iat' | 'exp'>
): string {
  const now = Date.now();
  const payload: AuthSessionPayload = {
    ...claims,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): AuthSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as AuthSessionPayload;
    if (!parsed.accountId || !parsed.institutionId || !parsed.ra || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractSixDigits(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\D+/g, '').slice(0, 6);
}
