import type { Match, MatchMove, Result } from '../../platform/api'

export const rhythms = ['3+0', '3+2', '5+0', '5+3', '10+0', '10+5', 'sem-limite'] as const
const startsWith = (move: number[], prefix: number[]) => prefix.every((sq, i) => move[i] === sq)
export function choices(moves: number[][], prefix: number[]): number[] {
  return [...new Set(moves.filter(move => move.length > prefix.length && startsWith(move, prefix)).map(move => move[prefix.length]))]
}
export function advance(moves: number[][], prefix: number[], square: number) {
  if (!choices(moves, prefix).includes(square)) return null
  const path = [...prefix, square]
  return { path, complete: moves.some(m => m.length === path.length && startsWith(m, path)) }
}
// The server already discounted the time spent before the snapshot; locally the clock only runs after the grace left in it.
export function remaining(m: Pick<Match, 'whiteMs' | 'blackMs' | 'whiteToMove' | 'result'> & { graceMs?: number }, elapsed: number) {
  const delta = m.result ? 0 : Math.max(0, elapsed - (m.graceMs ?? 0))
  return [Math.max(0, m.whiteMs - (m.whiteToMove ? delta : 0)), Math.max(0, m.blackMs - (m.whiteToMove ? 0 : delta))]
}
export function clock(ms: number) {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
export const hasClock = (rhythm: string) => rhythm !== 'sem-limite'
export const rhythmLabel = (rhythm: string) => hasClock(rhythm) ? rhythm.replace('+', ' + ') : 'Sem limite'
export function clockStarted(active: boolean, graceMs: number, elapsed: number) {
  return active && (graceMs <= 0 || elapsed >= graceMs)
}
export function acceptMatch(prev: Match, next: Match) {
  return next.version > prev.version || (next.version === prev.version && Date.parse(next.serverNow) > Date.parse(prev.serverNow))
}
export function resultLabel(result: Result, side?: Match['side']) {
  if (result === 'draw') return 'Empate'
  if (side) return result === side ? 'Vitória' : 'Derrota'
  return result === 'white' ? 'Vitória das brancas' : 'Vitória das pretas'
}
export const squareName = (sq: number) => `${'abcdefgh'[sq % 8]}${8 - Math.floor(sq / 8)}`
export const moveText = (move: MatchMove) => move.path.map(squareName).join(move.capture ? 'x' : '-')
export function moveRows(moves: MatchMove[]) {
  return Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => [moves[2 * i], moves[2 * i + 1]] as const)
}
export const points = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
