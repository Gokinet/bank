import type { Metadata } from 'next';
import { Info } from 'lucide-react';

import { AuthHeader } from '@/components/auth-header';
import { RegisterForm } from '@/components/auth/register-form';

export const metadata: Metadata = {
  title: 'Регистрация',
};

export default function RegisterPage() {
  return (
    <>
      <AuthHeader
        title="Создание аккаунта"
        subtitle="Логин, пароль и ФИО. Почта не требуется — она генерируется автоматически."
      />

      <div className="surface p-5">
        <RegisterForm />
      </div>

      <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-sky-400/15 bg-sky-400/[0.06] px-4 py-3 text-xs leading-relaxed text-sky-100/80">
        <Info className="mt-0.5 size-4 shrink-0 text-sky-300" />
        <p>
          Новый аккаунт получает статус{' '}
          <span className="rounded-md bg-zinc-500/25 px-1.5 py-0.5 font-medium text-zinc-200">неподтверждённый</span>.
          Сразу доступны переводы; кредиты и вклады откроются после подтверждения статуса администратором.
        </p>
      </div>
    </>
  );
}
