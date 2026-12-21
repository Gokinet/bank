'use client';

import Link from 'next/link';
import { useFormState } from 'react-dom';

import { loginAction, type AuthFormState } from '@/app/actions/auth';
import { FormError } from '@/components/form-error';
import { PasswordInput } from '@/components/password-input';
import { SubmitButton } from '@/components/submit-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const initialState: AuthFormState = { error: null };

export function LoginForm() {
  const [state, formAction] = useFormState(loginAction, initialState);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormError message={state?.error} />

      <div className="space-y-1.5">
        <Label htmlFor="login">Логин</Label>
        <Input
          id="login"
          name="login"
          placeholder="ivan"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={20}
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password">Пароль</Label>
        <PasswordInput
          id="password"
          name="password"
          placeholder="••••••••"
          autoComplete="current-password"
          maxLength={72}
          required
        />
      </div>

      <SubmitButton className="mt-2 w-full" size="lg">
        Войти
      </SubmitButton>

      <p className="pt-1 text-center text-sm text-muted-foreground">
        Нет аккаунта?{' '}
        <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
          Зарегистрироваться
        </Link>
      </p>
    </form>
  );
}
