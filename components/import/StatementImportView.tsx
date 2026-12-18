"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronDown, FileSpreadsheet, Loader2, Repeat, Upload } from "lucide-react";
import { toast } from "sonner";
import Money from "@/components/ui/Money";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { analyzeStatement, importStatementLines, type StatementImportItem } from "@/app/actions/statement-import";
import { parseCsv } from "@/lib/statement-import/csv";
import { parseStatementRows, StatementFormatError, type StatementCell } from "@/lib/statement-import/parse";
import type { RecurringReason, StatementLineResult, SuggestionKind } from "@/lib/statement-import/match";
import { formatDateInputForDisplay } from "@/lib/date-only";
import type { AccountType } from "@/lib/types";

type AccountOption = { id: string; name: string; type: AccountType };
type CategoryOption = { name: string; icon: string };

/** Weak matches: amount and date agree but the business name differs, so the user decides. */
function isToCheck(r: StatementLineResult): boolean {
  return r.status !== "missing" && r.confidence === "weak";
}

function isLogged(r: StatementLineResult): boolean {
  return r.status !== "missing" && r.confidence === "strong";
}

function matchLabel(r: StatementLineResult): string {
  if (r.status === "matched") {
    const t = r.matchedTransaction;
    return `${t.description || "ללא תיאור"} · ${formatDateInputForDisplay(t.date, "he-IL")}`;
  }
  if (r.status === "covered-by-recurring") {
    return `הוצאה קבועה: ${r.matchedRecurring.description || "ללא תיאור"} · כל ${r.matchedRecurring.dayOfMonth} בחודש`;
  }
  return "";
}

function matchAmount(r: StatementLineResult): number | null {
  if (r.status === "matched") return r.matchedTransaction.amount;
  if (r.status === "covered-by-recurring") return r.matchedRecurring.amount;
  return null;
}

type Draft = {
  selected: boolean;
  kind: SuggestionKind;
  category: string;
  accountId: string;
};

const FALLBACK_CATEGORIES = ["כללי", "אחר"];

// The auto-detect dictionary uses a few names that differ from the default categories.
const CATEGORY_ALIASES: Record<string, string[]> = {
  "אוכל": ["מזון"],
  "סופר": ["מזון"],
  "מגורים": ["דיור"],
};

function pickCategory(suggested: string | null, available: Set<string>, first: string): string {
  const candidates = suggested ? [suggested, ...(CATEGORY_ALIASES[suggested] ?? [])] : [];
  for (const name of [...candidates, ...FALLBACK_CATEGORIES]) {
    if (available.has(name)) return name;
  }
  return first;
}

const REASON_LABEL: Record<RecurringReason, string> = {
  "standing-order": "הוראת קבע",
  subscription: "נראה כמו מנוי",
  "seen-before": "הופיע גם בחודש קודם",
};

async function readRows(file: File): Promise<StatementCell[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    return parseCsv(await file.text());
  }
  if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    return (await readSheet(file)) as StatementCell[][];
  }
  if (name.endsWith(".xls")) {
    throw new StatementFormatError("קובץ ‎.xls‎ ישן: פתחו אותו באקסל ושמרו בשם כ־‎.xlsx‎ או ‎.csv‎");
  }
  throw new StatementFormatError("אפשר להעלות קבצי ‎.xlsx‎ או ‎.csv‎");
}

function lineKey(result: StatementLineResult): string {
  return `${result.line.sourceRow}-${result.line.date}-${result.line.amount}`;
}

