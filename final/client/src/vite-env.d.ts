/// <reference types="vite/client" />

interface Window {
  // Safari < 14 exposes the Web Audio API under a vendor prefix (used for kitchen/POS beeps).
  webkitAudioContext?: typeof AudioContext;
}
