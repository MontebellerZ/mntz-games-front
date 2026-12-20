import { lazy } from 'react'
import type { GameClient, SeatLook } from '../../platform/games'
import CheckersArt from './Art'

const looks: SeatLook[] = [
  { tone: 'white', role: 'Brancas', clock: 'Tempo das brancas' },
  { tone: 'black', role: 'Pretas', clock: 'Tempo das pretas' },
]

export const checkers: GameClient = {
  id: 'damas',
  Table: lazy(() => import('./Table')),
  card: {
    serial: 'MV / 001', series: 'SÉRIE CLÁSSICOS', tag: 'Estratégia',
    summary: 'O clássico de 64 casas. Capture em sequência, promova suas pedras e planeje o próximo lance.',
    players: '2 jogadores', duration: '3–10 min ou sem limite', Art: CheckersArt,
  },
  rules: 'Em Damas, a captura é obrigatória e vale a lei da maioria: escolha uma sequência que capture o maior número de peças. Na mesa, os destinos permitidos aparecem a cada toque.',
  turnHint: 'Selecione uma peça disponível e toque na casa de destino.',
  rematchNote: 'As cores são invertidas na nova partida.',
  seat: n => looks[n],
}
