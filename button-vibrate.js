function vibrate(duration=10) { // 10ms
  const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  const noMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (isTouchDevice && !noMotion && 'vibrate' in navigator) {
    navigator.vibrate(duration);
  } 
}
