/**
 * Plays Ed Sheeran - "Perfect" via the official YouTube IFrame Player API.
 * Uses a 240x240 near-invisible in-viewport host (YouTube blocks/throttles 1x1 offscreen embeds),
 * tries immediate unmuted playback, and keeps a gesture listener until unmuted playback is confirmed.
 */

const PRIMARY_VIDEO_ID = 'iKzRIweSBLA';  // Ed Sheeran - Perfect [Official Lyric Video]
const FALLBACK_VIDEO_ID = '2Vv-BfVoq4g'; // Ed Sheeran - Perfect (Official Music Video)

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
  }

  _tryUnmuteAndPlay() {
    if (!this.player || this.disposed) return false;
    try {
      this.player.unMute();
      this.player.setVolume(85);
      this.player.playVideo();
      const state = this.player.getPlayerState();
      const muted = this.player.isMuted();
      return state === 1 && !muted;
    } catch {
      return false;
    }
  }

  _attachGestureFallback() {
    if (this._gestureAttached || this.disposed) return;
    this._gestureAttached = true;

    this._onGesture = () => {
      if (!this.player || this.disposed) return;
      try {
        this.player.unMute();
        this.player.setVolume(85);
        this.player.playVideo();

        // Confirm shortly after that playback is genuinely unmuted & playing before detaching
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

    // Attach gesture listener right away so even early clicks during API load unlock sound
    this._attachGestureFallback();

    this.player = new YT.Player(this.mountEl, {
      width: '240',
      height: '240',
      videoId: PRIMARY_VIDEO_ID,
      playerVars: {
        autoplay: 1,
        mute: 0,
        loop: 1,
        playlist: PRIMARY_VIDEO_ID,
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
          try {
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
                // Prime muted playback so audio resumes instantly on first click/tap
                this.player.mute();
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
            e.target.playVideo();
          }
        },
        onError: () => {
          if (this.disposed || this.triedFallback || !this.player) return;
          this.triedFallback = true;
          try {
            this.player.loadVideoById(FALLBACK_VIDEO_ID);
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
