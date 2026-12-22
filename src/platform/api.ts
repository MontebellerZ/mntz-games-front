export type User = {
  id: string; email: string; name: string; avatarUrl: string | null; bannerUrl: string | null; isAdmin: boolean
  profileBackgroundColor?: string | null; profileBackgroundUrl?: string | null; profileBackgroundOpacity?: number | null
}
export type Clock = { initialMs: number; incrementMs: number }
/** A way to play a game (a time control, a board size…). The queue only pairs tickets of the same mode. */
export type GameMode = {
  id: string; name: string; category: string | null; clock: Clock | null
  minSeats: number; maxSeats: number; queueSeats: number
  targetScore?: number | null; baseModeId?: string | null; phaseClock?: string | null
}
/** Server catalog entry; `categories` are the separate ratings of the game (empty: no ranking). */
export type GameInfo = { id: string; name: string; modeLabel: string; modes: GameMode[]; categories: string[]; agreedDraws: boolean; favorite: boolean }
export type Season = { id: number; startsOn: string; endsOn: string | null }
export type Rank = {
  category: string; games: number; league: string | null; division: number | null; pdl: number | null
  seriesWins: number | null; seriesLosses: number | null; shields: number
}
export type PlayerRanks = { season: Season | null; game: string; ranks: Rank[] }
export type RatingResult = { season: number; rank: Rank; pdlChange: number | null; abandoned: boolean }
export type Standings = {
  season: Season | null; game: string; categories: string[]; hasNext: boolean
  items: { position: number; id: string; name: string; avatarUrl: string | null; rank: Rank }[]
}
export type QueueTicket = { game: string; mode: string; queuedAt: string }
export type RoomMember = { id: string; name: string; avatarUrl: string | null; host: boolean; ready: boolean }
/**
 * The viewer's room. A proposal is the ready check formed by the queue: it has no code, hides its members and keeps
 * the queue ticket. `host` and `ready` describe the viewer; `checkDeadline` is set while everyone confirms the start.
 */
export type Room = {
  code: string | null; game: string; mode: string; capacity: number; public: boolean; host: boolean; proposal: boolean
  members: RoomMember[]; count: number; minSeats: number; checkDeadline: string | null; ready: boolean; readyCount: number
}
export type Lobby = { queue: QueueTicket | null; room: Room | null; matchId: string | null; last: { game: string; mode: string } | null }
export type PublicRoom = {
  code: string; game: string; mode: string; capacity: number; count: number; host: string; hostAvatarUrl: string | null; createdAt: string
}
export type RoomDetails = {
  code: string; game: string; mode: string; capacity: number; public: boolean; host: string; hostAvatarUrl: string | null
  members: RoomMember[]; expiresAt: string; own: boolean; joined: boolean; checking: boolean
}
export type Outcome = 'win' | 'draw' | 'loss'
/**
 * One player at the table. `clockMs` is the balance at `serverNow`; `abandonMs` only exists for an awaited seat that
 * went offline. Presence, offers and rematch requests are hidden (false) from spectators; `score` only after the end.
 */
export type SeatView = {
  seat: number; id: string; name: string; avatarUrl: string | null; clockMs: number | null; awaited: boolean; online: boolean
  abandonMs: number | null; left: boolean; abandoned: boolean; place: number | null; outcome: Outcome | null
  drawOffered: boolean; drawDeclined: boolean; rematch: boolean; score: number | null
}
/** A match as the viewer sees it; `state` is the game's own projection and `seat` is null for spectators. */
export type Match<S = unknown> = {
  id: string; game: string; gameName: string; mode: string; modeName: string; category: string | null
  seat: number | null; seats: SeatView[]; state: S; serverNow: string; version: number
  finishedAt: string | null; reason: string | null; graceMs: number; agreedDraws: boolean
  rematchId: string | null; rematchDeclined: boolean; canRematch: boolean; rating: RatingResult | null
  voteOnAbandonment?: boolean
}
export type HistoryOpponent = {
  id: string; name: string; avatarUrl: string | null; seat: number; place: number | null; outcome: Outcome | null; left: boolean
}
export type HistoryEntry = {
  id: string; game: string; gameName: string; mode: string; modeName: string; category: string | null
  seat: number; place: number | null; outcome: Outcome | null; reason: string | null; finishedAt: string | null
  opponents: HistoryOpponent[]
}
export type HistoryPage = { items: HistoryEntry[]; hasNext: boolean }
/** Public identity of another player; never carries the email. */
export type PlayerProfile = {
  id: string; name: string; avatarUrl: string | null; bannerUrl: string | null
  profileBackgroundColor?: string | null; profileBackgroundUrl?: string | null; profileBackgroundOpacity?: number | null
}

export class RequestError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers = new Headers({ Accept: 'application/json, application/problem+json' })
  if (method !== 'GET') headers.set('X-Monteverso', '1')
  const isFormData = body instanceof FormData
  if (body !== undefined && !isFormData) headers.set('Content-Type', 'application/json')
  const timeout = AbortSignal.timeout(isFormData ? 180000 : 15000)
  const response = await fetch(`/api${path}`, {
    method, headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout, credentials: 'same-origin', cache: 'no-store',
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  })
  const text = response.status === 204 ? '' : await response.text()
  let data
  if (text) {
    try { data = JSON.parse(text) } catch { /* Proxy errors may return HTML. */ }
  }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/accounts/')) window.dispatchEvent(new Event('session-expired'))
    const errors = data?.errors && Object.values(data.errors).flat().filter(v => typeof v === 'string').join(' ')
    throw new RequestError(response.status, errors || data?.detail || data?.title || (
      response.status === 401 ? 'Entre novamente para continuar.' : 'Não foi possível concluir o pedido. Tente novamente.'
    ))
  }
  if (text && data === undefined) throw new RequestError(response.status, 'Resposta inesperada do servidor.')
  return data as T
}

export function errorText(error: unknown) {
  return error instanceof RequestError ? error.message : 'Não foi possível conectar. Verifique sua conexão e tente novamente.'
}
