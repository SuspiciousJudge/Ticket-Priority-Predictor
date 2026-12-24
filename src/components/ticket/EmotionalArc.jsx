import { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { scoreText, SENTIMENT_META, shouldEscalate } from '../../lib/sentiment';
import { cn } from '../../lib/utils';

/**
 * EmotionalArc — renders the customer's sentiment journey through a ticket thread.
 * Props:
 *   comments: array of { text, author: { name }, createdAt }
 *   description: string (seed for first entry)
 */
export default function EmotionalArc({ comments = [], description = '' }) {
  const arc = useMemo(() => {
    const entries = [];
    if (description) {
      entries.push({ sentiment: scoreText(description), label: 'Ticket opened', text: description.slice(0, 60) });
    }
    for (const c of comments) {
      entries.push({ sentiment: scoreText(c.text), label: c.author?.name || 'Customer', text: c.text.slice(0, 60) });
    }
    return entries;
  }, [comments, description]);

  const escalate = useMemo(() => shouldEscalate(arc), [arc]);
  const lastSentiment = arc[arc.length - 1]?.sentiment || 'neutral';
  const lastMeta = SENTIMENT_META[lastSentiment];

  if (arc.length < 2) return null;

  return (
    <div className={cn('rounded-lg border px-4 py-3', lastMeta.border, lastMeta.bg)}>
      {escalate && (
        <div className="flex items-center gap-1.5 mb-2 text-xs font-semibold text-red-600 dark:text-red-400">
          <AlertTriangle className="w-3.5 h-3.5" />
          Sentiment dropped — consider escalating or reassigning
        </div>
      )}

      <div className="flex items-center gap-1.5 flex-wrap">
        {arc.map((entry, i) => {
          const meta = SENTIMENT_META[entry.sentiment];
          return (
            <div key={i} className="flex items-center gap-1">
              <span
                title={`${entry.label}: ${entry.text}`}
                className="text-base cursor-default leading-none"
              >
                {meta.emoji}
              </span>
              {i < arc.length - 1 && (
                <span className="text-gray-300 dark:text-gray-600 text-xs">→</span>
              )}
            </div>
          );
        })}
        <span className={cn('ml-2 text-xs font-medium', lastMeta.color)}>
          {lastMeta.label}
        </span>
      </div>
    </div>
  );
}