export default function StatementImportView({
  accounts,
  categories,
}: {
  accounts: AccountOption[];
  categories: CategoryOption[];
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [results, setResults] = useState<StatementLineResult[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [skipped, setSkipped] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, startAnalyze] = useTransition();
  const [importing, startImport] = useTransition();
  const [importedCount, setImportedCount] = useState<number | null>(null);

  const defaultAccountId = (accounts.find((a) => a.type === "PRIVATE") ?? accounts[0])?.id ?? "";
  const categoryNames = useMemo(() => new Set(categories.map((c) => c.name)), [categories]);

  const all = results ?? [];
  const missing = all.filter((r) => r.status === "missing");
  const toCheck = all.filter(isToCheck);
  const logged = all.filter(isLogged);
  const selectedItems = [...missing, ...toCheck].filter((r) => drafts[lineKey(r)]?.selected);

  function handleFile(file: File) {
    setError(null);
    setResults(null);
    setImportedCount(null);
    setFileName(file.name);
    startAnalyze(async () => {
      try {
        const rows = await readRows(file);
        const parsed = parseStatementRows(rows);
        setSkipped(parsed.skippedRows);
        if (parsed.lines.length === 0) {
          setError("לא מצאנו הוצאות בקובץ");
          return;
        }
        const response = await analyzeStatement(parsed.lines);
        if (!response.success) {
          setError("לא הצלחנו לבדוק את הקובץ. נסו שוב.");
          return;
        }
        const next: Record<string, Draft> = {};
        for (const r of response.results) {
          if (isLogged(r)) continue;
          next[lineKey(r)] = {
            selected: r.status === "missing",
            kind: r.suggestion.kind,
            category: pickCategory(r.suggestion.category, categoryNames, categories[0]?.name ?? FALLBACK_CATEGORIES[0]),
            accountId: defaultAccountId,
          };
        }
        setDrafts(next);
        setResults(response.results);
      } catch (e) {
        setError(e instanceof StatementFormatError ? e.message : "לא הצלחנו לקרוא את הקובץ");
      }
    });
  }

  function updateDraft(key: string, patch: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }

  function handleImport() {
    const items: StatementImportItem[] = selectedItems.map((r) => {
      const d = drafts[lineKey(r)];
      return { line: r.line, kind: d.kind, category: d.category, accountId: d.accountId };
    });
    startImport(async () => {
      const response = await importStatementLines(items);
      if (!response.success) {
        toast.error("השמירה נכשלה. נסו שוב.");
        return;
      }
      toast.success(`נוספו ${response.created} הוצאות`);
      setImportedCount(response.created);
      setResults(null);
      router.refresh();
    });
  }

  function renderCard(r: StatementLineResult, mode: "missing" | "check") {
    const key = lineKey(r);
    const draft = drafts[key];
    if (!draft) return null;
    const kindOptions = [
      { value: "one-time", label: "חד־פעמי" },
      { value: "recurring", label: "כל חודש" },
      ...(r.line.installment ? [{ value: "installment", label: "תשלומים" }] : []),
    ];
    const similarAmount = matchAmount(r);
    return (
      <article
        key={key}
        data-testid={mode === "missing" ? "statement-missing-row" : "statement-check-row"}
        className={`rounded-3xl shadow-card bg-ios-card dark:bg-ios-dark-card p-4 space-y-3 transition-opacity ${
          draft.selected || mode === "check" ? "" : "opacity-60"
        }`}
      >
        <div className="flex items-start gap-3">
          <span className="flex-1 min-w-0">
            <span className="block font-semibold truncate">{r.line.description}</span>
            <span className="block text-xs text-ios-subtle dark:text-ios-dark-subtle tabular-nums">
              {formatDateInputForDisplay(r.line.date, "he-IL")}
              {r.line.installment ? ` · תשלום ${r.line.installment.number} מתוך ${r.line.installment.total}` : ""}
            </span>
          </span>
          <Money amount={r.line.amount} signed={false} className="font-bold shrink-0" />
        </div>

        {mode === "check" ? (
          <div className="rounded-2xl bg-ios-fill dark:bg-ios-dark-fill px-3 py-2 flex items-start gap-2 text-sm">
            <span className="flex-1 min-w-0 text-pretty">
              <span className="text-ios-subtle dark:text-ios-dark-subtle">דומה ל: </span>
              {matchLabel(r)}
            </span>
            {similarAmount !== null ? <Money amount={similarAmount} signed={false} className="shrink-0" /> : null}
          </div>
        ) : null}

        <label className="flex items-center gap-3 min-h-11 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.selected}
            onChange={(e) => updateDraft(key, { selected: e.target.checked })}
            className="size-5 accent-ios-blue shrink-0"
          />
          <span className="text-sm font-medium">
            {mode === "check" ? "זו הוצאה אחרת, להוסיף אותה" : "להוסיף"}
          </span>
        </label>

        {r.suggestion.recurringReason && draft.selected ? (
          <p className="flex items-center gap-1.5 text-xs font-medium text-ios-indigo">
            <Repeat className="size-3.5" aria-hidden />
            {REASON_LABEL[r.suggestion.recurringReason]}: כדאי להוסיף כהוצאה חוזרת
          </p>
        ) : null}

        {draft.selected ? (
          <div className="space-y-2">
            <SegmentedControl
              ariaLabel="כמה פעמים"
              options={kindOptions}
              value={draft.kind}
              onChange={(v) => updateDraft(key, { kind: v as SuggestionKind })}
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="קטגוריה"
                value={draft.category}
                onChange={(e) => updateDraft(key, { category: e.target.value })}
                className="min-h-11 rounded-xl bg-ios-fill dark:bg-ios-dark-fill px-3 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="חשבון"
                value={draft.accountId}
                onChange={(e) => updateDraft(key, { accountId: e.target.value })}
                className="min-h-11 rounded-xl bg-ios-fill dark:bg-ios-dark-fill px-3 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.type === "SHARED" ? "משותף · " : ""}
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : null}
      </article>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-3xl shadow-card bg-ios-card dark:bg-ios-dark-card p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-2xl bg-ios-blue/10 text-ios-blue flex items-center justify-center shrink-0">
            <FileSpreadsheet className="size-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold">העלאת קובץ</h2>
            <p className="text-sm text-ios-subtle dark:text-ios-dark-subtle text-pretty">
              ייצוא לאקסל (‎.xlsx‎) או CSV מאתר הבנק או מחברת האשראי (מקס, ישראכרט, כאל).
            </p>
          </div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.csv,.txt,.xls"
          className="sr-only"
          data-testid="statement-file-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={analyzing || importing}
          className="w-full min-h-11 rounded-2xl bg-ios-blue text-white font-semibold flex items-center justify-center gap-2 active:scale-[0.96] transition-transform disabled:opacity-60"
        >
          {analyzing ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Upload className="size-5" aria-hidden />}
          {analyzing ? "בודקים…" : fileName ? "בחירת קובץ אחר" : "בחירת קובץ"}
        </button>
        {fileName && !analyzing ? (
          <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle truncate" dir="ltr">
            {fileName}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-ios-red text-pretty">
            {error}
          </p>
        ) : null}
        <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle text-pretty">
          הקובץ נקרא בדפדפן שלכם. לשרת נשלחים רק התאריך, שם בית העסק והסכום של כל שורה.
        </p>
      </section>

      {importedCount !== null ? (
        <section className="rounded-3xl shadow-card bg-ios-card dark:bg-ios-dark-card p-5 flex items-center gap-3">
          <CheckCircle2 className="size-6 text-ios-green shrink-0" aria-hidden />
          <p className="font-semibold">
            נוספו <span className="tabular-nums">{importedCount}</span> הוצאות. הכל מעודכן.
          </p>
        </section>
      ) : null}

      {results ? (
        <>
          <section className="rounded-3xl shadow-card bg-ios-card dark:bg-ios-dark-card p-5" data-testid="statement-summary">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-ios-fill dark:bg-ios-dark-fill p-3">
                <p className="text-2xl font-bold tabular-nums text-ios-green">{logged.length}</p>
                <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle">כבר רשומות</p>
              </div>
              <div className="rounded-2xl bg-ios-fill dark:bg-ios-dark-fill p-3">
                <p className="text-2xl font-bold tabular-nums text-ios-indigo">{toCheck.length}</p>
                <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle">לבדיקה</p>
              </div>
              <div className="rounded-2xl bg-ios-fill dark:bg-ios-dark-fill p-3">
                <p className="text-2xl font-bold tabular-nums text-ios-orange">{missing.length}</p>
                <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle">חסרות</p>
              </div>
            </div>
            {skipped > 0 ? (
              <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle mt-3">
                <span className="tabular-nums">{skipped}</span> שורות לא נקראו (תאריך או סכום לא תקינים).
              </p>
            ) : null}
          </section>

          {missing.length === 0 && toCheck.length === 0 ? (
            <section className="rounded-3xl shadow-card bg-ios-card dark:bg-ios-dark-card p-5 flex items-center gap-3">
              <CheckCircle2 className="size-6 text-ios-green shrink-0" aria-hidden />
              <p className="font-semibold">כל ההוצאות בדוח כבר רשומות. כל הכבוד!</p>
            </section>
          ) : null}

          {toCheck.length > 0 ? (
            <section className="space-y-3" aria-label="לבדיקה">
              <div className="px-1">
                <h2 className="text-lg font-bold">לבדיקה</h2>
                <p className="text-sm text-ios-subtle dark:text-ios-dark-subtle text-pretty">
                  הסכום והתאריך דומים להוצאה שכבר רשמתם, אבל השם שונה. סמנו אם זו הוצאה אחרת.
                </p>
              </div>
              {toCheck.map((r) => renderCard(r, "check"))}
            </section>
          ) : null}

          {missing.length > 0 ? (
            <section className="space-y-3" aria-label="הוצאות חסרות">
              <h2 className="text-lg font-bold px-1">מה חסר</h2>
              {missing.map((r) => renderCard(r, "missing"))}
            </section>
          ) : null}

          {missing.length + toCheck.length > 0 ? (
            <div className="sticky bottom-[calc(6.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-4 z-10">
              <button
                type="button"
                data-testid="statement-import-submit"
                onClick={handleImport}
                disabled={importing || selectedItems.length === 0 || !defaultAccountId}
                className="w-full min-h-12 rounded-2xl bg-ios-blue text-white font-semibold shadow-elevated flex items-center justify-center gap-2 active:scale-[0.96] transition-transform disabled:opacity-60"
              >
                {importing ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null}
                הוספת <span className="tabular-nums">{selectedItems.length}</span> הוצאות
              </button>
            </div>
          ) : null}

          {logged.length > 0 ? (
            <details className="rounded-3xl shadow-card bg-ios-card dark:bg-ios-dark-card group" data-testid="statement-logged-list">
              <summary className="min-h-11 px-5 py-3 flex items-center justify-between cursor-pointer font-semibold list-none">
                <span>
                  כבר רשומות (<span className="tabular-nums">{logged.length}</span>)
                </span>
                <ChevronDown className="size-5 text-ios-subtle transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <ul className="px-5 pb-4 divide-y divide-ios-gray-5 dark:divide-white/10">
                {logged.map((r) => (
                  <li key={lineKey(r)} className="py-2.5 flex items-start gap-3" data-testid="statement-logged-row">
                    <span className="flex-1 min-w-0">
                      <span className="block font-medium truncate">{r.line.description}</span>
                      <span className="block text-xs text-ios-subtle dark:text-ios-dark-subtle truncate">
                        נמצא: {matchLabel(r)}
                      </span>
                    </span>
                    <Money amount={r.line.amount} signed={false} className="font-semibold shrink-0" />
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
