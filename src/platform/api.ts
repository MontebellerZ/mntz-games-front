export type User = { id: string; email: string; name: string; avatarUrl: string | null; bannerUrl: string | null; isAdmin: boolean }
export type Side = 'white' | 'black'
export type Result = Side | 'draw'
export type Rhythm = { id: string; minutes: number; increment: number; category: string }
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
export type Lobby = {
  rhythms: Rhythm[]
  queue: string | null
  invite: { code: string; rhythm: string; expiresAt: string } | null
  matchId: string | null
  lastRhythm: string | null
}
export type InviteDetails = { host: string; hostAvatarUrl: string | null; rhythm: Rhythm; expiresAt: string; own: boolean }
export type MatchMove = { path: number[]; capture: boolean }
export type Match = {
  id: string; rhythm: string; whiteId: string; whiteName: string; whiteAvatarUrl: string | null; blackId: string; blackName: string; blackAvatarUrl: string | null; side: Side | null
  whiteToMove: boolean; board: string; legalMoves: number[][]
  whiteMs: number; blackMs: number; serverNow: string; version: number
  result: Result | null; reason: string | null; drawOfferedBy: Side | null
  rating: RatingResult | null
  moves: MatchMove[]; score: { white: number; black: number } | null
  graceMs: number; whiteOnline: boolean; blackOnline: boolean; abandonMs: number | null; drawDeclinedBy: Side | null
  rematchBy: Side | null; rematchId: string | null; rematchDeclined: boolean; canRematch: boolean
}
export type HistoryEntry = { id: string; gameName: string; rhythm: string; opponentId: string; opponent: string; opponentAvatarUrl: string | null; result: Result; finishedAt: string; side?: Side }
export type HistoryPage = { items: HistoryEntry[]; hasNext: boolean }
/** Public identity of another player; never carries the email. */
export type PlayerProfile = { id: string; name: string; avatarUrl: string | null; bannerUrl: string | null }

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
