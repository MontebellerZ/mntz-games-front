import { lazy } from 'react'
import type { GameClient } from '../../platform/games'
import Art from './Art'

export const dixit: GameClient = {
  id: 'dixit',
  Table: lazy(() => import('./Table')),
  fullWidth: true,
  endDialog: false,
  card: {
    serial: 'MV / 002', series: 'SÉRIE IMAGINAÇÃO', tag: 'Associação',
    summary: 'Uma pista, muitas histórias. Encontre a imagem do narrador entre as cartas que os outros escolheram para confundir você.',
    players: '3 a 8 jogadores', duration: 'Com ou sem relógio', Art,
  },
  rules: 'O primeiro narrador é sorteado. Escolha uma cor e, na sua vez de narrar, dê uma pista sobre uma carta. Os demais jogam cartas que combinem com a pista e votam na que acham que é a sua. Como narrador, você só pontua se alguém acertar e alguém errar. Com três jogadores, cada um tem sete cartas e quem não narra joga duas. Quem cruzar a meta na mesma rodada divide a vitória.',
  rematchNote: 'Os lugares giram, o primeiro narrador é sorteado e todos escolhem novas cores.',
}
