export const hapticPatterns = {
  tick: 6,
  light: 10,
  medium: 18,
  heavy: 28,
  error: [18, 40, 18],
  success: [12, 30, 20],
};
export type HapticStyle = keyof typeof hapticPatterns;
