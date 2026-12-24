import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, X, CheckCheck } from 'lucide-react';
import { pingsAPI, usersAPI } from '../../services/api';
import { cn } from '../../lib/utils';
import toast from 'react-hot-toast';

const QUICK_REPLIES = ['On it', 'Need 2hrs', 'Not my area', 'Already working on it'];

export default function PingButton({ ticketId, selectedText = '' }) {
  const [open, setOpen] = useState(false);
  const [toUserId, setToUserId] = useState('');
  const [message, setMessage] = useState('');
  const qc = useQueryClient();

  const { data: users = [] } = useQuery({
    queryKey: ['users-list'],
    queryFn: () => usersAPI.getAll().then(r => r.data.data || []),
    staleTime: 5 * 60 * 1000,
  });

  const { data: pingHistory = [] } = useQuery({
    queryKey: ['pings-ticket', ticketId],
    queryFn: () => pingsAPI.getForTicket(ticketId).then(r => r.data.data || []),
    enabled: !!ticketId && open,
    staleTime: 30_000,
  });

  const sendMutation = useMutation({
    mutationFn: () => pingsAPI.send({ ticketId, toUserId, contextSnippet: selectedText, message }),
    onSuccess: () => {
      toast.success('Ping sent');
      setOpen(false);
      setMessage('');
      setToUserId('');
      qc.invalidateQueries(['pings-ticket', ticketId]);
    },
    onError: () => toast.error('Failed to send ping'),
  });

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className={cn(
          'flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all',
          open
            ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-300'
            : 'border-gray-200 dark:border-dark-border text-gray-600 dark:text-gray-400 hover:border-gray-300 hover:bg-gray-50 dark:hover:bg-dark-border',
        )}
      >
        <Bell className="w-3.5 h-3.5" />
        Ping
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-72 rounded-xl border border-gray-200 dark:border-dark-border bg-white dark:bg-dark-surface shadow-xl z-50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-dark-border">
            <span className="text-sm font-semibold text-gray-900 dark:text-white">Ping a teammate</span>
            <button onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-3">
            {selectedText && (
              <div className="text-xs bg-yellow-50 dark:bg-yellow-900/10 border border-yellow-200 dark:border-yellow-800 rounded p-2 text-yellow-700 dark:text-yellow-400 italic truncate">
                "{selectedText.slice(0, 80)}"
              </div>
            )}

            <select
              value={toUserId}
              onChange={e => setToUserId(e.target.value)}
              className="w-full text-sm border border-gray-200 dark:border-dark-border rounded-lg bg-white dark:bg-dark-bg text-gray-900 dark:text-white px-3 py-2 focus:ring-2 focus:ring-primary-500 outline-none"
            >
              <option value="">Select teammate…</option>
              {users.map(u => (
                <option key={u._id} value={u._id}>{u.name} · {u.role}</option>
              ))}
            </select>

            <input
              type="text"
              placeholder="Quick message (optional)"
              value={message}
              onChange={e => setMessage(e.target.value)}
              className="w-full text-sm border border-gray-200 dark:border-dark-border rounded-lg bg-white dark:bg-dark-bg text-gray-900 dark:text-white px-3 py-2 focus:ring-2 focus:ring-primary-500 outline-none"
            />

            <button
              onClick={() => sendMutation.mutate()}
              disabled={!toUserId || sendMutation.isPending}
              className="w-full py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-50 transition-colors"
            >
              {sendMutation.isPending ? 'Sending…' : 'Send Ping'}
            </button>
          </div>

          {/* Ping log */}
          {pingHistory.length > 0 && (
            <div className="border-t border-gray-100 dark:border-dark-border px-4 py-3">
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 mb-2 uppercase tracking-wide">Ping log</p>
              <ul className="space-y-1.5">
                {pingHistory.slice(0, 4).map(p => (
                  <li key={p._id} className="flex items-start gap-2 text-xs">
                    <span className="text-gray-500 shrink-0">{p.from?.name} → {p.to?.name}</span>
                    <span className={cn('ml-auto shrink-0 font-medium', p.status === 'acknowledged' || p.status === 'replied' ? 'text-green-500' : 'text-amber-500')}>
                      {p.status === 'replied' ? <CheckCheck className="w-3.5 h-3.5" /> : p.status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
