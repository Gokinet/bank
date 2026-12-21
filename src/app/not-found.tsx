import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Страница не найдена',
};

export default function NotFound() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-5 text-center">
      <div className="app-backdrop" aria-hidden="true" />
      <div className="surface w-full max-w-sm p-6">
        <p className="text-5xl font-black tracking-tight text-primary/80">404</p>
        <h1 className="mt-3 text-lg font-semibold tracking-tight">Страница не найдена</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Возможно, ссылка устарела или в адресе опечатка.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-2xl bg-gradient-to-b from-emerald-300 to-emerald-500 px-5 text-sm font-semibold text-emerald-950"
        >
          На главную
        </Link>
      </div>
    </div>
  );
}
