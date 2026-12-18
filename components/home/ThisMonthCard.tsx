'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import Money from '@/components/ui/Money';
import type { MonthSummary } from '@/lib/month-summary';

type Props = { summary: MonthSummary; hasSharedAccount: boolean };

function SplitBar({ a, b, aClass, bClass }: { a: number; b: number; aClass: string; bClass: string }) {
  const reduceMotion = useReducedMotion();
  const total = a + b;
  const pct = total > 0 ? (a / total) * 100 : 0;
  return (
    <div className="h-2 w-full rounded-full bg-ios-gray-6 dark:bg-ios-dark-fill overflow-hidden flex" aria-hidden="true">
      <motion.div
        className={`h-full ${aClass}`}
        initial={reduceMotion ? false : { width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ type: 'spring', bounce: 0, duration: 0.6 }}
      />
      {total > 0 && <div className={`h-full flex-1 ${bClass}`} />}
    </div>
  );
}

function Legend({ dotClass, label, amount }: { dotClass: string; label: string; amount: number }) {
  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
      <span className="text-xs text-ios-subtle dark:text-ios-dark-subtle truncate">{label}</span>
      <Money amount={amount} signed={false} className="text-xs font-semibold text-ios-text dark:text-ios-dark-text" />
    </div>
  );
}

/** Home headline: how much went out this month, fixed vs one-time, mine vs shared. */
export default function ThisMonthCard({ summary, hasSharedAccount }: Props) {
  return (
    <section
      data-testid="home-this-month"
      aria-labelledby="home-this-month-title"
      className="bg-ios-card dark:bg-ios-dark-card rounded-3xl p-5 shadow-card"
    >
      <h2 id="home-this-month-title" className="text-sm font-semibold text-ios-subtle dark:text-ios-dark-subtle">
        יצא החודש
      </h2>
      <p className="mt-1 text-4xl font-bold tracking-tight text-ios-text dark:text-ios-dark-text">
        <Money amount={summary.total} signed={false} />
      </p>
      <p className="mt-0.5 text-xs text-ios-subtle dark:text-ios-dark-subtle tabular-nums">
        {summary.count} הוצאות
      </p>

      <div className="mt-4 space-y-3">
        <div className="space-y-1.5">
          <SplitBar a={summary.fixed} b={summary.oneTime} aClass="bg-ios-indigo" bClass="bg-ios-teal" />
          <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
            <Link href="/bills" data-testid="home-this-month-bills" className="rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ios-blue/35">
              <Legend dotClass="bg-ios-indigo" label="קבועות ›" amount={summary.fixed} />
            </Link>
            <Legend dotClass="bg-ios-teal" label="חד-פעמיות" amount={summary.oneTime} />
          </div>
        </div>
        {hasSharedAccount && (
          <div className="space-y-1.5">
            <SplitBar a={summary.shared} b={summary.mine} aClass="bg-ios-purple" bClass="bg-ios-orange" />
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
              <Legend dotClass="bg-ios-purple" label="משותפות" amount={summary.shared} />
              <Legend dotClass="bg-ios-orange" label="אישיות" amount={summary.mine} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
