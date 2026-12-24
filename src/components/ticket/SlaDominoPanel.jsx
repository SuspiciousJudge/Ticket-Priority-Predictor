import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, User, Clock } from 'lucide-react';
import { ticketsAPI } from '../../services/api';
import { cn } from '../../lib/utils';

const PRIORITY_COLOR = { Critical: 'text-red-600', High: 'text-orange-500', Medium: 'text-yellow-600', Low: 'text-green-600' };

export default function SlaDominoPanel({ ticketId }) {
  const [extraHours, setExtraHours] = useState(2);

  const { data, isLoading } = useQuery({
    queryKey: ['sla-domino', ticketId, extraHours],
    queryFn: () => ticketsAPI.getSlaDomino(ticketId, extraHours).then(r => r.data.data),
    enabled: !!ticketId,
    staleTime: 60_000,
    retry: 1,
  });

  const atRisk = data?.ticketsAtRisk || [];

  return (
    <div className="rounded-lg border border-gray-200 dark:border-dark-border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-gray-50 dark:bg-dark-border border-b border-gray-200 dark:border-dark-border">
        <AlertTriangle className="w-4 h-4 text-amber-500" />
        <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 tracking-wide uppercase">SLA Domino</span>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-gray-400">If this takes</span>
          <select
            value={extraHours}
            onChange={e => setExtraHours(Number(e.target.value))}
            className="text-xs border border-gray-200 dark:border-dark-border rounded bg-white dark:bg-dark-bg text-gray-700 dark:text-gray-300 py-0.5 px-1"
          >
            {[1, 2, 4, 8].map(h => <option key={h} value={h}>{h}h more</option>)}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="p-4 animate-pulse space-y-2">
          <div className="h-3 w-3/4 bg-gray-100 dark:bg-gray-800 rounded" />
          <div className="h-3 w-1/2 bg-gray-100 dark:bg-gray-800 rounded" />
        </div>
      ) : atRisk.length === 0 ? (
        <p className="px-4 py-3 text-xs text-gray-400">No other tickets would breach in that window.</p>
      ) : (
        <>
          <div className="px-4 py-2 bg-amber-50 dark:bg-amber-900/10 border-b border-amber-100 dark:border-amber-800">
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
              {atRisk.length} ticket{atRisk.length !== 1 ? 's' : ''} will breach SLA if this takes {extraHours}h more
            </p>
          </div>
          <ul className="divide-y divide-gray-100 dark:divide-dark-border">
            {atRisk.map((t, i) => (
              <li key={i} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-gray-800 dark:text-gray-200 truncate">{t.ticketId} · {t.title}</p>
                  <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-400">
                    <span className={cn('font-medium', PRIORITY_COLOR[t.priority])}>{t.priority}</span>
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{t.minutesLeft}min left</span>
                    {t.assignee?.name && <span className="flex items-center gap-1"><User className="w-3 h-3" />{t.assignee.name}</span>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
