/** Чтение обязательных переменных окружения Supabase (только сервер). */
export function getSupabaseEnv(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      'Не заданы NEXT_PUBLIC_SUPABASE_URL и/или NEXT_PUBLIC_SUPABASE_ANON_KEY. ' +
        'Скопируйте .env.example в .env.local и укажите значения из Supabase Dashboard → Project Settings → API.',
    );
  }
  return { url, key };
}
