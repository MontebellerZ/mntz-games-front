import { describe, expect, it } from 'vitest'
import type { GameInfo, GameMode, Match } from '../src/platform/api'
import { defaultMode, pace, seatsText } from '../src/platform/games'
import { acceptMatch, clock, clockStarted, names, outcomeLabel, points, reasonText, seatTime, spectatorLabel } from '../src/platform/match/format'

describe('relógios', () => {
  it('formata minutos e segundos arredondando para cima', () => {
    expect(clock(1)).toBe('0:01')
    expect(clock(60000)).toBe('1:00')
    expect(clock(0)).toBe('0:00')
  })

  it('desconta apenas assentos aguardados e congela no fim', () => {
    expect(seatTime({ clockMs: 2000, awaited: true }, false, 0, 1300)).toBe(700)
    expect(seatTime({ clockMs: 2000, awaited: true }, false, 0, 9000)).toBe(0)
    expect(seatTime({ clockMs: 12500, awaited: false }, false, 0, 9000)).toBe(12500)
    expect(seatTime({ clockMs: 2000, awaited: true }, true, 0, 9000)).toBe(2000)
    expect(seatTime({ clockMs: null, awaited: true }, false, 0, 9000)).toBeNull()
  })

  it('só começa a descontar depois da carência', () => {
    expect(seatTime({ clockMs: 60000, awaited: true }, false, 5000, 4000)).toBe(60000)
    expect(seatTime({ clockMs: 60000, awaited: true }, false, 5000, 6500)).toBe(58500)
  })

  it('mantém o relógio ativo sem carência mesmo quando chega um novo snapshot', () => {
    expect(clockStarted(true, 0, -100)).toBe(true)
    expect(clockStarted(true, 5000, 4999)).toBe(false)
    expect(clockStarted(true, 5000, 5000)).toBe(true)
    expect(clockStarted(false, 0, 1000)).toBe(false)
  })
})

describe('snapshots', () => {
  const at = (version: number, serverNow: string) => ({ version, serverNow }) as Match
  it('aceita versões maiores e, na mesma versão, só leituras mais novas', () => {
    expect(acceptMatch(at(1, '2025-01-01T00:00:00Z'), at(2, '2024-01-01T00:00:00Z'))).toBe(true)
    expect(acceptMatch(at(2, '2025-01-01T00:00:00Z'), at(1, '2026-01-01T00:00:00Z'))).toBe(false)
    expect(acceptMatch(at(2, '2025-01-01T00:00:00Z'), at(2, '2025-01-01T00:00:01Z'))).toBe(true)
    expect(acceptMatch(at(2, '2025-01-01T00:00:01Z'), at(2, '2025-01-01T00:00:01Z'))).toBe(false)
  })
})

describe('resultados', () => {
  it('formata meio ponto do placar com vírgula', () => {
    expect(points(2.5)).toBe('2,5')
    expect(points(3)).toBe('3')
  })

  it('junta nomes em português', () => {
    expect(names([])).toBe('')
    expect(names(['Ana'])).toBe('Ana')
    expect(names(['Ana', 'Rui'])).toBe('Ana e Rui')
    expect(names(['Ana', 'Rui', 'Lia'])).toBe('Ana, Rui e Lia')
  })

  it('mostra a colocação nas derrotas apenas com três ou mais lugares', () => {
    expect(outcomeLabel({ outcome: 'win', place: 1 }, 4)).toBe('Vitória')
    expect(outcomeLabel({ outcome: 'draw', place: 1 }, 2)).toBe('Empate')
    expect(outcomeLabel({ outcome: 'loss', place: 2 }, 2)).toBe('Derrota')
    expect(outcomeLabel({ outcome: 'loss', place: 3 }, 4)).toBe('3º lugar')
    expect(outcomeLabel({ outcome: 'loss', place: null }, 4)).toBe('Derrota')
  })

  it('descreve o resultado para espectadores, inclusive com vencedores empatados', () => {
    expect(spectatorLabel([{ name: 'Ana', outcome: 'win' }, { name: 'Rui', outcome: 'loss' }])).toBe('Vitória de Ana')
    expect(spectatorLabel([{ name: 'Ana', outcome: 'win' }, { name: 'Rui', outcome: 'win' }, { name: 'Lia', outcome: 'loss' }]))
      .toBe('Vitória de Ana e Rui')
    expect(spectatorLabel([{ name: 'Ana', outcome: 'draw' }, { name: 'Rui', outcome: 'draw' }])).toBe('Empate')
  })

  it('traduz motivos antigos e mantém os textos já enviados pelo servidor', () => {
    expect(reasonText('timeout')).toBe('Tempo esgotado')
    expect(reasonText('draw_agreement')).toBe('Empate por acordo')
    expect(reasonText('Sem lances disponíveis.')).toBe('Sem lances disponíveis.')
    expect(reasonText(null)).toBe('Resultado confirmado pelo servidor.')
  })
})

describe('catálogo de jogos', () => {
  const mode = (id: string, clock: GameMode['clock'], seats: [number, number] = [2, 2]): GameMode =>
    ({ id, name: id, category: null, clock, minSeats: seats[0], maxSeats: seats[1], queueSeats: seats[1] })
  const game: GameInfo = {
    id: 'x', name: 'X', modeLabel: 'Ritmo', categories: [], agreedDraws: true, favorite: false,
    modes: [mode('3+0', { initialMs: 180000, incrementMs: 0 }), mode('5+0', { initialMs: 300000, incrementMs: 0 }), mode('livre', null)],
  }

  it('prefere o último modo jogado, depois 5+0, depois o primeiro', () => {
    expect(defaultMode(game, 'livre')?.id).toBe('livre')
    expect(defaultMode(game, 'sumiu')?.id).toBe('5+0')
    expect(defaultMode({ ...game, modes: [game.modes[2]] })?.id).toBe('livre')
    expect(defaultMode({ ...game, modes: [] })).toBeUndefined()
  })

  it('descreve ritmo e lugares', () => {
    expect(pace(mode('5+3', { initialMs: 300000, incrementMs: 3000 }))).toBe('5 min por jogador · +3 s por lance')
    expect(pace(game.modes[0])).toBe('3 min por jogador · sem incremento')
    expect(pace(mode('5+3', { initialMs: 300000, incrementMs: 3000 }), true)).toBe('5 min · +3 s')
    expect(pace(game.modes[2])).toBe('Sem relógio')
    expect(seatsText(game.modes[0])).toBe('2 jogadores')
    expect(seatsText(mode('m', null, [3, 6]))).toBe('3 a 6 jogadores')
  })
})
