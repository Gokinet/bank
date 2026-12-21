import type { ReactNode } from 'react';

/** Шапка экранов входа и регистрации. */
export function AuthHeader({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-col items-center text-center">
      <div className="mb-4 flex size-16 items-center justify-center rounded-[22px] bg-gradient-to-br from-emerald-300 to-emerald-600 text-2xl font-black text-emerald-950 shadow-[0_20px_50px_-20px_rgba(16,185,129,0.9)]">
        D
      </div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-emerald-300/80">Димс Банк</p>
      <h1 className="mt-2 text-[26px] font-semibold leading-tight tracking-tight text-balance">{title}</h1>
      {subtitle ? <p className="mt-2 max-w-[320px] text-sm leading-relaxed text-muted-foreground">{subtitle}</p> : null}
    </div>
  );
}
