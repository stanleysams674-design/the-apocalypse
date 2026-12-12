import React, { useEffect, useState } from 'react';
import { Download, Smartphone, Laptop, Apple, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAInstallButton: React.FC<{ variant?: 'menu' | 'hud' | 'banner'; className?: string }> = ({ className }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [platform, setPlatform] = useState<'ios' | 'android' | 'pc' | 'unknown'>('unknown');
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    const checkInstalled = () => {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
        document.referrer.includes('android-app://');
      setIsInstalled(isStandalone);
    };

    checkInstalled();
    window.addEventListener('appinstalled', () => setIsInstalled(true));

    const userAgent = window.navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(userAgent)) {
      setPlatform('ios');
    } else if (/android/.test(userAgent)) {
      setPlatform('android');
    } else {
      setPlatform('pc');
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setIsInstalled(true);
          setDeferredPrompt(null);
          return;
        }
      } catch {
        // ignore prompt errors
      }
    }
    // Simply open the installation guide directions modal
    setShowModal(true);
  };

  if (isInstalled) {
    return null;
  }

  return (
    <>
      <button
        onClick={handleInstallClick}
        className={
          className ||
          "w-full flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 rounded-md bg-gradient-to-r from-amber-600/30 to-amber-500/10 hover:from-amber-600/40 hover:to-amber-500/25 border border-amber-500/40 text-white font-bold text-xs sm:text-sm shadow-md cursor-pointer transition-all"
        }
      >
        <span className="flex items-center gap-2 sm:gap-2.5 text-xs sm:text-sm font-bold tracking-wider uppercase text-amber-300 truncate">
          <Download className="w-4 h-4 text-amber-400 shrink-0" />
          DOWNLOAD
        </span>
        <div className="flex items-center gap-1 text-[9px] sm:text-[10px] text-amber-300 font-mono shrink-0">
          <Apple className="w-3 h-3" />
          <Laptop className="w-3 h-3" />
          <Smartphone className="w-3 h-3" />
        </div>
      </button>

      {/* Platform Install Guide Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm select-none">
          <div className="w-full max-w-md rounded-2xl bg-[#0e141d] border border-white/25 p-6 shadow-2xl space-y-4 text-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2 text-amber-400 font-display font-bold text-lg">
                <Download className="w-5 h-5" />
                <span>How to Install THE APOCALYPSE</span>
              </div>
              <button
                onClick={() => setShowModal(false)}
                aria-label="Close"
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Follow these simple steps to add the game to your device home screen or desktop for full offline and online play:
            </p>

            {platform === 'ios' && (
              <div className="space-y-2 text-xs sm:text-sm bg-amber-500/15 border border-amber-500/35 p-3.5 rounded-lg">
                <div className="font-semibold text-amber-300">Apple iOS / iPhone / iPad:</div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300">
                  <li>Open this app in <strong>Safari</strong>.</li>
                  <li>Tap the <strong>Share</strong> button <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono">⎋</span> at the bottom of Safari.</li>
                  <li>Scroll down and tap <strong>“Add to Home Screen”</strong>.</li>
                  <li>Tap <strong>Add</strong>. The game icon will appear on your home screen!</li>
                </ol>
              </div>
            )}

            {platform === 'android' && (
              <div className="space-y-2 text-xs sm:text-sm bg-amber-500/15 border border-amber-500/35 p-3.5 rounded-lg">
                <div className="font-semibold text-amber-300">Android Instructions:</div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300">
                  <li>Tap your browser menu (three dots <span className="font-mono">⋮</span> in top right of Chrome).</li>
                  <li>Tap <strong>“Install app”</strong> or <strong>“Add to Home screen”</strong>.</li>
                  <li>Tap <strong>Install</strong> to add the game to your app drawer and home screen.</li>
                </ol>
              </div>
            )}

            {platform === 'pc' && (
              <div className="space-y-2 text-xs sm:text-sm bg-amber-500/15 border border-amber-500/35 p-3.5 rounded-lg">
                <div className="font-semibold text-amber-300">PC / Mac Desktop Instructions:</div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300">
                  <li>Look at the right side of your browser address bar in Chrome, Edge, or Brave.</li>
                  <li>Click the <strong>Install</strong> icon (<Download className="inline w-3.5 h-3.5 text-amber-400" />) or open browser menu and select <strong>“Install THE APOCALYPSE...”</strong>.</li>
                  <li>Click <strong>Install</strong> to launch as a standalone desktop app.</li>
                </ol>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setShowModal(false)}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#090c10] font-bold text-xs cursor-pointer transition-colors"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
