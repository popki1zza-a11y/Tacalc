import {
  Battery,
  Delete,
  FileCode2,
  RotateCcw,
  Signal,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalcKey } from './components/CalcKey';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RunnerGame } from './components/RunnerGame';
import { ScriptDrawer } from './components/ScriptDrawer';
import {
  applyOperation,
  DISPLAY_OP,
  formatInputString,
  formatNumber,
  getDisplaySizeClass,
  getScoreMilestone,
  type Operator,
  type ScoreMilestone,
} from './lib/calc';
import {
  announceReturnedGamePoints,
  LAKH_BYE_TEXT,
  MONEY_RECEIVED_TEXT,
  playKeyTap,
  playSheruClip,
  PRO_PLAYER_TEXT,
  SECRET_VOICE_111,
  SECRET_VOICE_66,
  SPECIAL_0_PLUS_1_TEXT,
  SPECIAL_1_PLUS_1_TEXT,
  SPECIAL_5_PLUS_1_TEXT,
  stopAllAudio,
  triggerFivePlusOneVoice,
  triggerLakhMilestone,
  triggerMoneyMilestone,
  triggerOnePlusOneVoice,
  triggerProMilestone,
  triggerSecretVoice,
  triggerZeroPlusOneVoice,
  unlockAudio,
} from './lib/sound';
import {
  loadCalcHistory,
  loadCalcState,
  saveCalcHistory,
  saveCalcState,
  type CalcHistoryEntry,
} from './lib/storage';

interface CalcState {
  input: string;
  operand: number | null;
  operator: Operator | null;
  lastOp: Operator | null;
  lastRight: number | null;
  waitingForNext: boolean;
  justEvaluated: boolean;
  error: string | null;
  expression: string;
}

type AppMode = 'calc' | 'runner';

interface MilestoneBanner {
  tier: 'money' | 'pro' | 'lakh' | 'secret' | 'special11' | 'sheru';
  headline: string;
  detail: string;
  includedMoney: boolean;
}

const DEFAULT_STATE: CalcState = {
  input: '0',
  operand: null,
  operator: null,
  lastOp: null,
  lastRight: null,
  waitingForNext: false,
  justEvaluated: false,
  error: null,
  expression: '',
};

const VOICE_MUTE_KEY = 'tacalc_voice_muted';
const SFX_MUTE_KEY = 'tacalc_sfx_muted';

function formatClock(date: Date): string {
  const h = date.getHours();
  const m = date.getMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
}

