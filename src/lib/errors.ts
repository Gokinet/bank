/** Человекочитаемые сообщения об ошибках Supabase / RPC. */

const CYRILLIC = /[а-яё]/i;

interface SupabaseLikeError {
  message?: string;
  code?: string;
  status?: number;
}

const AUTH_ERROR_MAP: Record<string, string> = {
  'Invalid login credentials': 'Неверный логин или пароль',
  'Invalid credentials': 'Неверный логин или пароль',
  'User already registered': 'Этот логин уже занят',
  'User already exists': 'Этот логин уже занят',
  'Email address already registered': 'Этот логин уже занят',
  'Password should be at least 8 characters': 'Пароль должен содержать минимум 8 символов',
  'Password should be at least 6 characters': 'Пароль должен содержать минимум 8 символов',
  'Signups not allowed for this instance': 'Регистрация временно закрыта',
  'Email signups are disabled': 'Регистрация временно закрыта',
  'Anonymous sign-ins are disabled': 'Регистрация временно закрыта',
  'Email not confirmed': 'Неверный логин или пароль',
  'User is banned': 'Аккаунт заблокирован',
  'Too many requests': 'Слишком много попыток. Попробуйте немного позже',
  'Request rate limit reached': 'Слишком много попыток. Попробуйте немного позже',
};

const NETWORK_ERROR = 'Нет соединения с сервером. Проверьте подключение к интернету и попробуйте ещё раз.';
const GENERIC_ERROR = 'Что-то пошло не так. Попробуйте ещё раз.';

function asError(error: unknown): SupabaseLikeError {
  if (!error) return {};
  if (typeof error === 'string') return { message: error };
  if (error instanceof Error) return { message: error.message, code: (error as Error & { code?: string }).code };
  return error as SupabaseLikeError;
}

/** Ошибка входа всегда нейтральна: «Неверный логин или пароль». */
export function neutralLoginError(): string {
  return 'Неверный логин или пароль';
}

/** Ошибки auth (регистрация и т.п.). */
export function mapAuthError(error: unknown): string {
  const e = asError(error);
  const message = e.message ?? '';

  if (/failed to fetch|networkerror|fetch failed|load failed|econnrefused|timeout/i.test(message)) {
    return NETWORK_ERROR;
  }
  if (AUTH_ERROR_MAP[message]) return AUTH_ERROR_MAP[message];
  if (/already registered|already exists/i.test(message)) return 'Этот логин уже занят';
  if (/rate limit|too many/i.test(message)) return 'Слишком много попыток. Попробуйте немного позже';
  if (/invalid login credentials/i.test(message)) return neutralLoginError();
  if (CYRILLIC.test(message)) return message;
  return GENERIC_ERROR;
}

/**
 * Ошибки RPC. Бизнес-ошибки наши функции поднимают на русском (errcode P0001),
 * поэтому их текст можно показывать как есть. Всё остальное — обобщаем.
 */
export function mapRpcError(error: unknown): string {
  const e = asError(error);
  const message = e.message ?? '';

  if (/failed to fetch|networkerror|fetch failed|load failed|econnrefused|timeout/i.test(message)) {
    return NETWORK_ERROR;
  }
  // P0001 — raise exception из наших функций (тексты на русском).
  if (e.code === 'P0001' && CYRILLIC.test(message)) return message;
  // 42501 — insufficient_privilege из require_admin().
  if (e.code === '42501' && CYRILLIC.test(message)) return message;
  // PostgREST иногда оборачивает текст исключения в подробности.
  if (CYRILLIC.test(message) && !/schema|relation|column|syntax|permission denied/i.test(message)) {
    return message;
  }
  // Check constraint (например, balance >= 0) — подстраховка на случай гонок.
  if (e.code === '23514') return 'Операция нарушает ограничения банка';
  return GENERIC_ERROR;
}

export { NETWORK_ERROR, GENERIC_ERROR };
