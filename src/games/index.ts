import type { GameClient } from '../platform/games'
import { checkers } from './checkers/client'
import { dixit } from './dixit/client'

/** Every game this site can show. Adding a game means registering its client here and in the server catalog. */
export const games: GameClient[] = [checkers, dixit]
export const featuredGameId = dixit.id
