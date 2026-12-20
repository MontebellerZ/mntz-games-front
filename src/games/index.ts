import type { GameClient } from '../platform/games'
import { checkers } from './checkers/client'

/** Every game this site can show. Adding a game means registering its client here and in the server catalog. */
export const games: GameClient[] = [checkers]
