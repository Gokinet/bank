import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { PageHeader } from '@/components/page-header';
import { TransferForm } from '@/components/transfer-form';
import { createClient } from '@/lib/supabase/server';
import type { Profile } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Перевод',
};

export default async function TransferPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data } = await supabase.from('profiles').select('*').eq('auth_user_id', user.id).maybeSingle();
  const profile = data as Profile | null;
  if (!profile) redirect('/login');

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Перевод"
        description="Отправьте димсы по номеру карты, логину или ID получателя."
      />
      <TransferForm balance={Number(profile.balance)} />

      <div className="mt-4 space-y-1.5 px-1 text-xs leading-relaxed text-muted-foreground">
        <p>· Получатель определяется автоматически: карта — 16 цифр, логин — буквы и «_», ID — число.</p>
        <p>· Перевод самому себе и уход баланса в минус запрещены.</p>
        <p>· Операции происходят мгновенно и без комиссии.</p>
      </div>
    </div>
  );
}
