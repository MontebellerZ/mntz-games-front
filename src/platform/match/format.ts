import type { Match, SeatView } from '../api'

export function exitWarning(match: Match) {
  if (match.seats.some(s => s.abandoned)) return 'Já houve um abandono. Você pode sair sem penalidade.'
  return match.category ? 'Sair agora é abandono: você perde, recebe a penalidade ranqueada e os demais vencem.' :
    'Sair agora é abandono. Os demais vencem, mas podem votar para continuar se restarem pelo menos três jogadores.'
}

export function clock(ms: number) {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// The server already discounted the time spent before the snapshot; locally only awaited seats run, after the grace.
export function seatTime(seat: Pick<SeatView, 'clockMs' | 'awaited'>, finished: boolean, graceMs: number, elapsed: number) {
  if (seat.clockMs === null) return null
  const spent = seat.awaited && !finished ? Math.max(0, elapsed - graceMs) : 0
  return Math.max(0, seat.clockMs - spent)
}

export function clockStarted(active: boolean, graceMs: number, elapsed: number) {
  return active && (graceMs <= 0 || elapsed >= graceMs)
}

/** Keeps the newest snapshot: a higher version, or the same version read later. */
export function acceptMatch(prev: Match, next: Match) {
  return next.version > prev.version || (next.version === prev.version && Date.parse(next.serverNow) > Date.parse(prev.serverNow))
}

export const points = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })

/** "Ana", "Ana e Rui", "Ana, Rui e Lia". */
export function names(list: string[]) {
  return list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} e ${list.at(-1)}`
}

/** Result from a participant's point of view; with three or more seats a loss shows the place. */
export function outcomeLabel(seat: Pick<SeatView, 'outcome' | 'place'>, seats: number) {
  if (seat.outcome === 'win') return 'Vitória'
  if (seat.outcome === 'draw') return 'Empate'
  return seats > 2 && seat.place ? `${seat.place}º lugar` : 'Derrota'
}

/** Result for someone outside the match. */
export function spectatorLabel(seats: Pick<SeatView, 'outcome' | 'name'>[]) {
  const winners = seats.filter(s => s.outcome === 'win').map(s => s.name)
  return winners.length ? `Vitória de ${names(winners)}` : 'Empate'
}

export const outcomeTone = (outcome: SeatView['outcome']) => outcome === 'win' ? 'victory' : outcome === 'draw' ? 'draw' : 'defeat'

// The server sends reasons in Portuguese; older matches may still carry the original codes.
const reasons: Record<string, string> = {
  timeout: 'Tempo esgotado', time: 'Tempo esgotado', resignation: 'Desistência', resigned: 'Desistência',
  agreement: 'Empate por acordo', drawagreement: 'Empate por acordo', repetition: 'Repetição de posição',
  nomoves: 'Sem lances disponíveis', nopieces: 'Sem peças', draw: 'Empate',
}
export const reasonText = (reason: string | null) =>
  reason ? reasons[reason.toLowerCase().replace(/[\s_-]/g, '')] ?? reason : 'Resultado confirmado pelo servidor.'
