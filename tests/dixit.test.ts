import { describe, expect, it } from 'vitest'
import { frameAt, type State } from '../src/games/dixit/timeline'
import { trail } from '../src/games/dixit/trail'

describe('percursos de Dixit', () => {
  it.each([20, 30, 45, 60, 100])('cria um percurso contínuo, sem sobreposição, de 0 a %i', target => {
    const shapes = new Set<string>()
    for (let seed = 1; seed <= 16; seed++) {
      const { columns, rows, cells } = trail(target, seed)
      expect(columns / rows).toBeGreaterThanOrEqual(1.35)
      expect(columns / rows).toBeLessThanOrEqual(1.65)
      expect(cells).toHaveLength(target + 1)
      expect(new Set(cells.map(p => p.row * columns + p.column)).size).toBe(cells.length)
      expect(cells.slice(1).every(({ column, row }, i) =>
        Math.abs(cells[i].column - column) + Math.abs(cells[i].row - row) === 1)).toBe(true)
      shapes.add(JSON.stringify(cells))
    }
    expect(shapes.size).toBeGreaterThan(1)
    expect(trail(target, 1).cells).toEqual(JSON.parse([...shapes][0]))
  })
})

it('reconstrói a mesa entre recolhimento, distribuição e reciclagem no meio da mão', () => {
  const at = (ms: number) => new Date(ms).toISOString()
  const state: State = {
    phase: 'deal', boardSeed: 37, round: 2, narrator: 1, targetScore: 30, scores: [4, 4, 1], hand: [1, 2, 3, 4, 5, 6, 7],
    colors: [1, 2, 3], colorEndsAt: null, clue: null, vote: null, own: [], submitted: 0, table: [], plays: [],
    reveal: null, late: [], ballot: null, history: [], handCounts: [7, 7, 7], deckCount: 63, discardCount: 0,
    previous: { round: 1, narrator: 0, clue: 'Luz', gains: [4, 4, 1], votes: [null, 8, 9], bonuses: [0, 0, 1],
      cards: [8, 9, 10, 11, 12].map((card, i) => ({ card, owner: [0, 2, 1, 2, 1][i] })) },
    deal: { startedAt: at(0), endsAt: at(3190), collectMs: 900, order: [1, 2, 0, 1, 2],
      shuffleAfter: 2, recycled: 66, shuffleMs: 1400, intervalMs: 130, flightMs: 370 },
  }
  expect(frameAt(state, 450)).toMatchObject({ collecting: true, deck: 2, discard: 61, hands: [6, 5, 5] })
  expect(frameAt(state, 920).flights.map(f => [f.from, f.to])).toEqual([['deck', 'seat-1']])
  expect(frameAt(state, 1700)).toMatchObject({ deck: 0, discard: 66, hands: [6, 6, 6], shuffling: true })
  expect(frameAt(state, 2600)).toMatchObject({ deck: 65, discard: 0, hands: [6, 6, 6], shuffling: false })
  expect(frameAt(state, 3190)).toMatchObject({ deck: 63, discard: 0, hands: [7, 7, 7], flights: [] })
})
