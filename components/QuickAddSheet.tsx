'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence, useDragControls, PanInfo } from 'framer-motion';
import { X, Calendar } from 'lucide-react';
import { toast } from 'sonner';
import ChoiceChips from '@/components/quick-add/ChoiceChips';
import SmartEntryBar from '@/components/quick-add/SmartEntryBar';
import Money from '@/components/ui/Money';
import CategoryPickerSection from '@/components/CategoryPickerSection';
import { addCategory } from '@/app/actions/categories';
import { addTransaction } from '@/app/actions/transactions';
import { useHaptic } from '@/hooks/useHaptic';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { detectAllCategoryMatches } from '@/lib/category-dictionary';
import { formatDateInputForDisplay, getTodayDateInputValue, toDateInputValueFromUtc } from '@/lib/date-only';
import type { TransactionListItem, AccountSummary, Category, RecurringMonthPolicy } from '@/lib/types';
import { splitInstallmentAmounts } from '@/lib/installment-utils';
import { normalizeAmountInput } from '@/lib/amount-input';
import { parseExpenseUtterance, type ParsedFrequency } from '@/lib/expense-parser';

const LAST_ACCOUNT_KEY = 'lumiflow:quickadd:lastAccountId';

function readLastAccountId(accounts: AccountSummary[]): string {
    try {
        const id = window.localStorage.getItem(LAST_ACCOUNT_KEY) ?? '';
        return accounts.some((a) => a.id === id) ? id : '';
    } catch {
        return '';
    }
}

interface QuickAddSheetProps {
    isOpen: boolean;
    onClose: () => void;
    initialData?: TransactionListItem | null;
    categories?: Category[];
    accounts?: AccountSummary[];
    /** When opening a new transaction (no initialData), start in recurring mode */
    openWithRecurring?: boolean;
}

function getDefaultAccountId(accounts: AccountSummary[]): string {
    const joint = accounts.find((a) => a.type === 'SHARED');
    return joint?.id ?? accounts[0]?.id ?? '';
}

function getAccountIcon(account: AccountSummary): string {
    if (account.type === 'SHARED') return '👥';
    return '👤';
}

