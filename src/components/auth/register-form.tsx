'use client';

import Link from 'next/link';
import { useFormState } from 'react-dom';

import { registerAction, type AuthFormState } from '@/app/actions/auth';
import { FormError } from '@/components/form-error';
import { PasswordInput } from '@/components/password-input';
import { SubmitButton } from '@/components/submit-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FULL_NAME_MAX, LOGIN_MAX, LOGIN_MIN, PASSWORD_MIN } from '@/lib/validation';

const initialState: AuthFormState = { error: null };

export function RegisterForm() {
  const [state, formAction] = useFormState(registerAction, initialState);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormError message={state?.error} />

      <div className="space-y-1.5">
        <Label htmlFor="login">Логин</Label>
        <Input
          id="login"
          name="login"
          placeholder="ivan_2026"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          minLength={LOGIN_MIN}
          maxLength={LOGIN_MAX}
          pattern="[a-zA-Z0-9_]+"
          aria-describedby="login-hint"
          required
        />
        <p id="login-hint" className="text-xs leading-relaxed text-muted-foreground">
          От {LOGIN_MIN} до {LOGIN_MAX} символов: латинские буквы a–z, цифры и «_». Регистр не важен.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="full_name">ФИО</Label>
        <Input
          id="full_name"
          name="full_name"
          placeholder="Иван Петров"
          autoComplete="name"
          maxLength={FULL_NAME_MAX}
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password">Пароль</Label>
        <PasswordInput
          id="password"
          name="password"
          placeholder={`Минимум ${PASSWORD_MIN} символов`}
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          maxLength={72}
          aria-describedby="password-hint"
          required
        />
        <p id="password-hint" className="text-xs text-muted-foreground">
          Не короче {PASSWORD_MIN} символов.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="confirm">Повторите пароль</Label>
        <PasswordInput
          id="confirm"
          name="confirm"
          placeholder="Ещё раз"
          autoComplete="new-password"
          maxLength={72}
          required
        />
      </div>

      <SubmitButton className="mt-2 w-full" size="lg">
        Создать аккаунт
      </SubmitButton>

      <p className="pt-1 text-center text-sm text-muted-foreground">
        Уже есть аккаунт?{' '}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Войти
        </Link>
      </p>
    </form>
  );
}
