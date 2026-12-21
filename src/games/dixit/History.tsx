import type { SeatView } from '../../platform/api'
import { Icon } from '../../platform/ui'
import { Pawn } from './Board'
import type { Frame, Result, State } from './timeline'
import { ink } from './trail'

export function ScoreStrip({ state, seats, frame }: { state: State; seats: SeatView[]; frame: Frame }) {
  const gains = state.reveal && !frame.counting ? state.previous?.gains : null
  return <ul className="dx-scores" aria-label="Placar">
    {seats.filter(seat => !seat.left).map(({ name, seat }) => <li key={seat}>
      <Pawn color={ink(state, seat)} size={23}/><span title={name}>{name}</span>
      <b>{frame.scores[seat]}</b>
      {gains && <em>+{gains[seat]}</em>}
    </li>)}
  </ul>
}

function Round({ state, result, seats, latest }: { state: State; result: Result; seats: SeatView[]; latest: boolean }) {
  const { narrator, votes, cards, gains, bonuses } = result
  const answer = cards.find(c => c.owner === narrator)!.card
  const guesses = votes.filter(card => card !== null)
  const hits = guesses.filter(card => card === answer).length
  const outcome = !hits ? 'Ninguém acertou' : hits === guesses.length ? 'Todos acertaram' : `${hits} de ${guesses.length} acertaram`
  return <details open={latest}>
    <summary>
      <span>{result.round}</span><strong>“{result.clue}”</strong><small>{outcome}</small><Icon name="chevron" size={16}/>
    </summary>
    <div className="dx-breakdown">
      {seats.filter(p => p.seat === narrator || votes[p.seat] !== null).map(({ seat, name }) => {
        const bonus = bonuses?.[seat] ?? (seat === narrator ? 0 : guesses.filter(id => cards.some(c => c.card === id && c.owner === seat)).length)
        const base = gains[seat] - bonus
        const reason = seat === narrator ? 'narração' : !hits || hits === guesses.length ? 'rodada' :
          votes[seat] === answer ? 'acerto' : 'erro'
        return <div key={seat}>
          <span><Pawn color={ink(state, seat)} size={18}/>{name}</span>
          <small>{base} por {reason}{bonus > 0 && ` + ${bonus} por ${bonus === 1 ? 'voto' : 'votos'}`}</small>
          <b>+{gains[seat]}</b>
        </div>
      })}
    </div>
  </details>
}

export default function History({ state, seats, counting }: { state: State; seats: SeatView[]; counting: boolean }) {
  const rounds = state.history.filter(r => !counting || r.round !== state.round).reverse()
  return <section className="dx-history" aria-labelledby="dx-history-title">
    <div>
      <h2 id="dx-history-title"><Icon name="history"/>Histórico de pontos</h2>
      <details className="dx-rules">
        <summary>Como pontuar</summary>
        <p>Se todos ou ninguém acertar, quem narrou ganha zero e os demais ganham 2 pontos. Se só alguns acertarem,
          quem narrou e quem acertou ganham 3 pontos (4 em uma mesa de três).</p>
        <p>Quem não narrou também ganha 1 ponto por voto recebido. Todos que atingirem a meta na mesma rodada dividem o primeiro lugar.</p>
      </details>
    </div>
    {rounds.length === 0 ? <p>Os pontos aparecem aqui depois da primeira votação.</p> :
      <div className="dx-rounds">{rounds.map((r, i) => <Round key={r.round} result={r} state={state} seats={seats} latest={i === 0}/>)}</div>}
  </section>
}
