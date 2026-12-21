'use server';

import { revalidatePath } from 'next/cache';

import { mapRpcError } from '@/lib/errors';
import { formatDims, parseAmount } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import type { ActionResult } from '@/lib/types';
import { COMMENT_MAX } from '@/lib/validation';

/**
 * Клиентские действия пользователя. Каждое действие вызывает SECURITY DEFINER RPC
 * с JWT пользователя — все бизнес-проверки и лимиты выполняются на сервере БД.
 * Проверки ниже нужны только для понятных сообщений об ошибках ввода.
 */

const SESSION_EXPIRED = 'Сессия истекла. Войдите снова.';

async function getAuthedClient() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, userId: user?.id ?? null };
}

function refreshApp() {
  revalidatePath('/', 'layout');
}

export interface TransferResult extends ActionResult {
  data?: { amount: number; toLogin: string; toName: string };
}

export async function transferAction(input: {
  recipient: string;
  amount: string;
  comment: string;
}): Promise<TransferResult> {
  const { supabase, userId } = await getAuthedClient();
  if (!userId) return { ok: false, error: SESSION_EXPIRED };

  const recipient = (input.recipient ?? '').trim();
  const comment = (input.comment ?? '').trim();
  const amount = parseAmount(input.amount);

  if (!recipient) return { ok: false, error: 'Укажите получателя: номер карты, логин или ID' };
  if (amount === null) return { ok: false, error: 'Введите корректную сумму (не более двух знаков после запятой)' };
  if (amount < 1) return { ok: false, error: 'Минимальная сумма перевода — 1.00 D₽' };
  if (comment.length > COMMENT_MAX) {
    return { ok: false, error: `Комментарий не должен превышать ${COMMENT_MAX} символов` };
  }

  const { data, error } = await supabase.rpc('transfer', {
    p_recipient: recipient,
    p_amount: amount,
    p_comment: comment || null,
  });

  if (error) return { ok: false, error: mapRpcError(error) };

  const result = data as { amount: number | string; to_login: string; to_name: string };
  refreshApp();

  return {
    ok: true,
    message: `Перевод выполнен: ${result.to_name} (@${result.to_login})`,
    data: {
      amount: Number(result.amount),
      toLogin: result.to_login,
      toName: result.to_name,
    },
  };
}

export async function takeLoanAction(amountRaw: string): Promise<ActionResult> {
  const { supabase, userId } = await getAuthedClient();
  if (!userId) return { ok: false, error: SESSION_EXPIRED };

  const amount = parseAmount(amountRaw);
  if (amount === null) return { ok: false, error: 'Введите корректную сумму кредита' };

  const { data, error } = await supabase.rpc('take_loan', { p_amount: amount });
  if (error) return { ok: false, error: mapRpcError(error) };

  const result = data as { loan_id: number };
  refreshApp();
  return { ok: true, message: `Кредит #${result.loan_id} выдан, димсы зачислены на баланс` };
}

export async function repayLoanAction(amountRaw: string): Promise<ActionResult> {
  const { supabase, userId } = await getAuthedClient();
  if (!userId) return { ok: false, error: SESSION_EXPIRED };

  const amount = parseAmount(amountRaw);
  if (amount === null) return { ok: false, error: 'Введите корректную сумму погашения' };

  const { data, error } = await supabase.rpc('repay_loan', { p_amount: amount });
  if (error) return { ok: false, error: mapRpcError(error) };

  const result = data as { paid: number | string; closed: boolean; debt_left: number | string };
  refreshApp();
  return {
    ok: true,
    message: result.closed
      ? 'Кредит полностью погашен'
      : `Платёж принят. Остаток долга: ${formatDims(Number(result.debt_left))}`,
  };
}

export async function openDepositAction(amountRaw: string): Promise<ActionResult> {
  const { supabase, userId } = await getAuthedClient();
  if (!userId) return { ok: false, error: SESSION_EXPIRED };

  const amount = parseAmount(amountRaw);
  if (amount === null) return { ok: false, error: 'Введите корректную сумму вклада' };

  const { data, error } = await supabase.rpc('open_deposit', { p_amount: amount });
  if (error) return { ok: false, error: mapRpcError(error) };

  const result = data as { deposit_id: number };
  refreshApp();
  return { ok: true, message: `Вклад #${result.deposit_id} открыт` };
}

export async function closeDepositAction(depositId: number): Promise<ActionResult> {
  const { supabase, userId } = await getAuthedClient();
  if (!userId) return { ok: false, error: SESSION_EXPIRED };

  if (!Number.isInteger(depositId) || depositId <= 0) {
    return { ok: false, error: 'Некорректный номер вклада' };
  }

  const { data, error } = await supabase.rpc('close_deposit', { p_deposit_id: depositId });
  if (error) return { ok: false, error: mapRpcError(error) };

  const result = data as { amount: number | string; interest: number | string };
  refreshApp();
  return {
    ok: true,
    message: `Вклад закрыт. На баланс зачислено ${formatDims(Number(result.amount))} (проценты ${formatDims(Number(result.interest))})`,
  };
}
