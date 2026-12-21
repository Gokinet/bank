'use server';

import { redirect } from 'next/navigation';

import { mapAuthError, neutralLoginError, NETWORK_ERROR } from '@/lib/errors';
import { formText } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import {
  loginToEmail,
  normalizeLogin,
  validateFullName,
  validateLogin,
  validatePassword,
} from '@/lib/validation';

export type AuthFormState = { error: string | null };

const isNetworkError = (message: string) =>
  /failed to fetch|networkerror|fetch failed|load failed/i.test(message);

/** Вход по логину и паролю. Ошибки — только нейтральные. */
export async function loginAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const login = normalizeLogin(formText(formData.get('login')));
  const rawPassword = formData.get('password');
  const password = typeof rawPassword === 'string' ? rawPassword : '';

  if (!login || !password) {
    return { error: 'Введите логин и пароль' };
  }

  const supabase = createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: loginToEmail(login),
    password,
  });

  if (error) {
    if (isNetworkError(error.message)) return { error: NETWORK_ERROR };
    if (error.status === 429) return { error: mapAuthError(error) };
    // Любая ошибка учётных данных — одинаковая формулировка.
    return { error: neutralLoginError() };
  }

  redirect('/');
}

/** Регистрация: логин, пароль, повтор пароля, ФИО. Почта не запрашивается. */
export async function registerAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const login = normalizeLogin(formText(formData.get('login')));
  const fullName = formText(formData.get('full_name')).replace(/\s+/g, ' ');
  const rawPassword = formData.get('password');
  const rawConfirm = formData.get('confirm');
  const password = typeof rawPassword === 'string' ? rawPassword : '';
  const confirm = typeof rawConfirm === 'string' ? rawConfirm : '';

  const loginError = validateLogin(login);
  if (loginError) return { error: loginError };

  const nameError = validateFullName(fullName);
  if (nameError) return { error: nameError };

  const passwordError = validatePassword(password);
  if (passwordError) return { error: passwordError };

  if (password !== confirm) return { error: 'Пароли не совпадают' };

  const supabase = createClient();
  const { data, error } = await supabase.auth.signUp({
    email: loginToEmail(login),
    password,
    options: {
      // Триггер handle_new_user берёт отсюда только login и full_name.
      // Роль и статус назначаются на сервере БД, а не клиентом.
      data: { login, full_name: fullName },
    },
  });

  if (error) {
    if (/database error saving new user/i.test(error.message)) {
      return { error: 'Не удалось создать аккаунт: возможно, логин уже занят' };
    }
    return { error: mapAuthError(error) };
  }

  // При включённом подтверждении email Supabase не выдаёт сессию, а для
  // существующего email возвращает «пустого» пользователя без identities.
  if (!data.session) {
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { error: 'Этот логин уже занят' };
    }
    return {
      error:
        'Аккаунт создан, но вход не выполнен. В Supabase Auth должно быть отключено подтверждение email (Authentication → Providers → Email → Confirm email → OFF).',
    };
  }

  redirect('/');
}

/** Выход из аккаунта. */
export async function logoutAction(): Promise<void> {
  const supabase = createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
