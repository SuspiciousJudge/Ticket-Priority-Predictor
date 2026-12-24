import { GitBranch, GitCommit, CheckCircle2, XCircle, Clock, AlertTriangle } from 'lucide-react';
import { cn } from '../../lib/utils';

const CI_CONFIG = {
  passing: { icon: CheckCircle2, color: 'text-green-500', label: 'Passing' },
  failing:  { icon: XCircle,      color: 'text-red-500',   label: 'Failing' },
  pending:  { icon: Clock,        color: 'text-yellow-500',label: 'Pending'  },
  unknown:  { icon: Clock,        color: 'text-gray-400',  label: 'Unknown'  },
};

function CIBadge({ status = 'unknown' }) {
  const cfg = CI_CONFIG[status] || CI_CONFIG.unknown;
  const Icon = cfg.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', cfg.color)}>
      <Icon className="w-3.5 h-3.5" />
      {cfg.label}
    </span>
  );
}

export default function GitBridgePanel({ ticket }) {
  const { linkedBranch, commitHistory = [], regressionFingerprint } = ticket;

  if (!linkedBranch && !commitHistory.length && !regressionFingerprint) return null;

  return (
    <div className="rounded-lg border border-gray-200 dark:border-dark-border overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-2.5 bg-gray-50 dark:bg-dark-border border-b border-gray-200 dark:border-dark-border">
        <GitBranch className="w-4 h-4 text-gray-500" />
        <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 tracking-wide uppercase">Git Bridge</span>
        {linkedBranch && (
          <span className="ml-auto font-mono text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 px-2 py-0.5 rounded">
            {linkedBranch}
          </span>
        )}
      </div>

      {/* Regression fingerprint warning */}
      {regressionFingerprint && (
        <div className="flex items-start gap-2.5 px-4 py-3 bg-amber-50 dark:bg-amber-900/10 border-b border-amber-200 dark:border-amber-800">
          <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">Possible regression</p>
            <p className="text-xs text-amber-600 dark:text-amber-500 mt-0.5">
              Commit <code className="font-mono">{regressionFingerprint.commitSha}</code> by {regressionFingerprint.commitAuthor} — {regressionFingerprint.commitMessage?.slice(0, 80)}
            </p>
            <p className="text-xs text-amber-500 mt-0.5">
              Matched: {regressionFingerprint.matchedKeywords?.join(', ')} · Confidence {regressionFingerprint.confidence}%
            </p>
          </div>
        </div>
      )}

      {/* Commit history */}
      {commitHistory.length > 0 ? (
        <ul className="divide-y divide-gray-100 dark:divide-dark-border">
          {commitHistory.slice().reverse().slice(0, 6).map((c, i) => (
            <li key={i} className="flex items-start gap-3 px-4 py-2.5">
              <GitCommit className="w-3.5 h-3.5 text-gray-400 mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-gray-800 dark:text-gray-200 truncate">{c.message}</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  <code className="font-mono">{c.sha}</code> · {c.author} · {c.timestamp ? new Date(c.timestamp).toLocaleDateString() : ''}
                </p>
              </div>
              <CIBadge status={c.ciStatus} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-xs text-gray-400 dark:text-gray-500">
          No commits linked yet. Add <code className="font-mono text-gray-500">[{ticket.ticketId}]</code> to a commit message.
        </p>
      )}
    </div>
  );
}
