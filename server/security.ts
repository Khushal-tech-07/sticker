/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { NextFunction, Request, Response } from 'express';

const RUN_APP_ORIGIN_RE =
  /^https:\/\/(?:[a-z0-9-]+-853813963450|ais-(?:dev|pre)-[a-z0-9-]+-73428471351)\.[a-z0-9-]+\.run\.app$/;
const SCF_DEV_ORIGIN_RE = /^https:\/\/[a-z0-9-]+\.scf\.usercontent\.goog$/;
const AI_STUDIO_SUBDOMAIN_RE = /^https:\/\/[a-z0-9-]+\.ai\.studio$/;
const LOCALHOST_DEV_ORIGIN_RE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;
const MODEL_ID_RE = /^[a-zA-Z0-9._-]{1,64}$/;

const FORBIDDEN_PAYLOAD_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'httpOptions',
  'http_options',
  'abortSignal',
  'abort_signal',
  'cachedContent',
  'cached_content',
  'fileSearch',
  'file_search',
  'fileSearchStoreNames',
  'file_search_store_names',
  'corpora',
  'semanticRetriever',
  'semantic_retriever',
  'previousInteractionId',
  'previous_interaction_id',
  'environment',
  'environmentId',
  'environment_id',
  'fileData',
  'file_data',
]);

const PLACEHOLDER_KEYS = new Set([
  '',
  'GEMINI_API_KEY',
  'API_KEY',
  'YOUR_API_KEY',
  'MY_GEMINI_API_KEY',
  'REPLACE_ME',
]);

export function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.K_SERVICE?.trim()) ||
    Boolean(process.env.APP_URL?.trim())
  );
}

export function isUsableApiKey(raw: string | undefined | null): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 10) return false;
  if (PLACEHOLDER_KEYS.has(trimmed.toUpperCase())) return false;
  return true;
}

export function getGeminiApiKey(): string {
  const candidates = [process.env.GEMINI_API_KEY, process.env.API_KEY];
  for (const candidate of candidates) {
    if (isUsableApiKey(candidate)) {
      return candidate.trim();
    }
  }
  return '';
}

export function stripHttpOptions<T>(input: T, depth = 0): T {
  if (depth > 24 || input === null || typeof input !== 'object') {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => stripHttpOptions(item, depth + 1)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_PAYLOAD_KEYS.has(key)) {
      continue;
    }
    clean[key] = stripHttpOptions(value, depth + 1);
  }
  return clean as T;
}

export function stripBodyMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = stripHttpOptions(req.body);
  }
  next();
}

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.origin === 'null') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isAllowedOriginString(rawOrigin: string): boolean {
  const origin = normalizeOrigin(rawOrigin);
  if (!origin) return false;

  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    const allowedAppOrigin = normalizeOrigin(appUrl);
    if (allowedAppOrigin && origin === allowedAppOrigin) {
      return true;
    }
  }

  if (
    origin === 'https://aistudio.google.com' ||
    origin === 'https://ai.studio' ||
    RUN_APP_ORIGIN_RE.test(origin) ||
    AI_STUDIO_SUBDOMAIN_RE.test(origin)
  ) {
    return true;
  }

  if (!isProductionRuntime()) {
    if (LOCALHOST_DEV_ORIGIN_RE.test(origin) || SCF_DEV_ORIGIN_RE.test(origin)) {
      return true;
    }
  }

  return false;
}

export function isAllowedRequestOrigin(req: Request): boolean {
  const rawOrigin = req.headers.origin;
  if (typeof rawOrigin === 'string' && rawOrigin.trim().length > 0) {
    return isAllowedOriginString(rawOrigin);
  }

  const rawReferer = req.headers.referer;
  if (typeof rawReferer === 'string' && rawReferer.trim().length > 0) {
    return isAllowedOriginString(rawReferer);
  }

  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'same-origin') {
    return true;
  }
  if (secFetchSite === 'cross-site') {
    return false;
  }

  return !isProductionRuntime();
}

export function requireAllowedOrigin(req: Request, res: Response, next: NextFunction): void {
  if (!isAllowedRequestOrigin(req)) {
    res.status(401).json({ error: 'Origin not allowed.' });
    return;
  }
  next();
}

export function resolveAllowedModel(
  requested: unknown,
  allowedModels: ReadonlySet<string>,
  defaultModel: string,
): string {
  if (typeof requested !== 'string') return defaultModel;
  const normalized = requested.trim().replace(/^models\//, '');
  if (!MODEL_ID_RE.test(normalized)) return defaultModel;
  return allowedModels.has(normalized) ? normalized : defaultModel;
}

export function safeErrorStatus(status: number): number {
  if (status === 403) return 401;
  if (status === 502 || status === 503 || status === 504) return 500;
  if (status >= 400 && status <= 599) return status;
  return 500;
}

export function redactApiKey(err: unknown, apiKey?: string): string {
  let msg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  if (apiKey && apiKey.length >= 8) {
    msg = msg.split(apiKey).join('[REDACTED]');
  }
  return msg.replace(/AIza[A-Za-z0-9_-]{20,}/g, '[REDACTED]').slice(0, 600);
}

interface RateBucket {
  timestamps: number[];
  active: number;
  lastSeen: number;
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  maxConcurrent: number;
}) {
  const buckets = new Map<string, RateBucket>();
  const MAX_BUCKETS = 2000;

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const cutoff = now - options.windowMs;

    let bucket = buckets.get(ip);
    if (bucket) {
      // Refresh LRU ordering.
      buckets.delete(ip);
      buckets.set(ip, bucket);
    } else {
      if (buckets.size >= MAX_BUCKETS) {
        for (const [k, b] of buckets) {
          if (b.active === 0 && b.lastSeen < cutoff) {
            buckets.delete(k);
          }
          if (buckets.size < MAX_BUCKETS) break;
        }
        if (buckets.size >= MAX_BUCKETS) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) {
            buckets.delete(oldestKey);
          }
        }
      }
      bucket = { timestamps: [], active: 0, lastSeen: now };
      buckets.set(ip, bucket);
    }

    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
    bucket.lastSeen = now;

    if (bucket.active >= options.maxConcurrent) {
      res.setHeader('Retry-After', '5');
      res.status(429).json({ error: 'Too many concurrent requests. Please wait a moment.' });
      return;
    }

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retrySec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({ error: 'Rate limit exceeded. Please try again shortly.' });
      return;
    }

    bucket.timestamps.push(now);
    bucket.active += 1;

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      bucket!.active = Math.max(0, bucket!.active - 1);
    };
    res.on('finish', release);
    res.on('close', release);
    next();
  };
}
