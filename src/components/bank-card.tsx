'use client';

import { Check, Copy, Eye, EyeOff, Nfc } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { groupCard, maskCard } from '@/lib/format';
import { cn } from '@/lib/utils';

interface BankCardProps {
  cardNumber: string;
  holder: string;
  className?: string;
}

/**
 * Банковская карта: по умолчанию номер замаскирован (1234 •••• •••• 5678).
 * Кнопки «Показать/Скрыть» и «Копировать».
 */
export function BankCard({ cardNumber, holder, className }: BankCardProps) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function copyCardNumber() {
    try {
      await navigator.clipboard.writeText(cardNumber);
      setCopied(true);
      toast.success('Номер карты скопирован');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Не удалось скопировать номер. Скопируйте его вручную.');
    }
  }

  return (
    <div className={cn('bank-card', className)}>
      <div className="relative z-10 flex items-start justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-emerald-100/80">Димс Банк</p>
          <p className="mt-1 text-[11px] text-emerald-50/55">дебетовая карта</p>
        </div>
        <span className="text-xl font-black italic tracking-tight text-white/95">
          D<span className="text-emerald-300">₽</span>
        </span>
      </div>

      <div className="relative z-10 mt-6 flex items-center gap-3">
        <div className="bank-card-chip" aria-hidden="true" />
        <Nfc className="size-5 rotate-90 text-white/45" aria-hidden="true" />
      </div>

      <button
        type="button"
        onClick={() => setRevealed((v) => !v)}
        aria-label={revealed ? 'Скрыть номер карты' : 'Показать номер карты'}
        title={revealed ? 'Нажмите, чтобы скрыть номер' : 'Нажмите, чтобы показать номер'}
        className="amount relative z-10 mt-5 block w-full whitespace-nowrap text-left font-mono text-[21px] font-medium tracking-[0.06em] text-white/95 transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/60 rounded-lg"
      >
        {revealed ? groupCard(cardNumber) : maskCard(cardNumber)}
      </button>

      <div className="relative z-10 mt-5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[9px] font-medium uppercase tracking-[0.18em] text-white/45">Держатель</p>
          <p className="mt-0.5 truncate text-[13px] font-medium uppercase tracking-wide text-white/90">{holder}</p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            aria-label={revealed ? 'Скрыть номер карты' : 'Показать номер карты'}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white/90 backdrop-blur transition-colors hover:bg-white/20"
          >
            {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            <span className="hidden min-[380px]:inline">{revealed ? 'Скрыть' : 'Показать'}</span>
          </button>
          <button
            type="button"
            onClick={copyCardNumber}
            aria-label="Копировать номер карты"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white/90 backdrop-blur transition-colors hover:bg-white/20"
          >
            {copied ? <Check className="size-3.5 text-emerald-300" /> : <Copy className="size-3.5" />}
            <span className="hidden min-[380px]:inline">{copied ? 'Скопировано' : 'Копировать'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
