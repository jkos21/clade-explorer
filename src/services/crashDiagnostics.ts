/**
 * Local-only Crash Report & Diagnostic Breadcrumb Capture
 *
 * Zero network calls, zero telemetry. Captures render errors, uncaught errors,
 * and unhandled promise rejections into a UTF-8-safe Base64 string prefixed
 * with `CLADE-CRASH-V1:` so users on mobile (e.g. Pixel Chrome) can copy and share it.
 */

export const CRASH_REPORT_PREFIX = 'CLADE-CRASH-V1:';
export const LAST_CRASH_STORAGE_KEY = 'clade_explorer_last_crash_v1';

const MAX_BREADCRUMBS = 20;
const MAX_STACK_LENGTH = 4000;
const MAX_COMPONENT_STACK_LENGTH = 2500;
const MAX_MESSAGE_LENGTH = 600;

export type CrashSource = 'error-boundary' | 'window-error' | 'unhandled-rejection';

export interface DiagnosticBreadcrumb {
  readonly ts: string;
  readonly event: string;
  readonly detail?: Readonly<Record<string, string | number | boolean | null>>;
}

export interface CrashDiagnosticPayload {
  readonly v: 1;
  readonly ts: string;
  readonly source: CrashSource;
  readonly name: string;
  readonly message: string;
  readonly stack: string | null;
  readonly componentStack: string | null;
  readonly url: string;
  readonly viewport: {
    readonly w: number;
    readonly h: number;
    readonly dpr: number;
  } | null;
  readonly userAgent: string | null;
  readonly heapMb: {
    readonly used: number;
    readonly total: number;
    readonly limit: number;
  } | null;
  readonly breadcrumbs: readonly DiagnosticBreadcrumb[];
}

export interface CapturedCrashReport {
  readonly payload: CrashDiagnosticPayload;
  readonly encoded: string;
}

const breadcrumbRing: DiagnosticBreadcrumb[] = [];
let listenersInstalled = false;

