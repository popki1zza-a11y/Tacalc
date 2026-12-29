export type Operator = '+' | '-' | '*' | '/';

export type ScoreMilestone = 'none' | 'money' | 'pro';

export const DISPLAY_OP: Record<Operator, string> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
};

export function cleanNumber(value: number): number {
  if (!Number.isFinite(value)) return value;
  const rounded = Number.parseFloat(value.toPrecision(12));
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function applyOperation(left: number, right: number, op: Operator): number | null {
  switch (op) {
    case '+':
      return cleanNumber(left + right);
    case '-':
      return cleanNumber(left - right);
    case '*':
      return cleanNumber(left * right);
    case '/':
      if (right === 0) return null;
      return cleanNumber(left / right);
  }
}

/**
 * Milestone tiers:
 * - > 99 and < 100 -> 'money' ("Money received!")
 * - >= 100         -> 'pro'   ("Wah Wah! Pro Player!")
 */
export function getScoreMilestone(value: number | null): ScoreMilestone {
  if (value === null || !Number.isFinite(value)) return 'none';
  if (value >= 100) return 'pro';
  if (value > 99) return 'money';
  return 'none';
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return 'Error';
  const cleaned = cleanNumber(value);
  const abs = Math.abs(cleaned);
  if (abs >= 1e13 || (abs > 0 && abs < 1e-7)) {
    return cleaned.toExponential(6).replace(/\.?0+e/, 'e');
  }
  const [intPart, decPart] = String(cleaned).split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
}

export function formatInputString(raw: string): string {
  if (!raw) return '0';
  if (raw === '-') return '−';
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [intPart, decPart] = unsigned.split('.');
  const formattedInt = (intPart || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const prefix = negative ? '−' : '';
  return decPart !== undefined ? `${prefix}${formattedInt}.${decPart}` : `${prefix}${formattedInt}`;
}

export function getDisplaySizeClass(text: string): string {
  const len = text.length;
  if (len <= 7) return 'text-6xl sm:text-[4rem]';
  if (len <= 10) return 'text-5xl sm:text-[3.25rem]';
  if (len <= 13) return 'text-4xl sm:text-[2.75rem]';
  return 'text-3xl sm:text-[2.25rem]';
}
