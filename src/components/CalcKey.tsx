import type { ReactNode } from 'react';

export type KeyVariant = 'digit' | 'utility' | 'operator' | 'equals';

interface CalcKeyProps {
  label: ReactNode;
  ariaLabel: string;
  variant?: KeyVariant;
  active?: boolean;
  colSpan?: number;
  onPress: () => void;
}

const VARIANT_CLASSES: Record<KeyVariant, string> = {
  digit:
    'bg-[#101826]/95 text-[#F1F5F9] border border-white/[0.08] hover:border-[#38BDF8]/40 hover:bg-[#162135] active:bg-[#1C2A44]',
  utility:
    'bg-[#142033]/95 text-[#CBD5E1] border border-[#38BDF8]/20 hover:border-[#38BDF8]/50 hover:bg-[#1B2B45] active:bg-[#223656]',
  operator:
    'bg-[#0E2238] text-[#38BDF8] border border-[#38BDF8]/35 hover:border-[#38BDF8]/75 hover:bg-[#132E4B] active:bg-[#1A3D61] shadow-[inset_0_0_16px_rgba(56,189,248,0.08)]',
  equals:
    'bg-[#00E676] text-[#04110B] border border-[#69F0AE]/60 hover:bg-[#24F08B] active:bg-[#00C864] font-bold shadow-[0_0_24px_rgba(0,230,118,0.34)]',
};

export function CalcKey({
  label,
  ariaLabel,
  variant = 'digit',
  active = false,
  colSpan = 1,
  onPress,
}: CalcKeyProps) {
  const activeOpClass = active
    ? 'bg-[#38BDF8] text-[#04101A] border border-[#BAE6FD] shadow-[0_0_22px_rgba(56,189,248,0.45)]'
    : VARIANT_CLASSES[variant];

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={variant === 'operator' ? active : undefined}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        onPress();
      }}
      onClick={(e) => {
        if (e.detail === 0) {
          onPress();
        }
      }}
      className={[
        'calc-key flex items-center justify-center rounded-2xl',
        'min-h-[58px] h-full w-full text-[1.6rem] sm:text-[1.7rem] font-semibold font-display',
        'transition-[transform,background-color,border-color,box-shadow] duration-100 ease-out active:scale-[0.94]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E676] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06090F]',
        colSpan === 2 ? 'col-span-2 justify-start pl-7' : '',
        activeOpClass,
      ].join(' ')}
    >
      {label}
    </button>
  );
}
