import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { cn } from '../../lib/utils';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function intensityColor(value, max) {
  if (!value || max === 0) return 'bg-gray-100 dark:bg-gray-800';
  const pct = value / max;
  if (pct > 0.75) return 'bg-primary-600';
  if (pct > 0.5)  return 'bg-primary-400';
  if (pct > 0.25) return 'bg-primary-200 dark:bg-primary-700';
  return 'bg-primary-100 dark:bg-primary-900';
}

/**
 * Ticket Heatmap — hour × day of week showing ticket volume + resolution rate.
 * Props:
 *   tickets: array of ticket objects with createdAt and status
 *   onCellClick: (day, hour) => void  — optional filter callback
 */
export default function TicketHeatmap({ tickets = [], onCellClick }) {
  const { grid, maxCreated } = useMemo(() => {
    const grid = {};
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        grid[`${d}-${h}`] = { created: 0, resolved: 0 };
      }
    }

    for (const t of tickets) {
      const date = new Date(t.createdAt);
      if (isNaN(date.getTime())) continue;
      const key = `${date.getDay()}-${date.getHours()}`;
      if (grid[key]) {
        grid[key].created += 1;
        if (t.status === 'Resolved' || t.status === 'Closed') grid[key].resolved += 1;
      }
    }

    const maxCreated = Math.max(...Object.values(grid).map(c => c.created), 1);
    return { grid, maxCreated };
  }, [tickets]);

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[560px]">
        {/* Hour labels */}
        <div className="flex mb-1 ml-10">
          {HOURS.filter(h => h % 3 === 0).map(h => (
            <div key={h} className="flex-1 text-center text-xs text-gray-400" style={{ minWidth: 0 }}>
              {h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`}
            </div>
          ))}
        </div>

        {DAYS.map((day, d) => (
          <div key={day} className="flex items-center gap-1 mb-1">
            <span className="text-xs text-gray-400 w-8 shrink-0">{day}</span>
            <div className="flex flex-1 gap-0.5">
              {HOURS.map(h => {
                const cell = grid[`${d}-${h}`];
                const pct = cell.created > 0 ? Math.round((cell.resolved / cell.created) * 100) : null;
                return (
                  <motion.div
                    key={h}
                    whileHover={{ scale: 1.3 }}
                    onClick={() => onCellClick?.(d, h)}
                    title={`${day} ${h}:00 — ${cell.created} created, ${cell.resolved} resolved${pct !== null ? `, ${pct}% rate` : ''}`}
                    className={cn(
                      'flex-1 h-5 rounded-sm cursor-pointer transition-colors',
                      intensityColor(cell.created, maxCreated),
                    )}
                    style={{ minWidth: 0 }}
                  />
                );
              })}
            </div>
          </div>
        ))}

        {/* Legend */}
        <div className="flex items-center gap-2 mt-3 ml-10">
          <span className="text-xs text-gray-400">Less</span>
          {['bg-gray-100 dark:bg-gray-800', 'bg-primary-100 dark:bg-primary-900', 'bg-primary-200 dark:bg-primary-700', 'bg-primary-400', 'bg-primary-600'].map((c, i) => (
            <div key={i} className={cn('w-4 h-4 rounded-sm', c)} />
          ))}
          <span className="text-xs text-gray-400">More</span>
        </div>
      </div>
    </div>
  );
}
