import { AlertCircle } from 'lucide-react';

/** Блок ошибки формы (доступный: role="alert"). */
export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-2xl border border-rose-500/25 bg-rose-500/[0.09] px-3.5 py-3 text-sm leading-snug text-rose-200 animate-fade-in"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}
