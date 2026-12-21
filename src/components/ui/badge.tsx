import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium leading-none transition-colors [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary/15 text-primary',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        outline: 'border-white/10 text-foreground/80',
        destructive: 'border-transparent bg-rose-500/15 text-rose-300',
        // Статусы пользователя
        unverified: 'border-transparent bg-zinc-500/20 text-zinc-300',
        citizen: 'border-transparent bg-emerald-500/15 text-emerald-300',
        foreigner: 'border-transparent bg-sky-500/15 text-sky-300',
        // Прочее
        success: 'border-transparent bg-emerald-500/15 text-emerald-300',
        warning: 'border-transparent bg-amber-500/15 text-amber-300',
        info: 'border-transparent bg-sky-500/15 text-sky-300',
        admin: 'border-transparent bg-gradient-to-r from-amber-400/20 to-orange-400/20 text-amber-300',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
