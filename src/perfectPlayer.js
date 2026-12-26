/**
 * Plays Adele - "Lovesong" (official topic audio: SCr2nU3CLzE, fallback: mu73q6oRjuk)
 * via the official YouTube IFrame Player API, trimmed to loop from 1:38 (98s) to 2:20 (140s).
 */

const PRIMARY_VIDEO_ID = 'SCr2nU3CLzE';  // Adele - Lovesong (Adele - Topic)
const FALLBACK_VIDEO_ID = 'mu73q6oRjuk'; // Adele - Lovesong (Lyrics)
const START_SECONDS = 98;  // 1:38
const END_SECONDS = 140;   // 2:20

let ytApiPromise = null;

function loadYouTubeAPI() {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

export class PerfectMusicPlayer {
  constructor(mountEl) {
    this.mountEl = mountEl;
    this.player = null;
    this.disposed = false;
    this.triedFallback = false;
    this._gestureAttached = false;
    this._onGesture = null;
    this._checkTimer = null;
    this._loopTimer = null;
  }

  _startLoopMonitor() {
    if (this._loopTimer) return;
    this._loopTimer = setInterval(() => {
      if (this.disposed || !this.player) return;
      try {
        const state = this.player.getPlayerState();
        if (state === 1) {
          const cur = this.player.getCurrentTime();
          if (cur >= END_SECONDS || cur < START_SECONDS - 1) {
            this.player.seekTo(START_SECONDS, true);
            this.player.playVideo();
          }
        }
      } catch {
        // ignore if player isn't ready
      }
    }, 350);
  }

  _attachGestureFallback() {
    if (this._gestureAttached || this.disposed) return;
    this._gestureAttached = true;

    this._onGesture = () => {
      if (!this.player || this.disposed) return;
      try {
        const cur = this.player.getCurrentTime();
        if (cur < START_SECONDS || cur >= END_SECONDS) {
          this.player.seekTo(START_SECONDS, true);
        }
        this.player.unMute();
        this.player.setVolume(85);
        this.player.playVideo();

        setTimeout(() => {
          if (this.disposed || !this.player) return;
          try {
            if (this.player.getPlayerState() === 1 && !this.player.isMuted()) {
              this._removeGestureFallback();
            }
          } catch {
            // keep listener active
          }
        }, 250);
      } catch {
        // ignore if player isn't ready yet
      }
    };

    window.addEventListener('click', this._onGesture, { passive: true, capture: true });
    window.addEventListener('pointerdown', this._onGesture, { passive: true, capture: true });
    window.addEventListener('touchstart', this._onGesture, { passive: true, capture: true });
    window.addEventListener('keydown', this._onGesture, { passive: true, capture: true });
  }

  _removeGestureFallback() {
    if (!this._gestureAttached || !this._onGesture) return;
    window.removeEventListener('click', this._onGesture, { capture: true });
    window.removeEventListener('pointerdown', this._onGesture, { capture: true });
    window.removeEventListener('touchstart', this._onGesture, { capture: true });
    window.removeEventListener('keydown', this._onGesture, { capture: true });
    this._gestureAttached = false;
    this._onGesture = null;
  }

  async start() {
    if (!this.mountEl || this.disposed) return;
    const YT = await loadYouTubeAPI();
    if (this.disposed || !this.mountEl) return;

    this._attachGestureFallback();

    this.player = new YT.Player(this.mountEl, {
      width: '240',
      height: '240',
      videoId: PRIMARY_VIDEO_ID,
      playerVars: {
        autoplay: 1,
        mute: 0,
        start: START_SECONDS,
        end: END_SECONDS,
        controls: 0,
        disablekb: 1,
        fs: 0,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
        enablejsapi: 1,
        origin: window.location.origin,
      },
      events: {
        onReady: (e) => {
          if (this.disposed) return;
          this._startLoopMonitor();
          try {
            e.target.seekTo(START_SECONDS, true);
            e.target.unMute();
            e.target.setVolume(85);
            e.target.playVideo();
          } catch {
            // handled by checkTimer
          }

          this._checkTimer = setTimeout(() => {
            if (this.disposed || !this.player) return;
            try {
              const state = this.player.getPlayerState();
              const muted = this.player.isMuted();
              if (state === 1 && !muted) {
                this._removeGestureFallback();
              } else {
                this.player.mute();
                this.player.seekTo(START_SECONDS, true);
                this.player.playVideo();
              }
            } catch {
              // keep gesture listener active
            }
          }, 700);
        },
        onStateChange: (e) => {
          if (this.disposed) return;
          if (e.data === YT.PlayerState.PLAYING) {
            try {
              if (!e.target.isMuted()) {
                this._removeGestureFallback();
              }
            } catch {
              // ignore
            }
          } else if (e.data === YT.PlayerState.ENDED) {
            e.target.seekTo(START_SECONDS, true);
            e.target.playVideo();
          }
        },
        onError: () => {
          if (this.disposed || this.triedFallback || !this.player) return;
          this.triedFallback = true;
          try {
            this.player.loadVideoById({
              videoId: FALLBACK_VIDEO_ID,
              startSeconds: START_SECONDS,
              endSeconds: END_SECONDS,
            });
            this.player.unMute();
            this.player.setVolume(85);
            this.player.playVideo();
          } catch {
            // ignore fallback error
          }
        },
      },
    });
  }

  dispose() {
    this.disposed = true;
    if (this._checkTimer) {
      clearTimeout(this._checkTimer);
      this._checkTimer = null;
    }
    if (this._loopTimer) {
      clearInterval(this._loopTimer);
      this._loopTimer = null;
    }
    this._removeGestureFallback();
    if (this.player && typeof this.player.destroy === 'function') {
      try {
        this.player.destroy();
      } catch {
        // ignore destroy error
      }
      this.player = null;
    }
  }
}
