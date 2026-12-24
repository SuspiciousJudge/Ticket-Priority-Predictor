import { TrendingUp, TrendingDown } from 'lucide-react';
import { cn } from '../../lib/utils';

const ICON_COLORS = {
    'bg-indigo-600':  'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20',
    'bg-emerald-600':  'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20',
    'bg-amber-500':  'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20',
    'bg-red-600':   'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20',
    'bg-sky-600':'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-900/20',
};

export default function StatCard({ title, value, icon: Icon, gradient, trend, trendValue }) {
    const iconStyle = ICON_COLORS[gradient] || 'text-gray-500 bg-gray-100 dark:bg-gray-800';
    const isPositive = trend === 'up';

    return (
        <div className="rounded-lg bg-white dark:bg-dark-surface border border-gray-200 dark:border-dark-border p-5">
            <div className="flex items-start justify-between">
                <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">
                        {title}
                    </p>
                    <p className="text-2xl font-semibold text-gray-900 dark:text-white tabular-nums">
                        {typeof value === 'number' ? value.toLocaleString() : value}
                    </p>
                    {trend && trendValue && (
                        <div className="flex items-center gap-1 mt-2">
                            {isPositive
                                ? <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                                : <TrendingDown className="w-3.5 h-3.5 text-red-500" />
                            }
                            <span className={cn('text-xs font-medium', isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')}>
                                {trendValue}
                            </span>
                            <span className="text-xs text-gray-400">vs last period</span>
                        </div>
                    )}
                </div>
                {Icon && (
                    <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ml-3', iconStyle)}>
                        <Icon className="w-4.5 h-4.5" />
                    </div>
                )}
            </div>
        </div>
    );
}
