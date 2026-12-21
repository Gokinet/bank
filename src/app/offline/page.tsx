import type { Metadata } from 'next';
import { WifiOff } from 'lucide-react';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Нет подключения',
};

export default function OfflinePage() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <div className="app-backdrop" aria-hidden="true" />
      <div className="surface flex w-full max-w-sm flex-col items-center px-6 py-8">
        <div className="mb-4 flex size-16 items-center justify-center rounded-3xl bg-white/[0.05] text-muted-foreground">
          <WifiOff className="size-7" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Нет подключения к интернету</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Димс Банк не может связаться с сервером. Проверьте соединение — как только сеть появится, данные обновятся
          автоматически.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-12 items-center justify-center rounded-2xl bg-gradient-to-b from-emerald-300 to-emerald-500 px-6 text-sm font-semibold text-emerald-950"
        >
          Повторить
        </Link>
      </div>
    </div>
  );
}
