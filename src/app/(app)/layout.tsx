import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { logoutAction } from '@/app/actions/auth';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/server';
import type { Profile } from '@/lib/types';

// Все страницы приложения читают сессию и данные из Supabase — рендерим на каждый запрос.
export const dynamic = 'force-dynamic';

/**
 * Layout авторизованной части приложения.
 * Сессию проверяем на сервере (getUser валидирует JWT), профиль читаем под RLS.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data } = await supabase.from('profiles').select('*').eq('auth_user_id', user.id).maybeSingle();
  const profile = data as Profile | null;

  // Профиль создаётся триггером on_auth_user_created. Если его нет — миграции
  // не применены или триггер не сработал: показываем понятный экран, а не цикл редиректов.
  if (!profile) {
    return (
      <div className="relative flex min-h-dvh flex-col items-center justify-center px-5">
        <div className="app-backdrop" aria-hidden="true" />
        <div className="surface w-full max-w-sm p-6 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-amber-400/10 text-2xl">!</div>
          <h1 className="text-lg font-semibold">Профиль не найден</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Аккаунт существует, но профиль не создан. Убедитесь, что SQL-миграции применены к проекту Supabase
            (триггер <code className="rounded bg-white/[0.06] px-1">on_auth_user_created</code>).
          </p>
          <form action={logoutAction} className="mt-5">
            <Button type="submit" className="w-full">
              Выйти
            </Button>
          </form>
        </div>
      </div>
    );
  }

  return <AppShell profile={profile}>{children}</AppShell>;
}
