import type { ReactNode } from 'react'
import type { GameInfo } from './api'
import { GamesContext, type Game, type GameClient } from './games'
import { useResource } from './live'

/** Joins the server catalog with the games this build knows; one side without the other is not playable. */
export function GamesProvider({ clients, children, signedIn = false }: { clients: GameClient[]; children: ReactNode; signedIn?: boolean }) {
  const { data, error, reload } = useResource<GameInfo[]>('/games', 0)
  const known = new Map(clients.map(client => [client.id, client]))
  const list = data && data.flatMap<Game>(info => {
    const client = known.get(info.id)
    return client ? [{ ...info, client }] : []
  })
  return <GamesContext value={{ list, error, reload, signedIn, client: id => known.get(id) }}>{children}</GamesContext>
}
