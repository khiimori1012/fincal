import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

export type RegistrationMode = 'open' | 'invite' | 'closed';

export function parseInviteCodes(raw?: string): string[] {
  const src = raw ?? process.env.INVITE_CODES ?? '';
  return src
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function resolveRegistrationMode(opts?: {
  allowRegistration?: boolean;
  inviteCodes?: string[];
}): { mode: RegistrationMode; inviteCodes: string[] } {
  const allowRegEnv = (process.env.ALLOW_REGISTRATION ?? '').trim().toLowerCase();
  const allowRegistration =
    opts?.allowRegistration !== undefined ? opts.allowRegistration : allowRegEnv !== 'false';
  if (!allowRegistration) {
    return { mode: 'closed', inviteCodes: [] };
  }
  const codes = opts?.inviteCodes !== undefined ? opts.inviteCodes : parseInviteCodes();
  if (codes.length > 0) {
    return { mode: 'invite', inviteCodes: codes };
  }
  return { mode: 'open', inviteCodes: [] };
}

function sha256Buf(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function verifyInviteCode(candidate: string, allowedCodes: string[]): boolean {
  const trimmed = candidate.trim();
  if (!trimmed || allowedCodes.length === 0) return false;
  const candHash = sha256Buf(trimmed);
  let matched = false;
  for (const code of allowedCodes) {
    const codeHash = sha256Buf(code.trim());
    if (crypto.timingSafeEqual(candHash, codeHash)) {
      matched = true;
    }
  }
  return matched;
}

export function isDemoModeEnabled(override?: boolean): boolean {
  if (override !== undefined) return override;
  return (process.env.DEMO_MODE ?? '').trim().toLowerCase() !== 'false';
}

export function resolveAllowedCorsOrigins(opts?: {
  publicBaseUrl?: string;
  corsOrigins?: string;
  demoMode?: boolean;
}): { origins: Set<string>; allowLocalhost: boolean } {
  const origins = new Set<string>();
  const baseUrl = (opts?.publicBaseUrl ?? process.env.PUBLIC_BASE_URL ?? '').trim();
  if (baseUrl) {
    try {
      origins.add(new URL(baseUrl).origin);
    } catch {
      // ignore invalid URL
    }
  }
  const extra = (opts?.corsOrigins ?? process.env.CORS_ORIGINS ?? '').trim();
  if (extra) {
    for (const part of extra.split(/[\s,;]+/)) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      try {
        origins.add(new URL(cleaned).origin);
      } catch {
        // ignore invalid origin
      }
    }
  }

  const demo = isDemoModeEnabled(opts?.demoMode);
  const allowLocalhost = demo || origins.size === 0;
  return { origins, allowLocalhost };
}

export function matchCorsOrigin(
  origin: string | undefined,
  opts?: { publicBaseUrl?: string; corsOrigins?: string; demoMode?: boolean }
): string {
  if (!origin) return '';
  const { origins, allowLocalhost } = resolveAllowedCorsOrigins(opts);
  if (origins.has(origin)) return origin;
  if (allowLocalhost) {
    try {
      const parsed = new URL(origin);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        (parsed.hostname === 'localhost' ||
          parsed.hostname === '127.0.0.1' ||
          parsed.hostname === '::1' ||
          parsed.hostname === '[::1]')
      ) {
        return origin;
      }
    } catch {
      return '';
    }
  }
  return '';
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxKeys: number;
  private lastPruneAt = 0;

  constructor(opts: { windowMs: number; maxRequests: number; maxKeys?: number }) {
    this.windowMs = opts.windowMs;
    this.maxRequests = opts.maxRequests;
    this.maxKeys = opts.maxKeys ?? 10000;
  }

  private prune(nowMs: number): void {
    if (nowMs - this.lastPruneAt < Math.min(this.windowMs, 60_000) && this.hits.size < this.maxKeys) {
      return;
    }
    this.lastPruneAt = nowMs;
    for (const [k, timestamps] of this.hits.entries()) {
      const recent = timestamps.filter((ts) => nowMs - ts < this.windowMs);
      if (recent.length === 0) {
        this.hits.delete(k);
      } else {
        this.hits.set(k, recent);
      }
    }
    while (this.hits.size > this.maxKeys) {
      const oldestKey = this.hits.keys().next().value;
      if (oldestKey === undefined) break;
      this.hits.delete(oldestKey);
    }
  }

  isLimited(key: string, nowMs = Date.now()): { limited: boolean; retryAfterSec: number } {
    this.prune(nowMs);
    const prev = (this.hits.get(key) ?? []).filter((ts) => nowMs - ts < this.windowMs);
    if (prev.length >= this.maxRequests) {
      this.hits.set(key, prev);
      const oldest = prev[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      return { limited: true, retryAfterSec };
    }
    return { limited: false, retryAfterSec: 0 };
  }

  record(key: string, nowMs = Date.now()): void {
    this.prune(nowMs);
    const prev = (this.hits.get(key) ?? []).filter((ts) => nowMs - ts < this.windowMs);
    prev.push(nowMs);
    this.hits.set(key, prev);
  }

  consume(key: string, nowMs = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const check = this.isLimited(key, nowMs);
    if (check.limited) {
      return { allowed: false, retryAfterSec: check.retryAfterSec };
    }
    this.record(key, nowMs);
    return { allowed: true, retryAfterSec: 0 };
  }
}

export function extractClientIp(headers: {
  cfConnectingIp?: string;
  realIp?: string;
  forwardedFor?: string;
}): string {
  const cf = (headers.cfConnectingIp || '').trim();
  if (cf) return cf;
  const real = (headers.realIp || '').trim();
  if (real) return real;
  const xff = (headers.forwardedFor || '').split(',')[0]?.trim();
  if (xff) return xff;
  return 'local';
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT / Tailscale
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // multicast & reserved & broadcast
  return false;
}

function expandIpv6ToGroups(ip: string): number[] | null {
  const cleaned = ip.toLowerCase().split('%')[0];
  let normalized = cleaned;
  // Handle embedded IPv4 tail like ::ffff:127.0.0.1
  const lastColon = normalized.lastIndexOf(':');
  if (lastColon !== -1 && normalized.slice(lastColon + 1).includes('.')) {
    const v4Part = normalized.slice(lastColon + 1);
    if (net.isIPv4(v4Part)) {
      const octets = v4Part.split('.').map(Number);
      const hi = ((octets[0] << 8) | octets[1]).toString(16);
      const lo = ((octets[2] << 8) | octets[3]).toString(16);
      normalized = `${normalized.slice(0, lastColon)}:${hi}:${lo}`;
    } else {
      return null;
    }
  }

  const halves = normalized.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 0)) {
    return null;
  }
  const full = [...left, ...Array(Math.max(0, missing)).fill('0'), ...right];
  if (full.length !== 8) return null;
  const groups = full.map((g) => parseInt(g, 16));
  if (groups.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff)) return null;
  return groups;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) {
    const groups = expandIpv6ToGroups(ip);
    if (!groups) return true;
    const isAllZero = groups.every((g) => g === 0);
    if (isAllZero) return true; // :: unspecified
    const isLoopback = groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
    if (isLoopback) return true; // ::1 loopback
    // IPv4-mapped ::ffff:0:0/96 or IPv4-compatible ::/96
    const isV4Mapped =
      groups.slice(0, 5).every((g) => g === 0) && (groups[5] === 0xffff || groups[5] === 0);
    if (isV4Mapped) {
      const a = (groups[6] >> 8) & 0xff;
      const b = groups[6] & 0xff;
      const c = (groups[7] >> 8) & 0xff;
      const d = groups[7] & 0xff;
      return isBlockedIpv4(`${a}.${b}.${c}.${d}`);
    }
    const first = groups[0];
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 Unique Local (ULA)
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-Local
    if ((first & 0xffc0) === 0xfec0) return true; // fec0::/10 Site-Local (deprecated)
    if ((first & 0xff00) === 0xff00) return true; // ff00::/8 Multicast
    if (first === 0x2001 && groups[1] === 0x0db8) return true; // 2001:db8::/32 Documentation
    return false;
  }
  return true;
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string }>>;

