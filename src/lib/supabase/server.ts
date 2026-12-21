import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { getSupabaseEnv } from './config';

/**
 * Серверный клиент Supabase для Server Components, Server Actions и Route Handlers.
 * Работает с сессией пользователя (JWT в cookie) и anon key — RLS применяется.
 * Никогда не использовать здесь service_role.
 */
export function createClient() {
  const { url, key } = getSupabaseEnv();
  const cookieStore = cookies();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Вызов из Server Component: обновить cookie может только middleware.
        }
      },
    },
  });
}

/** Возвращает текущего пользователя Auth либо null. */
export async function getAuthUser() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}
