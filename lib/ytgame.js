/* Stand-in for YouTube's Playables script (ytgame.js). Games made for YouTube wait for YouTube to answer before they start.
   Outside YouTube nobody answers, so they stay on "Loading" with the sound off. This answers right away and keeps the
   game's progress in this browser. sw.js and lib/standalone.js give it to games in place of the original. */
(() => {
  if (window.ytgame && window.ytgame.standIn) return;
  const KEY = 'ytgame:' + location.pathname;
  let kept = '';   // used when the browser won't store anything
  const off = () => () => {};
  const done = value => Promise.resolve(value);
  const SdkErrorType = { UNKNOWN: 0, API_UNAVAILABLE: 1, INVALID_PARAMS: 2, SIZE_LIMIT_EXCEEDED: 3 };
  class SdkError extends Error { constructor(type = 0, message = '') { super(message); this.errorType = type; } }
  window.ytgame = {
    standIn: true,
    SDK_VERSION: '1.20250303.0000',
    IN_PLAYABLES_ENV: window !== window.parent,   // same as the original: true in the game window, false in its own tab
    SdkError, SdkErrorType,
    ads: { requestInterstitialAd: () => done(), requestRewardedAd: () => done(true) },
    engagement: { sendScore: () => done(), openYTContent: () => done() },
    game: {
      firstFrameReady() {}, gameReady() {},
      loadData() { try { kept = localStorage.getItem(KEY) || kept; } catch (e) {} return done(kept); },
      saveData(data) { kept = String(data); try { localStorage.setItem(KEY, kept); } catch (e) {} return done(); }
    },
    health: { logError() {}, logWarning() {} },
    system: {
      getLanguage: () => done(navigator.language || 'en'), isAudioEnabled: () => true,
      onAudioEnabledChange: off, onPause: off, onResume: off
    }
  };
})();
