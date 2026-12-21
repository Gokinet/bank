import { LogOut, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { logoutAction } from '@/app/actions/auth';
import { BottomNav } from '@/components/bottom-nav';
import { Button } from '@/components/ui/button';
import type { Profile } from '@/lib/types';

/** Каркас авторизованной части приложения: шапка, контент, нижняя навигация. */
export function AppShell({ profile, children }: { profile: Profile; children: ReactNode }) {
  const isAdmin = profile.role === 'админ';

  return (
    <div className="relative min-h-dvh">
      <div className="app-backdrop" aria-hidden="true" />

      <header className="safe-top sticky top-0 z-30 border-b border-white/[0.04] bg-background/70 backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-full max-w-md items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
            <span className="flex size-8 items-center justify-center rounded-[10px] bg-gradient-to-br from-emerald-300 to-emerald-600 text-sm font-black text-emerald-950 shadow-[0_6px_18px_-6px_rgba(16,185,129,0.8)]">
              D
            </span>
            <span className="text-[15px] font-semibold tracking-tight">Димс Банк</span>
          </Link>

          <div className="flex items-center gap-1">
            {isAdmin ? (
              <Button asChild variant="ghost" size="icon" aria-label="Админ-панель" title="Админ-панель">
                <Link href="/admin">
                  <ShieldCheck className="text-amber-300" />
                </Link>
              </Button>
            ) : null}
            <span className="hidden max-w-[110px] truncate text-xs text-muted-foreground sm:block">
              @{profile.login}
            </span>
            <form action={logoutAction}>
              <Button variant="ghost" size="icon" type="submit" aria-label="Выйти" title="Выйти">
                <LogOut />
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md px-4 pb-nav pt-5">{children}</main>

      <BottomNav isAdmin={isAdmin} />
    </div>
  );
}
