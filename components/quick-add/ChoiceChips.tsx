'use client';

export type ChoiceOption<T extends string> = {
  value: T;
  label: string;
  icon?: string;
  testId?: string;
  disabled?: boolean;
};

type Props<T extends string> = {
  label: string;
  options: ChoiceOption<T>[];
  value: T | '';
  onChange: (value: T) => void;
  /** Visually emphasise that no option is chosen yet (e.g. account not picked). */
  highlightEmpty?: boolean;
  testId?: string;
};

/** iOS-style row of large, tappable chips (≥44px) for one-of-N choices in Quick Add. */
export default function ChoiceChips<T extends string>({ label, options, value, onChange, highlightEmpty, testId }: Props<T>) {
  return (
    <div role="radiogroup" aria-label={label} data-testid={testId}>
      <p className="text-xs font-semibold text-ios-subtle dark:text-ios-dark-subtle uppercase tracking-wider mb-2 px-1">{label}</p>
      <div
        className={`flex flex-wrap gap-2 rounded-xl ${
          highlightEmpty && !value ? 'ring-2 ring-ios-orange/40 ring-offset-2 ring-offset-ios-card dark:ring-offset-ios-dark-card' : ''
        }`}
      >
        {options.map((opt) => {
          const selected = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={opt.testId}
              disabled={opt.disabled}
              onClick={() => onChange(opt.value)}
              className={`min-h-[44px] flex-1 min-w-[30%] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold active:scale-[0.96] transition-[background-color,color,transform,opacity] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ios-blue/35 ${
                selected
                  ? 'bg-ios-blue text-white shadow-card'
                  : 'bg-ios-gray-6 dark:bg-ios-dark-fill text-ios-text dark:text-ios-dark-text'
              }`}
            >
              {opt.icon && <span aria-hidden="true">{opt.icon}</span>}
              <span className="truncate">{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
