/** One Euro filter (Casiez et al.): low-pass whose cutoff rises with speed. */
export class OneEuro {
  private x = 0;
  private dx = 0;
  private primed = false;

  constructor(
    private readonly minCutoff: number,
    private readonly beta: number,
    private readonly dCutoff = 1,
  ) {}

  /** dt in seconds. */
  filter(value: number, dt: number): number {
    if (!this.primed) {
      this.primed = true;
      this.x = value;
      this.dx = 0;
      return value;
    }
    if (dt <= 0) return this.x;
    this.dx += alpha(this.dCutoff, dt) * ((value - this.x) / dt - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt) * (value - this.x);
    return this.x;
  }

  reset(): void {
    this.primed = false;
  }
}

function alpha(cutoff: number, dt: number): number {
  return 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
}
