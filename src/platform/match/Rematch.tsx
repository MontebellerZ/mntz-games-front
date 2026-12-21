import type { Match } from '../api'
import { Icon, Link } from '../ui'
import { names } from './format'
import { Offer } from './Offer'

/** Everyone asks for the rematch; the last request starts it when all the others are still at the table. */
export function Rematch({ match, busy, send, note }: { match: Match; busy: boolean; send: (suffix: string) => void; note?: string }) {
  const me = match.seats.find(s => s.seat === match.seat)
  if (!me) return null
  const others = match.seats.filter(s => s !== me)
  const two = match.seats.length === 2
  let content
  if (match.rematchId) content = <p className="rematch-note"><Link className="text-link" href={`/match/${encodeURIComponent(match.rematchId)}`}>Abrir a revanche <Icon name="arrow" size={16}/></Link></p>
  else if (match.rematchDeclined) content = <p className="rematch-note">Revanche recusada.</p>
  else if (!match.canRematch) return null
  else if (me.rematch) {
    const waiting = others.filter(s => !s.rematch).map(s => s.name)
    content = <p className="rematch-wait" role="status"><span className="spinner"/>Revanche enviada. Aguardando {waiting.length ? names(waiting) : 'o início'}…</p>
  } else if (others.some(s => s.rematch)) {
    const asking = others.filter(s => s.rematch).map(s => s.name)
    const absent = others.filter(s => !s.online).map(s => s.name)
    // Accepting only starts the rematch when it is the last answer; then everyone else must be present.
    const blocked = absent.length > 0 && others.every(s => s.rematch)
    content = <Offer title={`${names(asking)} ${asking.length > 1 ? 'querem' : 'quer'} revanche.`}
      busy={busy} blocked={blocked} accept={() => send('/rematch')} decline={() => send('/rematch/decline')}>
      {absent.length ? `${names(absent)} ${absent.length > 1 ? 'saíram' : 'saiu'} da mesa; a revanche só começa com ${two ? 'os dois' : 'todos'} presentes.` :
        note ?? (two ? 'Os lugares são trocados na nova partida.' : 'Os lugares giram na nova partida.')}
    </Offer>
  } else content = <button type="button" className="btn dark wide" disabled={busy} onClick={() => send('/rematch')}><Icon name="rematch"/>Revanche</button>
  return <div className="rematch">{content}</div>
}
