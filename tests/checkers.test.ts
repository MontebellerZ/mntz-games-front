import { describe, expect, it } from 'vitest'
import { advance, choices, moveRows, moveText, squareName } from '../src/games/checkers/rules'

describe('trajetórias do servidor', () => {
  const moves = [[40, 26, 12], [40, 26, 8], [42, 28, 14]]
  it('só completa uma captura depois de escolher cada salto e sua ramificação', () => {
    expect(choices(moves, [])).toEqual([40, 42])
    expect(advance(moves, [], 40)).toEqual({ path: [40], complete: false })
    expect(advance(moves, [40], 12)).toBeNull()
    expect(advance(moves, [40], 26)).toEqual({ path: [40, 26], complete: false })
    expect(choices(moves, [40, 26])).toEqual([12, 8])
    expect(advance(moves, [40, 26], 8)).toEqual({ path: [40, 26, 8], complete: true })
  })
  it('permite retornar à origem quando ela é um destino válido', () => {
    expect(advance([[40, 26, 44, 58, 40]], [40, 26, 44, 58], 40))
      .toEqual({ path: [40, 26, 44, 58, 40], complete: true })
  })
  it('não oferece casas quando não há lances legais', () => {
    expect(choices([], [])).toEqual([])
    expect(advance([], [], 40)).toBeNull()
  })
})

describe('histórico de lances', () => {
  it('nomeia as casas do ponto de vista das brancas', () => {
    expect([0, 7, 56, 63].map(squareName)).toEqual(['a8', 'h8', 'a1', 'h1'])
  })
  it('usa notação de casas e agrupa brancas e pretas por rodada', () => {
    const moves = [{ path: [42, 35], capture: false }, { path: [21, 28], capture: false }, { path: [35, 21, 7], capture: true }]
    expect(moves.map(moveText)).toEqual(['c3-d4', 'f6-e5', 'd4xf6xh8'])
    expect(moveRows(moves)).toEqual([[moves[0], moves[1]], [moves[2], undefined]])
  })
})
