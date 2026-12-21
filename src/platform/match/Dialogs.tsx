import { useEffect, useRef } from 'react'
import type { Match, SeatView } from '../api'
import type { GameClient } from '../games'
import { PlayerAvatar } from '../PlayerAvatar'
import { MatchRating } from '../Ratings'
import { Icon, Link } from '../ui'
import { exitWarning, outcomeLabel, points, reasonText } from './format'
import { Rematch } from './Rematch'
import { SeatName } from './SeatCard'

/** Shown once when the match ends with the page open; only for participants. */
export function EndDialog({ match, client, busy, send, onClose }: {
  match: Match; client: GameClient | undefined; busy: boolean; send: (suffix: string) => void; onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  const me = match.seats.find(s => s.seat === match.seat)
  if (!me) return null
  const outcome = me.outcome ?? 'draw'
  const scored = match.seats.every(s => s.score !== null)
  const other = match.seats.length === 2 ? match.seats.find(s => s !== me) : undefined
  const mark = (seat: SeatView) => {
    const look = client?.seat?.(seat.seat)
    return <>{look && <span className={`seat-icon ${look.tone}`}><i/></span>}<PlayerAvatar name={seat.name} src={seat.avatarUrl}/></>
  }
  const caption = (seat: SeatView) => <><SeatName match={match} seat={seat}/><small>{seat === me ? 'Você' : client?.seat?.(seat.seat)?.role}</small></>
  const player = (seat: SeatView) => <>{mark(seat)}{caption(seat)}</>
  const standings = [...match.seats].sort((a, b) => (a.place ?? 99) - (b.place ?? 99) || a.seat - b.seat)
  return <dialog ref={ref} className={`end-dialog ${outcome}`} aria-labelledby="end-title" onClose={onClose}
    onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
    <header className="end-banner">
      <button type="button" className="icon-button dialog-close" aria-label="Fechar" onClick={() => ref.current?.close()}><Icon name="close"/></button>
      <span className="end-mark"><Icon name={outcome === 'win' ? 'trophy' : outcome === 'draw' ? 'scale' : 'flag'} size={26}/></span>
      <h2 id="end-title">{outcomeLabel(me, match.seats.length)}</h2><p>{reasonText(match.reason)}</p>
    </header>
    <div className="end-body">
      {match.rating && <MatchRating rating={match.rating} voteOnAbandonment={match.voteOnAbandonment}/>}
      {scored && <div className="end-score"><span className="data-label">Placar do confronto</span>
        {other ? <div className="end-players"><div className="end-player">{player(me)}</div>
          <div className="end-points"><strong>{points(me.score!)}</strong><span aria-hidden="true">–</span><strong>{points(other.score!)}</strong></div>
          <div className="end-player">{player(other)}</div></div> :
          <ol className="end-standings">{standings.map(seat => <li key={seat.seat} className="end-standing">
            <span className="end-place">{seat.place ? `${seat.place}º` : '–'}</span>{mark(seat)}
            <span className="end-standing-name">{caption(seat)}</span><strong className="end-standing-points">{points(seat.score!)}</strong></li>)}</ol>}
      </div>}
      <Rematch match={match} busy={busy} send={send} note={client?.rematchNote}/>
      <div className="end-actions"><Link href="/lobby" className="btn primary">Nova partida</Link><Link href="/history" className="btn quiet">Ver histórico</Link></div>
    </div>
  </dialog>
}

export function LeaveDialog({ match, onStay, onLeave, busy }: { match: Match; onStay: () => void; onLeave: () => void; busy: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return <dialog ref={ref} className="leave-dialog" aria-labelledby="leave-title" aria-describedby="leave-text" onClose={onStay}
    onCancel={event => { if (busy) event.preventDefault() }}>
    <h2 id="leave-title">Sair da partida?</h2>
    <p id="leave-text">{match.voteOnAbandonment ? exitWarning(match) : match.seats.length === 2 ? 'Sair agora encerrará a partida e contará como derrota por desistência.' :
      'Sair agora contará como desistência: você ficará em último lugar e a partida seguirá sem você.'}</p>
    <div className="leave-actions"><button type="button" className="btn primary" autoFocus disabled={busy} onClick={() => ref.current?.close()}>Continuar na partida</button>
      <button type="button" className="btn quiet" disabled={busy} onClick={onLeave}>Sair da partida</button></div>
  </dialog>
}
