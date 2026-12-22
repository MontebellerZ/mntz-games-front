import { createContext, useContext, type ComponentType, type ReactNode } from 'react'
import type { GameInfo, GameMode, Match } from './api'
import { useResource } from './live'

/** What the platform hands to a game's table. The platform owns the request, the version check and the errors. */
export type TableProps = {
  match: Match
  /** An action of this table is in flight; the table should not accept new input. */
  busy: boolean
  /** Omit the version only for concurrent choices the game validates independently on the server. */
  act: (action: unknown, options?: { concurrent: boolean }) => Promise<boolean>
  /** `performance.now()` when `match` arrived; local clocks and countdowns start from it. */
  received: number
  reload: () => void
  /** The viewer's link with the table is working. */
  connected: boolean
  /** Games can build their own controls, use the unframed controls, or place the complete status panel. */
  command: (path: '/draw' | '/draw/decline' | '/resign' | '/rematch' | '/rematch/decline') => void
  controls: ReactNode
  status: ReactNode
}

/** A table can place incoming requests separately from the controls that initiate them. */
export const OfferTarget = createContext<HTMLElement | null>(null)

/** How a seat is presented: `tone` styles the seat marker, `role` names it ("Brancas") and `clock` labels its timer. */
export type SeatLook = { tone: string; role: string; clock: string }

export type GameCard = {
  serial: string; series: string; tag: string; summary: string; players: string; duration: string
  Art: ComponentType<{ featured?: boolean }>
}

/**
 * Everything the site needs from a game. Games live in `src/games/<game>` and may import the platform; the platform
 * only knows them through this contract, registered once in `src/games/index.ts`.
 */
export type GameClient = {
  /** Same id as the server catalog. */
  id: string
  /** Lazy so each game's code only loads with its table. */
  Table: ComponentType<TableProps>
  /** Give the table the full page width below the title, without the site's content gutters. */
  fullWidth?: boolean
  /** Set to false when the table presents the result itself. */
  endDialog?: boolean
  card: GameCard
  /** Short rule shown when the game is featured on the home page. */
  rules: string
  /** Shown in the status panel while it is the viewer's turn. */
  turnHint?: string
  /** Explains how seats change in a rematch. */
  rematchNote?: string
  seat?: (seat: number) => SeatLook
}

/** A game open on the server and known by this site. */
export type Game = GameInfo & { client: GameClient }

export function useGameCards(games: Game[]) {
  const { data, error } = useResource<Record<string, number>>('/lobby/rooms/counts', 10000)
  return [...games].sort((a, b) => Number(b.favorite) - Number(a.favorite)).map(game => {
    const total = data?.[game.id] ?? 0
    const roomCountText = error ? 'Salas indisponíveis' : !data ? 'Consultando salas…' :
      total === 1 ? '1 sala aberta' : `${total} salas abertas`
    return { ...game, roomCountText }
  })
}

export type Games = {
  signedIn: boolean
  /** Null until the server catalog arrives. */
  list: Game[] | null
  error: string
  reload: () => void
  /** The registered client, available without waiting for the catalog. */
  client: (id: string) => GameClient | undefined
}

export const GamesContext = createContext<Games>({ signedIn: false, list: null, error: '', reload: () => {}, client: () => undefined })
export const useGames = () => useContext(GamesContext)

export const findMode = (game: GameInfo | undefined, id: string | undefined) => game?.modes.find(m => m.id === id)

/** Preferred mode when the player has not chosen one: the last one played, then the usual default, then the first. */
export function defaultMode(game: GameInfo, last?: string): GameMode | undefined {
  return findMode(game, last) ?? findMode(game, '5+0') ?? game.modes[0]
}

/** "5 min por jogador · +3 s por lance" or "Sem relógio". */
export function pace(mode: GameMode, short = false) {
  if (mode.phaseClock) return short ? 'Por ação' : mode.phaseClock
  if (!mode.clock) return 'Sem relógio'
  const minutes = mode.clock.initialMs / 60000, increment = mode.clock.incrementMs / 1000
  if (short) return `${minutes} min · +${increment} s`
  return `${minutes} min por jogador · ${increment ? `+${increment} s por lance` : 'sem incremento'}`
}

export function seatsText(mode: GameMode) {
  return mode.minSeats === mode.maxSeats ? `${mode.maxSeats} jogadores` : `${mode.minSeats} a ${mode.maxSeats} jogadores`
}
