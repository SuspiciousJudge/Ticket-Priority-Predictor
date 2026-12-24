import { useQuery } from '@tanstack/react-query';
import {
    AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
    BarChart, Bar, Cell,
} from 'recharts';
import { AlertTriangle, CheckCircle2, Clock, TrendingDown, Zap, Activity } from 'lucide-react';
import Card from '../common/Card';
import Badge from '../common/Badge';
import { metricsAPI } from '../../services/api';
import { cn } from '../../lib/utils';

const PRIORITY_COLORS = {
    Critical: '#ef4444',
    High:     '#f97316',
    Medium:   '#eab308',
    Low:      '#22c55e',
};

const STATUS_CONFIG = {
    ok:       { label: 'Healthy',  color: 'text-green-600 dark:text-green-400',  bg: 'bg-green-50 dark:bg-green-900/20',  icon: CheckCircle2 },
    warning:  { label: 'Warning',  color: 'text-yellow-600 dark:text-yellow-400', bg: 'bg-yellow-50 dark:bg-yellow-900/20', icon: AlertTriangle },
    critical: { label: 'Critical', color: 'text-red-600 dark:text-red-400',     bg: 'bg-red-50 dark:bg-red-900/20',     icon: AlertTriangle },
};

function ErrorBudgetBar({ consumed, total }) {
    const pct = total > 0 ? Math.min(100, (consumed / total) * 100) : 0;
    const color = pct >= 90 ? 'bg-red-500' : pct >= 60 ? 'bg-yellow-500' : 'bg-green-500';
    return (
        <div className="mt-1">
            <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">
                <span>Error budget consumed</span>
                <span>{pct.toFixed(1)}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                <div className={cn('h-full rounded-full transition-all duration-700', color)} style={{ width: `${pct}%` }} />
            </div>
        </div>
    );
}

function SLOCard({ priority, data }) {
    const cfg = STATUS_CONFIG[data.errorBudget?.status || 'ok'];
    const StatusIcon = cfg.icon;
    const compliance = data.compliancePct;
    const target = data.sloTarget;
    const met = compliance !== null && compliance >= target;

    return (
        <div className={cn('rounded-xl border p-4 space-y-3', cfg.bg, 'border-gray-200 dark:border-dark-border')}>
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <span
                        className="inline-block w-3 h-3 rounded-full"
                        style={{ backgroundColor: PRIORITY_COLORS[priority] }}
                    />
                    <span className="text-sm font-semibold text-gray-900 dark:text-white">{priority}</span>
                </div>
                <div className={cn('flex items-center gap-1 text-xs font-medium', cfg.color)}>
                    <StatusIcon className="w-3.5 h-3.5" />
                    {cfg.label}
                </div>
            </div>

            <div className="flex items-end justify-between">
                <div>
                    <p className="text-2xl font-bold text-gray-900 dark:text-white">
                        {compliance !== null ? `${compliance}%` : '—'}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                        SLO compliance · target {target}%
                    </p>
                </div>
                <div className="text-right">
                    <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                        {data.targetSlaHours}h SLA
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                        {data.ticketsMetSla}/{data.ticketsTotal} tickets
                    </p>
                </div>
            </div>

            <ErrorBudgetBar
                consumed={data.errorBudget?.consumed ?? 0}
                total={data.errorBudget?.total ?? 1}
            />

            {data.errorBudget?.daysUntilExhaustion !== null && (
                <p className={cn('text-xs font-medium', cfg.color)}>
                    {data.errorBudget.daysUntilExhaustion > 0
                        ? `Budget exhausts in ~${data.errorBudget.daysUntilExhaustion}d at current burn rate`
                        : 'Error budget exhausted'}
                </p>
            )}
        </div>
    );
}

function CircuitBreakerStatus({ breakers = [] }) {
    if (!breakers.length) return null;
    return (
        <div className="flex flex-wrap gap-2">
            {breakers.map((b) => (
                <div
                    key={b.name}
                    className={cn(
                        'flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border',
                        b.state === 'CLOSED'
                            ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-800'
                            : b.state === 'OPEN'
                            ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-400 dark:border-red-800'
                            : 'bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-900/20 dark:text-yellow-400 dark:border-yellow-800',
                    )}
                >
                    <span className={cn(
                        'w-2 h-2 rounded-full',
                        b.state === 'CLOSED' ? 'bg-green-500' : b.state === 'OPEN' ? 'bg-red-500' : 'bg-yellow-500',
                    )} />
                    {b.name}: {b.state}
                    {b.state !== 'CLOSED' && ` (${b.failureCount} failures)`}
                </div>
            ))}
        </div>
    );
}

