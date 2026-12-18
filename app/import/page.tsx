import AppNav from "@/components/AppNav";
import StatementImportView from "@/components/import/StatementImportView";
import { getAccounts } from "@/app/actions/accounts";
import { getCategories } from "@/app/actions/categories";
import { redirectToOnboardingIfNeeded } from "@/lib/onboarding";

export default async function ImportStatementPage() {
  await redirectToOnboardingIfNeeded();
  const [accounts, categories] = await Promise.all([getAccounts(), getCategories()]);

  return (
    <main className="min-h-screen pb-28 lg:pb-8 pt-safe bg-ios-bg dark:bg-ios-dark-bg text-ios-text dark:text-ios-dark-text lg:ps-64">
      <div className="w-full max-w-md lg:max-w-3xl mx-auto px-5 py-8 space-y-4">
        <header className="mb-2">
          <h1 className="text-3xl font-bold tracking-tight text-balance">ייבוא דוח חודשי</h1>
          <p className="text-sm text-ios-subtle dark:text-ios-dark-subtle mt-0.5 text-pretty">
            מעלים קובץ מהבנק או מחברת האשראי, ואנחנו מראים מה עוד לא רשום.
          </p>
        </header>
        <StatementImportView
          accounts={accounts.map((a) => ({ id: a.id, name: a.name, type: a.type }))}
          categories={categories.map((c) => ({ name: c.name, icon: c.icon }))}
        />
      </div>
      <AppNav />
    </main>
  );
}
