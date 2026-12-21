import type { LucideIcon } from 'lucide-react';
import { Clock3, Globe2, ShieldCheck } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import type { UserStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

const STATUS_VARIANT: Record<UserStatus, 'unverified' | 'citizen' | 'foreigner'> = {
  'неподтверждённый': 'unverified',
  'гражданин': 'citizen',
  'иностранец': 'foreigner',
};

const STATUS_ICON: Record<UserStatus, LucideIcon> = {
  'неподтверждённый': Clock3,
  'гражданин': ShieldCheck,
  'иностранец': Globe2,
};

/**
 * Бейдж статуса пользователя:
 *   неподтверждённый — серый, гражданин — зелёный, иностранец — синий.
 */
export function StatusBadge({ status, className }: { status: UserStatus; className?: string }) {
  const Icon = STATUS_ICON[status] ?? Clock3;
  return (
    <Badge variant={STATUS_VARIANT[status] ?? 'unverified'} className={cn('py-1', className)}>
      <Icon />
      {status}
    </Badge>
  );
}
