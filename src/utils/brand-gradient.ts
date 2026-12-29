export const BRAND_STOPS = Array.from({ length: 13 }, (_, i) => i / 12)

const PERIOD_SECONDS = 10
const AMPLITUDE = 0.23

export function brandColorPosition(x: number, seconds: number): number {
  const w = 2 * Math.PI * seconds / PERIOD_SECONDS
  const shift = Math.sin(Math.PI * x) * Math.sin(w) + 0.3 * Math.sin(2 * Math.PI * x) * Math.sin(2 * w)
  return Math.min(1, Math.max(0, x + AMPLITUDE * shift))
}

export function brandColor(u: number): string {
  const [from, to] = u < 0.5 ? ['tail', 'mid'] : ['mid', 'beak']
  const share = u < 0.5 ? u * 2 : u * 2 - 1
  return `color-mix(in srgb, var(--sr-brand-${to}) ${Number((share * 100).toFixed(2))}%, var(--sr-brand-${from}))`
}
