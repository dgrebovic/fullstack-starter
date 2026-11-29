"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { api } from "~/trpc/react";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * [module:storage] Upload u tri koraka: createUpload → PUT direktno u storage → confirmUpload.
 * Isti kod radi i za lokalni i za S3 drajver.
 */
export function FileManager() {
  const [list] = api.file.list.useSuspenseQuery();
  const [limits] = api.file.limits.useSuspenseQuery();
  const utils = api.useUtils();
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Do hidracije onChange ne postoji: izbor fajla bi tiho nestao (spora mreža).
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  const createUpload = api.file.createUpload.useMutation();
  const confirmUpload = api.file.confirmUpload.useMutation();
  const downloadUrl = api.file.downloadUrl.useMutation();
  const deleteFile = api.file.delete.useMutation({
    onSuccess: () => utils.file.list.invalidate(),
  });

  async function upload(file: File) {
    setError(null);
    // Ista pravila proverava i server; ovde samo da korisnik odmah dobije poruku.
    if (!limits.allowedTypes.includes(file.type)) {
      return setError(`Tip „${file.type || "nepoznat"}“ nije dozvoljen.`);
    }
    if (file.size > limits.maxBytes) {
      return setError(`Fajl je veći od ${formatSize(limits.maxBytes)}.`);
    }

    setBusy(true);
    try {
      setStatus(`Otpremam ${file.name}…`);
      const { fileId, upload } = await createUpload.mutateAsync({
        name: file.name,
        contentType: file.type,
        size: file.size,
      });
      const res = await fetch(upload.url, {
        method: upload.method,
        headers: upload.headers,
        body: file,
      });
      if (!res.ok) throw new Error(`Upload nije uspeo (${res.status})`);
      await confirmUpload.mutateAsync({ fileId });
      setStatus(`Otpremljeno: ${file.name}`);
      await utils.file.list.invalidate();
    } catch (err) {
      setStatus(null);
      setError(err instanceof Error ? err.message : "Upload nije uspeo");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="files-heading">
      <h1 id="files-heading" className="text-xl font-semibold">
        Fajlovi
      </h1>
      <div className="flex flex-wrap items-center gap-3">
        <label className="sr-only" htmlFor="file-input">
          Izaberi fajl
        </label>
        <input
          ref={inputRef}
          id="file-input"
          type="file"
          accept={limits.allowedTypes.join(",")}
          disabled={busy || !hydrated}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
          }}
          className="file:border-border file:bg-background text-sm file:mr-3 file:rounded-md file:border file:px-3 file:py-1.5 file:text-sm"
        />
        <span className="text-muted-foreground text-xs">
          Najviše {formatSize(limits.maxBytes)}
        </span>
      </div>
      {status && (
        <p role="status" className="text-muted-foreground text-sm">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {list.length === 0 ? (
        <p className="text-muted-foreground text-sm">Još nema fajlova.</p>
      ) : (
        <ul className="divide-border border-border divide-y rounded-md border">
          {list.map((f) => (
            <li
              key={f.id}
              className="flex items-center justify-between gap-4 px-4 py-3"
            >
              <span className="min-w-0">
                <span className="block truncate">{f.name}</span>
                <span className="text-muted-foreground text-xs">
                  {formatSize(f.size)}
                </span>
              </span>
              <span className="flex shrink-0 gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    const { url } = await downloadUrl.mutateAsync({
                      fileId: f.id,
                    });
                    window.open(url, "_blank", "noopener");
                  }}
                >
                  Preuzmi
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Obriši fajl ${f.name}`}
                  disabled={deleteFile.isPending}
                  onClick={() => deleteFile.mutate({ fileId: f.id })}
                >
                  Obriši
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