export async function validateOutboundWebhookUrl(
  rawUrl: string,
  opts?: {
    allowPrivate?: boolean;
    dnsLookup?: DnsLookupFn;
  }
): Promise<{ ok: true; url: URL } | { ok: false; reason: string }> {
  const allowPrivate =
    opts?.allowPrivate ?? (process.env.ALLOW_PRIVATE_WEBHOOKS ?? '').trim().toLowerCase() === 'true';

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Webhook URL 格式无效' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: '仅支持 http:// 或 https:// 协议的 Webhook 地址' };
  }

  if (allowPrivate) {
    return { ok: true, url: parsed };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) {
    return { ok: false, reason: 'Webhook URL 缺少有效主机名' };
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, reason: '出于安全策略，禁止向本机或内网域名发送 Webhook 请求' };
  }

  if (net.isIP(host)) {
    if (isBlockedIpAddress(host)) {
      return { ok: false, reason: '出于安全策略，禁止向回环或私有内网 IP 发送 Webhook 请求' };
    }
    return { ok: true, url: parsed };
  }

  // Reject single-label internal hostnames (e.g. "mailplus", "redis", "dsm")
  if (!host.includes('.')) {
    return { ok: false, reason: '出于安全策略，Webhook 地址必须使用完整公网域名' };
  }

  const lookup: DnsLookupFn =
    opts?.dnsLookup ?? ((h) => dns.lookup(h, { all: true, verbatim: true }));
  let records: Array<{ address: string }>;
  try {
    records = await lookup(host);
  } catch {
    return { ok: false, reason: `Webhook 域名解析失败：${host}` };
  }

  if (!records || records.length === 0) {
    return { ok: false, reason: `Webhook 域名未解析出有效 IP：${host}` };
  }

  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) {
      return {
        ok: false,
        reason: '出于安全策略，禁止 Webhook 域名解析到本机或私有内网地址',
      };
    }
  }

  return { ok: true, url: parsed };
}

export async function safeWebhookFetch(
  rawUrl: string,
  init: RequestInit,
  opts?: {
    allowPrivate?: boolean;
    dnsLookup?: DnsLookupFn;
    fetcher?: typeof fetch;
    timeoutMs?: number;
    maxRedirects?: number;
  }
): Promise<Response> {
  const fetcher = opts?.fetcher ?? fetch;
  const timeoutMs = opts?.timeoutMs ?? 10_000;
  const maxRedirects = opts?.maxRedirects ?? 3;

  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const check = await validateOutboundWebhookUrl(currentUrl, {
      allowPrivate: opts?.allowPrivate,
      dnsLookup: opts?.dnsLookup,
    });
    if (!check.ok) {
      throw new Error(check.reason);
    }

    const res = await fetcher(check.url.toString(), {
      ...init,
      redirect: 'manual',
      signal: init.signal ?? AbortSignal.timeout(timeoutMs),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return res;
      if (hop === maxRedirects) {
        throw new Error('Webhook 重定向次数过多，已中止请求');
      }
      currentUrl = new URL(loc, check.url).toString();
      continue;
    }

    return res;
  }

  throw new Error('Webhook 请求失败');
}
