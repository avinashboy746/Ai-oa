import {
  Activity,
  Clock,
  Cpu,
  Gauge,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { apiFetch } from '../lib/api.ts';
import type {
  ModelBenchmarkResponse,
  ModelBenchmarkStats,
  ModelId,
  ModelLiveBenchmarkResult,
} from '../types/oa.ts';

function formatMs(ms: number): string {
  if (!ms || ms <= 0) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}

function formatTps(tps: number): string {
  if (!tps || tps <= 0) return '—';
  return `${tps.toFixed(1)} tok/s`;
}

interface CompareBarRowProps {
  label: string;
  v1Value: number;
  v2Value: number;
  v1Display: string;
  v2Display: string;
  preferLower?: boolean;
}

function CompareBarRow({
  label,
  v1Value,
  v2Value,
  v1Display,
  v2Display,
  preferLower = false,
}: CompareBarRowProps) {
  const maxVal = Math.max(v1Value, v2Value, 1);
  const v1Pct = v1Value > 0 ? Math.max(6, Math.round((v1Value / maxVal) * 100)) : 0;
  const v2Pct = v2Value > 0 ? Math.max(6, Math.round((v2Value / maxVal) * 100)) : 0;

  const v1Wins =
    v1Value > 0 && v2Value > 0 && (preferLower ? v1Value < v2Value : v1Value > v2Value);
  const v2Wins =
    v1Value > 0 && v2Value > 0 && (preferLower ? v2Value < v1Value : v2Value > v1Value);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700 dark:text-slate-300">{label}</span>
        <span className="text-[11px] text-slate-400">
          {preferLower ? 'Lower is faster' : 'Higher is faster'}
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-3">
          <span className="w-10 text-[11px] font-semibold text-cyan-600 dark:text-cyan-400 shrink-0">
            V1
          </span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800/80">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-500"
              style={{ width: `${v1Pct}%` }}
            />
          </div>
          <span
            className={`w-20 text-right font-mono text-xs tabular-nums shrink-0 ${
              v1Wins
                ? 'font-bold text-emerald-600 dark:text-emerald-400'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {v1Display}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="w-10 text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
            V2
          </span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800/80">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-600 transition-all duration-500"
              style={{ width: `${v2Pct}%` }}
            />
          </div>
          <span
            className={`w-20 text-right font-mono text-xs tabular-nums shrink-0 ${
              v2Wins
                ? 'font-bold text-emerald-600 dark:text-emerald-400'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {v2Display}
          </span>
        </div>
      </div>
    </div>
  );
}

function RecentSparkBars({
  stats,
  accentClass,
}: {
  stats: ModelBenchmarkStats;
  accentClass: string;
}) {
  if (stats.recentSamples.length === 0) {
    return (
      <div className="flex h-16 items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
        No recorded responses yet
      </div>
    );
  }

  const maxLatency = Math.max(...stats.recentSamples.map((s) => s.latencyMs), 1);

  return (
    <div className="space-y-1.5">
      <div className="flex h-16 items-end gap-1.5 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-[#07090F]/60 px-2.5 py-2">
        {stats.recentSamples.map((sample, idx) => {
          const heightPct = Math.max(14, Math.round((sample.latencyMs / maxLatency) * 100));
          return (
            <div
              key={`${stats.modelId}-${idx}-${sample.createdAt}`}
              title={`${formatMs(sample.latencyMs)} · ${formatTps(sample.tokensPerSec)} · ${sample.tokens} tokens`}
              className="flex h-full flex-1 items-end"
            >
              <div
                className={`w-full rounded-t-sm transition-all duration-300 ${accentClass}`}
                style={{ height: `${heightPct}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
        <span>Oldest</span>
        <span>Last {stats.recentSamples.length} replies (latency)</span>
        <span>Latest</span>
      </div>
    </div>
  );
}

export function ModelBenchmarkTab() {
  const { profile } = useAuth();
  const { navigate } = useRouter();

  const [scope, setScope] = useState<'all' | 'user'>('all');
  const [data, setData] = useState<ModelBenchmarkResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [runningLive, setRunningLive] = useState(false);
  const [liveResults, setLiveResults] = useState<{
    results: Record<ModelId, ModelLiveBenchmarkResult>;
    ranAt: string;
  } | null>(null);

  const loadBenchmarks = useCallback(async (targetScope: 'all' | 'user') => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ModelBenchmarkResponse>(
        `/api/models/benchmarks?scope=${targetScope}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load model benchmarks.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBenchmarks(scope);
  }, [loadBenchmarks, scope]);

  const handleRunLive = async () => {
    if (!profile) {
      navigate('/login');
      return;
    }
    setRunningLive(true);
    setError(null);
    try {
      const res = await apiFetch<{
        results: Record<ModelId, ModelLiveBenchmarkResult>;
        ranAt: string;
      }>('/api/models/benchmarks/run', { method: 'POST' });
      setLiveResults(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live benchmark failed.');
    } finally {
      setRunningLive(false);
    }
  };

  const v1 = data?.models.OA_AI_V1;
  const v2 = data?.models.OA_AI_V2;
  const liveV1 = liveResults?.results.OA_AI_V1;
  const liveV2 = liveResults?.results.OA_AI_V2;

  const liveSpeedSummary = (() => {
    if (!liveV1?.ok || !liveV2?.ok || liveV1.latencyMs <= 0 || liveV2.latencyMs <= 0) return null;
    if (Math.abs(liveV1.latencyMs - liveV2.latencyMs) < 50) {
      return 'Both models finished in virtually the same time.';
    }
    const faster = liveV1.latencyMs < liveV2.latencyMs ? liveV1 : liveV2;
    const slower = liveV1.latencyMs < liveV2.latencyMs ? liveV2 : liveV1;
    const ratio = (slower.latencyMs / faster.latencyMs).toFixed(2);
    return `${faster.displayName} finished ${ratio}x faster (${formatMs(faster.latencyMs)} vs ${formatMs(slower.latencyMs)}).`;
  })();

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Gauge className="h-5 w-5 text-blue-500 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Model Benchmark Comparison
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Real response latency and token throughput measured from completed OA AI V1 and OA AI V2 replies.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadBenchmarks(scope)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void handleRunLive()}
              disabled={runningLive}
              className="inline-flex items-center gap-1.5 rounded-xl oa-gradient-bg px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {runningLive ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              <span>{runningLive ? 'Benchmarking...' : 'Run Live Benchmark'}</span>
            </button>
          </div>
        </div>

        {/* Scope Switch */}
        {profile && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-[#07090F] p-1">
              {(
                [
                  { id: 'all', label: 'All Recorded Chats' },
                  { id: 'user', label: `My Chats (${data?.userSamplesAvailable ?? 0})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    scope === opt.id
                      ? 'bg-white dark:bg-[#0F131E] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {data?.generatedAt && (
              <span className="text-[11px] text-slate-400">
                Updated {new Date(data.generatedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
            {error}
          </p>
        )}
      </div>

      {/* Live Benchmark Results */}
      {liveResults && liveV1 && liveV2 && (
        <div className="rounded-2xl border border-blue-500/30 bg-blue-500/5 dark:bg-[#0F131E] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-500" />
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Live Head-to-Head Test
              </h3>
            </div>
            <span className="text-[11px] text-slate-500">
              {new Date(liveResults.ranAt).toLocaleTimeString()}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            {[liveV1, liveV2].map((res) => (
              <div
                key={res.modelId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090F] p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {res.displayName}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">{res.modelUsed}</span>
                </div>

                {res.ok ? (
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <p className="text-[10px] text-slate-400 uppercase tracking-wide">TTFT</p>
                      <p className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatMs(res.firstTokenMs)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 uppercase tracking-wide">Total</p>
                      <p className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {formatMs(res.latencyMs)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 uppercase tracking-wide">Speed</p>
                      <p className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatTps(res.tokensPerSec)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-red-500">{res.error || 'Request failed.'}</p>
                )}
              </div>
            ))}
          </div>

          {liveSpeedSummary && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {liveSpeedSummary}
            </p>
          )}
        </div>
      )}

      {/* Side-by-Side Model Cards */}
      {loading && !data ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] py-16 text-sm text-slate-500 gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading benchmark metrics...</span>
        </div>
      ) : (
        v1 &&
        v2 && (
          <>
            <div className="grid md:grid-cols-2 gap-4">
              {(
                [
                  {
                    stats: v1,
                    icon: Zap,
                    badgeColor: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10',
                    barClass: 'bg-gradient-to-t from-blue-500 to-cyan-400',
                    tagline: 'Fast conversational & everyday assistant',
                  },
                  {
                    stats: v2,
                    icon: Sparkles,
                    badgeColor: 'text-blue-600 dark:text-blue-400 bg-blue-500/10',
                    barClass: 'bg-gradient-to-t from-blue-600 to-sky-400',
                    tagline: 'Deeper reasoning & engineering model',
                  },
                ] as const
              ).map(({ stats, icon: Icon, badgeColor, barClass, tagline }) => (
                <div
                  key={stats.modelId}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 overflow-hidden ${
                          stats.modelId === 'OA_AI_V1' ? '' : badgeColor
                        }`}
                      >
                        {stats.modelId === 'OA_AI_V1' ? (
                          <img
                            src="/assets/v1-model-logo.png"
                            alt="OA AI V1"
                            className="h-10 w-10 object-contain rounded-xl"
                          />
                        ) : (
                          <Icon className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                          {stats.displayName}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{tagline}</p>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400 uppercase">
                      {stats.samples} {stats.samples === 1 ? 'sample' : 'samples'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-[#07090F]/60 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" />
                        <span>Avg Latency</span>
                      </div>
                      <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatMs(stats.avgLatencyMs)}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                        p50 {formatMs(stats.p50LatencyMs)} · p95 {formatMs(stats.p95LatencyMs)}
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-[#07090F]/60 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Cpu className="h-3 w-3" />
                        <span>Throughput</span>
                      </div>
                      <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatTps(stats.avgTokensPerSec)}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                        Peak {formatTps(stats.peakTokensPerSec)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    <span>Engine: {stats.modelName}</span>
                    <span>
                      Avg reply: {stats.samples > 0 ? `${stats.avgResponseTokens} tok` : '—'}
                    </span>
                    <span>Thinking: {stats.thinkingLevel}</span>
                  </div>

                  <RecentSparkBars stats={stats} accentClass={barClass} />
                </div>
              ))}
            </div>

            {/* Visual Head-to-Head Comparison Charts */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-6">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Latency &amp; Throughput Breakdown
              </h3>

              {v1.samples === 0 && v2.samples === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-6 py-8 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No recorded latency data yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Send messages in chat or click <strong>Run Live Benchmark</strong> above to capture real OA AI V1 and V2 speed metrics.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  <CompareBarRow
                    label="Average Latency"
                    v1Value={v1.avgLatencyMs}
                    v2Value={v2.avgLatencyMs}
                    v1Display={formatMs(v1.avgLatencyMs)}
                    v2Display={formatMs(v2.avgLatencyMs)}
                    preferLower
                  />
                  <CompareBarRow
                    label="Median Latency (p50)"
                    v1Value={v1.p50LatencyMs}
                    v2Value={v2.p50LatencyMs}
                    v1Display={formatMs(v1.p50LatencyMs)}
                    v2Display={formatMs(v2.p50LatencyMs)}
                    preferLower
                  />
                  <CompareBarRow
                    label="Tail Latency (p95)"
                    v1Value={v1.p95LatencyMs}
                    v2Value={v2.p95LatencyMs}
                    v1Display={formatMs(v1.p95LatencyMs)}
                    v2Display={formatMs(v2.p95LatencyMs)}
                    preferLower
                  />
                  <CompareBarRow
                    label="Average Throughput"
                    v1Value={v1.avgTokensPerSec}
                    v2Value={v2.avgTokensPerSec}
                    v1Display={formatTps(v1.avgTokensPerSec)}
                    v2Display={formatTps(v2.avgTokensPerSec)}
                  />
                  <CompareBarRow
                    label="Peak Throughput"
                    v1Value={v1.peakTokensPerSec}
                    v2Value={v2.peakTokensPerSec}
                    v1Display={formatTps(v1.peakTokensPerSec)}
                    v2Display={formatTps(v2.peakTokensPerSec)}
                  />
                </div>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
