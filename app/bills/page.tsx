import { Suspense } from "react";
import BillsDataLoader from "@/app/bills/bills-data-loader";
import { redirectToOnboardingIfNeeded } from "@/lib/onboarding";

function BillsSkeleton() {
    return (
        <div className="w-full max-w-md lg:max-w-2xl mx-auto px-5 pt-8 space-y-4 skeleton-shimmer" aria-hidden="true">
            <div className="h-8 w-40 rounded-lg bg-ios-gray-5 dark:bg-ios-dark-fill" />
            <div className="h-36 rounded-3xl bg-ios-card dark:bg-ios-dark-card shadow-card" />
            <div className="h-64 rounded-3xl bg-ios-card dark:bg-ios-dark-card shadow-card" />
        </div>
    );
}

export default async function BillsPage() {
    await redirectToOnboardingIfNeeded();
    return (
        <main className="min-h-screen pb-28 lg:pb-8 pt-safe bg-ios-bg dark:bg-ios-dark-bg lg:ps-64">
            <Suspense fallback={<BillsSkeleton />}>
                <BillsDataLoader />
            </Suspense>
        </main>
    );
}
