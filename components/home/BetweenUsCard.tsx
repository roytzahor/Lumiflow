'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { HeartHandshake } from 'lucide-react';
import Money from '@/components/ui/Money';
import { recordSettlement } from '@/app/actions/settlements';
import { useHaptic } from '@/hooks/useHaptic';
import type { CoupleBalance } from '@/lib/types';

type Props = { balances: CoupleBalance[] };

/**
 * "Between us": who owes whom across shared expenses, with a one-tap "we settled".
 * Math lives in lib/settle-up.ts; data in lib/server/couple-balance.ts.
 */
export default function BetweenUsCard({ balances }: Props) {
  const router = useRouter();
  const { trigger } = useHaptic();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);

  if (balances.length === 0) return null;

  const settle = async (b: CoupleBalance, index: number) => {
    const t = b.transfers[index];
    if (!t) return;
    const key = `${b.accountId}:${index}`;
    setPendingKey(key);
    try {
      const res = await recordSettlement({ accountId: b.accountId, fromUserId: t.fromUserId, toUserId: t.toUserId, amount: t.amount });
      if (res.success) {
        trigger('success');
        toast.success('מעולה, אתם מאוזנים');
        setConfirmKey(null);
        router.refresh();
      } else {
        toast.error('לא הצלחנו לשמור. נסו שוב.');
      }
    } catch {
      toast.error('אירעה תקלה בחיבור. בדקו את הרשת ונסו שוב.');
    } finally {
      setPendingKey(null);
    }
  };

  return (
    <section
      data-testid="home-between-us"
      aria-labelledby="home-between-us-title"
      className="bg-ios-card dark:bg-ios-dark-card rounded-3xl p-5 shadow-card"
    >
      <div className="flex items-center gap-2">
        <div className="h-8 w-8 rounded-xl bg-ios-purple/12 dark:bg-ios-purple/25 flex items-center justify-center">
          <HeartHandshake className="h-4 w-4 text-ios-purple" aria-hidden="true" />
        </div>
        <h2 id="home-between-us-title" className="text-base font-bold text-ios-text dark:text-ios-dark-text">
          בינינו
        </h2>
      </div>

      <div className="mt-3 space-y-3">
        {balances.map((b) => (
          <div key={b.accountId}>
            {balances.length > 1 && (
              <p className="text-xs font-semibold text-ios-subtle dark:text-ios-dark-subtle mb-1">{b.accountName}</p>
            )}
            {b.transfers.length === 0 ? (
              <p className="text-[15px] text-ios-text dark:text-ios-dark-text text-pretty" data-testid="home-between-us-even">
                אתם מאוזנים ✨ אף אחד לא חייב לאף אחד.
              </p>
            ) : (
              b.transfers.map((t, index) => {
                const key = `${b.accountId}:${index}`;
                const fromMe = b.members.find((m) => m.userId === t.fromUserId)?.isMe ?? false;
                const toMe = b.members.find((m) => m.userId === t.toUserId)?.isMe ?? false;
                const sentence = fromMe ? `את/ה חייב/ת ל${t.toName}` : toMe ? `${t.fromName} חייב/ת לך` : `${t.fromName} חייב/ת ל${t.toName}`;
                const canSettle = fromMe || toMe;
                return (
                  <div key={key} className="rounded-2xl bg-ios-gray-6 dark:bg-ios-dark-fill p-4">
                    <p className="text-sm text-ios-subtle dark:text-ios-dark-subtle">{sentence}</p>
                    <p className={`text-3xl font-bold tracking-tight ${fromMe ? 'text-ios-orange' : 'text-ios-green'}`} data-testid="home-between-us-amount">
                      <Money amount={t.amount} signed={false} />
                    </p>
                    {canSettle && (
                      confirmKey === key ? (
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmKey(null)}
                            className="min-h-[44px] flex-1 rounded-xl bg-ios-card dark:bg-ios-dark-card text-sm font-semibold text-ios-text dark:text-ios-dark-text active:scale-[0.96] transition-transform"
                          >
                            ביטול
                          </button>
                          <button
                            type="button"
                            data-testid="home-between-us-confirm"
                            disabled={pendingKey === key}
                            onClick={() => void settle(b, index)}
                            className="min-h-[44px] flex-1 rounded-xl bg-ios-green text-white text-sm font-bold active:scale-[0.96] transition-[transform,opacity] disabled:opacity-50"
                          >
                            {pendingKey === key ? 'שומר…' : 'כן, הכסף עבר'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          data-testid="home-between-us-settle"
                          onClick={() => {
                            trigger(10);
                            setConfirmKey(key);
                          }}
                          className="mt-3 min-h-[44px] w-full rounded-xl bg-ios-blue text-white text-sm font-bold active:scale-[0.96] transition-transform"
                        >
                          התחשבנו
                        </button>
                      )
                    )}
                  </div>
                );
              })
            )}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-ios-subtle dark:text-ios-dark-subtle text-pretty">
        מחושב מכל ההוצאות המשותפות לפי מי ששילם וחלוקת ההפרשות שלכם.
      </p>
    </section>
  );
}
