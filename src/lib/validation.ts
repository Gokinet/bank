export const LOGIN_MIN = 3;
export const LOGIN_MAX = 20;
export const PASSWORD_MIN = 8;
export const FULL_NAME_MIN = 2;
export const FULL_NAME_MAX = 100;
export const COMMENT_MAX = 140;

/** Логин: 3–20 символов, только a-z, 0-9, _. Регистронезависимый. */
export const LOGIN_REGEX = /^[a-z0-9_]{3,20}$/;

export const EMAIL_DOMAIN = 'bank.local';

/** Приводит логин к каноническому виду: нижний регистр, без пробелов. */
export function normalizeLogin(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Служебный email для Supabase Auth: <login>@bank.local */
export function loginToEmail(login: string): string {
  return `${normalizeLogin(login)}@${EMAIL_DOMAIN}`;
}

/** Возвращает текст ошибки или null, если логин корректен. */
export function validateLogin(login: string): string | null {
  if (!login) return 'Введите логин';
  if (login.length < LOGIN_MIN || login.length > LOGIN_MAX) {
    return `Логин должен быть от ${LOGIN_MIN} до ${LOGIN_MAX} символов`;
  }
  if (!LOGIN_REGEX.test(login)) {
    return 'Логин может содержать только латинские буквы a–z, цифры и символ _';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return 'Введите пароль';
  if (password.length < PASSWORD_MIN) return `Пароль должен содержать минимум ${PASSWORD_MIN} символов`;
  if (password.length > 72) return 'Пароль слишком длинный (максимум 72 символа)';
  return null;
}

export function validateFullName(fullName: string): string | null {
  if (!fullName) return 'Укажите ФИО';
  if (fullName.length < FULL_NAME_MIN) return 'ФИО слишком короткое';
  if (fullName.length > FULL_NAME_MAX) return 'ФИО слишком длинное (максимум 100 символов)';
  return null;
}
