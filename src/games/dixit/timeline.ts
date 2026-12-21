import type { DepartureState } from './Departure'

export type Result = {
  round: number; narrator: number; clue: string; cards: { card: number; owner: number }[]
  votes: (number | null)[]; gains: number[]; bonuses: number[] | null
}

type Deal = {
  startedAt: string; endsAt: string; order: number[]; collectMs: number; intervalMs: number; flightMs: number
  shuffleAfter: number | null; shuffleMs: number; recycled: number
}
type Reveal = { startedAt: string; resultsAt: string; endsAt: string; intervalMs: number; order: number[] }
export type State = DepartureState & {
  phase: 'colors' | 'deal' | 'clue' | 'play' | 'vote' | 'reveal' | 'continue' | 'end'
  boardSeed: number; colors: (number | null)[]; colorEndsAt: string | null
  round: number; targetScore: number; narrator: number; clue: string | null
  hand: number[]; own: number[]; table: number[]; vote: number | null; submitted: number
  handCounts: number[]; deckCount: number; discardCount: number
  deal: Deal | null; plays: { seat: number; count: number; at: string }[]; reveal: Reveal | null
  scores: number[]; previous: Result | null; history: Result[]
}

export type Flight = {
  kind: 'deal' | 'play' | 'collect' | 'shuffle'; index: number; from: string; to: string
  age: number; duration: number; card?: number
}

const throwMs = 480
const pinStepMs = 190

// The snapshot contains the final stacks. Undo only the transfers that have not reached their destination yet.
export function frameAt(s: State, now: number) {
  const hands = [...s.handCounts], flights: Flight[] = []
  let deck = s.deckCount, discard = s.discardCount, landed = s.submitted
  const deal = s.phase === 'deal' ? s.deal : null
  let collecting = false, shuffling = false
  if (deal) {
    const age = now - Date.parse(deal.startedAt)
    collecting = age < deal.collectMs
    if (collecting && s.previous) {
      discard -= s.previous.cards.length
      s.previous.cards.forEach(({ card }, index) => {
        flights.push({ kind: 'collect', from: `card-${index}`, to: 'discard', index, card,
          age, duration: deal.collectMs })
      })
    }
    if (deal.shuffleAfter !== null) {
      const since = age - deal.collectMs - deal.shuffleAfter * deal.intervalMs
      if (since < deal.shuffleMs) {
        discard += deal.recycled
        deck -= deal.recycled
        shuffling = since >= 0
        if (shuffling) {
          for (let i = 0; i < 7; i++) flights.push({ kind: 'shuffle', from: 'discard', to: 'deck', index: i,
            age: since - i * 55, duration: deal.shuffleMs - 330 })
        }
      }
    }
    deal.order.forEach((seat, index) => {
      const afterShuffle = deal.shuffleAfter !== null && index >= deal.shuffleAfter
      const travel = age - deal.collectMs - index * deal.intervalMs - (afterShuffle ? deal.shuffleMs : 0)
      if (travel < 0) deck++
      if (travel < deal.flightMs) hands[seat]--
      if (travel >= 0 && travel < deal.flightMs) flights.push({
        kind: 'deal', index, from: 'deck', to: `seat-${seat}`, age: travel, duration: deal.flightMs,
      })
    })
  }
  if (s.phase === 'play' || s.phase === 'vote') {
    for (const play of s.plays) {
      for (let n = 0; n < play.count; n++) {
        const age = now - Date.parse(play.at) - n * 110
        if (age >= throwMs) continue
        landed--
        flights.push({ kind: 'play', index: play.seat * 2 + n, from: `seat-${play.seat}`, to: 'center', age, duration: throwMs })
      }
    }
  }
  const reveal = s.reveal
  const resultsAt = reveal ? Date.parse(reveal.resultsAt) : 0
  const counting = Boolean(reveal && now < resultsAt)
  const shown = reveal ? Math.max(0, Math.floor((now - Date.parse(reveal.startedAt)) / reveal.intervalMs)) : 0
  const voters = reveal?.order.slice(0, shown) ?? []
  const steps = Math.max(0, Math.floor((now - resultsAt) / pinStepMs))
  const before = s.scores.map((total, i) => total - (reveal ? s.previous!.gains[i] : 0))
  const positions = s.scores.map((total, i) => Math.min(total, before[i] + steps, s.targetScore))
  const lastStep = Math.max(...s.scores.map((total, i) => Math.min(s.targetScore, total) - before[i]))
  const arrival = resultsAt + (lastStep + 1) * pinStepMs
  return {
    deck, discard, hands, landed, flights, collecting, shuffling, voters, counting, positions,
    scores: counting ? before : s.scores, arrived: !reveal || now >= arrival,
    confetti: Boolean(reveal && now >= arrival && now < arrival + 4200),
  }
}

export type Frame = ReturnType<typeof frameAt>