export default function SLOMetricsPanel({ days = 30 }) {
    const { data: sloRes, isLoading, isError } = useQuery({
        queryKey: ['slo-metrics', days],
        queryFn: () => metricsAPI.getSlo({ days }).then(r => r.data.data),
        staleTime: 5 * 60 * 1000,
        retry: 1,
    });

    if (isLoading) {
        return (
            <Card className="p-6 space-y-4 animate-pulse">
                <div className="h-5 w-48 bg-gray-200 dark:bg-gray-700 rounded" />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[...Array(4)].map((_, i) => (
                        <div key={i} className="h-36 bg-gray-100 dark:bg-gray-800 rounded-xl" />
                    ))}
                </div>
            </Card>
        );
    }

    if (isError || !sloRes) {
        return (
            <Card className="p-6">
                <p className="text-sm text-gray-500 dark:text-gray-400">SLO metrics unavailable.</p>
            </Card>
        );
    }

    const { sloCompliance, throughput, resolutionDistribution, reopenRate, openBacklog, serviceHealth } = sloRes;
    const priorities = ['Critical', 'High', 'Medium', 'Low'];

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                        <Activity className="w-5 h-5 text-primary-600" />
                        Service Level Objectives
                    </h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        Last {days} days · Error budget & compliance per priority tier
                    </p>
                </div>
                <CircuitBreakerStatus breakers={serviceHealth} />
            </div>

            {/* SLO Cards per priority */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {priorities.map((p) => (
                    sloCompliance[p] && (
                        <SLOCard key={p} priority={p} data={sloCompliance[p]} />
                    )
                ))}
            </div>

            {/* Throughput chart */}
            {throughput?.length > 0 && (
                <Card className="p-5">
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                        <TrendingDown className="w-4 h-4 text-primary-500" />
                        Ticket Throughput — Created vs Resolved
                    </h3>
                    <ResponsiveContainer width="100%" height={200}>
                        <AreaChart data={throughput} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                            <defs>
                                <linearGradient id="gCreated" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                                </linearGradient>
                                <linearGradient id="gResolved" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} />
                                    <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(156,163,175,0.2)" />
                            <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d) => d.slice(5)} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip
                                contentStyle={{ fontSize: 12, borderRadius: 8 }}
                                formatter={(v, name) => [v, name === 'created' ? 'Created' : 'Resolved']}
                            />
                            <Area type="monotone" dataKey="created" stroke="#6366f1" fill="url(#gCreated)" strokeWidth={2} dot={false} />
                            <Area type="monotone" dataKey="resolved" stroke="#22c55e" fill="url(#gResolved)" strokeWidth={2} dot={false} />
                        </AreaChart>
                    </ResponsiveContainer>
                </Card>
            )}

            {/* Resolution time + quality stats */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                    { label: 'p50 Resolution', value: `${resolutionDistribution?.p50 ?? '—'}h`, icon: Clock, desc: 'Median resolution time' },
                    { label: 'p90 Resolution', value: `${resolutionDistribution?.p90 ?? '—'}h`, icon: Clock, desc: '90th percentile' },
                    { label: 'Reopen Rate', value: `${reopenRate ?? '—'}%`, icon: Zap, desc: 'Tickets reopened after resolve' },
                ].map(({ label, value, icon: Icon, desc }) => (
                    <Card key={label} className="p-4 flex items-start gap-3">
                        <div className="p-2 rounded-lg bg-primary-50 dark:bg-primary-900/20">
                            <Icon className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                        </div>
                        <div>
                            <p className="text-xl font-bold text-gray-900 dark:text-white">{value}</p>
                            <p className="text-xs font-medium text-gray-700 dark:text-gray-300">{label}</p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">{desc}</p>
                        </div>
                    </Card>
                ))}
            </div>

            {/* Open backlog by priority */}
            {openBacklog && Object.keys(openBacklog).length > 0 && (
                <Card className="p-5">
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-4">Open Backlog by Priority</h3>
                    <ResponsiveContainer width="100%" height={120}>
                        <BarChart
                            data={priorities.filter(p => openBacklog[p] != null).map(p => ({ priority: p, count: openBacklog[p] || 0 }))}
                            margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
                        >
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(156,163,175,0.2)" />
                            <XAxis dataKey="priority" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                            <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                                {priorities.map((p) => (
                                    <Cell key={p} fill={PRIORITY_COLORS[p]} />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                </Card>
            )}
        </div>
    );
}