export default function QuickAddSheet({ isOpen, onClose, initialData, categories = [], accounts = [], openWithRecurring = false }: QuickAddSheetProps) {
    const router = useRouter();
    const [amount, setAmount] = useState('');
    const [description, setDescription] = useState('');
    const [date, setDate] = useState(getTodayDateInputValue());
    const [accountId, setAccountId] = useState('');
    const [category, setCategory] = useState('כללי');
    const [isRecurring, setIsRecurring] = useState(false);
    const [installmentCount, setInstallmentCount] = useState(1);
    const [monthPolicy, setMonthPolicy] = useState<RecurringMonthPolicy>('ROLL_TO_LAST_DAY');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [amountError, setAmountError] = useState('');
    const [accountError, setAccountError] = useState('');
    const [dateError, setDateError] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [availableCategories, setAvailableCategories] = useState<Category[]>(categories);
    const [categorySearch, setCategorySearch] = useState('');
    const [newCategoryName, setNewCategoryName] = useState('');
    const [newCategoryEmojiInput, setNewCategoryEmojiInput] = useState('');
    const [isAddingCategory, setIsAddingCategory] = useState(false);
    const [isCategoryTouched, setIsCategoryTouched] = useState(false);
    const [showInstallments, setShowInstallments] = useState(false);
    const [paidByUserId, setPaidByUserId] = useState('');
    const [hasUserPickedAccount, setHasUserPickedAccount] = useState(false);
    const [showDismissConfirm, setShowDismissConfirm] = useState(false);
    const [categoryAutoDetected, setCategoryAutoDetected] = useState(false);
    const [savedSummary, setSavedSummary] = useState<{ amount: number; category: string } | null>(null);

    const isDirty = amount !== '' || description !== '';

    const dragControls = useDragControls();
    const isDesktop = useIsDesktop();
    const { trigger } = useHaptic();
    const sheetRef = useRef<HTMLDivElement>(null);
    const amountInputRef = useRef<HTMLInputElement>(null);
    const prevIsOpenRef = useRef(false);

    useEffect(() => {
        if (isOpen) {
            const timer = setTimeout(() => {
                const focusable = sheetRef.current?.querySelector<HTMLElement>(
                    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
                );
                focusable?.focus();
            }, 100);
            return () => clearTimeout(timer);
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { onClose(); return; }
            if (e.key !== 'Tab' || !sheetRef.current) return;
            const focusable = Array.from(
                sheetRef.current.querySelectorAll<HTMLElement>(
                    'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
                )
            ).filter((el) => el.offsetParent != null);
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (e.shiftKey) {
                if (document.activeElement === first) { e.preventDefault(); last?.focus(); }
            } else {
                if (document.activeElement === last) { e.preventDefault(); first?.focus(); }
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    useEffect(() => {
        setAvailableCategories(categories);
    }, [categories]);

    useEffect(() => {
        const wasOpen = prevIsOpenRef.current;
        const justOpened = isOpen && !wasOpen;
        prevIsOpenRef.current = isOpen;

        if (!justOpened) return;

        if (initialData) {
            setAmount(initialData.amount.toString());
            setDescription(initialData.description || '');
            setDate(toDateInputValueFromUtc(new Date(initialData.date)));
            setAccountId(initialData.account.id);
            setHasUserPickedAccount(true);
            setCategory(initialData.category);
            setIsRecurring(Boolean(initialData.isRecurring));
            setInstallmentCount(
                initialData.installmentTotal != null && initialData.installmentTotal > 0
                    ? initialData.installmentTotal
                    : 1
            );
            setMonthPolicy('ROLL_TO_LAST_DAY');
        } else {
            setAmount('');
            setDescription('');
            setDate(getTodayDateInputValue());
            setIsRecurring(openWithRecurring);
            setInstallmentCount(1);
            setMonthPolicy('ROLL_TO_LAST_DAY');
            const remembered = accounts.length > 1 ? readLastAccountId(accounts) : '';
            setAccountId(accounts.length > 1 ? remembered : getDefaultAccountId(accounts));
            setHasUserPickedAccount(accounts.length <= 1 || remembered !== '');
            setCategory('כללי');
            setIsCategoryTouched(false);
        }
        setShowInstallments(false);
        setPaidByUserId('');
        setShowDeleteConfirm(false);
        setShowDismissConfirm(false);
        setAmountError('');
        setAccountError('');
        setDateError('');
        setCategorySearch('');
        setNewCategoryName('');
        setNewCategoryEmojiInput('');
    }, [isOpen, initialData, accounts, openWithRecurring]);

    useEffect(() => {
        if (initialData || isCategoryTouched || !description.trim()) {
            setCategoryAutoDetected(false);
            return;
        }
        const all = detectAllCategoryMatches(description);
        if (all.length === 1) {
            setCategory(all[0].name);
            setCategoryAutoDetected(true);
        } else {
            setCategoryAutoDetected(false);
        }
    }, [description, initialData, isCategoryTouched]);

    const ambiguousCategoryMatches = useMemo(() => {
        if (initialData || isCategoryTouched || !description.trim()) return [];
        const all = detectAllCategoryMatches(description);
        return all.length > 1 ? all : [];
    }, [description, initialData, isCategoryTouched]);

    useEffect(() => {
        if (!isOpen || accounts.length === 0) return;
        const hasSelectedAccount = accounts.some((acc) => acc.id === accountId);
        if (!hasSelectedAccount && (accounts.length === 1 || initialData)) {
            setAccountId(getDefaultAccountId(accounts));
            setHasUserPickedAccount(true);
        }
    }, [isOpen, accountId, accounts, initialData]);

    useEffect(() => {
        if (isRecurring) setInstallmentCount(1);
    }, [isRecurring]);

    useEffect(() => {
        if (installmentCount >= 2) setIsRecurring(false);
    }, [installmentCount]);

    const installmentPreviewParts = useMemo(() => {
        const num = parseFloat(normalizeAmountInput(amount));
        if (!amount || Number.isNaN(num) || num <= 0 || installmentCount < 2) return null;
        return splitInstallmentAmounts(num, installmentCount);
    }, [amount, installmentCount]);

    const handleSubmit = async () => {
        const normalizedAmount = normalizeAmountInput(amount);
        const num = parseFloat(normalizedAmount);
        if (!normalizedAmount || isNaN(num)) { setAmountError('הזן סכום'); return; }
        if (num <= 0) { setAmountError('הסכום חייב להיות גדול מ-0'); return; }
        if (!date) { setDateError('יש לבחור תאריך'); return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setDateError('פורמט תאריך לא תקין'); return; }
        if (!accountId) { setAccountError('יש לבחור חשבון'); return; }
        setAccountError('');
        setDateError('');
        setAmountError('');
        setIsSubmitting(true);

        const formData = new FormData();
        formData.append('amount', normalizedAmount);
        formData.append('description', description);
        formData.append('date', date);
        formData.append('accountId', accountId);
        formData.append('category', category);
        formData.append('isRecurring', isRecurring ? 'true' : 'false');
        formData.append('monthPolicy', monthPolicy);
        formData.append('installmentCount', String(installmentCount));
        if (!initialData && paidByUserId) formData.append('paidByUserId', paidByUserId);

        try {
            let res;
            if (initialData) {
                const { updateTransaction } = await import('@/app/actions/transactions');
                res = await updateTransaction(initialData.id, formData);
            } else {
                res = await addTransaction(formData);
            }

            if (res.success) {
                trigger(25);
                try {
                    window.localStorage.setItem(LAST_ACCOUNT_KEY, accountId);
                } catch {
                    /* private mode: remembering the account is best-effort */
                }
                toast.success(initialData ? 'עודכן בהצלחה' : 'נוסף בהצלחה');
                router.refresh();
                if (initialData) {
                    onClose();
                } else {
                    setSavedSummary({ amount: parseFloat(normalizedAmount), category });
                    // Long enough to read (and for slower devices/CI to observe); typing the next
                    // amount dismisses it right away.
                    setTimeout(() => setSavedSummary(null), 4000);
                    setAmount('');
                    setDescription('');
                    setDate(getTodayDateInputValue());
                    setIsRecurring(false);
                    setInstallmentCount(1);
                    setMonthPolicy('ROLL_TO_LAST_DAY');
                    setShowInstallments(false);
                    setPaidByUserId('');
                    // Keep the account the user just used: the next expense is usually the same kind.
                    setCategory('כללי');
                    setIsCategoryTouched(false);
                    setCategoryAutoDetected(false);
                    setCategorySearch('');
                    setAmountError('');
                    setAccountError('');
                    setDateError('');
                    setShowDismissConfirm(false);
                    requestAnimationFrame(() => amountInputRef.current?.focus());
                }
            } else {
                toast.error(res.error || 'שמירה נכשלה. נסה שוב.');
            }
        } catch {
            toast.error('אירעה תקלה בחיבור. בדקו את הרשת ונסו שוב.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDelete = async (scope: 'single' | 'installment_group' = 'single') => {
        if (!initialData) return;
        setIsDeleting(true);
        try {
            const { deleteTransaction } = await import('@/app/actions/transactions');
            const res = await deleteTransaction(initialData.id, scope);
            if (res.success) {
                toast.success('נמחק בהצלחה');
                router.refresh();
                onClose();
            } else {
                toast.error(res.error || 'מחיקה נכשלה. נסה שוב.');
            }
        } catch {
            toast.error('אירעה תקלה בחיבור. בדקו את הרשת ונסו שוב.');
        } finally {
            setIsDeleting(false);
        }
    };

    const onDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
        if (info.offset.y > 100) {
            if (isDirty) setShowDismissConfirm(true);
            else onClose();
        }
    };

    const selectedDate = date ? new Date(`${date}T00:00:00`) : null;
    const selectedDay = selectedDate && !Number.isNaN(selectedDate.getTime()) ? selectedDate.getDate() : null;
    const shouldShowShortMonthPolicy = isRecurring && selectedDay !== null && selectedDay >= 29;
    const normalizedSearch = categorySearch.trim().toLocaleLowerCase('he');
    const filteredCategories = useMemo(() => {
        if (!normalizedSearch) return availableCategories;
        return availableCategories.filter((cat) =>
            cat.name.toLocaleLowerCase('he').includes(normalizedSearch) ||
            cat.icon.toLocaleLowerCase('he').includes(normalizedSearch)
        );
    }, [availableCategories, normalizedSearch]);
    const selectedAccount = useMemo(
        () => accounts.find((acc) => acc.id === accountId) ?? accounts[0] ?? null,
        [accountId, accounts]
    );
    const payers = useMemo(
        () => (selectedAccount?.type === 'SHARED' ? selectedAccount.payers ?? [] : []),
        [selectedAccount]
    );
    const showPayerChoice = !initialData && hasUserPickedAccount && payers.length >= 2;
    const partnerNames = useMemo(() => {
        const names = new Set<string>();
        accounts.forEach((a) => a.payers?.forEach((p) => { if (!p.isMe) names.add(p.name); }));
        return Array.from(names);
    }, [accounts]);
    const frequency: ParsedFrequency = isRecurring ? 'monthly' : showInstallments ? 'installments' : 'once';

    const selectFrequency = (next: ParsedFrequency, count?: number) => {
        if (next === 'monthly') {
            setShowInstallments(false);
            setIsRecurring(true);
        } else if (next === 'installments') {
            setIsRecurring(false);
            setShowInstallments(true);
            if (count && count >= 2) setInstallmentCount(Math.min(60, count));
        } else {
            setIsRecurring(false);
            setShowInstallments(false);
            setInstallmentCount(1);
        }
    };

    const selectAccount = (id: string) => {
        setAccountId(id);
        setHasUserPickedAccount(true);
        setAccountError('');
        const acc = accounts.find((a) => a.id === id);
        if (!acc?.payers?.some((p) => p.userId === paidByUserId)) setPaidByUserId('');
    };

    /** Fill the form from one typed/spoken line (see lib/expense-parser.ts). */
    const applySmartLine = (line: string) => {
        const parsed = parseExpenseUtterance(line, { partnerNames });
        if (parsed.amount !== undefined) {
            setAmount(String(parsed.amount));
            setAmountError('');
        }
        if (parsed.description) setDescription(parsed.description);

        let target = selectedAccount && hasUserPickedAccount ? selectedAccount : null;
        if (parsed.scope) {
            const wanted = parsed.scope === 'shared' ? 'SHARED' : 'PRIVATE';
            if (target?.type !== wanted) target = accounts.find((a) => a.type === wanted) ?? target;
        }
        const paidBy = parsed.paidBy;
        let payerId = '';
        if (paidBy && paidBy !== 'me') {
            const holder =
                (target?.payers?.some((p) => p.name === paidBy.partnerName) ? target : null) ??
                accounts.find((a) => a.type === 'SHARED' && a.payers?.some((p) => p.name === paidBy.partnerName)) ??
                null;
            if (holder) {
                target = holder;
                payerId = holder.payers?.find((p) => p.name === paidBy.partnerName)?.userId ?? '';
            }
        }
        if (target) {
            setAccountId(target.id);
            setHasUserPickedAccount(true);
            setAccountError('');
        }
        setPaidByUserId(payerId);
        if (parsed.frequency) selectFrequency(parsed.frequency, parsed.installments);
        trigger('success');
    };

    const isEditingInstallment =
        Boolean(initialData?.installmentGroupId) &&
        initialData?.installmentNumber != null &&
        initialData?.installmentTotal != null;

    const handleCreateCategory = async () => {
        const candidate = newCategoryName.trim();
        if (!candidate) {
            toast.error('יש להזין שם קטגוריה');
            return;
        }

        const existing = availableCategories.find(
            (cat) => cat.name.trim().toLocaleLowerCase('he') === candidate.toLocaleLowerCase('he')
        );
        if (existing) {
            setCategory(existing.name);
            setIsCategoryTouched(true);
            toast.success('הקטגוריה כבר קיימת, נבחרה עבורך');
            return;
        }

        setIsAddingCategory(true);
        const resolvedIcon = newCategoryEmojiInput.trim() || '✨';
        try {
            const res = await addCategory(candidate, resolvedIcon, 'expense');
            if (!res.success) {
                toast.error(res.error ?? 'הוספת קטגוריה נכשלה');
                return;
            }

            const createdCategory = {
                id: `local-${Date.now()}`,
                name: candidate,
                icon: resolvedIcon,
                type: 'expense',
                isCustom: true,
                userId: (availableCategories[0] as { userId?: string } | undefined)?.userId ?? '',
            } as Category;
            setAvailableCategories((prev) =>
                [...prev, createdCategory].sort((a, b) => a.name.localeCompare(b.name, 'he'))
            );
            setCategory(createdCategory.name);
            setIsCategoryTouched(true);
            setCategorySearch('');
            setNewCategoryName('');
            setNewCategoryEmojiInput('');
            toast.success('קטגוריה נוספה');
        } catch {
            toast.error('אירעה תקלה בחיבור. בדקו את הרשת ונסו שוב.');
        } finally {
            setIsAddingCategory(false);
        }
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <>
                    {/* Backdrop */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="fixed inset-0 z-[70] bg-black/30 backdrop-blur-sm"
                        onClick={isDirty ? () => setShowDismissConfirm(true) : onClose}
                    />

                    <motion.div
                        ref={sheetRef}
                        data-testid="quickadd-sheet-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="sheet-title"
                        initial={isDesktop ? { opacity: 0, scale: 0.96 } : { y: '100%', opacity: 0 }}
                        animate={isDesktop ? { opacity: 1, scale: 1 } : { y: 0, opacity: 1 }}
                        exit={isDesktop ? { opacity: 0, scale: 0.96 } : { y: '100%', opacity: 0 }}
                        transition={{ type: 'spring', damping: 32, stiffness: 380, mass: 0.8 }}
                        drag={isDesktop ? false : 'y'}
                        dragControls={dragControls}
                        dragConstraints={{ top: 0 }}
                        dragElastic={0.15}
                        onDragEnd={onDragEnd}
                        className="fixed bottom-0 inset-x-0 z-[80] max-h-[92vh] bg-ios-bg dark:bg-ios-dark-bg shadow-sheet flex flex-col pb-safe rounded-t-[20px] max-w-md mx-auto lg:inset-0 lg:m-auto lg:h-fit lg:rounded-3xl"
                    >
                        {/* Drag Handle */}
                        <div className="w-full flex justify-center pt-3 pb-2 lg:hidden" onPointerDown={(e) => dragControls.start(e)}>
                            <div className="w-9 h-[5px] bg-ios-gray-4 dark:bg-ios-dark-subtle/60 rounded-full" />
                        </div>

                        <div className="flex-1 overflow-y-auto px-5 pb-8 lg:pt-6">
                            {/* Save success banner (S7-7). Removal must NOT depend on an
                                AnimatePresence exit callback: a router.refresh() RSC commit can
                                land mid-exit and drop the unmount, leaving an invisible banner
                                occupying layout (see LESSONS.md 2026-07-04). */}
                            {savedSummary && (
                                <motion.div
                                    data-testid="quickadd-save-success"
                                    key="save-success"
                                    initial={{ opacity: 0, scale: 0.95, y: -8 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    transition={{ type: 'spring', damping: 30, stiffness: 400 }}
                                    className="mb-4 flex items-center gap-3 rounded-2xl bg-ios-green/12 dark:bg-ios-green/20 px-4 py-3"
                                >
                                    <span className="text-xl" aria-hidden>✓</span>
                                    <div>
                                        <p className="text-sm font-bold text-ios-green">נוסף בהצלחה</p>
                                        <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle tabular-nums">
                                            <Money amount={savedSummary.amount} signed={false} /> · {savedSummary.category}
                                        </p>
                                    </div>
                                </motion.div>
                            )}

                            {/* Header */}
                            <div className="flex items-center justify-between mb-6">
                                <h2 id="sheet-title" className="text-xl font-bold text-ios-text dark:text-ios-dark-text">
                                    {initialData ? 'עריכת הוצאה' : 'הוצאה חדשה'}
                                </h2>
                                <button
                                    data-testid="quickadd-open-close"
                                    type="button"
                                    onClick={isDirty ? () => setShowDismissConfirm(true) : onClose}
                                    className="w-8 h-8 bg-ios-gray-5 dark:bg-ios-dark-fill rounded-full flex items-center justify-center"
                                    aria-label="סגור"
                                >
                                    <X className="w-4 h-4 text-ios-subtle dark:text-ios-dark-subtle" />
                                </button>
                            </div>

                            {/* Smart line: type or say the whole expense */}
                            {!initialData && <SmartEntryBar onLine={applySmartLine} />}

                            {/* Amount Input */}
                            <div className="bg-ios-card dark:bg-ios-dark-card rounded-2xl p-5 sm:p-6 shadow-card mb-4 text-center">
                                <p className="text-xs font-semibold text-ios-subtle dark:text-ios-dark-subtle uppercase tracking-wider mb-3">סכום</p>
                                <div className="flex items-center justify-center gap-1">
                                    <span aria-hidden="true" className="text-3xl sm:text-4xl text-ios-gray-4 dark:text-ios-dark-subtle/60 font-light">₪</span>
                                    <input
                                        ref={amountInputRef}
                                        data-testid="quickadd-amount"
                                        type="text"
                                        inputMode="decimal"
                                        value={amount}
                                        onChange={(e) => {
                                            setAmount(normalizeAmountInput(e.target.value));
                                            if (amountError) setAmountError('');
                                            if (savedSummary) setSavedSummary(null);
                                            trigger(5);
                                        }}
                                        placeholder="0"
                                        className="bg-transparent text-center text-4xl sm:text-5xl font-bold text-ios-text dark:text-ios-dark-text placeholder:text-ios-gray-4/70 dark:placeholder:text-ios-dark-subtle/50 focus:outline-none w-40 sm:w-48"
                                        autoFocus={!initialData}
                                        aria-invalid={!!amountError}
                                        aria-describedby={amountError ? 'amount-error' : undefined}
                                    />
                                </div>
                                {amountError && (
                                    <p id="amount-error" className="text-sm text-ios-red text-center mt-2" role="alert">
                                        {amountError}
                                    </p>
                                )}
                            </div>

                            {/* Mine / Shared, who paid, how often */}
                            <div className="bg-ios-card dark:bg-ios-dark-card rounded-2xl shadow-card mb-4 p-4 space-y-4">
                                {accounts.length > 1 && (
                                    <div>
                                        <ChoiceChips
                                            label="של מי ההוצאה?"
                                            testId="quickadd-account-chips"
                                            value={hasUserPickedAccount ? accountId : ''}
                                            highlightEmpty={Boolean(accountError)}
                                            onChange={(id) => {
                                                selectAccount(id);
                                                trigger(10);
                                            }}
                                            options={accounts.map((acc) => ({
                                                value: acc.id,
                                                label: acc.name,
                                                icon: getAccountIcon(acc),
                                                testId: `quickadd-account-${acc.id}`,
                                            }))}
                                        />
                                        {accountError && (
                                            <p className="text-sm text-ios-red mt-2 px-1" role="alert">
                                                {accountError}
                                            </p>
                                        )}
                                    </div>
                                )}

                                {showPayerChoice && (
                                    <ChoiceChips
                                        label="מי שילם?"
                                        testId="quickadd-payer-chips"
                                        value={paidByUserId || payers.find((p) => p.isMe)?.userId || ''}
                                        onChange={(id) => {
                                            setPaidByUserId(payers.find((p) => p.userId === id)?.isMe ? '' : id);
                                            trigger(10);
                                        }}
                                        options={payers.map((p) => ({
                                            value: p.userId,
                                            label: p.isMe ? 'אני' : p.name,
                                            testId: p.isMe ? 'quickadd-payer-me' : `quickadd-payer-${p.userId}`,
                                        }))}
                                    />
                                )}

                                <ChoiceChips<ParsedFrequency>
                                    label="כמה פעמים?"
                                    testId="quickadd-frequency"
                                    value={frequency}
                                    onChange={(next) => {
                                        if (isEditingInstallment) return;
                                        selectFrequency(next);
                                        trigger(10);
                                    }}
                                    options={[
                                        { value: 'once', label: 'חד-פעמי', testId: 'quickadd-mode-once', disabled: isEditingInstallment },
                                        { value: 'monthly', label: 'כל חודש', icon: '🔄', testId: 'quickadd-recurring-toggle', disabled: isEditingInstallment },
                                        ...(!initialData
                                            ? [{ value: 'installments' as const, label: 'תשלומים', icon: '💳', testId: 'quickadd-mode-installments' }]
                                            : []),
                                    ]}
                                />

                                {frequency === 'monthly' && (
                                    <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle px-1 text-pretty">
                                        {initialData ? 'עדכון ייצור/יבטל הוראת קבע' : 'תתווסף אוטומטית בכל חודש באותו יום. אפשר לעצור בכל רגע.'}
                                    </p>
                                )}

                                {shouldShowShortMonthPolicy && (
                                    <div>
                                        <p className="text-xs font-semibold text-ios-subtle dark:text-ios-dark-subtle uppercase tracking-wider mb-2 px-1">חודש קצר</p>
                                        <select
                                            data-testid="quickadd-short-month-policy"
                                            value={monthPolicy}
                                            onChange={(e) => setMonthPolicy(e.target.value as RecurringMonthPolicy)}
                                            className="w-full bg-ios-gray-6 dark:bg-ios-dark-fill rounded-xl px-3 py-2.5 text-sm text-ios-text dark:text-ios-dark-text focus:outline-none focus:ring-2 focus:ring-ios-blue/30"
                                        >
                                            <option value="ROLL_TO_LAST_DAY">גלישה ליום האחרון בחודש</option>
                                            <option value="SKIP_MONTH">דילוג על חודש חסר</option>
                                        </select>
                                    </div>
                                )}

                                {frequency === 'installments' && !initialData && (
                                    <div>
                                        <label htmlFor="quickadd-installments" className="block text-xs font-semibold text-ios-subtle dark:text-ios-dark-subtle uppercase tracking-wider mb-2 px-1">
                                            מספר תשלומים
                                        </label>
                                        <input
                                            id="quickadd-installments"
                                            data-testid="quickadd-installments"
                                            type="number"
                                            inputMode="numeric"
                                            min={1}
                                            max={60}
                                            value={installmentCount}
                                            onChange={(e) => {
                                                const v = parseInt(e.target.value, 10);
                                                if (Number.isNaN(v)) {
                                                    setInstallmentCount(1);
                                                    return;
                                                }
                                                setInstallmentCount(Math.min(60, Math.max(1, v)));
                                            }}
                                            className="w-full bg-ios-gray-6 dark:bg-ios-dark-fill rounded-xl px-3 py-2.5 text-sm text-ios-text dark:text-ios-dark-text tabular-nums focus:outline-none focus:ring-2 focus:ring-ios-blue/30"
                                        />
                                        {installmentPreviewParts && installmentPreviewParts.length > 0 && (
                                            <div data-testid="quickadd-installment-preview" className="mt-2 rounded-xl bg-ios-blue/8 dark:bg-ios-blue/15 px-3 py-2">
                                                <p className="text-xs font-semibold text-ios-blue tabular-nums">
                                                    {installmentCount} תשלומים × <Money amount={installmentPreviewParts[0] ?? 0} signed={false} />
                                                    {installmentPreviewParts.length > 1 && installmentPreviewParts[0] !== installmentPreviewParts[installmentPreviewParts.length - 1] && (
                                                        <span> – <Money amount={installmentPreviewParts[installmentPreviewParts.length - 1] ?? 0} signed={false} /></span>
                                                    )}
                                                    {' '}= <Money amount={parseFloat(normalizeAmountInput(amount)) || 0} signed={false} /> סה״כ
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Date */}
                            <div className="bg-ios-card dark:bg-ios-dark-card rounded-2xl shadow-card mb-4 overflow-hidden">
                                <div className="flex items-center justify-between p-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 bg-ios-red/10 rounded-lg flex items-center justify-center">
                                            <Calendar className="w-4 h-4 text-ios-red" aria-hidden="true" />
                                        </div>
                                        <span className="text-[15px] font-medium text-ios-text dark:text-ios-dark-text">תאריך</span>
                                    </div>
                                    <input
                                        data-testid="quickadd-date"
                                        type="date"
                                        value={date}
                                        onChange={(e) => {
                                            setDate(e.target.value);
                                            if (dateError) setDateError('');
                                        }}
                                        className="bg-ios-gray-6 dark:bg-ios-dark-fill border border-gray-200/50 dark:border-white/10 rounded-xl px-3 py-2 text-[15px] text-ios-text dark:text-ios-dark-text focus:outline-none focus:ring-2 focus:ring-ios-blue/30 text-start"
                                    />
                                </div>
                                <div className="px-4 pb-4 -mt-2">
                                    <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle">
                                        {date ? formatDateInputForDisplay(date, 'he-IL') : ''}
                                    </p>
                                    {dateError && <p className="text-xs text-ios-red mt-1">{dateError}</p>}
                                </div>
                            </div>

                            {/* Description */}
                            <div className="bg-ios-card dark:bg-ios-dark-card rounded-2xl shadow-card mb-4 overflow-hidden">
                                <div className="p-4">
                                    <div className="flex items-center gap-3 mb-2">
                                        <div className="w-8 h-8 bg-ios-blue/10 rounded-lg flex items-center justify-center">
                                            <span className="text-sm" aria-hidden="true">📝</span>
                                        </div>
                                        <span className="text-[15px] font-medium text-ios-text dark:text-ios-dark-text">תיאור</span>
                                    </div>
                                    <input
                                        data-testid="quickadd-description"
                                        type="text"
                                        value={description}
                                        onChange={(e) => setDescription(e.target.value)}
                                        className="w-full bg-ios-gray-6 dark:bg-ios-dark-fill rounded-xl py-3 px-4 text-[15px] text-ios-text dark:text-ios-dark-text placeholder:text-ios-subtle dark:placeholder:text-ios-dark-subtle focus:outline-none focus:ring-2 focus:ring-ios-blue/30 transition"
                                        placeholder="על מה יצא הכסף?"
                                    />
                                </div>
                                {ambiguousCategoryMatches.length > 0 && (
                                    <div className="px-4 pb-4 pt-1 border-t border-black/5 dark:border-white/10">
                                        <p className="text-xs font-medium text-ios-subtle dark:text-ios-dark-subtle mb-2">
                                            זוהו כמה התאמות לתיאור — בחרו קטגוריה:
                                        </p>
                                        <div className="flex flex-wrap gap-2">
                                            {ambiguousCategoryMatches.map((m) => (
                                                <button
                                                    key={m.name}
                                                    type="button"
                                                    onClick={() => {
                                                        setCategory(m.name);
                                                        setIsCategoryTouched(true);
                                                        setCategoryAutoDetected(false);
                                                        trigger(8);
                                                    }}
                                                    className="inline-flex items-center gap-1.5 rounded-xl bg-ios-blue/10 dark:bg-ios-blue/20 text-ios-text dark:text-ios-dark-text text-xs font-semibold py-2 px-3 active:opacity-80"
                                                >
                                                    <span>{m.icon}</span>
                                                    <span>{m.name}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Category */}
                            <CategoryPickerSection
                                categories={filteredCategories}
                                allCategories={availableCategories}
                                selectedCategory={category}
                                categorySearch={categorySearch}
                                newCategoryName={newCategoryName}
                                newCategoryEmojiInput={newCategoryEmojiInput}
                                isAddingCategory={isAddingCategory}
                                autoDetectedCategory={categoryAutoDetected ? category : undefined}
                                onSelectCategory={(name) => {
                                    setCategory(name);
                                    setIsCategoryTouched(true);
                                    setCategoryAutoDetected(false);
                                    trigger(10);
                                }}
                                onSearchChange={setCategorySearch}
                                onNewNameChange={setNewCategoryName}
                                onNewEmojiChange={setNewCategoryEmojiInput}
                                onConfirmAddCategory={() => void handleCreateCategory()}
                            />

                            {isEditingInstallment && initialData && (
                                <div className="bg-ios-blue/8 dark:bg-ios-blue/15 rounded-2xl shadow-card mb-4 p-4">
                                    <p className="text-sm font-semibold text-ios-text dark:text-ios-dark-text">
                                        תשלום {initialData.installmentNumber}/{initialData.installmentTotal}
                                    </p>
                                    <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle mt-1">
                                        זוהי הוצאה מתוך סדרת תשלומים; בכל חודש מופיע חלק נפרד עם אותו מונה.
                                    </p>
                                </div>
                            )}

                            {/* Dismiss confirm banner (S7-3) */}
                            <AnimatePresence>
                                {showDismissConfirm && (
                                    <motion.div
                                        data-testid="quickadd-dismiss-confirm"
                                        key="dismiss-confirm"
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: 8 }}
                                        transition={{ type: 'spring', damping: 30, stiffness: 400 }}
                                        className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-ios-orange/10 dark:bg-ios-orange/15 px-4 py-3"
                                    >
                                        <p className="text-sm font-medium text-ios-text dark:text-ios-dark-text">לסגור ולמחוק את מה שהוקלד?</p>
                                        <div className="flex gap-2 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => setShowDismissConfirm(false)}
                                                className="px-3 py-1.5 rounded-xl bg-ios-gray-6 dark:bg-ios-dark-fill text-sm font-semibold text-ios-text dark:text-ios-dark-text active:opacity-80"
                                            >
                                                המשך
                                            </button>
                                            <button
                                                type="button"
                                                onClick={onClose}
                                                className="px-3 py-1.5 rounded-xl bg-ios-orange text-white text-sm font-semibold active:opacity-80"
                                            >
                                                סגור
                                            </button>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {/* Actions */}
                            <div className="space-y-3">
                                <button
                                    data-testid="quickadd-submit"
                                    onClick={() => {
                                        trigger(15);
                                        handleSubmit();
                                    }}
                                    disabled={isSubmitting || !amount || !accountId}
                                    className="w-full bg-ios-blue text-white font-bold text-base py-4 rounded-2xl shadow-lg shadow-ios-blue/20 hover:bg-ios-blue/90 active:scale-[0.96] transition-[background-color,transform,opacity,box-shadow] disabled:opacity-40 disabled:shadow-none disabled:cursor-not-allowed"
                                >
                                    {isSubmitting ? 'שומר...' : initialData ? 'עדכון' : 'הוסף הוצאה'}
                                </button>

                                {initialData && (
                                    showDeleteConfirm ? (
                                        <div className="space-y-3">
                                            <div className="flex gap-3">
                                                <button
                                                    type="button"
                                                    onClick={() => setShowDeleteConfirm(false)}
                                                    className="flex-1 bg-ios-gray-6 dark:bg-ios-dark-fill text-ios-text dark:text-ios-dark-text font-bold py-3.5 rounded-2xl"
                                                >
                                                    ביטול
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => void handleDelete('single')}
                                                    disabled={isDeleting}
                                                    className="flex-1 bg-ios-red text-white font-bold py-3.5 rounded-2xl"
                                                >
                                                    {isDeleting
                                                        ? 'מוחק...'
                                                        : initialData.installmentGroupId
                                                          ? 'מחק תשלום זה'
                                                          : 'מחיקה'}
                                                </button>
                                            </div>
                                            {initialData.installmentGroupId && (
                                                <button
                                                    type="button"
                                                    onClick={() => void handleDelete('installment_group')}
                                                    disabled={isDeleting}
                                                    className="w-full border border-ios-red/40 text-ios-red font-semibold py-3 rounded-2xl text-sm"
                                                >
                                                    מחק את כל סדרת התשלומים
                                                </button>
                                            )}
                                        </div>
                                    ) : (
                                        <button
                                            onClick={() => setShowDeleteConfirm(true)}
                                            className="w-full text-ios-red hover:text-ios-red/80 font-medium py-3 transition-colors text-sm"
                                        >
                                            מחיקת הוצאה
                                        </button>
                                    )
                                )}
                            </div>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );
}
