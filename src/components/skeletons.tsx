import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

/** Скелетоны экранов, показываются во время загрузки данных (loading.tsx). */

export function PageHeaderSkeleton() {
  return (
    <div className="mb-5 space-y-2">
      <Skeleton className="h-7 w-44" />
      <Skeleton className="h-4 w-64 max-w-full" />
    </div>
  );
}

function RowSkeleton() {
  return (
    <div className="flex items-center gap-3">
      <Skeleton className="size-10 shrink-0 rounded-2xl" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-3.5 w-32" />
        <Skeleton className="h-3 w-24" />
      </div>
      <div className="space-y-2">
        <Skeleton className="ml-auto h-3.5 w-24" />
        <Skeleton className="ml-auto h-3 w-20" />
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Загрузка данных">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-7 w-48" />
        </div>
        <Skeleton className="h-7 w-32 rounded-full" />
      </div>

      <Skeleton className="h-[200px] w-full rounded-[1.6rem]" />

      <Card className="space-y-5 p-5">
        <div className="space-y-2.5">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-3 w-28" />
        </div>
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[78px] rounded-2xl" />
          ))}
        </div>
      </Card>

      <div className="space-y-2.5">
        <Skeleton className="ml-1 h-5 w-44" />
        <Card className="space-y-4 p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <RowSkeleton key={i} />
          ))}
        </Card>
      </div>
    </div>
  );
}

export function FormSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="animate-fade-in" aria-busy="true" aria-label="Загрузка данных">
      <PageHeaderSkeleton />
      <Card className="space-y-5 p-5">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-12 w-full rounded-2xl" />
          </div>
        ))}
        <Skeleton className="h-14 w-full rounded-2xl" />
      </Card>
    </div>
  );
}

export function HistorySkeleton() {
  return (
    <div className="animate-fade-in" aria-busy="true" aria-label="Загрузка операций">
      <PageHeaderSkeleton />

      <div className="mb-4 flex gap-1.5 overflow-hidden">
        {[64, 88, 104, 78, 92].map((width, i) => (
          <Skeleton key={i} className="h-9 shrink-0 rounded-full" style={{ width }} />
        ))}
      </div>

      <div className="mb-2.5 flex justify-between px-1">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-3 w-24" />
      </div>

      <Card className="space-y-4 p-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <RowSkeleton key={i} />
        ))}
      </Card>
    </div>
  );
}

export function AdminSkeleton() {
  return (
    <div className="animate-fade-in space-y-5" aria-busy="true" aria-label="Загрузка админ-панели">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-56" />
        </div>
        <Skeleton className="h-7 w-20 rounded-full" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[104px] rounded-3xl" />
        ))}
      </div>

      <Card className="space-y-4 p-5">
        <Skeleton className="h-4 w-44" />
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-12 rounded-2xl" />
          <Skeleton className="h-12 rounded-2xl" />
        </div>
        <Skeleton className="h-12 w-full rounded-2xl" />
      </Card>

      <Card className="space-y-4 p-4">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-11 w-full rounded-2xl" />
        {Array.from({ length: 4 }).map((_, i) => (
          <RowSkeleton key={i} />
        ))}
      </Card>
    </div>
  );
}