export default function App() {
  const [state, setState] = useState<CalcState>(() => {
    const saved = loadCalcState();
    if (!saved) return DEFAULT_STATE;
    return { ...saved, error: null };
  });
  const [history, setHistory] = useState<CalcHistoryEntry[]>(() => loadCalcHistory());
  const [scriptOpen, setScriptOpen] = useState(false);
  const [mode, setMode] = useState<AppMode>('calc');

  const [voiceMuted, setVoiceMuted] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(VOICE_MUTE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SFX_MUTE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [milestone, setMilestone] = useState<ScoreMilestone>(() => {
    const saved = loadCalcState();
    const val = saved ? Number.parseFloat(saved.input) : 0;
    return getScoreMilestone(val);
  });
  const [banner, setBanner] = useState<MilestoneBanner | null>(null);
  const [flash, setFlash] = useState<{ tier: 'money' | 'pro' | 'lakh'; id: number } | null>(null);
  const [bumpId, setBumpId] = useState<number>(0);
  const [clock, setClock] = useState<string>(() => formatClock(new Date()));

  const stateRef = useRef(state);
  stateRef.current = state;
  const voiceMutedRef = useRef(voiceMuted);
  voiceMutedRef.current = voiceMuted;
  const sfxMutedRef = useRef(sfxMuted);
  sfxMutedRef.current = sfxMuted;
  const modeRef = useRef<AppMode>(mode);
  modeRef.current = mode;

  // Prevent automatic voice playback on initial open or page refresh!
  const hasInteractedRef = useRef(false);

  // Tracks upward crossings cleanly without repeating
  const lastMilestoneRef = useRef<ScoreMilestone>(milestone);
  const lakhPlayedRef = useRef<boolean>(false);

  // Secret combo trackers (NEVER displayed in the UI)
  // 1) Hidden 3D game unlock sequence: enter 100 -> press ÷ -> press × (or press 100 + ANY)
  const secretGameStageRef = useRef<'idle' | 'got100div'>('idle');
  // 2) Tracks 100/ANY button pairing for hidden game launch
  const comboTokenRef = useRef<'none' | '100' | 'any'>('none');
  // 3) Hidden digit sequence for 66
  const secretSeqRef = useRef<string>('');
  const secret66FiredRef = useRef<boolean>(false);
  // 4) Strict Sheru Bhai voice combo tracker: ONLY plays when 1 + 1 is pressed together with 0
  const sheruComboRef = useRef<string>('');
  const sheruComboFiredRef = useRef<boolean>(false);

  const historyPushedRef = useRef<boolean>(false);
  const lastGamePointsRef = useRef<number>(0);
  const flashTimerRef = useRef<number | null>(null);

  // Save calculator state whenever it changes (so Back / refresh preserves display)
  useEffect(() => {
    if (state.error) return;
    saveCalcState({
      input: state.input,
      operand: state.operand,
      operator: state.operator,
      lastOp: state.lastOp,
      lastRight: state.lastRight,
      waitingForNext: state.waitingForNext,
      justEvaluated: state.justEvaluated,
      expression: state.expression,
    });
  }, [state]);

  // Clock ticker
  useEffect(() => {
    const id = window.setInterval(() => setClock(formatClock(new Date())), 15000);
    return () => window.clearInterval(id);
  }, []);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      stopAllAudio();
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  // Android Back button support via History API: exit game -> return to calculator with state intact
  useEffect(() => {
    const onPopState = () => {
      if (modeRef.current === 'runner') {
        historyPushedRef.current = false;
        stopAllAudio();
        setMode('calc');
        const pts = lastGamePointsRef.current;
        if (pts > 0) {
          window.setTimeout(() => {
            setBanner({
              tier: 'pro',
              headline: `+${pts.toLocaleString()} Points!`,
              detail: 'Collected from City Runner',
              includedMoney: false,
            });
            announceReturnedGamePoints(pts, voiceMutedRef.current, sfxMutedRef.current);
            lastGamePointsRef.current = 0;
          }, 120);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const enterHiddenGame = useCallback(() => {
    stopAllAudio();
    secretGameStageRef.current = 'idle';
    lastGamePointsRef.current = 0;
    if (!historyPushedRef.current) {
      try {
        window.history.pushState({ tacalcGame: true }, '');
        historyPushedRef.current = true;
      } catch {
        // ignore history errors inside restricted frames
      }
    }
    setMode('runner');
  }, []);

  const exitHiddenGame = useCallback((sessionPoints = 0) => {
    stopAllAudio();
    const pts = sessionPoints > 0 ? sessionPoints : lastGamePointsRef.current;
    lastGamePointsRef.current = 0;
    setMode('calc');
    if (historyPushedRef.current) {
      historyPushedRef.current = false;
      try {
        if (window.history.state?.tacalcGame) {
          window.history.back();
        }
      } catch {
        // ignore
      }
    }
    if (pts > 0) {
      window.setTimeout(() => {
        setBanner({
          tier: 'pro',
          headline: `+${pts.toLocaleString()} Points!`,
          detail: 'Collected from City Runner',
          includedMoney: false,
        });
        announceReturnedGamePoints(pts, voiceMutedRef.current, sfxMutedRef.current);
      }, 120);
    }
  }, []);

  const pushHistory = useCallback((expression: string, result: string) => {
    setHistory((prev) => {
      const next: CalcHistoryEntry[] = [
        { id: Date.now() + Math.random(), expression, result },
        ...prev,
      ].slice(0, 40);
      saveCalcHistory(next);
      return next;
    });
  }, []);

  const triggerVisualCelebration = useCallback((tier: 'money' | 'pro' | 'lakh') => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    const id = Date.now();
    setFlash({ tier, id });
    setBumpId(id);
    flashTimerRef.current = window.setTimeout(() => {
      setFlash(null);
    }, 720);
  }, []);

  const evaluateMilestone = useCallback(
    (value: number | null, forceReplay = false) => {
      if (!forceReplay && !hasInteractedRef.current) return;

      const next = getScoreMilestone(value);
      const prev = lastMilestoneRef.current;
      setMilestone(next);

      if (value !== null && Number.isFinite(value) && value < 100000) {
        lakhPlayedRef.current = false;
      }

      if (next === 'none') {
        lastMilestoneRef.current = 'none';
        return;
      }

      // ₹1,00,000+ fanfare + "Is equal to the bye." (no Sheru Bhai MP3 here)
      if (value !== null && Number.isFinite(value) && value >= 100000) {
        if (!forceReplay && lakhPlayedRef.current) return;
        lakhPlayedRef.current = true;
        lastMilestoneRef.current = 'pro';
        setBanner({
          tier: 'lakh',
          headline: '₹1,00,000+',
          detail: LAKH_BYE_TEXT,
          includedMoney: false,
        });
        triggerVisualCelebration('lakh');
        triggerLakhMilestone(voiceMutedRef.current, sfxMutedRef.current);
        return;
      }

      if (!forceReplay && next === prev) {
        return;
      }

      if (next === 'money') {
        lastMilestoneRef.current = 'money';
        setBanner({
          tier: 'money',
          headline: MONEY_RECEIVED_TEXT,
          detail: 'Score passed 99',
          includedMoney: true,
        });
        triggerVisualCelebration('money');
        triggerMoneyMilestone(voiceMutedRef.current, sfxMutedRef.current);
        return;
      }

      // next === 'pro' (=== 100)
      const includeMoneyFirst = forceReplay ? true : prev === 'none';
      lastMilestoneRef.current = 'pro';
      setBanner({
        tier: 'pro',
        headline: PRO_PLAYER_TEXT,
        detail: includeMoneyFirst ? MONEY_RECEIVED_TEXT : 'Score reached 100+',
        includedMoney: includeMoneyFirst,
      });
      triggerVisualCelebration('pro');
      triggerProMilestone(voiceMutedRef.current, sfxMutedRef.current, includeMoneyFirst);
    },
    [triggerVisualCelebration]
  );

  const toggleVoiceMute = useCallback(() => {
    hasInteractedRef.current = true;
    unlockAudio();
    setVoiceMuted((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(VOICE_MUTE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      if (next) stopAllAudio();
      return next;
    });
  }, []);

  const toggleSfxMute = useCallback(() => {
    hasInteractedRef.current = true;
    unlockAudio();
    setSfxMuted((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SFX_MUTE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleReplayBanner = useCallback(() => {
    if (!banner) return;
    hasInteractedRef.current = true;
    unlockAudio();
    if (banner.tier === 'sheru') {
      triggerVisualCelebration('lakh');
      playSheruClip(voiceMutedRef.current, { volume: 1 });
    } else if (banner.tier === 'pro' && banner.detail === 'Collected from City Runner') {
      const parsed = Number.parseInt(banner.headline.replace(/[^0-9]/g, ''), 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        announceReturnedGamePoints(parsed, voiceMutedRef.current, sfxMutedRef.current);
      }
    } else if (banner.tier === 'lakh') {
      triggerVisualCelebration('lakh');
      triggerLakhMilestone(voiceMutedRef.current, sfxMutedRef.current);
    } else if (banner.tier === 'special11') {
      if (banner.detail === '0 + 1 = 1') {
        triggerZeroPlusOneVoice(voiceMutedRef.current, sfxMutedRef.current);
      } else if (banner.detail === '5 + 1 = 6') {
        triggerFivePlusOneVoice(voiceMutedRef.current, sfxMutedRef.current);
      } else {
        triggerOnePlusOneVoice(voiceMutedRef.current, sfxMutedRef.current);
      }
    } else if (banner.tier === 'secret') {
      triggerSecretVoice(banner.headline, voiceMutedRef.current, sfxMutedRef.current);
    } else if (banner.tier === 'money') {
      triggerVisualCelebration('money');
      triggerMoneyMilestone(voiceMutedRef.current, sfxMutedRef.current);
    } else {
      triggerVisualCelebration('pro');
      triggerProMilestone(voiceMutedRef.current, sfxMutedRef.current, banner.includedMoney);
    }
  }, [banner, triggerVisualCelebration]);

  const handleQuick100 = useCallback(() => {
    hasInteractedRef.current = true;
    unlockAudio();
    playKeyTap(sfxMutedRef.current, true);

    // Pressing 100 + ANY (in either order) opens the hidden 3D game!
    if (comboTokenRef.current === 'any') {
      comboTokenRef.current = 'none';
      enterHiddenGame();
      return;
    }

    comboTokenRef.current = '100';
    setState((prev) => ({
      ...prev,
      input: '100',
      waitingForNext: false,
      justEvaluated: false,
      error: null,
    }));
  }, [enterHiddenGame]);

  const handleAnyPress = useCallback(() => {
    hasInteractedRef.current = true;
    unlockAudio();
    playKeyTap(sfxMutedRef.current, true);

    const prev = stateRef.current;

    // 100 + ANY -> immediately launch the 3D City Runner game!
    if (comboTokenRef.current === '100' || (prev.input === '100' && !prev.waitingForNext && !prev.error)) {
      comboTokenRef.current = 'none';
      enterHiddenGame();
      return;
    }

    comboTokenRef.current = 'any';
  }, [enterHiddenGame]);

  const tryTriggerSheruCombo = useCallback(
    (nextToken: string): boolean => {
      const updated = (sheruComboRef.current + nextToken).slice(-8);
      sheruComboRef.current = updated;
      const matched =
        updated.endsWith('1+1+0') ||
        updated.endsWith('1+10') ||
        updated.endsWith('1+1=0') ||
        updated.endsWith('0+1+1=');
      if (matched && !sheruComboFiredRef.current) {
        sheruComboFiredRef.current = true;
        setBanner({
          tier: 'sheru',
          headline: 'Sheru Bhai!',
          detail: '1 + 1 + 0',
          includedMoney: false,
        });
        triggerVisualCelebration('lakh');
        playSheruClip(voiceMutedRef.current, { volume: 1 });
        return true;
      }
      if (nextToken === '=') {
        sheruComboFiredRef.current = false;
      }
      return false;
    },
    [triggerVisualCelebration]
  );

  const handleDigit = useCallback((digit: string) => {
    hasInteractedRef.current = true;
    unlockAudio();
    playKeyTap(sfxMutedRef.current, false);
    secretGameStageRef.current = 'idle';
    comboTokenRef.current = 'none';

    const sheruMatched = tryTriggerSheruCombo(digit);
    const prev = stateRef.current;
    if (prev.error) {
      secretSeqRef.current = digit;
      secret66FiredRef.current = false;
      lastMilestoneRef.current = 'none';
      lakhPlayedRef.current = false;
      setMilestone('none');
      if (!sheruMatched) setBanner(null);
      setState({ ...DEFAULT_STATE, input: digit });
      return;
    }

    if (prev.waitingForNext || prev.justEvaluated) {
      secretSeqRef.current = digit;
      secret66FiredRef.current = false;
      if (prev.justEvaluated) {
        lastMilestoneRef.current = 'none';
        lakhPlayedRef.current = false;
        setMilestone('none');
        if (!sheruMatched) setBanner(null);
      }
      setState({
        ...prev,
        input: digit,
        waitingForNext: false,
        justEvaluated: false,
        expression: prev.justEvaluated ? '' : prev.expression,
        operand: prev.justEvaluated ? null : prev.operand,
        operator: prev.justEvaluated ? null : prev.operator,
      });
      return;
    }

    // Unlimited number entry (allow long inputs smoothly)
    const nextInput =
      prev.input === '0' ? digit : prev.input === '-0' ? `-${digit}` : prev.input + digit;

    secretSeqRef.current = (secretSeqRef.current + digit).slice(-6);
    if (secretSeqRef.current.endsWith('66') && !secret66FiredRef.current) {
      secret66FiredRef.current = true;
      setBanner({
        tier: 'secret',
        headline: SECRET_VOICE_66,
        detail: '66',
        includedMoney: false,
      });
      triggerSecretVoice(SECRET_VOICE_66, voiceMutedRef.current, sfxMutedRef.current);
    }

    setState({ ...prev, input: nextInput });
  }, [tryTriggerSheruCombo]);

  const handleDecimal = useCallback(() => {
    hasInteractedRef.current = true;
    unlockAudio();
    playKeyTap(sfxMutedRef.current, false);
    secretGameStageRef.current = 'idle';

    const prev = stateRef.current;
    if (prev.error) {
      lastMilestoneRef.current = 'none';
      lakhPlayedRef.current = false;
      setMilestone('none');
      setBanner(null);
      setState({ ...DEFAULT_STATE, input: '0.' });
      return;
    }

    if (prev.waitingForNext || prev.justEvaluated) {
      if (prev.justEvaluated) {
        lastMilestoneRef.current = 'none';
        lakhPlayedRef.current = false;
        setMilestone('none');
        setBanner(null);
      }
      setState({
        ...prev,
        input: '0.',
        waitingForNext: false,
        justEvaluated: false,
        expression: prev.justEvaluated ? '' : prev.expression,
        operand: prev.justEvaluated ? null : prev.operand,
        operator: prev.justEvaluated ? null : prev.operator,
      });
      return;
    }

    if (prev.input.includes('.')) return;
    setState({ ...prev, input: `${prev.input}.` });
  }, []);

  const handleClear = useCallback(() => {
    hasInteractedRef.current = true;
    unlockAudio();
    playKeyTap(sfxMutedRef.current, true);
    stopAllAudio();
    secretGameStageRef.current = 'idle';
    comboTokenRef.current = 'none';
    sheruComboRef.current = '';
    sheruComboFiredRef.current = false;
    secretSeqRef.current = '';
    secret66FiredRef.current = false;
    lastMilestoneRef.current = 'none';
    lakhPlayedRef.current = false;
    setMilestone('none');
    setBanner(null);
    setFlash(null);
    setState(DEFAULT_STATE);
  }, []);

  const handleBackspace = useCallback(() => {
    hasInteractedRef.current = true;
    unlockAudio();
    playKeyTap(sfxMutedRef.current, true);
    secretGameStageRef.current = 'idle';

    const prev = stateRef.current;
    if (prev.error || prev.justEvaluated) {
      secretSeqRef.current = '';
      secret66FiredRef.current = false;
      lastMilestoneRef.current = 'none';
      lakhPlayedRef.current = false;
      setMilestone('none');
      setBanner(null);
      setState(DEFAULT_STATE);
      return;
    }
    if (prev.waitingForNext) return;
    const sliced = prev.input.slice(0, -1);
    secretSeqRef.current = sliced;
    if (!sliced.endsWith('66')) secret66FiredRef.current = false;
    setState({ ...prev, input: sliced === '' || sliced === '-' ? '0' : sliced });
  }, []);

  const handlePercent = useCallback(() => {
    hasInteractedRef.current = true;
    unlockAudio();
    playKeyTap(sfxMutedRef.current, true);
    secretGameStageRef.current = 'idle';

    const prev = stateRef.current;
    if (prev.error) return;
    const current = Number.parseFloat(prev.input);
    if (!Number.isFinite(current)) return;

    const value =
      prev.operand !== null && (prev.operator === '+' || prev.operator === '-')
        ? (prev.operand * current) / 100
        : current / 100;

    setState({
      ...prev,
      input: String(Number.parseFloat(value.toPrecision(12))),
      waitingForNext: false,
      justEvaluated: false,
    });
  }, []);

  const handleOperator = useCallback(
    (nextOp: Operator) => {
      hasInteractedRef.current = true;
      unlockAudio();
      playKeyTap(sfxMutedRef.current, true);

      const prev = stateRef.current;
      if (prev.error) {
        secretGameStageRef.current = 'idle';
        return;
      }

      sheruComboRef.current = (sheruComboRef.current + nextOp).slice(-8);
      if (nextOp !== '+') {
        sheruComboFiredRef.current = false;
      }

      // SECRET GAME ACTIVATION: exact sequence 100 -> ÷ -> ×
      if (nextOp === '*') {
        if (secretGameStageRef.current === 'got100div') {
          // Immediately open hidden 3D game while preserving exact calculator display state!
          enterHiddenGame();
          return;
        }
        secretGameStageRef.current = 'idle';
      } else if (nextOp === '/') {
        const curVal = Number.parseFloat(prev.input);
        if (
          prev.input === '100' &&
          curVal === 100 &&
          !prev.waitingForNext
        ) {
          secretGameStageRef.current = 'got100div';
        } else {
          secretGameStageRef.current = 'idle';
        }
      } else {
        secretGameStageRef.current = 'idle';
      }

      const currentVal = Number.parseFloat(prev.input);
      if (!Number.isFinite(currentVal)) return;

      if (prev.justEvaluated) {
        setState({
          ...prev,
          operand: currentVal,
          operator: nextOp,
          waitingForNext: true,
          justEvaluated: false,
          expression: `${formatNumber(currentVal)} ${DISPLAY_OP[nextOp]}`,
        });
        return;
      }

      if (prev.operator !== null && prev.waitingForNext) {
        const replaced = prev.expression.replace(/\s[+−×÷]$/, ` ${DISPLAY_OP[nextOp]}`);
        setState({ ...prev, operator: nextOp, expression: replaced });
        return;
      }

      if (prev.operand !== null && prev.operator !== null) {
        const result = applyOperation(prev.operand, currentVal, prev.operator);
        if (result === null) {
          setState({ ...DEFAULT_STATE, error: "Can't divide by 0" });
          return;
        }
        evaluateMilestone(result);
        setState({
          ...prev,
          input: String(result),
          operand: result,
          operator: nextOp,
          waitingForNext: true,
          justEvaluated: false,
          expression: `${formatNumber(result)} ${DISPLAY_OP[nextOp]}`,
        });
        return;
      }

      setState({
        ...prev,
        operand: currentVal,
        operator: nextOp,
        waitingForNext: true,
        justEvaluated: false,
        expression: `${formatNumber(currentVal)} ${DISPLAY_OP[nextOp]}`,
      });
    },
    [enterHiddenGame, evaluateMilestone]
  );

  const handleEquals = useCallback(() => {
    hasInteractedRef.current = true;
    unlockAudio();
    secretGameStageRef.current = 'idle';

    const prev = stateRef.current;
    if (prev.error) {
      handleClear();
      return;
    }

    const currentVal = Number.parseFloat(prev.input);
    if (!Number.isFinite(currentVal)) return;

    if (prev.operand !== null && prev.operator !== null) {
      const right = prev.waitingForNext ? prev.operand : currentVal;
      const result = applyOperation(prev.operand, right, prev.operator);
      if (result === null) {
        setState({ ...DEFAULT_STATE, error: "Can't divide by 0" });
        return;
      }
      const expr = `${formatNumber(prev.operand)} ${DISPLAY_OP[prev.operator]} ${formatNumber(right)} =`;
      const resultFormatted = formatNumber(result);
      pushHistory(expr, resultFormatted);

      const wasSheruAlreadyFired = sheruComboFiredRef.current;
      const sheruMatchedOnEquals = tryTriggerSheruCombo('=');

      // If Sheru Bhai combo (1 + 1 + 0 / 0 + 1 + 1 =) just fired or already played for this expression, keep Sheru voice!
      if (sheruMatchedOnEquals || wasSheruAlreadyFired) {
        sheruComboFiredRef.current = false;
        setMode('calc');
      } else if (prev.operand === 0 && prev.operator === '+' && right === 1) {
        // SPECIAL CALCULATION: 0 + 1 = -> displays 1, stays on calculator, says Hindi line
        setMode('calc');
        setBanner({
          tier: 'special11',
          headline: SPECIAL_0_PLUS_1_TEXT,
          detail: '0 + 1 = 1',
          includedMoney: false,
        });
        triggerVisualCelebration('pro');
        triggerZeroPlusOneVoice(voiceMutedRef.current, sfxMutedRef.current);
      } else if (prev.operand === 1 && prev.operator === '+' && right === 1) {
        // SPECIAL CALCULATION: 1 + 1 = -> displays 2, stays on calculator, says "Hi Saksham!" (no Sheru MP3)
        setMode('calc');
        setBanner({
          tier: 'special11',
          headline: SPECIAL_1_PLUS_1_TEXT,
          detail: '1 + 1 = 2',
          includedMoney: false,
        });
        triggerVisualCelebration('pro');
        triggerOnePlusOneVoice(voiceMutedRef.current, sfxMutedRef.current);
      } else if (prev.operand === 5 && prev.operator === '+' && right === 1) {
        // SPECIAL CALCULATION: 5 + 1 = -> displays 6, stays on calculator, says Gautam Hindi line
        setMode('calc');
        setBanner({
          tier: 'special11',
          headline: SPECIAL_5_PLUS_1_TEXT,
          detail: '5 + 1 = 6',
          includedMoney: false,
        });
        triggerVisualCelebration('pro');
        triggerFivePlusOneVoice(voiceMutedRef.current, sfxMutedRef.current);
      } else {
        if (getScoreMilestone(result) === 'none') {
          playKeyTap(sfxMutedRef.current, true);
        }
        evaluateMilestone(result);
      }

      setState({
        input: String(result),
        operand: null,
        operator: null,
        lastOp: prev.operator,
        lastRight: right,
        waitingForNext: false,
        justEvaluated: true,
        error: null,
        expression: expr,
      });
      return;
    }

    if (prev.justEvaluated && prev.lastOp !== null && prev.lastRight !== null) {
      const result = applyOperation(currentVal, prev.lastRight, prev.lastOp);
      if (result === null) {
        setState({ ...DEFAULT_STATE, error: "Can't divide by 0" });
        return;
      }
      const expr = `${formatNumber(currentVal)} ${DISPLAY_OP[prev.lastOp]} ${formatNumber(prev.lastRight)} =`;
      pushHistory(expr, formatNumber(result));
      if (getScoreMilestone(result) === 'none') {
        playKeyTap(sfxMutedRef.current, true);
      }
      evaluateMilestone(result);
      setState({
        ...prev,
        input: String(result),
        expression: expr,
      });
      return;
    }

    // Secret combo: 1, 1, 1, then =
    if (prev.operand === null && prev.operator === null && prev.input === '111') {
      lastMilestoneRef.current = getScoreMilestone(111);
      setMilestone('pro');
      setBanner({
        tier: 'secret',
        headline: SECRET_VOICE_111,
        detail: '111 =',
        includedMoney: false,
      });
      triggerVisualCelebration('pro');
      triggerSecretVoice(SECRET_VOICE_111, voiceMutedRef.current, sfxMutedRef.current);
      setState({
        ...prev,
        justEvaluated: true,
        expression: '111 =',
      });
      return;
    }

    if (getScoreMilestone(currentVal) === 'none') {
      playKeyTap(sfxMutedRef.current, true);
    }
    evaluateMilestone(currentVal);
    setState({
      ...prev,
      justEvaluated: true,
      expression: `${formatNumber(currentVal)} =`,
    });
  }, [evaluateMilestone, handleClear, pushHistory, triggerVisualCelebration, tryTriggerSheruCombo]);

  // Global keyboard shortcuts (calculator mode only)
  useEffect(() => {
    if (mode !== 'calc' || scriptOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k >= '0' && k <= '9') {
        e.preventDefault();
        handleDigit(k);
      } else if (k === '.') {
        e.preventDefault();
        handleDecimal();
      } else if (k === '+' || k === '-' || k === '*' || k === '/') {
        e.preventDefault();
        handleOperator(k);
      } else if (k === '%') {
        e.preventDefault();
        handlePercent();
      } else if (k === 'Enter' || k === '=') {
        e.preventDefault();
        handleEquals();
      } else if (k === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (k === 'Escape' || k.toLowerCase() === 'c') {
        e.preventDefault();
        handleClear();
      } else if (k.toLowerCase() === 'm') {
        e.preventDefault();
        toggleVoiceMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    mode,
    scriptOpen,
    handleBackspace,
    handleClear,
    handleDecimal,
    handleDigit,
    handleEquals,
    handleOperator,
    handlePercent,
    toggleVoiceMute,
  ]);

  const livePreview = useMemo(() => {
    if (state.error || state.operand === null || state.operator === null || state.waitingForNext) {
      return null;
    }
    const right = Number.parseFloat(state.input);
    if (!Number.isFinite(right)) return null;
    return applyOperation(state.operand, right, state.operator);
  }, [state.error, state.operand, state.operator, state.waitingForNext, state.input]);

  // Live milestone detection (only after user interaction — NEVER on open/refresh!)
  useEffect(() => {
    if (!hasInteractedRef.current || mode !== 'calc' || state.error || state.justEvaluated) return;
    const activeVal = livePreview !== null ? livePreview : Number.parseFloat(state.input);
    if (!Number.isFinite(activeVal)) return;

    if (activeVal >= 100000) {
      if (!lakhPlayedRef.current) evaluateMilestone(activeVal);
      return;
    } else {
      lakhPlayedRef.current = false;
    }

    const next = getScoreMilestone(activeVal);
    if (next === 'none') {
      if (lastMilestoneRef.current !== 'none') {
        lastMilestoneRef.current = 'none';
        setMilestone('none');
      }
      return;
    }
    if (next !== lastMilestoneRef.current) {
      evaluateMilestone(activeVal);
    }
  }, [livePreview, state.input, state.error, state.justEvaluated, mode, evaluateMilestone]);

  const displayText = state.error
    ? state.error
    : state.justEvaluated
      ? formatNumber(Number.parseFloat(state.input))
      : formatInputString(state.input);

  const displaySizeClass = state.error ? 'text-3xl' : getDisplaySizeClass(displayText);

  const numericScore = state.error
    ? 0
    : livePreview !== null
      ? livePreview
      : Number.parseFloat(state.input) || 0;
  const progressPct = Math.max(0, Math.min(100, (numericScore / 100) * 100));

  const displayColorClass =
    state.error
      ? 'text-[#EF4444]'
      : numericScore >= 100000
        ? 'text-[#FACC15] drop-shadow-[0_0_24px_rgba(250,204,21,0.35)]'
        : milestone === 'pro'
          ? 'text-[#00E676] drop-shadow-[0_0_24px_rgba(0,230,118,0.32)]'
          : milestone === 'money'
            ? 'text-[#38BDF8] drop-shadow-[0_0_22px_rgba(56,189,248,0.35)]'
            : 'text-[#F8FAFC]';

  return (
    <div className="min-h-[100dvh] w-full bg-[#04060A] sm:flex sm:items-center sm:justify-center sm:p-5">
      <div
        className={[
          'esports-grid-bg relative flex h-[100dvh] w-full flex-col overflow-hidden text-[#F1F5F9]',
          'sm:h-[min(828px,94dvh)] sm:w-[396px] sm:rounded-[48px]',
          'sm:ring-[10px] sm:ring-[#111927] sm:shadow-[0_32px_95px_rgba(0,0,0,0.85),0_0_60px_rgba(0,230,118,0.12),0_0_0_1px_rgba(56,189,248,0.22)]',
        ].join(' ')}
      >
        {/* Full-screen Milestone Flash Glow */}
        {flash && mode === 'calc' && (
          <div
            key={flash.id}
            aria-hidden="true"
            className={[
              'pointer-events-none absolute inset-0 z-20 rounded-[inherit]',
              flash.tier === 'lakh'
                ? 'animate-gold-flash ring-4 ring-inset ring-[#FACC15] bg-[#FACC15]/12'
                : flash.tier === 'pro'
                  ? 'animate-flash-green ring-4 ring-inset ring-[#00E676] bg-[#00E676]/12'
                  : 'animate-flash-blue ring-4 ring-inset ring-[#38BDF8] bg-[#38BDF8]/12',
            ].join(' ')}
          />
        )}

        {/* Android Status Bar (desktop frame only) */}
        <div
          aria-hidden="true"
          className="hidden sm:flex shrink-0 items-center justify-between px-7 pt-3 pb-1 text-xs font-medium text-[#CBD5E1]"
        >
          <span className="font-mono tabular-nums tracking-tight">{clock}</span>
          <div className="h-3.5 w-3.5 rounded-full bg-[#04060A] ring-1 ring-[#38BDF8]/25" />
          <div className="flex items-center gap-1.5 text-[#94A3B8]">
            <Signal className="h-3.5 w-3.5" />
            <Wifi className="h-3.5 w-3.5" />
            <Battery className="h-4 w-4 text-[#00E676]" />
          </div>
        </div>

        {/* Clean Esports Calculator Header — NO Game button, NO Coin badge, NO Fan Turbo */}
        {mode === 'calc' && (
          <header className="pt-safe sm:pt-1 shrink-0 border-b border-[#38BDF8]/15 px-4">
            <div className="flex h-13 w-full items-center justify-between gap-2">
              <div className="font-display text-lg font-extrabold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0">
                TaCalc
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={() => {
                    hasInteractedRef.current = true;
                    unlockAudio();
                    playKeyTap(sfxMutedRef.current, true);
                    setScriptOpen(true);
                  }}
                  aria-label="Open SCRIPT formulas and history"
                  className="flex h-9 items-center gap-1.5 rounded-xl border border-[#38BDF8]/35 bg-[#0B1B2E] px-2.5 text-xs font-bold tracking-wide text-[#38BDF8] whitespace-nowrap shrink-0 transition-colors hover:bg-[#102640] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                >
                  <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>SCRIPT</span>
                </button>
                <button
                  type="button"
                  onClick={toggleSfxMute}
                  aria-label={sfxMuted ? 'Unmute sound effects' : 'Mute sound effects'}
                  aria-pressed={!sfxMuted}
                  title={sfxMuted ? 'SFX off' : 'SFX on'}
                  className={[
                    'flex h-9 w-9 items-center justify-center rounded-xl border transition-colors duration-100 shrink-0',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]',
                    sfxMuted
                      ? 'bg-[#101826] border-white/[0.08] text-[#64748B] hover:text-[#CBD5E1]'
                      : 'bg-[#0E2238] border-[#38BDF8]/35 text-[#38BDF8] hover:bg-[#132E4B]',
                  ].join(' ')}
                >
                  {sfxMuted ? (
                    <ZapOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Zap className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={toggleVoiceMute}
                  aria-label={voiceMuted ? 'Unmute voice announcements' : 'Mute voice announcements'}
                  aria-pressed={!voiceMuted}
                  title={voiceMuted ? 'Voice off' : 'Voice on'}
                  className={[
                    'flex h-9 w-9 items-center justify-center rounded-xl border transition-colors duration-100 shrink-0',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E676]',
                    voiceMuted
                      ? 'bg-[#101826] border-white/[0.08] text-[#64748B] hover:text-[#CBD5E1]'
                      : 'bg-[#092418] border-[#00E676]/40 text-[#00E676] hover:bg-[#0D3020]',
                  ].join(' ')}
                >
                  {voiceMuted ? (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </header>
        )}

        {mode === 'runner' ? (
          <RunnerGame
            sfxMuted={sfxMuted}
            voiceMuted={voiceMuted}
            onExitToCalc={exitHiddenGame}
            onSessionPointsChange={(pts) => {
              lastGamePointsRef.current = pts;
            }}
          />
        ) : (
          <>
            {/* Score Display Area */}
            <section
              aria-label="Calculator display"
              className="relative flex min-h-[196px] flex-1 max-h-[38%] flex-col justify-end px-5 pt-4 pb-3"
            >
              {/* Milestone / Voice Banner */}
              {banner && (
                <div
                  role="status"
                  aria-live="polite"
                  className={[
                    'animate-milestone-pop mb-3 rounded-2xl border px-3.5 py-2.5 backdrop-blur-md',
                    banner.tier === 'lakh' ||
                    banner.tier === 'secret' ||
                    banner.tier === 'special11' ||
                    banner.tier === 'sheru'
                      ? 'bg-[#1C1606]/92 border-[#FACC15]/60 shadow-[0_0_26px_rgba(250,204,21,0.28)]'
                      : banner.tier === 'pro'
                        ? 'bg-[#072116]/90 border-[#00E676]/55 shadow-[0_0_24px_rgba(0,230,118,0.22)]'
                        : 'bg-[#091D30]/90 border-[#38BDF8]/55 shadow-[0_0_24px_rgba(56,189,248,0.22)]',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className={[
                          'font-display text-base font-extrabold leading-tight truncate',
                          banner.tier === 'lakh' ||
                          banner.tier === 'secret' ||
                          banner.tier === 'special11' ||
                          banner.tier === 'sheru'
                            ? 'text-[#FACC15]'
                            : banner.tier === 'pro'
                              ? 'text-[#00E676]'
                              : 'text-[#38BDF8]',
                        ].join(' ')}
                      >
                        {banner.headline}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#CBD5E1] truncate">
                        {banner.detail}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label="Replay voice"
                        onClick={handleReplayBanner}
                        className={[
                          'flex h-8 w-8 items-center justify-center rounded-lg transition-colors',
                          banner.tier === 'lakh' ||
                          banner.tier === 'secret' ||
                          banner.tier === 'special11' ||
                          banner.tier === 'sheru'
                            ? 'text-[#FACC15] hover:bg-[#FACC15]/15'
                            : banner.tier === 'pro'
                              ? 'text-[#00E676] hover:bg-[#00E676]/15'
                              : 'text-[#38BDF8] hover:bg-[#38BDF8]/15',
                        ].join(' ')}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Dismiss announcement"
                        onClick={() => {
                          stopAllAudio();
                          setBanner(null);
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/10 hover:text-[#F1F5F9]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Expression Line */}
              <div className="min-h-[24px] truncate text-right font-mono text-sm sm:text-[15px] text-[#94A3B8] tabular-nums">
                {state.expression || '\u00A0'}
              </div>

              {/* Primary Score Readout */}
              <div
                key={bumpId > 0 ? `score-${bumpId}` : 'score-idle'}
                className={[
                  'mt-0.5 overflow-x-auto whitespace-nowrap text-right font-display font-extrabold tracking-tight tabular-nums transition-colors duration-150',
                  bumpId > 0 && flash ? 'animate-score-bump' : '',
                  displaySizeClass,
                  displayColorClass,
                ].join(' ')}
              >
                {displayText}
              </div>

              {/* Live Calculation Preview */}
              <div className="mt-0.5 flex min-h-[22px] items-center justify-end gap-2 font-mono text-sm tabular-nums">
                {livePreview !== null ? (
                  <span
                    className={
                      livePreview >= 100000
                        ? 'text-[#FACC15] font-semibold'
                        : getScoreMilestone(livePreview) === 'pro'
                          ? 'text-[#00E676] font-semibold'
                          : getScoreMilestone(livePreview) === 'money'
                            ? 'text-[#38BDF8] font-semibold'
                            : 'text-[#64748B]'
                    }
                  >
                    = {formatNumber(livePreview)}
                  </span>
                ) : (
                  '\u00A0'
                )}
              </div>

              {/* Clean Milestone Progress Rail (0 -> 100+) */}
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between font-mono text-[11px] text-[#64748B] tabular-nums">
                  <span>
                    {numericScore >= 100000
                      ? '₹1,00,000+ Unlocked'
                      : milestone === 'pro'
                        ? '100+ Pro Player'
                        : milestone === 'money'
                          ? 'Above 99 · Money received'
                          : 'Target · 100'}
                  </span>
                  <span
                    className={
                      numericScore >= 100000
                        ? 'text-[#FACC15]'
                        : milestone === 'pro'
                          ? 'text-[#00E676]'
                          : milestone === 'money'
                            ? 'text-[#38BDF8]'
                            : 'text-[#94A3B8]'
                    }
                  >
                    {Math.round(progressPct)}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#111C2D]">
                  <div
                    className={[
                      'h-full rounded-full transition-[width] duration-150 ease-out',
                      numericScore >= 100000
                        ? 'bg-[#FACC15] shadow-[0_0_12px_rgba(250,204,21,0.65)]'
                        : milestone === 'pro'
                          ? 'bg-[#00E676] shadow-[0_0_12px_rgba(0,230,118,0.65)]'
                          : milestone === 'money'
                            ? 'bg-[#38BDF8] shadow-[0_0_12px_rgba(56,189,248,0.65)]'
                            : 'bg-gradient-to-r from-[#38BDF8] to-[#00E676]',
                    ].join(' ')}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </section>

            {/* Sleek 100 and ANY Buttons */}
            <div className="grid shrink-0 grid-cols-2 gap-2.5 px-4 pb-1 pt-1">
              <button
                type="button"
                onClick={handleQuick100}
                className="calc-key flex h-11 items-center justify-center rounded-xl border border-[#00E676]/35 bg-[#081F15] font-display text-base font-extrabold tracking-wide text-[#00E676] transition-transform duration-75 hover:bg-[#0C2B1E] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E676]"
              >
                100
              </button>
              <button
                type="button"
                onClick={handleAnyPress}
                className="calc-key flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#38BDF8]/35 bg-[#0A1E32] font-display text-base font-extrabold tracking-wide text-[#38BDF8] transition-transform duration-75 hover:bg-[#0F2A44] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <span>ANY</span>
              </button>
            </div>

            {/* Tactile 4x5 Esports Keypad */}
            <section
              aria-label="Calculator keypad"
              className="grid flex-1 min-h-[300px] grid-cols-4 grid-rows-5 gap-2.5 px-4 pt-1.5 pb-3 sm:pb-2"
            >
              <CalcKey label="C" ariaLabel="Clear" variant="utility" onPress={handleClear} />
              <CalcKey
                label={<Delete className="h-6 w-6" aria-hidden="true" />}
                ariaLabel="Backspace"
                variant="utility"
                onPress={handleBackspace}
              />
              <CalcKey label="%" ariaLabel="Percent" variant="utility" onPress={handlePercent} />
              <CalcKey
                label="÷"
                ariaLabel="Divide"
                variant="operator"
                active={state.operator === '/' && state.waitingForNext}
                onPress={() => handleOperator('/')}
              />

              <CalcKey label="7" ariaLabel="7" onPress={() => handleDigit('7')} />
              <CalcKey label="8" ariaLabel="8" onPress={() => handleDigit('8')} />
              <CalcKey label="9" ariaLabel="9" onPress={() => handleDigit('9')} />
              <CalcKey
                label="×"
                ariaLabel="Multiply"
                variant="operator"
                active={state.operator === '*' && state.waitingForNext}
                onPress={() => handleOperator('*')}
              />

              <CalcKey label="4" ariaLabel="4" onPress={() => handleDigit('4')} />
              <CalcKey label="5" ariaLabel="5" onPress={() => handleDigit('5')} />
              <CalcKey label="6" ariaLabel="6" onPress={() => handleDigit('6')} />
              <CalcKey
                label="−"
                ariaLabel="Subtract"
                variant="operator"
                active={state.operator === '-' && state.waitingForNext}
                onPress={() => handleOperator('-')}
              />

              <CalcKey label="1" ariaLabel="1" onPress={() => handleDigit('1')} />
              <CalcKey label="2" ariaLabel="2" onPress={() => handleDigit('2')} />
              <CalcKey label="3" ariaLabel="3" onPress={() => handleDigit('3')} />
              <CalcKey
                label="+"
                ariaLabel="Add"
                variant="operator"
                active={state.operator === '+' && state.waitingForNext}
                onPress={() => handleOperator('+')}
              />

              <CalcKey label="0" ariaLabel="0" colSpan={2} onPress={() => handleDigit('0')} />
              <CalcKey label="." ariaLabel="Decimal point" onPress={handleDecimal} />
              <CalcKey label="=" ariaLabel="Calculate" variant="equals" onPress={handleEquals} />
            </section>
          </>
        )}

        {/* Bottom Android Gesture Pill */}
        <div
          aria-hidden="true"
          className="hidden sm:flex shrink-0 items-center justify-center py-2.5"
        >
          <div className="h-1 w-28 rounded-full bg-white/20" />
        </div>
        <div className="sm:hidden pb-safe shrink-0" />
      </div>

      {scriptOpen && (
        <ScriptDrawer
          history={history}
          onClose={() => setScriptOpen(false)}
          onSelectResult={(res) => {
            const raw = res.replace(/,/g, '');
            const val = Number.parseFloat(raw);
            if (!Number.isFinite(val)) return;
            setState({
              ...DEFAULT_STATE,
              input: String(val),
              justEvaluated: true,
              expression: '',
            });
          }}
          onClearHistory={() => {
            setHistory([]);
            saveCalcHistory([]);
          }}
          onRunPreset={(expr, val) => {
            hasInteractedRef.current = true;
            unlockAudio();
            const resultFormatted = formatNumber(val);
            pushHistory(`${expr} =`, resultFormatted);
            evaluateMilestone(val);
            setState({
              ...DEFAULT_STATE,
              input: String(val),
              justEvaluated: true,
              expression: `${expr} =`,
            });
          }}
        />
      )}
    </div>
  );
}
