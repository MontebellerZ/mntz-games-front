import { describe, expect, it } from 'vitest'
import { advance, choices, remaining, clock, clockStarted, moveRows, moveText, points } from '../src/games/checkers/game'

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
})

describe('histórico de lances', () => {
  it('usa notação de casas e agrupa brancas e pretas por rodada', () => {
    const moves = [{ path: [42, 35], capture: false }, { path: [21, 28], capture: false }, { path: [35, 21, 7], capture: true }]
    expect(moves.map(moveText)).toEqual(['c3-d4', 'f6-e5', 'd4xf6xh8'])
    expect(moveRows(moves)).toEqual([[moves[0], moves[1]], [moves[2], undefined]])
  })
  it('formata meio ponto do placar com vírgula', () => {
    expect(points(2.5)).toBe('2,5')
    expect(points(3)).toBe('3')
  })
})

describe('relógios', () => {
  it('desconta apenas do lado ativo e congela no resultado oficial', () => {
    const snapshot = { whiteMs: 12500, blackMs: 2000, whiteToMove: false, result: null }
    expect(remaining(snapshot, 1300)).toEqual([12500, 700])
    expect(remaining(snapshot, 9000)).toEqual([12500, 0])
    expect(remaining({ ...snapshot, result: 'draw' }, 9000)).toEqual([12500, 2000])
    expect(clock(1)).toBe('0:01')
  })

  it('só começa a descontar depois da carência antes do primeiro lance', () => {
    const snapshot = { whiteMs: 60000, blackMs: 60000, whiteToMove: true, result: null, graceMs: 5000 }
    expect(remaining(snapshot, 4000)).toEqual([60000, 60000])
    expect(remaining(snapshot, 6500)).toEqual([58500, 60000])
  })

  it('mantém o relógio ativo sem carência mesmo quando chega um novo snapshot', () => {
    expect(clockStarted(true, 0, -100)).toBe(true)
    expect(clockStarted(true, 5000, 4999)).toBe(false)
    expect(clockStarted(true, 5000, 5000)).toBe(true)
    expect(clockStarted(false, 0, 1000)).toBe(false)
  })
})
