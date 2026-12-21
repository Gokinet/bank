import type { Metadata } from 'next';

import { AuthHeader } from '@/components/auth-header';
import { LoginForm } from '@/components/auth/login-form';

export const metadata: Metadata = {
  title: 'Вход',
};

export default function LoginPage() {
  return (
    <>
      <AuthHeader title="Вход в Димс Банк" subtitle="Войдите по логину и паролю. Электронная почта не нужна." />

      <div className="surface p-5">
        <LoginForm />
      </div>

      <details className="surface group mt-4 px-4 py-3 text-sm open:pb-4">
        <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-foreground/80 [&::-webkit-details-marker]:hidden">
          Демо-аккаунты для проверки
          <span className="text-muted-foreground transition-transform group-open:rotate-180">▾</span>
        </summary>
        <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
          <li>
            <code className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-foreground">admin</code> /{' '}
            <code className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-foreground">admin12345</code> — администратор
            (ID 0)
          </li>
          <li>
            <code className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-foreground">ivan</code> /{' '}
            <code className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-foreground">ivan12345</code> — гражданин,
            5 000,00 D₽ (ID 1)
          </li>
          <li>
            <code className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-foreground">petr</code> /{' '}
            <code className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-foreground">petr12345</code> — неподтверждённый,
            1 250,00 D₽ (ID 2)
          </li>
        </ul>
      </details>

      <p className="mt-6 text-center text-[11px] leading-relaxed text-muted-foreground">
        Демо-проект. Реальные деньги не используются.
      </p>
    </>
  );
}
