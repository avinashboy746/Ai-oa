import {
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { apiFetch } from '../lib/api.ts';

interface MediaItem {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'video' | 'document';
  url: string;
  createdAt: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MediaVaultSection() {
  const { profile } = useAuth();
  const { navigate } = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [files, setFiles] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    if (!profile) {
      setFiles([]);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ files: MediaItem[] }>('/api/media');
      setFiles(res.files || []);
    } catch {
      setFiles([]);
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  const handleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!profile) {
      navigate('/login');
      return;
    }

    setError(null);
    setNotice(null);
    setUploading(true);

    const reader = new FileReader();
    reader.onerror = () => {
      setUploading(false);
      setError('Unable to read the selected file.');
    };
    reader.onload = async () => {
      try {
        const dataBase64 = typeof reader.result === 'string' ? reader.result : '';
        const res = await apiFetch<{ file: MediaItem }>('/api/media/upload', {
          method: 'POST',
          body: JSON.stringify({
            filename: file.name,
            mimeType: file.type || 'application/octet-stream',
            dataBase64,
          }),
        });
        setFiles((prev) => [res.file, ...prev]);
        setNotice(`Uploaded "${res.file.originalName}" securely.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Upload failed.');
      } finally {
        setUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await apiFetch(`/api/media/${id}`, { method: 'DELETE' });
      setFiles((prev) => prev.filter((f) => f.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete file.');
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Media &amp; Document Manager
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upload images (10MB), videos (25MB), PDFs &amp; docs (15MB). Stored privately outside the database (maps to Cloudflare R2 in production).
          </p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,application/pdf,.txt,.md,.json"
          onChange={handleUpload}
          className="hidden"
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => (profile ? inputRef.current?.click() : navigate('/login'))}
          className="inline-flex items-center gap-2 rounded-xl oa-gradient-bg px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
        >
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          <span>{uploading ? 'Uploading...' : profile ? 'Upload File' : 'Sign in to Upload'}</span>
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2 text-xs text-red-600 dark:text-red-300">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </p>
      )}

      {!profile ? (
        <p className="text-xs text-stone-500">Sign in to view and manage your private uploaded files.</p>
      ) : loading ? (
        <div className="flex items-center gap-2 text-xs text-stone-500 py-4">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading your files...</span>
        </div>
      ) : files.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-8 text-center text-xs text-slate-500">
          No files uploaded yet. Click <strong>Upload File</strong> above to store an image, video, or document.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {files.map((item) => (
            <div
              key={item.id}
              className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] flex flex-col"
            >
              <div className="aspect-video w-full bg-black/80 flex items-center justify-center overflow-hidden">
                {item.kind === 'image' ? (
                  <img
                    src={item.url}
                    alt={item.originalName}
                    className="h-full w-full object-cover"
                  />
                ) : item.kind === 'video' ? (
                  <video src={item.url} controls className="h-full w-full object-contain" />
                ) : (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center gap-2 text-sky-400 hover:underline"
                  >
                    <FileText className="h-8 w-8" />
                    <span className="text-xs font-medium">Open Document</span>
                  </a>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.kind === 'image' ? (
                      <ImageIcon className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                    ) : item.kind === 'video' ? (
                      <Film className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                    )}
                    <span className="truncate">{item.originalName}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono">{formatBytes(item.sizeBytes)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(item.id)}
                  aria-label={`Delete ${item.originalName}`}
                  className="rounded-lg p-1.5 text-stone-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
