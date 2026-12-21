export type Role = 'пользователь' | 'админ';

export type UserStatus = 'неподтверждённый' | 'гражданин' | 'иностранец';

export type TransactionKind =
  | 'transfer'
  | 'admin_credit'
  | 'loan_out'
  | 'loan_repay'
  | 'deposit_open'
  | 'deposit_close'
  | 'deposit_interest';

export type LoanStatus = 'active' | 'closed';
export type DepositStatus = 'active' | 'closed';

export interface Profile {
  id: number;
  auth_user_id: string;
  login: string;
  full_name: string;
  role: Role;
  status: UserStatus;
  card_number: string;
  balance: number;
  created_at: string;
}

export interface Transaction {
  id: number;
  from_id: number | null;
  to_id: number | null;
  amount: number;
  kind: TransactionKind;
  comment: string | null;
  created_at: string;
}

/** Строка ленты операций (RPC my_transactions) с именами сторон. */
export interface FeedTransaction extends Transaction {
  from_login: string | null;
  from_name: string | null;
  to_login: string | null;
  to_name: string | null;
  total_count: number;
}

export interface Loan {
  id: number;
  profile_id: number;
  principal: number;
  rate: number;
  debt: number;
  status: LoanStatus;
  issued_at: string;
  closed_at: string | null;
}

export interface Deposit {
  id: number;
  profile_id: number;
  principal: number;
  rate: number;
  body: number;
  status: DepositStatus;
  opened_at: string;
  closed_at: string | null;
}

export interface Settings {
  id: number;
  loan_rate: number;
  deposit_rate: number;
  last_accrual_date: string | null;
  updated_at: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

export const TRANSACTION_KINDS: TransactionKind[] = [
  'transfer',
  'admin_credit',
  'loan_out',
  'loan_repay',
  'deposit_open',
  'deposit_close',
  'deposit_interest',
];

export const KIND_LABELS: Record<TransactionKind, string> = {
  transfer: 'Перевод',
  admin_credit: 'Начисление',
  loan_out: 'Выдача кредита',
  loan_repay: 'Погашение кредита',
  deposit_open: 'Открытие вклада',
  deposit_close: 'Закрытие вклада',
  deposit_interest: 'Проценты по вкладу',
};

export const STATUS_DESCRIPTIONS: Record<UserStatus, string> = {
  'неподтверждённый': 'Доступны только переводы. Кредиты и вклады — после подтверждения статуса администратором.',
  'гражданин': 'Доступны все операции: переводы, кредиты и вклады.',
  'иностранец': 'Доступны все операции: переводы, кредиты и вклады.',
};

export const USER_STATUSES: UserStatus[] = ['неподтверждённый', 'гражданин', 'иностранец'];

/** Статус, при котором доступны кредиты и вклады. */
export function isVerified(status: UserStatus): boolean {
  return status === 'гражданин' || status === 'иностранец';
}

export const LOAN_LIMIT = 100000;
export const DEPOSIT_MIN = 100;
export const TRANSFER_MIN = 1;
export const MAX_AMOUNT = 999999999999.99;
