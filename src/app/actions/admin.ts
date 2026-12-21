'use server';

import { revalidatePath } from 'next/cache';

import { mapRpcError } from '@/lib/errors';
import { parseAmount } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { USER_STATUSES, type ActionResult, type UserStatus } from '@/lib/types';
import { COMMENT_MAX } from '@/lib/validation';

/**
 * Административные действия. Права проверяются дважды:
 *   1) здесь — чтобы быстро вернуть понятную ошибку;
 *   2) внутри SECURITY DEFINER RPC (require_admin) — это и есть настоящая защита.
 */

const NO_RIGHTS = 'Недостаточно прав: требуется роль администратора';

async function getAdminClient() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, isAdmin: false as const, adminId: null as number | null };

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role')
    .eq('auth_user_id', user.id)
    .single();

  return {
    supabase,
    isAdmin: profile?.role === 'админ',
    adminId: (profile?.id as number | undefined) ?? null,
  };
}

function refreshApp() {
  revalidatePath('/', 'layout');
}

export async function adminCreditAction(input: {
  profileId: number;
  amount: string;
  comment: string;
}): Promise<ActionResult> {
  const { supabase, isAdmin } = await getAdminClient();
  if (!isAdmin) return { ok: false, error: NO_RIGHTS };

  const profileId = Number(input.profileId);
  if (!Number.isInteger(profileId) || profileId < 0) {
    return { ok: false, error: 'Некорректный пользователь' };
  }

  const amount = parseAmount(input.amount);
  if (amount === null || amount <= 0) {
    return { ok: false, error: 'Введите корректную сумму начисления' };
  }

  const comment = (input.comment ?? '').trim();
  if (comment.length > COMMENT_MAX) {
    return { ok: false, error: `Комментарий не должен превышать ${COMMENT_MAX} символов` };
  }

  const { error } = await supabase.rpc('admin_credit', {
    p_profile_id: profileId,
    p_amount: amount,
    p_comment: comment || null,
  });

  if (error) return { ok: false, error: mapRpcError(error) };

  refreshApp();
  return { ok: true, message: 'Димсы зачислены' };
}

export async function adminSetStatusAction(profileId: number, status: string): Promise<ActionResult> {
  const { supabase, isAdmin } = await getAdminClient();
  if (!isAdmin) return { ok: false, error: NO_RIGHTS };

  if (!Number.isInteger(profileId) || profileId < 0) {
    return { ok: false, error: 'Некорректный пользователь' };
  }
  if (!USER_STATUSES.includes(status as UserStatus)) {
    return { ok: false, error: 'Недопустимый статус' };
  }

  const { error } = await supabase.rpc('admin_set_status', {
    p_profile_id: profileId,
    p_status: status,
  });

  if (error) return { ok: false, error: mapRpcError(error) };

  refreshApp();
  return { ok: true, message: 'Статус обновлён' };
}

export async function adminSetRatesAction(input: {
  loanRate: string;
  depositRate: string;
}): Promise<ActionResult> {
  const { supabase, isAdmin } = await getAdminClient();
  if (!isAdmin) return { ok: false, error: NO_RIGHTS };

  const loanRate = parseAmount(input.loanRate);
  const depositRate = parseAmount(input.depositRate);
  if (loanRate === null || depositRate === null) {
    return { ok: false, error: 'Введите корректные ставки (от 0 до 100, не более двух знаков после запятой)' };
  }

  const { error } = await supabase.rpc('admin_set_rates', {
    p_loan_rate: loanRate,
    p_deposit_rate: depositRate,
  });

  if (error) return { ok: false, error: mapRpcError(error) };

  refreshApp();
  return { ok: true, message: 'Ставки обновлены' };
}

export async function adminDeleteUserAction(profileId: number): Promise<ActionResult> {
  const { supabase, isAdmin, adminId } = await getAdminClient();
  if (!isAdmin) return { ok: false, error: NO_RIGHTS };

  if (!Number.isInteger(profileId) || profileId < 0) {
    return { ok: false, error: 'Некорректный пользователь' };
  }
  if (profileId === adminId) {
    return { ok: false, error: 'Нельзя удалить самого себя' };
  }

  const { error } = await supabase.rpc('admin_delete_user', { p_profile_id: profileId });
  if (error) return { ok: false, error: mapRpcError(error) };

  refreshApp();
  return { ok: true, message: 'Пользователь удалён' };
}
