import type { Stat } from './engine/experiment'

/** Made once each: ``toLocaleString`` makes its format anew for every number, which a page played at 60 pictures a second feels. */
const formats: Intl.NumberFormat[] = []

/** Numbers as the simulation shows them. */
export function digits (value: number, places = 0): string {
  if (!Number.isFinite(value)) {
    return '–'
  }
  const format = formats[places] ??= new Intl.NumberFormat('en-GB', { minimumFractionDigits: places, maximumFractionDigits: places })
  return format.format(value)
}
/** A mean with the half-width of its 95 % interval. */
export function plusMinus ({ mean, half }: Stat, places = 0): string {
  return digits(mean, places) + (half === null ? '' : ` ± ${digits(half, Math.max(places, half < 1 ? 1 : 0))}`)
}
export function signed (value: number, places = 1): string {
  return (value > 0 ? '+' : (value < 0 ? '−' : '')) + digits(Math.abs(value), places)
}
export function lowerFirst (text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}
export function upperFirst (text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
