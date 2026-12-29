import { Download, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#00E676] px-3 text-xs font-bold text-[#04110B] whitespace-nowrap shrink-0 shadow-[0_0_16px_rgba(0,230,118,0.28)] transition-transform duration-75 hover:bg-[#24F08B] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E676]"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Install
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#101826] border border-[#38BDF8]/35 px-3 text-xs font-semibold text-[#38BDF8] whitespace-nowrap shrink-0 transition-transform duration-75 hover:bg-[#162135] active:scale-95"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Install
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-3xl bg-[#0E1624] border border-[#38BDF8]/25 p-6 text-[#F1F5F9] shadow-2xl">
              <div className="flex items-center justify-between gap-4">
                <h2 id="ios-install-title" className="font-display text-lg font-bold">
                  Install TaCalc
                </h2>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#94A3B8] hover:bg-white/10 hover:text-[#F1F5F9]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#CBD5E1]">
                Tap the Share button in Safari, then choose Add to Home Screen for instant offline play.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[44px] w-full rounded-xl bg-[#00E676] text-sm font-bold text-[#04110B] hover:bg-[#24F08B]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
