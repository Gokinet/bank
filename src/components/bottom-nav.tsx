'use client';

import { ArrowLeftRight, History, Home, Landmark, PiggyBank, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/', label: 'Главная', icon: Home },
  { href: '/transfer', label: 'Перевод', icon: ArrowLeftRight },
  { href: '/credits', label: 'Кредиты', icon: Landmark },
  { href: '/deposits', label: 'Вклады', icon: PiggyBank },
  { href: '/history', label: 'История', icon: History },
];

const ADMIN_ITEM = { href: '/admin', label: 'Админ', icon: ShieldCheck };

/** Мобильная нижняя навигация. */
export function BottomNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const items = isAdmin ? [...ITEMS, ADMIN_ITEM] : ITEMS;

  return (
    <nav
      aria-label="Основная навигация"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.06] bg-background/85 backdrop-blur-2xl sm:bottom-4 sm:left-1/2 sm:right-auto sm:w-[calc(100%-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:rounded-[26px] sm:border"
    >
      <ul className="mx-auto flex max-w-md items-stretch justify-around px-1.5 pt-1.5 safe-bottom sm:pb-1.5">
        {items.map(({ href, label, icon: Icon }) => {
          const active = href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group flex flex-col items-center gap-1 rounded-2xl px-1 py-1.5 text-[10.5px] font-medium transition-colors',
                  active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span
                  className={cn(
                    'flex h-8 w-full max-w-[52px] items-center justify-center rounded-xl transition-all duration-200',
                    active ? 'bg-primary/15 shadow-[0_0_24px_-6px_hsl(var(--primary)/0.6)]' : 'bg-transparent',
                  )}
                >
                  <Icon className={cn('size-[20px] transition-transform', active && 'scale-105')} strokeWidth={active ? 2.4 : 2} />
                </span>
                <span className="leading-none">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
