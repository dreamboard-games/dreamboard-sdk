/** Pulse lengths and gaps in milliseconds. The host accepts named cues only. */
export const hapticPatterns = {
  tick: 6,
  light: 10,
  medium: 18,
  heavy: 28,
  error: [18, 40, 18],
  success: [12, 30, 20],
  warning: [28, 65, 28],
  celebration: [14, 60, 20, 55, 32],
  dice: 14,
  accelerate: [8, 106, 12, 60, 16],
  decelerate: [16, 60, 12, 106, 8],
};
export type HapticStyle = keyof typeof hapticPatterns;

export type HapticLevel = "off" | "subtle" | "full";

/** Subtle skips repetitive ticks and shortens multi-pulse cues to one tap. */
const subtle: Record<HapticStyle, number> = {
  tick: 0,
  light: 5,
  medium: 9,
  heavy: 14,
  error: 12,
  success: 10,
  warning: 14,
  celebration: 16,
  dice: 6,
  accelerate: 8,
  decelerate: 8,
};

/** One player per surface. A new vibrate call would cut off an active pattern. */
export function createHapticPlayer() {
  let until = 0;
  let priority = 0;
  return {
    play(style: HapticStyle, level: HapticLevel = "full") {
      if (level === "off") return;
      const pattern =
        level === "subtle" ? subtle[style] : hapticPatterns[style];
      if (!pattern) return;
      const now = performance.now();
      const duration = Array.isArray(pattern)
        ? pattern.reduce((sum, ms) => sum + ms, 0)
        : pattern;
      const strength = Array.isArray(pattern)
        ? Math.max(...pattern.filter((_, i) => i % 2 === 0))
        : pattern;
      if (now < until && strength <= priority) return;
      if (navigator.vibrate?.(pattern)) {
        priority = strength;
        until = now + Math.max(40, duration);
      }
    },
    cancel() {
      if (performance.now() < until) navigator.vibrate?.(0);
      until = 0;
    },
  };
}
