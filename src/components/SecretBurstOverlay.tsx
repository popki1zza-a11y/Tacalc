import { Coins } from 'lucide-react';
import { useMemo } from 'react';

interface SecretBurstOverlayProps {
  burstId: number;
  amount: number;
}

export function SecretBurstOverlay({ burstId, amount }: SecretBurstOverlayProps) {
  const sparks = useMemo(() => {
    return Array.from({ length: 18 }, (_, i) => {
      const angle = (i / 18) * Math.PI * 2 + (i % 2) * 0.14;
      const dist = 90 + (i % 3) * 48;
      return {
        id: i,
        tx: `${Math.round(Math.cos(angle) * dist)}px`,
        ty: `${Math.round(Math.sin(angle) * dist - 20)}px`,
        size: i % 3 === 0 ? 10 : 7,
        delay: `${(i % 5) * 35}ms`,
        color: i % 2 === 0 ? '#FACC15' : '#FEF08A',
      };
    });
  }, []);

  return (
    <div
      key={burstId}
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden"
    >
      {/* Golden radial pulse */}
      <div
        className="animate-gold-flash absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, rgba(250,204,21,0.45) 0%, rgba(245,158,11,0.18) 38%, transparent 72%)',
        }}
      />

      {/* Flying golden particles */}
      <div className="relative flex items-center justify-center">
        {sparks.map((s) => (
          <span
            key={s.id}
            className="animate-gold-spark absolute rounded-full"
            style={
              {
                width: s.size,
                height: s.size,
                backgroundColor: s.color,
                boxShadow: `0 0 12px ${s.color}`,
                animationDelay: s.delay,
                '--tx': s.tx,
                '--ty': s.ty,
              } as React.CSSProperties
            }
          />
        ))}

        {/* Reward readout */}
        <div
          className="animate-milestone-pop flex flex-col items-center gap-1 rounded-3xl border border-[#FACC15]/70 px-7 py-5 text-center shadow-[0_0_50px_rgba(250,204,21,0.45)]"
          style={{ backgroundColor: 'rgba(18, 13, 4, 0.92)' }}
        >
          <div className="flex items-center gap-2 text-[#FACC15]">
            <Coins className="h-7 w-7" aria-hidden="true" />
            <span className="font-display text-4xl font-extrabold tracking-tight tabular-nums">
              +{amount.toLocaleString()}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
