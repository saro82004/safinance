'use client';

import * as React from 'react';
import { FileText, ExternalLink, ImageOff, Loader2 } from 'lucide-react';

export function SecureDocumentPreview({
  path,
  label,
  className = 'h-32 w-full',
}: {
  path: string | null | undefined;
  label: string;
  className?: string;
}) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!path) {
      setUrl(null);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetch('/api/storage/signed-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.signedUrl) {
          setUrl(data.signedUrl);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [path]);

  if (!path) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-slate-400 ${className}`}
      >
        <ImageOff className="h-5 w-5" />
        <span className="mt-1 text-[11px]">No {label}</span>
      </div>
    );
  }

  if (loading) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-400 ${className}`}
      >
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  const isPdf = path.toLowerCase().endsWith('.pdf');

  if (!url) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-400 ${className}`}
      >
        Unable to load {label}
      </div>
    );
  }

  if (isPdf) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={`flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-3 text-blue-700 hover:bg-blue-50 ${className}`}
      >
        <FileText className="h-7 w-7" />
        <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium">
          View {label} (PDF) <ExternalLink className="h-3 w-3" />
        </span>
      </a>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`group relative block overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={label} className="h-full w-full object-cover transition group-hover:scale-105" />
      <span className="absolute bottom-1.5 right-1.5 rounded bg-slate-900/75 px-2 py-0.5 text-[10px] font-medium text-white opacity-0 transition group-hover:opacity-100">
        Open Full
      </span>
    </a>
  );
}
