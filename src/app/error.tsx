'use client';

import { RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Не логируем содержимое ошибок с потенциальными токенами/паролями — только digest.
    console.error('Ошибка приложения. digest:', error.digest ?? 'нет');
  }, [error]);

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-5">
      <div className="app-backdrop" aria-hidden="true" />
      <div className="surface w-full max-w-sm p-6 text-center">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-3xl bg-rose-500/10 text-2xl">⚠</div>
        <h1 className="text-lg font-semibold tracking-tight">Что-то пошло не так</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Не удалось загрузить данные. Проверьте подключение к интернету и попробуйте ещё раз. Если ошибка повторяется —
          убедитесь, что переменные окружения Supabase заданы (см. README).
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-emerald-300 to-emerald-500 px-5 text-sm font-semibold text-emerald-950"
          >
            <RotateCcw className="size-4" />
            Попробовать снова
          </button>
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-2xl border border-white/10 text-sm font-medium text-foreground/85"
          >
            На главную
          </Link>
        </div>
      </div>
    </div>
  );
}
