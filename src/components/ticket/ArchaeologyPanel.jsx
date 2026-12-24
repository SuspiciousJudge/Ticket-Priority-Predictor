import { useQuery } from '@tanstack/react-query';
import { Search, TrendingUp, Clock, User, ChevronRight } from 'lucide-react';
import { ticketsAPI } from '../../services/api';
import { cn } from '../../lib/utils';

const PRIORITY_DOT = { Critical: 'bg-red-500', High: 'bg-orange-500', Medium: 'bg-yellow-500', Low: 'bg-green-500' };

export default function ArchaeologyPanel({ ticketId }) {
  const { data, isLoading } = useQuery({
    queryKey: ['archaeology', ticketId],
    queryFn: () => ticketsAPI.getArchaeology(ticketId).then(r => r.data.data),
    enabled: !!ticketId,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  if (isLoading) {
    return (
      <div className="rounded-lg border border-gray-200 dark:border-dark-border p-4 space-y-2 animate-pulse">
        <div className="h-4 w-40 bg-gray-200 dark:bg-gray-700 rounded" />
        <div className="h-3 w-full bg-gray-100 dark:bg-gray-800 rounded" />
        <div className="h-3 w-3/4 bg-gray-100 dark:bg-gray-800 rounded" />
      </div>
    );
  }

  if (!data || data.totalOccurrences === 0) return null;

  const { totalOccurrences, resolutions, trend, increasing, keywords } = data;

  return (
    <div className="rounded-lg border border-gray-200 dark:border-dark-border overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-2.5 bg-gray-50 dark:bg-dark-border border-b border-gray-200 dark:border-dark-border">
        <Search className="w-4 h-4 text-gray-500" />
        <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 tracking-wide uppercase">Ticket Archaeology</span>
        <span className="ml-auto text-xs text-gray-500">{totalOccurrences} past occurrence{totalOccurrences !== 1 ? 's' : ''}</span>
      </div>

      {/* Insight banner */}
      <div className={cn(
        'flex items-center gap-2 px-4 py-2.5 text-xs border-b',
        increasing
          ? 'bg-amber-50 dark:bg-amber-900/10 border-amber-100 dark:border-amber-800 text-amber-700 dark:text-amber-400'
          : 'bg-blue-50 dark:bg-blue-900/10 border-blue-100 dark:border-blue-800 text-blue-700 dark:text-blue-400',
      )}>
        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
        {increasing
          ? `Frequency increasing — this issue may need a permanent fix`
          : `Reported ${totalOccurrences}× — usually resolved in ${Math.round(resolutions.reduce((s, r) => s + (r.resolutionTimeH || 0), 0) / resolutions.length)}h`
        }
        {keywords.length > 0 && (
          <span className="ml-auto text-gray-400">
            {keywords.slice(0, 4).join(', ')}
          </span>
        )}
      </div>

      {/* Past resolutions */}
      <ul className="divide-y divide-gray-100 dark:divide-dark-border">
        {resolutions.slice(0, 4).map((r, i) => (
          <li key={i} className="px-4 py-2.5">
            <div className="flex items-start gap-2">
              <span className={cn('w-2 h-2 rounded-full mt-1.5 shrink-0', PRIORITY_DOT[r.priority] || 'bg-gray-400')} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-gray-800 dark:text-gray-200 truncate">{r.title}</p>
                <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-400">
                  <span className="flex items-center gap-1"><User className="w-3 h-3" />{r.resolvedBy}</span>
                  <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{r.resolutionTimeH ? `${r.resolutionTimeH}h` : '—'}</span>
                  {r.reopenCount > 0 && <span className="text-amber-500">↺ reopened {r.reopenCount}×</span>}
                </div>
                {r.lastComment && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 italic truncate">"{r.lastComment}"</p>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
