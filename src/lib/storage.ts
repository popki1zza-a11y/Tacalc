const COIN_BALANCE_KEY = 'tacalc_coin_balance';
const GAME_SCORE_KEY = 'tacalc_game_score';
const BEST_DISTANCE_KEY = 'tacalc_runner_best_dist';
const CALC_STATE_KEY = 'tacalc_calc_state_v2';
const CALC_HISTORY_KEY = 'tacalc_calc_history_v1';

export interface SavedCalcState {
  input: string;
  operand: number | null;
  operator: '+' | '-' | '*' | '/' | null;
  lastOp: '+' | '-' | '*' | '/' | null;
  lastRight: number | null;
  waitingForNext: boolean;
  justEvaluated: boolean;
  expression: string;
}

export interface CalcHistoryEntry {
  id: number;
  expression: string;
  result: string;
}

export function loadCoinBalance(): number {
  try {
    const raw = window.localStorage.getItem(COIN_BALANCE_KEY);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function saveCoinBalance(value: number): void {
  try {
    window.localStorage.setItem(COIN_BALANCE_KEY, String(Math.max(0, Math.floor(value))));
  } catch {
    // ignore storage errors
  }
}

export function loadGameScore(): number {
  try {
    const raw = window.localStorage.getItem(GAME_SCORE_KEY);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function saveGameScore(value: number): void {
  try {
    window.localStorage.setItem(GAME_SCORE_KEY, String(Math.max(0, Math.floor(value))));
  } catch {
    // ignore storage errors
  }
}

export function loadBestDistance(): number {
  try {
    const raw = window.localStorage.getItem(BEST_DISTANCE_KEY);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function saveBestDistance(value: number): void {
  try {
    window.localStorage.setItem(BEST_DISTANCE_KEY, String(Math.max(0, Math.floor(value))));
  } catch {
    // ignore storage errors
  }
}

export function loadCalcState(): SavedCalcState | null {
  try {
    const raw = window.localStorage.getItem(CALC_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedCalcState>;
    if (typeof parsed.input !== 'string') return null;
    return {
      input: parsed.input,
      operand: typeof parsed.operand === 'number' && Number.isFinite(parsed.operand) ? parsed.operand : null,
      operator:
        parsed.operator === '+' ||
        parsed.operator === '-' ||
        parsed.operator === '*' ||
        parsed.operator === '/'
          ? parsed.operator
          : null,
      lastOp:
        parsed.lastOp === '+' ||
        parsed.lastOp === '-' ||
        parsed.lastOp === '*' ||
        parsed.lastOp === '/'
          ? parsed.lastOp
          : null,
      lastRight:
        typeof parsed.lastRight === 'number' && Number.isFinite(parsed.lastRight)
          ? parsed.lastRight
          : null,
      waitingForNext: Boolean(parsed.waitingForNext),
      justEvaluated: Boolean(parsed.justEvaluated),
      expression: typeof parsed.expression === 'string' ? parsed.expression : '',
    };
  } catch {
    return null;
  }
}

export function saveCalcState(state: SavedCalcState): void {
  try {
    window.localStorage.setItem(CALC_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function loadCalcHistory(): CalcHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(CALC_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e): e is CalcHistoryEntry =>
          typeof e?.id === 'number' &&
          typeof e?.expression === 'string' &&
          typeof e?.result === 'string'
      )
      .slice(0, 40);
  } catch {
    return [];
  }
}

export function saveCalcHistory(entries: CalcHistoryEntry[]): void {
  try {
    window.localStorage.setItem(CALC_HISTORY_KEY, JSON.stringify(entries.slice(0, 40)));
  } catch {
    // ignore storage errors
  }
}
