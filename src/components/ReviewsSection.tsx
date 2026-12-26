import { Star, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { apiFetch, formatRecordDate } from '../lib/api.ts';
import type { ModelId, ReviewItem, ReviewSummary } from '../types/oa.ts';

function StarRow({
  rating,
  size = 'sm',
}: {
  rating: number;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${dim} ${
            n <= rating
              ? 'fill-amber-400 text-amber-400'
              : 'text-slate-300 dark:text-slate-700'
          }`}
        />
      ))}
    </div>
  );
}

export function ReviewsSection() {
  const { profile, isAdmin } = useAuth();
  const { navigate } = useRouter();

  const [summary, setSummary] = useState<ReviewSummary>({
    reviews: [],
    averageRating: 0,
    totalCount: 0,
    ratingBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  });
  const [loading, setLoading] = useState(true);

  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [modelTag, setModelTag] = useState<ModelId>('OA_AI_V1');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadReviews = useCallback(async () => {
    try {
      const data = await apiFetch<ReviewSummary>('/api/reviews');
      setSummary(data);
      const mine = data.reviews.find((r) => r.isOwner);
      if (mine) {
        setRating(mine.rating);
        setModelTag(mine.modelTag);
        setComment(mine.comment);
      }
    } catch {
      // Keep quiet on public home section if offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews, profile?.uid]);

  const myReview: ReviewItem | undefined = summary.reviews.find((r) => r.isOwner);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) {
      navigate('/login');
      return;
    }
    const clean = comment.trim();
    if (clean.length < 4) {
      setFeedback({ type: 'err', text: 'Please write at least 4 characters for your review.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({ rating, modelTag, comment: clean }),
      });
      setFeedback({
        type: 'ok',
        text: myReview ? 'Your review has been updated!' : 'Thanks for reviewing OA AI!',
      });
      await loadReviews();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit review.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/reviews/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (myReview?.id === id) {
        setComment('');
        setRating(5);
      }
      setFeedback({ type: 'ok', text: 'Review removed.' });
      await loadReviews();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to delete review.',
      });
    }
  };

  const activeStars = hoverRating || rating;

  return (
    <section
      id="reviews"
      className="border-b border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#07090F]"
    >
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24 space-y-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-blue-600 dark:text-cyan-400">
              Community Reviews
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              What users say about OA AI
            </h2>
            <p className="mt-2 text-base text-slate-600 dark:text-slate-400 max-w-xl">
              Share your honest rating for OA AI V1 or V2. Only your display name and review are shown publicly — your email always stays private.
            </p>
          </div>

          <div className="flex items-center gap-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] px-6 py-4 shrink-0">
            <div>
              <p className="font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                {summary.totalCount > 0 ? summary.averageRating.toFixed(1) : '—'}
              </p>
              <StarRow rating={Math.round(summary.averageRating)} size="md" />
            </div>
            <div className="h-10 w-px bg-slate-200 dark:bg-slate-800" />
            <div className="text-xs text-slate-500 dark:text-slate-400">
              <p className="font-semibold text-sm text-slate-900 dark:text-white tabular-nums">
                {summary.totalCount} {summary.totalCount === 1 ? 'review' : 'reviews'}
              </p>
              <p>Verified accounts</p>
            </div>
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Review Form */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-5">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {myReview ? 'Update your review' : 'Write a review'}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Tell us how OA AI helped with coding, Minecraft, Discord, or daily answers.
              </p>
            </div>

            {!profile ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090F] p-5 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Sign in to post your rating and review.
                </p>
                <div className="flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="rounded-xl oa-gradient-bg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/register')}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Create Account
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                      Your rating
                    </label>
                    <div className="inline-flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onMouseEnter={() => setHoverRating(n)}
                          onMouseLeave={() => setHoverRating(0)}
                          onClick={() => setRating(n)}
                          aria-label={`Rate ${n} stars`}
                          className="p-0.5 cursor-pointer transition-transform hover:scale-110"
                        >
                          <Star
                            className={`h-6 w-6 ${
                              n <= activeStars
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300 dark:text-slate-700'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                      Model
                    </label>
                    <select
                      value={modelTag}
                      onChange={(e) => setModelTag(e.target.value as ModelId)}
                      className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-1.5 text-xs font-medium"
                    >
                      <option value="OA_AI_V1">OA AI V1</option>
                      <option value="OA_AI_V2">OA AI V2</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    Your review
                  </label>
                  <textarea
                    rows={4}
                    maxLength={600}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Share your honest experience with OA AI..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                    <span>Email is never displayed publicly</span>
                    <span>{comment.length}/600</span>
                  </div>
                </div>

                {feedback && (
                  <p
                    className={`text-xs rounded-lg px-3 py-2 ${
                      feedback.type === 'ok'
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-500/10 text-red-600 dark:text-red-400'
                    }`}
                  >
                    {feedback.text}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl oa-gradient-bg py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Saving...' : myReview ? 'Update Review' : 'Post Review'}
                </button>
              </form>
            )}
          </div>

          {/* Reviews List */}
          <div className="lg:col-span-7 space-y-4">
            {summary.totalCount > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-5 grid sm:grid-cols-5 gap-3">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = summary.ratingBreakdown[star] || 0;
                  const pct = summary.totalCount > 0 ? Math.round((count / summary.totalCount) * 100) : 0;
                  return (
                    <div key={star} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{star}★</span>
                        <span className="tabular-nums">{count}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-amber-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {loading ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-8 text-center text-sm text-slate-500">
                Loading reviews...
              </div>
            ) : summary.reviews.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-[#0F131E]/60 p-10 text-center space-y-2">
                <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Be the first to review OA AI
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Real ratings from OA AI users will appear here once submitted.
                </p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-4">
                {summary.reviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="h-8 w-8 rounded-full oa-gradient-bg text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {rev.initials}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {rev.displayName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {rev.modelTag === 'OA_AI_V2' ? 'OA AI V2' : 'OA AI V1'} ·{' '}
                              {formatRecordDate(rev.updatedAt || rev.createdAt)}
                            </p>
                          </div>
                        </div>
                        {(rev.isOwner || isAdmin) && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(rev.id)}
                            title="Delete review"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <StarRow rating={rev.rating} />
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                        {rev.comment}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
