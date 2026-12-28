/** Fixed suit proportions (metres). The suit never takes bone lengths from the player. */
export const DIM = {
  ankleHeight: 0.14,
  thigh: 0.4,
  shin: 0.4,
  hipX: 0.13,
  /** Waist pivot above the hip midpoint; chest-local coordinates start here. */
  waist: 0.12,
  shoulderX: 0.3,
  /** Shoulder height, chest-local (0.50 above the hips). */
  shoulderY: 0.38,
  upperArm: 0.3,
  forearm: 0.27,
  /** Wrist to glove centre. */
  hand: 0.08,
  helmetY: 0.655,
  helmetZ: 0.02,
  /** Helmet bubble radii. */
  helmet: { x: 0.235, y: 0.215, z: 0.22 },
} as const;
