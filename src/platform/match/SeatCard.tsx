import { useEffect } from 'react'
import type { Match, SeatView } from '../api'
import { useGames } from '../games'
import { PlayerAvatar } from '../PlayerAvatar'
import { PlayerLink } from '../PlayerLink'
import { Icon } from '../ui'
import { clock, clockStarted, seatTime } from './format'
import { useElapsed } from './useElapsed'

/** The viewer's own name stays plain text; anyone else's opens their profile. */
export function SeatName({ match, seat }: { match: Match; seat: SeatView }) {
  return seat.seat === match.seat ? <strong>{seat.name}</strong> :
    <strong><PlayerLink id={seat.id} title={`Ver perfil de ${seat.name}`}>{seat.name}</PlayerLink></strong>
}

/** A player's plate: marker, avatar, name, presence and clock. Only awaited seats run their clock. */
export function SeatCard({ match, seat, received, reload, connected }: {
  match: Match; seat: SeatView; received: number; reload: () => void; connected: boolean
}) {
  const look = useGames().client(match.game)?.seat?.(seat.seat)
  const finished = Boolean(match.finishedAt)
  const active = seat.awaited && !finished
  const elapsed = useElapsed(active && seat.clockMs !== null ? match.graceMs + seat.clockMs : 0, received, 1000)
  const ms = seatTime(seat, finished, match.graceMs, elapsed)
  const running = ms !== null && clockStarted(active, match.graceMs, elapsed)
  const flag = active && ms === 0
  useEffect(() => { if (flag) reload() }, [flag, reload])
  const mine = seat.seat === match.seat
  const online = mine ? connected : seat.online
  const details = [
    look?.role, mine && 'Você',
    match.seat !== null && (seat.left ? 'Saiu da partida' :
      <span key="presence" className={`presence ${online ? 'on' : 'off'}`}><i/>{online ? 'Online' : 'Offline'}</span>),
  ].filter(Boolean)
  return <div className={`seat ${active ? 'active' : ''}`}>
    {look && <span className={`seat-icon ${look.tone}`}><i/></span>}
    <PlayerAvatar name={seat.name} src={seat.avatarUrl}/>
    <div className="seat-player"><SeatName match={match} seat={seat}/>
      <small>{details.flatMap((part, i) => i ? [' · ', part] : [part])}</small></div>
    {ms !== null && <span className={`clock ${running ? 'running' : ''} ${running && ms < 10000 ? 'urgent' : ''}`}
      aria-label={`${look?.clock ?? `Tempo de ${seat.name}`}: ${clock(ms)}`}><Icon name="clock" size={16}/>{clock(ms)}</span>}
  </div>
}
