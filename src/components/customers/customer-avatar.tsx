'use client';

import * as React from 'react';

const signedUrlCache = new Map<string, string>();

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
    photoPath ? signedUrlCache.get(photoPath) ?? null : null
  );

  React.useEffect(() => {
    if (!photoPath) {
      setUrl(null);
      return;
    }
    const cached = signedUrlCache.get(photoPath);
    if (cached) {
      setUrl(cached);
      return;
    }

    let cancelled = false;
    fetch('/api/storage/signed-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: photoPath }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.signedUrl) {
          signedUrlCache.set(photoPath, data.signedUrl);
          setUrl(data.signedUrl);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [photoPath]);

  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
        ? 'h-12 w-12 text-base'
        : 'h-9 w-9 text-xs';

  if (url) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={url}
        alt={name}
        className={`${sizeClass} shrink-0 rounded-full border border-slate-200 object-cover`}
      />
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
