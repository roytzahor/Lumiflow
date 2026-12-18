// Single source of truth for the iOS semantic colours.
// tailwind.config.ts builds the `ios-*` utility classes from this object, and
// components that need a raw colour value (chart fills, inline SVG) import it
// here instead of hard-coding hex.

export const IOS_SEMANTIC_COLORS = {
    blue: "#007AFF",
    green: "#34C759",
    red: "#FF3B30",
    orange: "#FF9500",
    yellow: "#FFCC00",
    indigo: "#5856D6",
    pink: "#FF2D55",
    teal: "#5AC8FA",
    purple: "#AF52DE",
} as const;

export type IosSemanticColor = keyof typeof IOS_SEMANTIC_COLORS;

/** Category colours for the spending chart, in display order. */
export const IOS_CHART_PALETTE: readonly string[] = [
    IOS_SEMANTIC_COLORS.blue,
    IOS_SEMANTIC_COLORS.orange,
    IOS_SEMANTIC_COLORS.pink,
    IOS_SEMANTIC_COLORS.indigo,
    IOS_SEMANTIC_COLORS.green,
    IOS_SEMANTIC_COLORS.purple,
    IOS_SEMANTIC_COLORS.teal,
    IOS_SEMANTIC_COLORS.red,
    IOS_SEMANTIC_COLORS.yellow,
];
