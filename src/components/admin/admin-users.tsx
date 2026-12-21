'use client';

import { Plus, Search, Trash2, Users } from 'lucide-react';
import { useMemo, useState, useTransition, type FormEvent } from 'react';
import { toast } from 'sonner';

import { adminCreditAction, adminDeleteUserAction, adminSetStatusAction } from '@/app/actions/admin';
import { AmountInput } from '@/components/amount-input';
import { FormError } from '@/components/form-error';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatDims, parseAmount } from '@/lib/format';
import { USER_STATUSES, type Profile, type UserStatus } from '@/lib/types';
import { COMMENT_MAX } from '@/lib/validation';
import { cn } from '@/lib/utils';

const Spinner = () => (
  <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
);

function initials(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

interface AdminUsersProps {
  users: Profile[];
  adminId: number;
}

/**
 * Таблица пользователей для админ-панели: поиск, смена статуса, начисление
 * димсов и удаление. Все действия уходят в SECURITY DEFINER RPC, которые ещё раз
 * проверяют роль администратора на сервере БД.
 */
export function AdminUsers({ users, adminId }: AdminUsersProps) {
  const [query, setQuery] = useState('');
  const [statusOverrides, setStatusOverrides] = useState<Record<number, UserStatus>>({});
  const [statusPendingId, setStatusPendingId] = useState<number | null>(null);
  const [, startStatusTransition] = useTransition();

  // Диалог начисления
  const [creditTarget, setCreditTarget] = useState<Profile | null>(null);
  const [creditAmount, setCreditAmount] = useState('');
  const [creditComment, setCreditComment] = useState('');
  const [creditError, setCreditError] = useState<string | null>(null);
  const [creditPending, startCreditTransition] = useTransition();

  // Диалог удаления
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePending, startDeleteTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, '');
    if (!q) return users;
    const digits = q.replace(/[\s-]/g, '');
    return users.filter(
      (u) =>
        u.login.toLowerCase().includes(q) ||
        u.full_name.toLowerCase().includes(q) ||
        String(u.id) === q ||
        (digits.length >= 4 && u.card_number.includes(digits)) ||
        u.status.toLowerCase().includes(q),
    );
  }, [users, query]);

  const verifiedCount = users.filter((u) => u.status !== 'неподтверждённый').length;

  /* ----------------------------- Смена статуса ---------------------------- */
  function handleStatusChange(user: Profile, status: UserStatus) {
    setStatusPendingId(user.id);
    setStatusOverrides((prev) => ({ ...prev, [user.id]: status }));

    startStatusTransition(async () => {
      const result = await adminSetStatusAction(Number(user.id), status);
      setStatusPendingId(null);

      if (result.ok) {
        toast.success(`Статус @${user.login} изменён на «${status}»`);
      } else {
        setStatusOverrides((prev) => {
          const next = { ...prev };
          delete next[user.id];
          return next;
        });
        toast.error(result.error ?? 'Не удалось изменить статус');
      }
    });
  }

  /* ------------------------------- Начисление ----------------------------- */
  function openCredit(user: Profile) {
    setCreditTarget(user);
    setCreditAmount('');
    setCreditComment('');
    setCreditError(null);
  }

  function handleCreditOpenChange(open: boolean) {
    if (creditPending) return;
    if (!open) setCreditTarget(null);
    setCreditError(null);
  }

  function submitCredit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!creditTarget) return;

    const amount = parseAmount(creditAmount);
    if (amount === null || amount <= 0) {
      setCreditError('Введите корректную сумму начисления (больше нуля)');
      return;
    }
    if (creditComment.trim().length > COMMENT_MAX) {
      setCreditError(`Комментарий не должен превышать ${COMMENT_MAX} символов`);
      return;
    }
    setCreditError(null);

    startCreditTransition(async () => {
      const result = await adminCreditAction({
        profileId: Number(creditTarget.id),
        amount: creditAmount,
        comment: creditComment,
      });

      if (result.ok) {
        toast.success(`@${creditTarget.login}: начислено ${formatDims(amount)}`);
        setCreditTarget(null);
        setCreditAmount('');
        setCreditComment('');
      } else {
        setCreditError(result.error ?? 'Не удалось начислить димсы');
      }
    });
  }

  /* -------------------------------- Удаление ------------------------------ */
  function openDelete(user: Profile) {
    setDeleteTarget(user);
    setDeleteError(null);
  }

  function handleDeleteOpenChange(open: boolean) {
    if (deletePending) return;
    if (!open) setDeleteTarget(null);
    setDeleteError(null);
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    startDeleteTransition(async () => {
      const result = await adminDeleteUserAction(Number(deleteTarget.id));
      if (result.ok) {
        toast.success(`Пользователь @${deleteTarget.login} удалён`);
        setDeleteTarget(null);
      } else {
        setDeleteError(result.error ?? 'Не удалось удалить пользователя');
      }
    });
  }

  const creditParsed = parseAmount(creditAmount);

  return (
    <>
      <Card className="p-4">
        <div className="mb-4 flex items-center justify-between gap-3 px-1">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
              <Users className="size-4 text-muted-foreground" />
              Пользователи
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Всего: {users.length} · подтверждено: {verifiedCount}
            </p>
          </div>
        </div>

        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Поиск: логин, ФИО, ID, статус…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-11 pl-10 text-sm"
            aria-label="Поиск пользователей"
          />
        </div>

        {filtered.length === 0 ? (
          <p className="px-2 py-8 text-center text-sm text-muted-foreground">Пользователи не найдены</p>
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {filtered.map((u) => {
              const isSelf = Number(u.id) === adminId;
              const isAdminRole = u.role === 'админ';
              const currentStatus = statusOverrides[u.id] ?? u.status;
              const statusPending = statusPendingId === u.id;

              return (
                <li key={u.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex items-start gap-3">
                    <div
                      className={cn(
                        'flex size-10 shrink-0 items-center justify-center rounded-2xl text-[13px] font-bold',
                        isAdminRole ? 'bg-amber-400/15 text-amber-300' : 'bg-white/[0.05] text-foreground/75',
                      )}
                      aria-hidden="true"
                    >
                      {initials(u.full_name) || u.id}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                          ID {u.id}
                        </span>
                        <span className="max-w-full truncate text-sm font-semibold">@{u.login}</span>
                        {isAdminRole ? <Badge variant="admin">админ</Badge> : null}
                        {isSelf ? <span className="text-[10px] text-muted-foreground">это вы</span> : null}
                      </div>
                      <p className="mt-1 truncate text-[13px] text-muted-foreground">{u.full_name}</p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className="amount max-w-[132px] truncate text-sm font-semibold"
                        title={formatDims(u.balance)}
                      >
                        {formatDims(u.balance)}
                      </p>
                      <p className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">баланс</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {isSelf || isAdminRole ? (
                      <StatusBadge status={currentStatus} />
                    ) : (
                      <div className="relative min-w-[160px] flex-1">
                        <Select
                          value={currentStatus}
                          onChange={(e) => handleStatusChange(u, e.target.value as UserStatus)}
                          disabled={statusPending}
                          aria-label={`Статус пользователя @${u.login}`}
                          className="h-9 text-[13px]"
                        >
                          {USER_STATUSES.map((status) => (
                            <option key={status} value={status} className="bg-[#14151c]">
                              {status}
                            </option>
                          ))}
                        </Select>
                        {statusPending ? (
                          <span className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 text-muted-foreground">
                            <Spinner />
                          </span>
                        ) : null}
                      </div>
                    )}

                    {!isAdminRole ? (
                      <div className="ml-auto flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => openCredit(u)}
                          aria-label={`Начислить димсы пользователю @${u.login}`}
                        >
                          <Plus />
                          Начислить
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => openDelete(u)}
                          className="px-2.5 text-rose-300 hover:bg-rose-500/10 hover:text-rose-200"
                          aria-label={`Удалить пользователя @${u.login}`}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Диалог начисления димсов */}
      <Dialog open={creditTarget !== null} onOpenChange={handleCreditOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Начислить димсы</DialogTitle>
            <DialogDescription>
              {creditTarget
                ? `${creditTarget.full_name} (@${creditTarget.login}, ID ${creditTarget.id}) · баланс ${formatDims(creditTarget.balance)}`
                : ''}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={submitCredit} className="space-y-4" noValidate>
            <FormError message={creditError} />

            <div>
              <Label htmlFor="admin-credit-amount" className="field-label">
                Сумма начисления
              </Label>
              <AmountInput
                id="admin-credit-amount"
                value={creditAmount}
                onChange={setCreditAmount}
                disabled={creditPending}
              />
              <p className="mt-1.5 text-xs text-muted-foreground">
                Димсы зачисляются мгновенно и без ограничений. {creditTarget && creditParsed !== null && creditParsed > 0
                  ? `Новый баланс: ${formatDims(Number(creditTarget.balance) + creditParsed)}`
                  : ''}
              </p>
            </div>

            <div>
              <div className="flex items-baseline justify-between">
                <Label htmlFor="admin-credit-comment" className="field-label">
                  Комментарий
                </Label>
                <span className="text-[11px] text-muted-foreground">
                  {creditComment.length}/{COMMENT_MAX}
                </span>
              </div>
              <Textarea
                id="admin-credit-comment"
                value={creditComment}
                onChange={(e) => setCreditComment(e.target.value)}
                placeholder="Например: компенсация или бонус"
                maxLength={COMMENT_MAX}
                disabled={creditPending}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleCreditOpenChange(false)} disabled={creditPending}>
                Отмена
              </Button>
              <Button type="submit" disabled={creditPending}>
                {creditPending ? <Spinner /> : <Plus />}
                {creditPending ? 'Начисляем…' : 'Начислить'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Диалог удаления пользователя */}
      <Dialog open={deleteTarget !== null} onOpenChange={handleDeleteOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Удалить пользователя?</DialogTitle>
            <DialogDescription>
              {deleteTarget
                ? `Аккаунт @${deleteTarget.login} (${deleteTarget.full_name}, ID ${deleteTarget.id}) будет удалён безвозвратно.`
                : ''}
            </DialogDescription>
          </DialogHeader>

          <FormError message={deleteError} />

          <div className="rounded-2xl border border-rose-500/20 bg-rose-500/[0.07] p-4 text-xs leading-relaxed text-rose-100/85">
            Вместе с пользователем удалятся его кредиты и вклады. История операций сохранится, но перестанет быть
            привязанной к этому пользователю. Восстановить аккаунт нельзя.
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleDeleteOpenChange(false)} disabled={deletePending}>
              Отмена
            </Button>
            <Button type="button" variant="destructive" onClick={confirmDelete} disabled={deletePending}>
              {deletePending ? <Spinner /> : <Trash2 />}
              {deletePending ? 'Удаляем…' : 'Удалить навсегда'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
