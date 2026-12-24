import { cn } from '../../lib/utils';

export default function Card({
    children,
    className = '',
    clickable = false,
    onClick,
    hover,
    glassmorphism,
    ...props
}) {
    return (
        <div
            className={cn(
                'rounded-lg bg-white dark:bg-dark-surface border border-gray-200 dark:border-dark-border',
                clickable && 'cursor-pointer hover:border-gray-300 dark:hover:border-gray-600 transition-colors',
                className
            )}
            onClick={onClick}
            {...props}
        >
            {children}
        </div>
    );
}
