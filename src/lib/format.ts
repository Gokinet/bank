/**
 * Единый формат денег в интерфейсе: `1 250,00 D₽`
 *   * пробел — разделитель тысяч;
 *   * запятая — десятичный разделитель (см. «Критерии приёмки» и экраны ТЗ);
 *   * символ валюты D₽ пишется после числа;
 *   * в базе хранится только число numeric(14,2), без символа.
 *
 * Если нужен формат с точкой (`1 250.00 D₽`), достаточно поменять
 * DECIMAL_SEPARATOR на '.' — все экраны используют эти функции.
 */
export const CURRENCY_SYMBOL = 'D₽';
export const DECIMAL_SEPARATOR = ',';
export const THOUSANDS_SEPARATOR = ' ';

/** Часовой пояс, в котором отображаются даты операций. */
export const DISPLAY_TIME_ZONE = 'Europe/Moscow';

type Numeric = number | string | null | undefined;

function toFiniteNumber(value: Numeric): number {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

/** Округление half-up до копеек (без ошибок плавающей точки вроде 1.005). */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface NumberFormatOptions {
  minFractionDigits?: number;
  maxFractionDigits?: number;
}

/** Число без символа валюты: 1250 -> «1 250,00». */
export function formatNumber(value: Numeric, options: NumberFormatOptions = {}): string {
  const { minFractionDigits = 2, maxFractionDigits = 2 } = options;
  const n = toFiniteNumber(value);
  const negative = n < 0;
  const fixed = Math.abs(n).toFixed(Math.min(Math.max(maxFractionDigits, 0), 6));
  let [intPart, fracPart = ''] = fixed.split('.');

  // Убираем лишние нули, если maxFractionDigits > minFractionDigits.
  while (fracPart.length > minFractionDigits && fracPart.endsWith('0')) {
    fracPart = fracPart.slice(0, -1);
  }
  if (fracPart.length < minFractionDigits) {
    fracPart = fracPart.padEnd(minFractionDigits, '0');
  }

  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS_SEPARATOR);
  const sign = negative && (Number(intPart) > 0 || Number(fracPart || '0') > 0) ? '−' : '';
  return `${sign}${grouped}${fracPart ? DECIMAL_SEPARATOR + fracPart : ''}`;
}

/** Денежная сумма: 1250 -> «1 250,00 D₽». */
export function formatDims(value: Numeric): string {
  return `${formatNumber(value, { minFractionDigits: 2, maxFractionDigits: 2 })} ${CURRENCY_SYMBOL}`;
}

/** Сумма со знаком: +1 250,00 D₽ / −1 250,00 D₽. */
export function formatSignedDims(value: Numeric): string {
  const n = toFiniteNumber(value);
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${formatDims(Math.abs(n))}`;
}

/** Ставка: 20 -> «20%», 8.5 -> «8,5%». */
export function formatRate(value: Numeric): string {
  return `${formatNumber(value, { minFractionDigits: 0, maxFractionDigits: 2 })}%`;
}

/** Поле ввода суммы: только число (целая часть и до 2 знаков после точки/запятой). */
export function sanitizeAmountInput(raw: string): string {
  let s = raw.replace(/\s+/g, '').replace(',', '.');
  s = s.replace(/[^\d.]/g, '');
  const firstDot = s.indexOf('.');
  if (firstDot !== -1) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '');
  }
  if (s.startsWith('.')) s = '0' + s;
  if (s.startsWith('0') && s.length > 1 && s[1] !== '.') s = s.replace(/^0+/, '') || '0';
  const [intPart, fracPart] = s.split('.');
  const intLimited = (intPart || '').slice(0, 12);
  if (fracPart === undefined) return intLimited;
  return `${intLimited || '0'}.${fracPart.slice(0, 2)}`;
}

/**
 * Разбор суммы из поля ввода. Возвращает число с 2 знаками или null,
 * если строка не является корректной суммой (в т.ч. с >2 знаками после запятой).
 */
export function parseAmount(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const s = raw.trim().replace(/[\s\u00A0_]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return roundMoney(n);
}

/** Маска карты: «1234 •••• •••• 5678». */
export function maskCard(cardNumber: string): string {
  const digits = cardNumber.replace(/\D/g, '');
  if (digits.length < 8) return '•••• •••• •••• ••••';
  return `${digits.slice(0, 4)} •••• •••• ${digits.slice(-4)}`;
}

/** Группировка номера карты: «1234 5678 9012 3456». */
export function groupCard(cardNumber: string): string {
  return cardNumber.replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim();
}

/** Дата и время операции: «21.12.2026, 14:05». */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone: DISPLAY_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}.${get('month')}.${get('year')}, ${get('hour')}:${get('minute')}`;
}

/** Только дата: «21.12.2026». */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: DISPLAY_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

/** Склонение слова «димс»: 1 димс, 2 димса, 5 димсов. */
export function pluralDims(count: number): string {
  const n = Math.abs(Math.trunc(count));
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'димс';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'димса';
  return 'димсов';
}

/** «1 димс», «2 димса», «5 димсов» — с числом в формате интерфейса. */
export function dimsLabel(count: Numeric): string {
  const n = toFiniteNumber(count);
  return `${formatNumber(n, { minFractionDigits: 0, maxFractionDigits: 2 })} ${pluralDims(n)}`;
}

/** Текст из поля формы: обрезает пробелы, пустое -> ''. */
export function formText(value: FormDataEntryValue | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}
