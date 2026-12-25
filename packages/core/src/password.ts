export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 64;

export const STRONG_PASSWORD_HINT =
  '至少 8 位（不超过 64 位），须同时包含大写字母、小写字母、数字和特殊字符，且不含空格';

const SPECIAL_CHAR_RE = /[!@#$%^&*()_\-+=\[\]{};:'",.<>/?\\|`~]/;
const UPPER_CHAR_RE = /[A-Z]/;
const LOWER_CHAR_RE = /[a-z]/;
const DIGIT_CHAR_RE = /[0-9]/;
const WHITESPACE_RE = /\s/;

export interface PasswordRuleChecks {
  minLength: boolean;
  maxLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  noWhitespace: boolean;
}

export type PasswordStrengthLevel = 'empty' | 'weak' | 'medium' | 'strong';

export interface PasswordValidationResult {
  valid: boolean;
  level: PasswordStrengthLevel;
  score: number;
  checks: PasswordRuleChecks;
  missing: string[];
  message: string;
}

export function validateStrongPassword(password: string): PasswordValidationResult {
  const value = typeof password === 'string' ? password : '';
  const checks: PasswordRuleChecks = {
    minLength: value.length >= PASSWORD_MIN_LENGTH,
    maxLength: value.length <= PASSWORD_MAX_LENGTH,
    hasUpper: UPPER_CHAR_RE.test(value),
    hasLower: LOWER_CHAR_RE.test(value),
    hasNumber: DIGIT_CHAR_RE.test(value),
    hasSpecial: SPECIAL_CHAR_RE.test(value),
    noWhitespace: !WHITESPACE_RE.test(value),
  };

  const missing: string[] = [];
  if (!checks.minLength) missing.push(`至少 ${PASSWORD_MIN_LENGTH} 位`);
  if (!checks.maxLength) missing.push(`不超过 ${PASSWORD_MAX_LENGTH} 位`);
  if (!checks.hasUpper) missing.push('大写字母');
  if (!checks.hasLower) missing.push('小写字母');
  if (!checks.hasNumber) missing.push('数字');
  if (!checks.hasSpecial) missing.push('特殊字符');
  if (!checks.noWhitespace) missing.push('不含空格');

  const valid = missing.length === 0;

  if (value.length === 0) {
    return {
      valid: false,
      level: 'empty',
      score: 0,
      checks,
      missing,
      message: `请设置强密码（${STRONG_PASSWORD_HINT}）`,
    };
  }

  let level: PasswordStrengthLevel;
  let score: number;
  if (valid) {
    level = 'strong';
    score = 4;
  } else {
    const coreMet = [
      checks.minLength,
      checks.hasUpper,
      checks.hasLower,
      checks.hasNumber,
      checks.hasSpecial,
    ].filter(Boolean).length;
    if (checks.minLength && checks.maxLength && checks.noWhitespace && coreMet >= 3) {
      level = 'medium';
      score = coreMet >= 4 ? 3 : 2;
    } else {
      level = 'weak';
      score = 1;
    }
  }

  const message = valid ? '' : `密码强度不足，需满足：${missing.join('、')}`;

  return {
    valid,
    level,
    score,
    checks,
    missing,
    message,
  };
}

// Visually unambiguous character pools for readable generated strong passwords
const GEN_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const GEN_LOWER = 'abcdefghijkmnopqrstuvwxyz';
const GEN_DIGITS = '23456789';
const GEN_SPECIAL = '!@#$%^&*-_+=?';
const GEN_ALL = GEN_UPPER + GEN_LOWER + GEN_DIGITS + GEN_SPECIAL;

function secureRandomIndex(max: number): number {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const limit = Math.floor(0x100000000 / max) * max;
    const buf = new Uint32Array(1);
    while (true) {
      cryptoObj.getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % max;
    }
  }
  return Math.floor(Math.random() * max);
}

export function generateStrongPassword(length = 14): string {
  const targetLength = Math.min(
    PASSWORD_MAX_LENGTH,
    Math.max(PASSWORD_MIN_LENGTH, Math.floor(length))
  );
  const chars: string[] = [
    GEN_UPPER[secureRandomIndex(GEN_UPPER.length)],
    GEN_LOWER[secureRandomIndex(GEN_LOWER.length)],
    GEN_DIGITS[secureRandomIndex(GEN_DIGITS.length)],
    GEN_SPECIAL[secureRandomIndex(GEN_SPECIAL.length)],
  ];
  while (chars.length < targetLength) {
    chars.push(GEN_ALL[secureRandomIndex(GEN_ALL.length)]);
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
