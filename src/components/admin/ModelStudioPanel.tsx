import {
  BookOpen,
  Check,
  Copy,
  Cpu,
  Database,
  Download,
  RefreshCw,
  RotateCcw,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { apiFetch, formatRecordDate, timestampToMs } from '../../lib/api.ts';
import { DEFAULT_MODEL_CONFIGS } from '../../lib/defaults.ts';
import type {
  DatasetBatchRecord,
  KnowledgeDoc,
  ModelEngineHealth,
  ModelVersionRecord,
  TrainingJobRecord,
} from '../../types/oa.ts';

const INITIAL_DATASET_TARGET = 150_000;
const MAX_INLINE_JSONL_BYTES = 1_800_000;

interface ValidatedBatchPreview {
  fileName: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  rejectedRows: number;
  domainCounts: Record<string, number>;
  cleanedJsonl: string;
}

function formatDate(value: unknown): string {
  return formatRecordDate(value);
}

function formatCategoriesSummary(domainCounts: Record<string, number>): string {
  return Object.entries(domainCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ')
    .slice(0, 400);
}

function healthStatusLabel(health: ModelEngineHealth | null): string {
  if (!health) return 'Checking...';
  switch (health.status) {
    case 'ready':
      return 'Online (Ready)';
    case 'loading':
      return 'Loading Weights';
    case 'unreachable':
      return 'Unreachable';
    case 'not_configured':
      return 'Not Configured';
    case 'error':
      return 'Config Error';
    default:
      return 'Unknown';
  }
}

function healthStatusClass(health: ModelEngineHealth | null): string {
  if (!health) return 'text-slate-500';
  if (health.status === 'ready') return 'text-emerald-600 dark:text-emerald-400';
  if (health.status === 'loading') return 'text-amber-600 dark:text-amber-400';
  return 'text-slate-600 dark:text-slate-400';
}

interface ModelStudioPanelProps {
  onStatus: (msg: string) => void;
  onLogAdminAction: (
    action: string,
    targetType: string,
    targetId: string,
    details: string,
  ) => Promise<void>;
}

export function ModelStudioPanel({ onStatus, onLogAdminAction }: ModelStudioPanelProps) {
  const { isAdmin, modelConfigs, refreshCatalog, getIdToken } = useAuth();

  const [health, setHealth] = useState<ModelEngineHealth | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const [versions, setVersions] = useState<ModelVersionRecord[]>([]);
  const [batches, setBatches] = useState<DatasetBatchRecord[]>([]);
  const [jobs, setJobs] = useState<TrainingJobRecord[]>([]);
  const [docsList, setDocsList] = useState<KnowledgeDoc[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  // New model version form
  const [verTag, setVerTag] = useState('oa-v1-beta-0.1');
  const [verBaseModel, setVerBaseModel] = useState('Qwen/Qwen3-0.6B');
  const [verAdapterPath, setVerAdapterPath] = useState('./checkpoints/oa-v1-beta-0.1');
  const [verDatasetCount, setVerDatasetCount] = useState(0);
  const [verNotes, setVerNotes] = useState('');

  // Dataset upload & validation state
  const [validating, setValidating] = useState(false);
  const [previewBatch, setPreviewBatch] = useState<ValidatedBatchPreview | null>(null);
  const [batchName, setBatchName] = useState('');
  const [batchMonthTag, setBatchMonthTag] = useState(() => new Date().toISOString().slice(0, 7));
  const [batchNotes, setBatchNotes] = useState('');

  // Training job form
  const [jobVersionTag, setJobVersionTag] = useState('oa-v1-beta-0.1');
  const [jobBaseModel, setJobBaseModel] = useState('Qwen/Qwen3-0.6B');
  const [jobBatchName, setJobBatchName] = useState('');
  const [jobMethod, setJobMethod] = useState<'lora' | 'qlora'>('lora');
  const [jobEpochs, setJobEpochs] = useState(2);
  const [jobLr, setJobLr] = useState('2e-4');
  const [jobCheckpointPath, setJobCheckpointPath] = useState('./checkpoints/oa-v1-beta-0.1');
  const [jobNotes, setJobNotes] = useState('');

  // RAG knowledge doc form
  const [docEditingId, setDocEditingId] = useState<string | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState('General');
  const [docTags, setDocTags] = useState('');
  const [docContent, setDocContent] = useState('');
  const [docEnabled, setDocEnabled] = useState(true);

  const checkModelHealth = useCallback(async () => {
    if (!isAdmin) return;
    setCheckingHealth(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const resp = await fetch('/api/model/health', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        const data = (await resp.json()) as ModelEngineHealth;
        setHealth(data);
      } else {
        setHealth({
          configured: false,
          status: 'error',
          error: `Health endpoint returned HTTP ${resp.status}.`,
        });
      }
    } catch {
      setHealth({
        configured: false,
        status: 'unreachable',
        error: 'Failed to reach /api/model/health.',
      });
    } finally {
      setCheckingHealth(false);
    }
  }, [getIdToken, isAdmin]);

  const loadStudioData = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingData(true);
    try {
      const data = await apiFetch<{
        versions: ModelVersionRecord[];
        batches: DatasetBatchRecord[];
        jobs: TrainingJobRecord[];
        knowledgeDocs: KnowledgeDoc[];
      }>('/api/admin/studio');
      setVersions(
        [...data.versions].sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt)),
      );
      setBatches(
        [...data.batches].sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt)),
      );
      setJobs(
        [...data.jobs].sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt)),
      );
      setDocsList(
        [...data.knowledgeDocs].sort(
          (a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt),
        ),
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to load Model Studio data.');
    } finally {
      setLoadingData(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      void checkModelHealth();
      void loadStudioData();
    }
  }, [isAdmin, checkModelHealth, loadStudioData]);

  const activeVersion = useMemo(
    () => versions.find((v) => v.status === 'active') ?? null,
    [versions],
  );

  const totalCollectedExamples = useMemo(
    () => batches.reduce((sum, b) => sum + (b.validRows || 0), 0),
    [batches],
  );

  const targetProgressPct = Math.min(
    100,
    Math.round((totalCollectedExamples / INITIAL_DATASET_TARGET) * 1000) / 10,
  );

  const lastCompletedJob = useMemo(
    () => jobs.find((j) => j.status === 'completed') ?? null,
    [jobs],
  );

  const latestTrainingStatus = jobs[0]?.status ?? 'none';

  const v1Config = useMemo(
    () =>
      modelConfigs.find((m) => m.id === 'OA_AI_V1') ??
      DEFAULT_MODEL_CONFIGS.find((m) => m.id === 'OA_AI_V1')!,
    [modelConfigs],
  );

  const generatedTrainCommand = useMemo(() => {
    const cleanTag = jobVersionTag.trim() || 'oa-v1-beta-0.1';
    const cleanBase = jobBaseModel.trim() || 'Qwen/Qwen3-0.6B';
    const cleanOut = jobCheckpointPath.trim() || `./checkpoints/${cleanTag}`;
    const resumeArg = activeVersion?.adapterPath
      ? ` --resume-adapter "${activeVersion.adapterPath}"`
      : '';
    return `python model-engine/train_lora.py --base-model "${cleanBase}" --dataset ./data/oa_v1_clean.jsonl --output-dir "${cleanOut}" --epochs ${jobEpochs} --lr ${jobLr.trim() || '2e-4'}${resumeArg}`;
  }, [jobVersionTag, jobBaseModel, jobCheckpointPath, jobEpochs, jobLr, activeVersion]);

  const generatedServeCommand = useMemo(() => {
    const adapterEnv = activeVersion?.adapterPath
      ? `OA_ADAPTER_PATH="${activeVersion.adapterPath}" `
      : '';
    return `OA_BASE_MODEL="${activeVersion?.baseModel || 'Qwen/Qwen3-0.6B'}" ${adapterEnv}OA_MODEL_VERSION="${activeVersion?.versionTag || 'oa-v1-beta'}" OA_MODEL_API_KEY="YOUR_STRONG_SECRET" uvicorn serve:app --app-dir model-engine --host 0.0.0.0 --port 8080`;
  }, [activeVersion]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  // ---------- Model Versions ----------
  const handleCreateVersion = async () => {
    const cleanTag = verTag.trim().slice(0, 60);
    const cleanBase = verBaseModel.trim().slice(0, 120);
    if (!cleanTag || !cleanBase) {
      setLocalError('Version tag and base model are required.');
      return;
    }
    setLocalError(null);
    try {
      await apiFetch('/api/admin/versions', {
        method: 'POST',
        body: JSON.stringify({
          versionTag: cleanTag,
          baseModel: cleanBase,
          adapterPath: verAdapterPath.trim().slice(0, 240),
          datasetExamplesCount: Math.max(0, Math.min(100_000_000, Math.round(Number(verDatasetCount) || 0))),
          notes: verNotes.trim().slice(0, 500),
        }),
      });
      await onLogAdminAction('create_model_version', 'modelVersion', cleanTag, `Registered ${cleanTag}`);
      setVerNotes('');
      await loadStudioData();
      onStatus(`Registered model version "${cleanTag}".`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to register version.');
    }
  };

  const handleActivateVersion = async (target: ModelVersionRecord) => {
    setLocalError(null);
    try {
      await apiFetch(`/api/admin/versions/${encodeURIComponent(target.id)}/activate`, {
        method: 'POST',
      });
      await Promise.all([loadStudioData(), refreshCatalog()]);
      onStatus(`Activated "${target.versionTag}" and updated OA AI V1 routing to self-hosted.`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to activate version.');
    }
  };

  const handleDeleteVersion = async (target: ModelVersionRecord) => {
    if (target.status === 'active') {
      setLocalError('Activate another version before deleting the currently active version.');
      return;
    }
    try {
      await apiFetch(`/api/admin/versions/${encodeURIComponent(target.id)}`, { method: 'DELETE' });
      await loadStudioData();
      onStatus(`Removed model version "${target.versionTag}".`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to delete version.');
    }
  };

  // ---------- Dataset Import & Validation ----------
  const handleJsonlFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLocalError(null);
    setPreviewBatch(null);

    if (file.size > MAX_INLINE_JSONL_BYTES) {
      setLocalError(
        `File is ${(file.size / 1_000_000).toFixed(2)} MB. Inline browser validation supports up to 1.8 MB. For 150,000–200,000+ row monthly drops, run python model-engine/dataset_pipeline.py on your server or GPU machine.`,
      );
      return;
    }

    setValidating(true);
    try {
      const content = await file.text();
      const data = await apiFetch<{
        totalRows: number;
        validRows: number;
        duplicateRows: number;
        rejectedRows: number;
        domainCounts: Record<string, number>;
        cleanedJsonl: string;
      }>('/api/dataset/validate', {
        method: 'POST',
        body: JSON.stringify({ content }),
      });

      setPreviewBatch({
        fileName: file.name,
        totalRows: data.totalRows ?? 0,
        validRows: data.validRows ?? 0,
        duplicateRows: data.duplicateRows ?? 0,
        rejectedRows: data.rejectedRows ?? 0,
        domainCounts: data.domainCounts ?? {},
        cleanedJsonl: data.cleanedJsonl ?? '',
      });
      setBatchName(file.name.replace(/\.(jsonl|txt)$/i, '').slice(0, 120));
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to validate JSONL file.');
    } finally {
      setValidating(false);
    }
  };

  const handleDownloadCleanedJsonl = () => {
    if (!previewBatch?.cleanedJsonl) return;
    const blob = new Blob([previewBatch.cleanedJsonl], { type: 'application/x-ndjson;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cleaned_${previewBatch.fileName.replace(/[^a-zA-Z0-9_.-]/g, '_')}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveBatch = async () => {
    if (!previewBatch) return;
    const cleanName = batchName.trim().slice(0, 120) || previewBatch.fileName.slice(0, 120);
    const cleanMonth = batchMonthTag.trim().slice(0, 30) || new Date().toISOString().slice(0, 7);
    try {
      await apiFetch('/api/admin/batches', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          monthTag: cleanMonth,
          totalRows: previewBatch.totalRows,
          validRows: previewBatch.validRows,
          duplicateRows: previewBatch.duplicateRows,
          rejectedRows: previewBatch.rejectedRows,
          categoriesSummary: formatCategoriesSummary(previewBatch.domainCounts),
          notes: batchNotes.trim().slice(0, 400),
        }),
      });
      setPreviewBatch(null);
      setBatchName('');
      setBatchNotes('');
      await loadStudioData();
      onStatus(`Saved dataset batch "${cleanName}" (${previewBatch.validRows} valid examples).`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to save batch.');
    }
  };

  const handleUpdateBatchStatus = async (
    batch: DatasetBatchRecord,
    nextStatus: DatasetBatchRecord['status'],
  ) => {
    try {
      await apiFetch(`/api/admin/batches/${encodeURIComponent(batch.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setBatches((prev) =>
        prev.map((b) => (b.id === batch.id ? { ...b, status: nextStatus } : b)),
      );
      onStatus(`Updated batch "${batch.name}" status to ${nextStatus.replace(/_/g, ' ')}.`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to update batch.');
    }
  };

  const handleDeleteBatch = async (batch: DatasetBatchRecord) => {
    try {
      await apiFetch(`/api/admin/batches/${encodeURIComponent(batch.id)}`, { method: 'DELETE' });
      await loadStudioData();
      onStatus(`Removed dataset batch "${batch.name}".`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to delete batch.');
    }
  };

  // ---------- Training Jobs ----------
  const handleCreateTrainingJob = async () => {
    const cleanTag = jobVersionTag.trim().slice(0, 60);
    const cleanBase = jobBaseModel.trim().slice(0, 120);
    const cleanBatch = jobBatchName.trim().slice(0, 120);
    if (!cleanTag || !cleanBase || !cleanBatch) {
      setLocalError('Version tag, base model, and dataset batch name are required.');
      return;
    }
    setLocalError(null);
    const matchedVersion = versions.find((v) => v.versionTag === cleanTag);
    try {
      await apiFetch('/api/admin/jobs', {
        method: 'POST',
        body: JSON.stringify({
          versionId: matchedVersion?.id ?? '',
          versionTag: cleanTag,
          baseModel: cleanBase,
          batchName: cleanBatch,
          method: jobMethod,
          epochs: Math.max(0.1, Math.min(50, Number(jobEpochs) || 1)),
          learningRate: jobLr.trim().slice(0, 24) || '2e-4',
          checkpointPath: jobCheckpointPath.trim().slice(0, 240),
          notes: jobNotes.trim().slice(0, 500),
        }),
      });
      setJobNotes('');
      await loadStudioData();
      onStatus(`Logged training job for "${cleanTag}" (status: awaiting external GPU).`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to log training job.');
    }
  };

  const handleUpdateJobStatus = async (
    job: TrainingJobRecord,
    nextStatus: TrainingJobRecord['status'],
  ) => {
    try {
      await apiFetch(`/api/admin/jobs/${encodeURIComponent(job.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, status: nextStatus } : j)));
      onStatus(`Updated training job "${job.versionTag}" to ${nextStatus.replace(/_/g, ' ')}.`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to update job.');
    }
  };

  const handleDeleteJob = async (job: TrainingJobRecord) => {
    try {
      await apiFetch(`/api/admin/jobs/${encodeURIComponent(job.id)}`, { method: 'DELETE' });
      await loadStudioData();
      onStatus(`Deleted training job "${job.versionTag}".`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to delete job.');
    }
  };

  // ---------- RAG Knowledge Base ----------
  const handleSaveKnowledgeDoc = async () => {
    const cleanTitle = docTitle.trim().slice(0, 120);
    const cleanCategory = docCategory.trim().slice(0, 40) || 'General';
    const cleanContent = docContent.trim().slice(0, 3000);
    const parsedTags = docTags
      .split(',')
      .map((t) => t.trim().slice(0, 32))
      .filter(Boolean)
      .slice(0, 12);

    if (!cleanTitle || !cleanContent) {
      setLocalError('Knowledge doc title and content are required.');
      return;
    }
    setLocalError(null);

    try {
      if (docEditingId) {
        await apiFetch(`/api/admin/knowledge/${encodeURIComponent(docEditingId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: cleanTitle,
            category: cleanCategory,
            content: cleanContent,
            tags: parsedTags,
            enabled: docEnabled,
          }),
        });
        onStatus(`Updated knowledge doc "${cleanTitle}".`);
      } else {
        await apiFetch('/api/admin/knowledge', {
          method: 'POST',
          body: JSON.stringify({
            title: cleanTitle,
            category: cleanCategory,
            content: cleanContent,
            tags: parsedTags,
            enabled: docEnabled,
          }),
        });
        onStatus(`Added knowledge doc "${cleanTitle}".`);
      }

      setDocEditingId(null);
      setDocTitle('');
      setDocCategory('General');
      setDocTags('');
      setDocContent('');
      setDocEnabled(true);
      await loadStudioData();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to save knowledge document.');
    }
  };

  const handleToggleKnowledgeDoc = async (item: KnowledgeDoc) => {
    try {
      await apiFetch(`/api/admin/knowledge/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      setDocsList((prev) =>
        prev.map((d) => (d.id === item.id ? { ...d, enabled: !item.enabled } : d)),
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to toggle document.');
    }
  };

  const handleEditKnowledgeDoc = (item: KnowledgeDoc) => {
    setDocEditingId(item.id);
    setDocTitle(item.title);
    setDocCategory(item.category);
    setDocTags(item.tags.join(', '));
    setDocContent(item.content);
    setDocEnabled(item.enabled);
  };

  const handleDeleteKnowledgeDoc = async (item: KnowledgeDoc) => {
    try {
      await apiFetch(`/api/admin/knowledge/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      if (docEditingId === item.id) {
        setDocEditingId(null);
        setDocTitle('');
        setDocContent('');
        setDocTags('');
      }
      await loadStudioData();
      onStatus(`Deleted knowledge doc "${item.title}".`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to delete document.');
    }
  };

  return (
    <div className="space-y-8">
      {localError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-4">
          <span>{localError}</span>
          <button
            type="button"
            onClick={() => setLocalError(null)}
            className="shrink-0 font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Live Status KPIs */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Model Version</p>
          <p className="mt-1.5 font-display text-xl font-bold text-slate-900 dark:text-white truncate">
            {activeVersion?.versionTag || health?.modelVersion || 'None active'}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {activeVersion?.baseModel || health?.baseModel || 'Base: Qwen/Qwen3-0.6B'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500 dark:text-slate-400">Dataset Collected</p>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {targetProgressPct}%
            </span>
          </div>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {totalCollectedExamples.toLocaleString()}
          </p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full oa-gradient-bg transition-all"
              style={{ width: `${Math.max(0, Math.min(100, targetProgressPct))}%` }}
            />
          </div>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Target: {INITIAL_DATASET_TARGET.toLocaleString()} initial rows
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500 dark:text-slate-400">Inference Status</p>
            <button
              type="button"
              onClick={() => void checkModelHealth()}
              disabled={checkingHealth}
              className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              title="Refresh model server health"
              aria-label="Refresh model server health"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <p className={`mt-1.5 font-display text-xl font-bold ${healthStatusClass(health)}`}>
            {healthStatusLabel(health)}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {health?.device
              ? `${health.device}${health.adapterLoaded ? ' · LoRA loaded' : ' · base weights'}`
              : `Training: ${latestTrainingStatus.replace(/_/g, ' ')}`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Last Response Time</p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {health?.lastLatencyMs != null
              ? `${Math.round(health.lastLatencyMs)} ms`
              : health?.checkedLatencyMs != null
                ? `${Math.round(health.checkedLatencyMs)} ms`
                : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {lastCompletedJob
              ? `Last trained: ${formatDate(lastCompletedJob.updatedAt)}`
              : 'No completed GPU run yet'}
          </p>
        </div>
      </div>

      {/* External GPU Server Connection Note (No API key input boxes) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-3">
        <div className="flex items-start gap-3">
          <Terminal className="h-5 w-5 text-blue-600 dark:text-cyan-400 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 space-y-2">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              External GPU Server Connection (OA AI V1)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              This web app connects directly to your self-hosted{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">Qwen/Qwen3-0.6B</code>{' '}
              inference engine inside{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">model-engine/</code>.
              Deploy <code className="font-mono text-slate-800 dark:text-slate-200">serve.py</code> on
              an external GPU or Linux VPS (RunPod, Vast.ai, Lambda, or Docker), then add{' '}
              <code className="font-mono text-slate-800 dark:text-slate-200">OA_MODEL_ENDPOINT</code>{' '}
              and <code className="font-mono text-slate-800 dark:text-slate-200">OA_MODEL_API_KEY</code>{' '}
              to your server environment variables (never in browser code).
            </p>
            {health?.error && (
              <p className="text-xs text-amber-700 dark:text-amber-300">{health.error}</p>
            )}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 flex items-center gap-3">
              <code className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap text-[11px] font-mono text-slate-700 dark:text-slate-300">
                {generatedServeCommand}
              </code>
              <button
                type="button"
                onClick={() => void copyText('serve', generatedServeCommand)}
                className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-cyan-400 cursor-pointer"
              >
                {copiedKey === 'serve' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === 'serve' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Current OA AI V1 routing provider:{' '}
              <strong className="font-mono text-slate-700 dark:text-slate-300">
                {v1Config.provider}
              </strong>{' '}
              ({v1Config.modelName}). Change routing anytime in Models &amp; Providers or by activating a version below.
            </p>
          </div>
        </div>
      </div>

      {/* Model Versions & Rollback */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Cpu className="h-5 w-5 text-blue-600 dark:text-cyan-400" />
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Model Versions &amp; Rollback
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Register LoRA checkpoint versions after fine-tuning and switch or roll back the active OA AI V1 identity.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Version Tag</label>
            <input
              type="text"
              value={verTag}
              onChange={(e) => setVerTag(e.target.value)}
              placeholder="oa-v1-beta-0.1"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Base Foundation Model</label>
            <input
              type="text"
              value={verBaseModel}
              onChange={(e) => setVerBaseModel(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Adapter Checkpoint Path</label>
            <input
              type="text"
              value={verAdapterPath}
              onChange={(e) => setVerAdapterPath(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Training Rows Used</label>
            <input
              type="number"
              min={0}
              value={verDatasetCount}
              onChange={(e) => setVerDatasetCount(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <input
            type="text"
            value={verNotes}
            onChange={(e) => setVerNotes(e.target.value)}
            placeholder="Release notes (e.g. Hindi + Discord.js monthly checkpoint)"
            className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => void handleCreateVersion()}
            className="rounded-xl oa-gradient-bg px-5 py-2 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            Register Version
          </button>
        </div>

        <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-4">
          {loadingData ? (
            <p className="text-xs text-slate-500">Loading versions...</p>
          ) : versions.length === 0 ? (
            <p className="text-xs text-slate-500">
              No model versions registered yet. Register your first checkpoint above after running LoRA training or pointing to base Qwen/Qwen3-0.6B.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-4">Version</th>
                  <th className="py-2 pr-4">Base / Adapter</th>
                  <th className="py-2 pr-4 text-right">Rows</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {versions.map((v) => (
                  <tr key={v.id}>
                    <td className="py-3 pr-4">
                      <p className="font-mono font-semibold text-xs text-slate-900 dark:text-white">
                        {v.versionTag}
                      </p>
                      {v.notes && <p className="text-xs text-slate-500 mt-0.5">{v.notes}</p>}
                    </td>
                    <td className="py-3 pr-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                      <div>{v.baseModel}</div>
                      {v.adapterPath && <div className="text-slate-400 truncate max-w-[240px]">{v.adapterPath}</div>}
                    </td>
                    <td className="py-3 pr-4 text-right text-xs font-mono tabular-nums">
                      {v.datasetExamplesCount.toLocaleString()}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`text-xs font-semibold capitalize ${
                          v.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : v.status === 'archived'
                              ? 'text-slate-500'
                              : 'text-blue-600 dark:text-cyan-400'
                        }`}
                      >
                        {v.status}
                      </span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap space-x-2">
                      {v.status !== 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleActivateVersion(v)}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-500/40 px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-cyan-400 hover:bg-blue-500/10 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{v.status === 'archived' ? 'Rollback' : 'Activate'}</span>
                        </button>
                      )}
                      {v.status !== 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteVersion(v)}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 align-middle cursor-pointer"
                          title="Delete version"
                          aria-label="Delete version"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* JSONL Dataset Import & Cleaner */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-blue-600 dark:text-cyan-400" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                JSONL Dataset Import &amp; Cleaner
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Validate, normalize to ChatML, classify Hindi/English/domains, and deduplicate uploads.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center justify-center gap-2 rounded-xl oa-gradient-bg px-4 py-2 text-xs font-semibold text-white cursor-pointer shrink-0">
            <Upload className="h-3.5 w-3.5" />
            <span>{validating ? 'Validating...' : 'Upload JSONL'}</span>
            <input
              type="file"
              accept=".jsonl,.ndjson,.txt"
              onChange={(e) => void handleJsonlFileSelected(e)}
              disabled={validating}
              className="sr-only"
            />
          </label>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400">
          Browser upload supports files up to <strong>1.8 MB</strong> for quick checks. For the full{' '}
          <strong>150,000 initial</strong> or <strong>200,000+ monthly</strong> JSONL drops, run{' '}
          <code className="font-mono text-slate-800 dark:text-slate-200">
            python model-engine/dataset_pipeline.py --inputs raw.jsonl --existing data/oa_v1_clean.jsonl --output data/cleaned_new.jsonl
          </code>{' '}
          on your server/GPU machine.
        </p>

        {previewBatch && (
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Validation Summary: {previewBatch.fileName}
              </p>
              <button
                type="button"
                onClick={handleDownloadCleanedJsonl}
                disabled={!previewBatch.cleanedJsonl}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F131E] px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Cleaned JSONL</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Total Rows</p>
                <p className="font-mono font-bold text-lg tabular-nums">{previewBatch.totalRows}</p>
              </div>
              <div>
                <p className="text-slate-500">Valid Kept</p>
                <p className="font-mono font-bold text-lg tabular-nums text-emerald-600 dark:text-emerald-400">
                  {previewBatch.validRows}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Duplicates Removed</p>
                <p className="font-mono font-bold text-lg tabular-nums text-amber-600 dark:text-amber-400">
                  {previewBatch.duplicateRows}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Rejected Invalid</p>
                <p className="font-mono font-bold text-lg tabular-nums text-red-600 dark:text-red-400">
                  {previewBatch.rejectedRows}
                </p>
              </div>
            </div>

            {Object.keys(previewBatch.domainCounts).length > 0 && (
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <span className="font-semibold">Domains detected: </span>
                <span className="font-mono">{formatCategoriesSummary(previewBatch.domainCounts)}</span>
              </div>
            )}

            <div className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                placeholder="Batch name"
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#07090F] px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={batchMonthTag}
                onChange={(e) => setBatchMonthTag(e.target.value)}
                placeholder="YYYY-MM"
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#07090F] px-3 py-2 text-sm font-mono"
              />
              <input
                type="text"
                value={batchNotes}
                onChange={(e) => setBatchNotes(e.target.value)}
                placeholder="Source / license note"
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#07090F] px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewBatch(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => void handleSaveBatch()}
                className="rounded-xl oa-gradient-bg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Save Batch Record
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-4">
          {batches.length === 0 ? (
            <p className="text-xs text-slate-500">
              No dataset batches logged yet. Upload a JSONL file (such as{' '}
              <code className="font-mono">model-engine/data/sample_seed.jsonl</code>) to validate and log your first batch.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-4">Batch</th>
                  <th className="py-2 pr-4">Month</th>
                  <th className="py-2 pr-4 text-right">Valid / Total</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-xs text-slate-900 dark:text-white">{b.name}</p>
                      {b.categoriesSummary && (
                        <p className="text-[11px] font-mono text-slate-500 truncate max-w-[300px]">
                          {b.categoriesSummary}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                      {b.monthTag}
                    </td>
                    <td className="py-3 pr-4 text-right text-xs font-mono tabular-nums">
                      {b.validRows.toLocaleString()} / {b.totalRows.toLocaleString()}
                    </td>
                    <td className="py-3 pr-4">
                      <select
                        value={b.status}
                        onChange={(e) =>
                          void handleUpdateBatchStatus(
                            b,
                            e.target.value as DatasetBatchRecord['status'],
                          )
                        }
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-2 py-1 text-xs"
                      >
                        <option value="validated">Validated</option>
                        <option value="queued_for_training">Queued for training</option>
                        <option value="trained">Trained</option>
                      </select>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDeleteBatch(b)}
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                        title="Delete batch"
                        aria-label="Delete batch"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Incremental LoRA / QLoRA Training Jobs */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Incremental Training Jobs (LoRA / QLoRA)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track monthly adapter fine-tuning runs on external GPUs without retraining base Qwen3 0.6B weights from scratch.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Target Version Tag</label>
            <input
              type="text"
              value={jobVersionTag}
              onChange={(e) => setJobVersionTag(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Base Model</label>
            <input
              type="text"
              value={jobBaseModel}
              onChange={(e) => setJobBaseModel(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Dataset Batch Name</label>
            <input
              type="text"
              value={jobBatchName}
              onChange={(e) => setJobBatchName(e.target.value)}
              placeholder="e.g. initial-seed-2026-12"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Adapter Method</label>
            <select
              value={jobMethod}
              onChange={(e) => setJobMethod(e.target.value as 'lora' | 'qlora')}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm"
            >
              <option value="lora">LoRA (bf16 / fp16)</option>
              <option value="qlora">QLoRA (4-bit low VRAM)</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Epochs</label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={50}
                value={jobEpochs}
                onChange={(e) => setJobEpochs(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Learning Rate</label>
              <input
                type="text"
                value={jobLr}
                onChange={(e) => setJobLr(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Output Checkpoint Path</label>
            <input
              type="text"
              value={jobCheckpointPath}
              onChange={(e) => setJobCheckpointPath(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 flex items-center gap-3">
          <code className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap text-[11px] font-mono text-slate-700 dark:text-slate-300">
            {generatedTrainCommand}
          </code>
          <button
            type="button"
            onClick={() => void copyText('train', generatedTrainCommand)}
            className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-cyan-400 cursor-pointer"
          >
            {copiedKey === 'train' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedKey === 'train' ? 'Copied' : 'Copy CLI'}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <input
            type="text"
            value={jobNotes}
            onChange={(e) => setJobNotes(e.target.value)}
            placeholder="Job notes (hardware used, resume checkpoint, evaluation checks)"
            className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => void handleCreateTrainingJob()}
            className="rounded-xl oa-gradient-bg px-5 py-2 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            Log Training Job (Awaiting GPU)
          </button>
        </div>

        <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-4">
          {jobs.length === 0 ? (
            <p className="text-xs text-slate-500">
              No training jobs logged yet. Jobs start as <strong>awaiting_gpu</strong> until you execute the CLI command on your GPU machine.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-4">Target Version</th>
                  <th className="py-2 pr-4">Batch / Method</th>
                  <th className="py-2 pr-4">Updated</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="py-3 pr-4">
                      <p className="font-mono font-semibold text-xs text-slate-900 dark:text-white">
                        {j.versionTag}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {j.baseModel} · {j.epochs} ep · lr {j.learningRate}
                      </p>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600 dark:text-slate-400">
                      <div>{j.batchName}</div>
                      <div className="uppercase font-mono text-[11px] text-slate-500">{j.method}</div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-500">{formatDate(j.updatedAt)}</td>
                    <td className="py-3 pr-4">
                      <select
                        value={j.status}
                        onChange={(e) =>
                          void handleUpdateJobStatus(
                            j,
                            e.target.value as TrainingJobRecord['status'],
                          )
                        }
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-2 py-1 text-xs"
                      >
                        <option value="awaiting_gpu">Awaiting GPU</option>
                        <option value="queued">Queued</option>
                        <option value="running">Running</option>
                        <option value="completed">Completed</option>
                        <option value="failed">Failed</option>
                      </select>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDeleteJob(j)}
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                        title="Delete job"
                        aria-label="Delete job"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* RAG Knowledge Base */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <BookOpen className="h-5 w-5 text-blue-600 dark:text-cyan-400" />
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              RAG Knowledge Base
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add fast-changing facts (Minecraft patches, Discord.js changes, VPS/DNS tips). Matching enabled docs are injected into chat context immediately without retraining.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            placeholder="Title (e.g. PaperMC 1.21 flags)"
            maxLength={120}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
          />
          <input
            type="text"
            value={docCategory}
            onChange={(e) => setDocCategory(e.target.value)}
            placeholder="Category (Minecraft, Discord.js, VPS...)"
            maxLength={40}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
          />
          <input
            type="text"
            value={docTags}
            onChange={(e) => setDocTags(e.target.value)}
            placeholder="Tags (comma-separated)"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
          />
        </div>
        <textarea
          rows={3}
          value={docContent}
          onChange={(e) => setDocContent(e.target.value)}
          maxLength={3000}
          placeholder="Concise, accurate facts or snippets the model should reference..."
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={docEnabled}
              onChange={(e) => setDocEnabled(e.target.checked)}
            />
            <span>Enabled for chat RAG retrieval</span>
          </label>
          <div className="flex items-center gap-2">
            {docEditingId && (
              <button
                type="button"
                onClick={() => {
                  setDocEditingId(null);
                  setDocTitle('');
                  setDocCategory('General');
                  setDocTags('');
                  setDocContent('');
                  setDocEnabled(true);
                }}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSaveKnowledgeDoc()}
              className="rounded-xl oa-gradient-bg px-5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              {docEditingId ? 'Save Changes' : 'Add Knowledge Doc'}
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
          {docsList.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">
              No knowledge documents added yet. Add entries above to ground OA AI responses in verified up-to-date notes.
            </p>
          ) : (
            docsList.map((item) => (
              <div key={item.id} className="py-3.5 flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {item.title}{' '}
                    <span className="text-xs font-normal text-slate-500">· {item.category}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {item.content}
                  </p>
                  {item.tags.length > 0 && (
                    <p className="mt-1 text-[11px] font-mono text-slate-500">
                      Tags: {item.tags.join(', ')}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleKnowledgeDoc(item)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      item.enabled
                        ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                        : 'border-slate-300 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    {item.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEditKnowledgeDoc(item)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteKnowledgeDoc(item)}
                    className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                    title="Delete document"
                    aria-label="Delete document"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
