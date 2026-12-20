'use client';

import * as React from 'react';
import { X, ZoomIn } from 'lucide-react';

const CACHE_TTL_MS = 50 * 60 * 1000; // 50 minutes (under 1-hour signed URL expiry)
const memoryCache = new Map<string, { url: string; expiresAt: number }>();
const inflightRequests = new Map<string, Promise<string | null>>();

function getCachedUrl(path: string): string | null {
  const now = Date.now();
  const mem = memoryCache.get(path);
  if (mem && mem.expiresAt > now) return mem.url;

  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(`sa_surl:${path}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { url: string; expiresAt: number };
        if (parsed.expiresAt > now) {
          memoryCache.set(path, parsed);
          return parsed.url;
        }
        window.sessionStorage.removeItem(`sa_surl:${path}`);
      }
    } catch {
      // Ignore storage quota/privacy errors
    }
  }
  return null;
}

function setCachedUrl(path: string, url: string) {
  const entry = { url, expiresAt: Date.now() + CACHE_TTL_MS };
  memoryCache.set(path, entry);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(`sa_surl:${path}`, JSON.stringify(entry));
    } catch {
      // Ignore storage errors
    }
  }
}

function fetchSignedUrlOnce(path: string): Promise<string | null> {
  const existing = inflightRequests.get(path);
  if (existing) return existing;

  const req = fetch('/api/storage/signed-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data?.signedUrl) {
        setCachedUrl(path, data.signedUrl);
        return data.signedUrl as string;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inflightRequests.delete(path);
    });

  inflightRequests.set(path, req);
  return req;
}

export function CustomerAvatar({
  photoPath,
  name,
  size = 'md',
}: {
  photoPath?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [url, setUrl] = React.useState<string | null>(() =>
    photoPath ? getCachedUrl(photoPath) : null
  );
  const [lightboxOpen, setLightboxOpen] = React.useState(false);

  React.useEffect(() => {
    if (!photoPath) {
      setUrl(null);
      return;
    }
    const cached = getCachedUrl(photoPath);
    if (cached) {
      setUrl(cached);
      return;
    }

    let cancelled = false;
    fetchSignedUrlOnce(photoPath).then((signedUrl) => {
      if (!cancelled && signedUrl) {
        setUrl(signedUrl);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [photoPath]);

  React.useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
        ? 'h-12 w-12 text-base'
        : 'h-9 w-9 text-xs';

  if (url) {
    return (
      <>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setLightboxOpen(true);
          }}
          title={`View ${name}'s photo`}
          className={`group relative ${sizeClass} shrink-0 overflow-hidden rounded-full border border-slate-200 ring-offset-1 transition hover:ring-2 hover:ring-[#c7a45a] cursor-pointer`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={name} className="h-full w-full object-cover" />
          <span className="absolute inset-0 grid place-items-center bg-black/35 text-white opacity-0 transition group-hover:opacity-100">
            <ZoomIn className="h-3.5 w-3.5" />
          </span>
        </button>

        {lightboxOpen && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="relative max-w-md w-full overflow-hidden rounded-2xl bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <div>
                  <p className="sa-eyebrow">CUSTOMER PHOTO</p>
                  <h3 className="text-sm font-bold text-[#142744]">{name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  aria-label="Close photo preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="bg-slate-950 p-3 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={name}
                  className="max-h-[70vh] w-auto rounded-lg object-contain"
                />
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div
      className={`${sizeClass} grid shrink-0 place-items-center rounded-full border border-slate-200 bg-[#e8dfca] font-bold text-[#142744]`}
    >
      {(name || '?').charAt(0).toUpperCase()}
    </div>
  );
}
