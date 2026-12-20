/** One played move as sent by the server: the full path and whether it captured. */
export type MatchMove = { path: number[]; capture: boolean }
/** Damas projection of a match: 64 squares (w/W white, b/B black, uppercase = king, "." empty); seat 0 plays white. */
export type CheckersState = { board: string; whiteToMove: boolean; legalMoves: number[][]; moves: MatchMove[] }

const startsWith = (move: number[], prefix: number[]) => prefix.every((sq, i) => move[i] === sq)
export function choices(moves: number[][], prefix: number[]): number[] {
  return [...new Set(moves.filter(move => move.length > prefix.length && startsWith(move, prefix)).map(move => move[prefix.length]))]
}
export function advance(moves: number[][], prefix: number[], square: number) {
  if (!choices(moves, prefix).includes(square)) return null
  const path = [...prefix, square]
  return { path, complete: moves.some(m => m.length === path.length && startsWith(m, path)) }
}
export const squareName = (sq: number) => `${'abcdefgh'[sq % 8]}${8 - Math.floor(sq / 8)}`
export const moveText = (move: MatchMove) => move.path.map(squareName).join(move.capture ? 'x' : '-')
export function moveRows(moves: MatchMove[]) {
  return Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => [moves[2 * i], moves[2 * i + 1]] as const)
}
