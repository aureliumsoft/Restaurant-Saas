/** Public notification tunes (files live in /public). */
export const POS_ARRIVAL_SOUND_SRC = encodeURI('/POS Notification Tune.mp3');
export const KDS_ARRIVAL_SOUND_SRC = encodeURI('/KDS Notification Tune.mp3');

let unlockBound = false;
let sharedCtx: AudioContext | null = null;

function ensureUnlocked() {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Ctx) {
        sharedCtx = sharedCtx ?? new Ctx();
        void sharedCtx.resume();
      }
    } catch {
      /* ignore */
    }
    // Warm both clips so the first real play is less likely to be blocked.
    for (const src of [POS_ARRIVAL_SOUND_SRC, KDS_ARRIVAL_SOUND_SRC]) {
      try {
        const audio = new Audio(src);
        audio.preload = 'auto';
        audio.volume = 0.01;
        void audio.play().then(
          () => {
            audio.pause();
            audio.currentTime = 0;
            audio.volume = 1;
          },
          () => undefined
        );
      } catch {
        /* ignore */
      }
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

if (typeof window !== 'undefined') {
  ensureUnlocked();
}

function playSrc(src: string) {
  if (typeof window === 'undefined') return;
  ensureUnlocked();
  try {
    void sharedCtx?.resume();
    const audio = new Audio(src);
    audio.preload = 'auto';
    void audio.play().catch(() => {
      // Autoplay still blocked until a user gesture unlocks audio.
    });
  } catch {
    /* ignore */
  }
}

export function playPosArrivalSound() {
  playSrc(POS_ARRIVAL_SOUND_SRC);
}

export function playKdsArrivalSound() {
  playSrc(KDS_ARRIVAL_SOUND_SRC);
}
