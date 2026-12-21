import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Вход',
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="app-backdrop" aria-hidden="true" />
      <div className="w-full max-w-sm animate-slide-up">{children}</div>
    </div>
  );
}