function truncate(value: string, maxLen: number): string {
  return value.length <= maxLen ? value : `${value.slice(0, maxLen)}…`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    for (let j = 0; j < slice.length; j++) {
      binary += String.fromCharCode(slice[j]!);
    }
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeCrashReportBase64(payload: CrashDiagnosticPayload): string {
  const json = JSON.stringify(payload);
  const utf8 = new TextEncoder().encode(json);
  return `${CRASH_REPORT_PREFIX}${bytesToBase64(utf8)}`;
}

export function decodeCrashReportBase64(encoded: string): CrashDiagnosticPayload | null {
  try {
    const trimmed = encoded.trim();
    if (!trimmed.startsWith(CRASH_REPORT_PREFIX)) return null;
    const rawB64 = trimmed.slice(CRASH_REPORT_PREFIX.length);
    if (!rawB64) return null;
    const utf8 = base64ToBytes(rawB64);
    const json = new TextDecoder('utf-8', { fatal: true }).decode(utf8);
    const parsed: unknown = JSON.parse(json);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      (parsed as { v?: unknown }).v === 1 &&
      typeof (parsed as { message?: unknown }).message === 'string' &&
      typeof (parsed as { ts?: unknown }).ts === 'string'
    ) {
      return parsed as CrashDiagnosticPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function recordDiagnosticBreadcrumb(
  event: string,
  detail?: Record<string, string | number | boolean | null>,
): void {
  const entry: DiagnosticBreadcrumb = {
    ts: new Date().toISOString(),
    event: truncate(event, 80),
    ...(detail ? { detail } : {}),
  };
  breadcrumbRing.push(entry);
  if (breadcrumbRing.length > MAX_BREADCRUMBS) {
    breadcrumbRing.splice(0, breadcrumbRing.length - MAX_BREADCRUMBS);
  }
}

function normalizeError(error: unknown): {
  name: string;
  message: string;
  stack: string | null;
} {
  if (error instanceof Error) {
    return {
      name: truncate(error.name || 'Error', 80),
      message: truncate(error.message || 'Unknown error', MAX_MESSAGE_LENGTH),
      stack: error.stack ? truncate(error.stack, MAX_STACK_LENGTH) : null,
    };
  }
  if (typeof error === 'string') {
    return {
      name: 'ThrownString',
      message: truncate(error, MAX_MESSAGE_LENGTH),
      stack: null,
    };
  }
  try {
    return {
      name: 'NonErrorThrow',
      message: truncate(JSON.stringify(error) ?? String(error), MAX_MESSAGE_LENGTH),
      stack: null,
    };
  } catch {
    return {
      name: 'NonErrorThrow',
      message: truncate(String(error), MAX_MESSAGE_LENGTH),
      stack: null,
    };
  }
}

function readHeapStatsMb(): CrashDiagnosticPayload['heapMb'] {
  if (typeof performance === 'undefined') return null;
  const mem = (
    performance as Performance & {
      memory?: {
        usedJSHeapSize?: number;
        totalJSHeapSize?: number;
        jsHeapSizeLimit?: number;
      };
    }
  ).memory;
  if (!mem || typeof mem.usedJSHeapSize !== 'number') return null;
  const toMb = (bytes: number | undefined): number =>
    typeof bytes === 'number' && Number.isFinite(bytes)
      ? Number((bytes / (1024 * 1024)).toFixed(1))
      : 0;
  return {
    used: toMb(mem.usedJSHeapSize),
    total: toMb(mem.totalJSHeapSize),
    limit: toMb(mem.jsHeapSizeLimit),
  };
}

export function captureCrashReport(
  error: unknown,
  context?: {
    source?: CrashSource;
    componentStack?: string | null;
  },
): CapturedCrashReport {
  const norm = normalizeError(error);
  const url =
    typeof window !== 'undefined' && window.location
      ? `${window.location.pathname}${window.location.search}`
      : '/';
  const viewport =
    typeof window !== 'undefined'
      ? {
          w: window.innerWidth,
          h: window.innerHeight,
          dpr: Number((window.devicePixelRatio || 1).toFixed(2)),
        }
      : null;
  const userAgent =
    typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
      ? truncate(navigator.userAgent, 260)
      : null;

  const payload: CrashDiagnosticPayload = {
    v: 1,
    ts: new Date().toISOString(),
    source: context?.source ?? 'error-boundary',
    name: norm.name,
    message: norm.message,
    stack: norm.stack,
    componentStack: context?.componentStack
      ? truncate(context.componentStack, MAX_COMPONENT_STACK_LENGTH)
      : null,
    url: truncate(url, 260),
    viewport,
    userAgent,
    heapMb: readHeapStatsMb(),
    breadcrumbs: [...breadcrumbRing],
  };

  const encoded = encodeCrashReportBase64(payload);
  const report: CapturedCrashReport = { payload, encoded };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LAST_CRASH_STORAGE_KEY, encoded);
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  return report;
}

export function getLastSavedCrashReport(): CapturedCrashReport | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const encoded = window.localStorage.getItem(LAST_CRASH_STORAGE_KEY);
    if (!encoded) return null;
    const payload = decodeCrashReportBase64(encoded);
    if (!payload) return null;
    return { payload, encoded };
  } catch {
    return null;
  }
}

export function clearLastSavedCrashReport(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(LAST_CRASH_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  if (typeof document === 'undefined' || !document.body) return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function installGlobalCrashListeners(): void {
  if (listenersInstalled || typeof window === 'undefined') return;
  listenersInstalled = true;

  window.addEventListener('error', (event) => {
    const err = event.error ?? new Error(event.message || 'Uncaught window error');
    captureCrashReport(err, { source: 'window-error' });
  });

  window.addEventListener('unhandledrejection', (event) => {
    captureCrashReport(event.reason ?? new Error('Unhandled promise rejection'), {
      source: 'unhandled-rejection',
    });
  });
}
