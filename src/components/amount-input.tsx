'use client';

import { Input } from '@/components/ui/input';
import { CURRENCY_SYMBOL, sanitizeAmountInput } from '@/lib/format';
import { cn } from '@/lib/utils';

interface AmountInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  'aria-describedby'?: string;
  'aria-label'?: string;
}

/**
 * Поле ввода суммы: внутри только число, символ валюты D₽ — суффиксом справа.
 * Разрешены цифры и один разделитель (точка или запятая), не более 2 знаков после.
 */
export function AmountInput({ id, value, onChange, placeholder = '0.00', disabled, className, ...rest }: AmountInputProps) {
  return (
    <div className="relative">
      <Input
        id={id}
        name={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(sanitizeAmountInput(e.target.value))}
        className={cn('amount h-14 rounded-2xl pr-14 text-[22px] font-semibold', className)}
        {...rest}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-base font-medium text-muted-foreground"
      >
        {CURRENCY_SYMBOL}
      </span>
    </div>
  );
}
