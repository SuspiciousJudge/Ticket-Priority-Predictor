import { cn, getPriorityColor, getStatusColor } from '../../lib/utils';
import { X } from 'lucide-react';

export default function Badge({
    children,
    variant = 'default',
    type = null,
    value = null,
    dismissible = false,
    onDismiss,
    className = ''
}) {
    let colorClasses = '';

    if (type === 'priority' && value) {
        colorClasses = getPriorityColor(value);
    } else if (type === 'status' && value) {
        colorClasses = getStatusColor(value);
    } else {
        const variants = {
            default: 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700',
            primary: 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
            success: 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
            warning: 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
            danger:  'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800',
        };
        colorClasses = variants[variant] || variants.default;
    }

    return (
        <span className={cn(
            'inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium border',
            colorClasses,
            className
        )}>
            {children}
            {dismissible && (
                <button
                    onClick={(e) => { e.stopPropagation(); onDismiss?.(); }}
                    className="ml-0.5 hover:opacity-70 transition-opacity"
                >
                    <X className="w-3 h-3" />
                </button>
            )}
        </span>
    );
}
