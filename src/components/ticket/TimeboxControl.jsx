import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Timer, X } from 'lucide-react';
import { ticketsAPI } from '../../services/api';
import { cn } from '../../lib/utils';
import toast from 'react-hot-toast';

function formatCountdown(expiresAt) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt) - Date.now();
  if (ms <= 0) return 'Expired';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function TimeboxControl({ ticket, ticketId }) {
  const [duration, setDuration] = useState(25);
  const [countdown, setCountdown] = useState(null);
  const qc = useQueryClient();

  const timebox = ticket?.timeBox;
  const active  = timebox?.expiresAt && new Date(timebox.expiresAt) > new Date() && !timebox.expired;

  useEffect(() => {
    if (!active) { setCountdown(null); return; }
    const id = setInterval(() => setCountdown(formatCountdown(timebox.expiresAt)), 1000);
    setCountdown(formatCountdown(timebox.expiresAt));
    return () => clearInterval(id);
  }, [active, timebox?.expiresAt]);

  const startMutation = useMutation({
    mutationFn: () => ticketsAPI.setTimebox(ticketId, duration),
    onSuccess: () => { qc.invalidateQueries(['ticket', ticketId]); toast.success(`Time-box started: ${duration}min`); },
    onError: () => toast.error('Failed to start time-box'),
  });

  const cancelMutation = useMutation({
    mutationFn: () => ticketsAPI.cancelTimebox(ticketId),
    onSuccess: () => { qc.invalidateQueries(['ticket', ticketId]); toast.success('Time-box cancelled'); },
    onError: () => toast.error('Failed to cancel time-box'),
  });

  return (
    <div className={cn(
      'flex items-center gap-3 rounded-lg border px-3 py-2.5',
      active ? 'border-primary-200 bg-primary-50 dark:border-primary-800 dark:bg-primary-900/10' : 'border-gray-200 dark:border-dark-border',
    )}>
      <Timer className={cn('w-4 h-4 shrink-0', active ? 'text-primary-600' : 'text-gray-400')} />

      {active ? (
        <>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-primary-700 dark:text-primary-300">
              Time-box active — {countdown ?? '…'}
            </p>
            <p className="text-xs text-primary-500 dark:text-primary-400">{timebox.durationMin}min window</p>
          </div>
          <button
            onClick={() => cancelMutation.mutate()}
            disabled={cancelMutation.isPending}
            className="p-1 rounded hover:bg-primary-100 dark:hover:bg-primary-900/30 text-primary-500 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </>
      ) : (
        <>
          <span className="text-xs text-gray-500 dark:text-gray-400">I'll own this for</span>
          <select
            value={duration}
            onChange={e => setDuration(Number(e.target.value))}
            className="text-xs border border-gray-200 dark:border-dark-border rounded bg-white dark:bg-dark-bg text-gray-700 dark:text-gray-300 py-0.5 px-1"
          >
            {[15, 25, 30, 45, 60].map(m => <option key={m} value={m}>{m}min</option>)}
          </select>
          <button
            onClick={() => startMutation.mutate()}
            disabled={startMutation.isPending}
            className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline"
          >
            Start
          </button>
        </>
      )}
    </div>
  );
}
