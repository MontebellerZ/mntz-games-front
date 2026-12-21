import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { SeatView } from '../../platform/api'
import { OfferTarget, type TableProps } from '../../platform/games'
import { clock, names, spectatorLabel } from '../../platform/match/format'
import { useElapsed } from '../../platform/match/useElapsed'
import { PlayerLink } from '../../platform/PlayerLink'
import { playSound } from '../../platform/sound'
import { Icon } from '../../platform/ui'
import Board, { Pawn } from './Board'
import { Announcement, Backs, Card, Compose, FlyingCard, Piles, Spread } from './Cards'
import Departure from './Departure'
import History, { ScoreStrip } from './History'
import { Balloon, Confetti, Night } from './Scene'
import { frameAt, type Frame, type State } from './timeline'
import { ink, palette } from './trail'
import './Table.scss'

function useTableTime({ match, received, reload }: TableProps, s: State) {
  const base = Date.parse(match.serverNow)
  const deadline = s.phase === 'colors' ? s.colorEndsAt : s.phase === 'deal' ? s.deal?.endsAt :
    s.phase === 'reveal' ? s.reveal?.endsAt : null
  const action = match.seats.find(p => p.awaited && p.clockMs !== null)?.clockMs
  const remaining = deadline ? Date.parse(deadline) - base : action
  const last = s.plays.at(-1)
  const motion = s.reveal ? Date.parse(s.reveal.resultsAt) + 6500 - base :
    s.phase === 'deal' ? remaining : last ? Date.parse(last.at) + 640 - base : 0
  const elapsed = useElapsed(Math.max(remaining ?? 0, motion ?? 0), received, motion && motion > 0 ? 50 : 200, base)
  const expired = remaining != null && remaining <= elapsed && !match.finishedAt
  useEffect(() => { if (expired) reload() }, [expired, reload])
  const now = base + elapsed
  const frame = frameAt(s, now)
  const left = remaining == null ? null : Math.max(0, remaining - elapsed)
  const showTime = left !== null && s.phase !== 'deal' && !frame.counting && !match.finishedAt
  const timer = showTime && <span role="timer" className={`dx-timer${left <= 5000 ? ' urgent' : ''}`}>
    <Icon name="clock" size={16}/>{deadline ? `${Math.ceil(left / 1000)} s` : clock(left)}
  </span>
  return { frame, timer }
}

function Colors({ s, seats, me, busy, act }: {
  s: State; seats: SeatView[]; me: number; busy: boolean; act: TableProps['act']
}) {
  return <div className="dx-colors" role="group" aria-label="Cores dos pinos">
    {palette.map(([label, color], i) => {
      const owner = s.colors.indexOf(i)
      const mine = owner === me
      return <button type="button" key={label} aria-pressed={mine} disabled={busy || owner !== -1}
        aria-label={`${label}${mine ? ' · sua cor' : owner >= 0 ? ` · ${seats[owner].name}` : ''}`}
        onClick={() => void act({ kind: 'color', color: i }, { concurrent: true })}>
        <Pawn color={color} size={54}/>
        <span>{mine ? 'Você' : owner >= 0 ? seats[owner].name : label}</span>
        {mine && <Icon name="check" size={16}/>}
      </button>
    })}
  </div>
}

function Name({ player, me, s }: { player: SeatView; me: number | null; s: State }) {
  const { name, seat } = player
  return <span className="dx-name" title={name}>
    <i style={{ background: ink(s, seat) }}/>
    {me === seat ? <span>{name}</span> : <PlayerLink id={player.id}>{name}</PlayerLink>}
  </span>
}

function message(s: State, frame: Frame, turn: boolean, seats: SeatView[]) {
  if (s.phase === 'colors') return 'Você pode trocar de cor até o fim do tempo. Quem não escolher recebe uma cor por sorteio.'
  if (s.phase === 'deal') return frame.collecting ? 'Recolhendo as cartas…' : frame.shuffling ? 'Embaralhando o descarte…' :
    `A distribuição começa por ${seats[s.narrator].name}.`
  if (s.phase === 'clue') return turn ? 'Escolha uma carta da sua mão para dar a pista.' : `Aguarde a pista de ${seats[s.narrator].name}.`
  if (s.phase === 'play') return !turn ? 'Aguardando as outras cartas.' : seats.filter(p => !p.left).length === 3 ?
    'Escolha duas imagens para a pista.' : 'Qual imagem combina com a pista?'
  if (s.phase === 'vote') return turn ? 'Qual imagem inspirou a pista?' : s.vote ? 'Voto enviado. Aguarde a revelação.' : 'Aguarde os votos.'
  if (s.phase === 'continue') return 'Aguardando a decisão da mesa.'
  if (s.reveal) {
    const voter = frame.voters.at(-1)
    if (frame.counting && voter === undefined) return 'Revelando os votos…'
    if (frame.counting) return `${seats[voter!].name} votou na carta ${s.table.indexOf(s.previous!.votes[voter!]!) + 1}.`
    const answer = s.previous!.cards.findIndex(c => c.owner === s.narrator) + 1
    return `A carta da pista era a ${answer}.`
  }
  return spectatorLabel(seats)
}

type ArenaProps = TableProps & { s: State; frame: Frame; timer: ReactNode; winners: SeatView[] }

function Arena({ match, s, frame, timer, winners, act, busy }: ArenaProps) {
  const [chosen, setChosen] = useState<number[]>([])
  const active = match.seats.filter(p => !p.left)
  const start = Math.max(0, active.findIndex(p => p.seat === match.seat))
  const [south, ...others] = [...active.slice(start), ...active.slice(0, start)]
  const side = others.length <= 2 ? 0 : others.length >= 6 ? 2 : 1
  const turn = !match.finishedAt && south.seat === match.seat && south.awaited
  const narrating = s.phase === 'clue', voting = s.phase === 'vote', playing = s.phase === 'play'
  const count = playing && active.length === 3 ? 2 : 1
  const select = (card: number) => setChosen(old => old.includes(card) ? old.filter(c => c !== card) : [...old, card].slice(-count))
  const spread = frame.collecting || (s.table.length > 0 && frame.landed === s.submitted)
  const pick = turn && !busy ? select : undefined
  const hand = s.hand.slice(0, frame.hands[south.seat])
  const showHand = !match.finishedAt && s.phase !== 'colors'
  const colors = s.phase === 'colors'
  const ribbon = message(s, frame, turn, match.seats)
  function submit() {
    const clueAt = s.plays[0]?.at
    const action = voting ? { kind: 'vote', card: chosen[0] } : { kind: 'play', cards: chosen }
    void act({ ...action, clueAt }, { concurrent: Boolean(clueAt) })
  }
  function opponent(player: SeatView) {
    return <div className="dx-opponent" key={player.seat}>
      <div data-anchor={`seat-${player.seat}`}>
        {colors ? <Pawn color={ink(s, player.seat)} size={40}/> : <Backs count={frame.hands[player.seat]}/>}
      </div>
      <Name player={player} s={s} me={match.seat}/>
    </div>
  }
  return <>
    <div className="dx-north">{others.slice(side, others.length - side).map(opponent)}</div>
    <div className="dx-core">
      <div className="dx-west">{others.slice(0, side).reverse().map(opponent)}</div>
      <Board state={s} seats={match.seats} positions={frame.positions} celebrate={winners.length > 0 && frame.confetti}/>
      <Piles frame={frame}/>
      <div className="dx-center" data-anchor="center">
        {colors ? <Colors s={s} seats={match.seats} me={south.seat} busy={busy} act={act}/> :
          spread ? <Spread state={s} seats={match.seats} frame={frame} pick={voting ? pick : undefined} selected={chosen[0]}/> :
          playing || voting ? <div className="dx-pool">
            <Backs count={frame.landed}/>
            <span className="dx-kicker">{frame.landed} / {active.length === 3 ? 5 : active.length} cartas na mesa</span>
          </div> :
          <div className="dx-wait">
            <Balloon/>
            <h3>{narrating ? turn ? 'Sua vez de narrar' : 'Uma pista a caminho…' :
              s.phase === 'deal' ? frame.shuffling ? 'Embaralhando…' : 'Distribuindo…' : match.finishedAt ? 'Fim da partida' : 'Pausa na mesa'}</h3>
            {narrating && turn && <span>Nem óbvia demais, nem impossível.</span>}
          </div>}
      </div>
      <div className="dx-east">{others.slice(others.length - side).map(opponent)}</div>
    </div>
    <div className="dx-guide">
      <span aria-live="polite">{ribbon}</span>
      {turn && (playing || voting) && <button type="button" className="dx-action" disabled={busy || chosen.length !== count} onClick={submit}>
        {voting ? 'Confirmar voto' : count === 2 ? `Enviar cartas (${chosen.length}/2)` : 'Enviar carta'}<Icon name="arrow" size={16}/>
      </button>}
    </div>
    <div className="dx-south">
      {showHand && <div className="dx-hand" aria-label="Sua mão" data-anchor={`seat-${south.seat}`}>
        {hand.map((card, i) => {
          const offset = i - (hand.length - 1) / 2
          return <div key={card} style={{ transform: `translateY(${offset ** 2 * .87}%) rotate(${offset * 2.8}deg)` }}>
            <Card card={card} position={i + 1} hand={voting || spread} selected={!voting && chosen.includes(card)}
              choose={pick && (playing || narrating) ? () => pick(card) : undefined}/>
          </div>
        })}
      </div>}
      {winners.length > 0 ? <div className="dx-victory" role="status">
        <span className="dx-kicker"><Icon name="trophy"/> {winners.length > 1 ? 'Empate em primeiro' : 'Vitória'}</span>
        <h2>{names(winners.map(p => p.name))}</h2>
        <div>{winners.map(p => <Pawn key={p.seat} color={ink(s, p.seat)} size={58}/>)}</div>
      </div> : match.finishedAt ? frame.arrived && <h2 className="dx-finished">{spectatorLabel(match.seats)}</h2> :
        <><Name player={south} s={s} me={match.seat}/>{colors && <Pawn color={ink(s, south.seat)} size={42}/>}</>}
    </div>
    {narrating && turn && chosen.length > 0 && <Compose card={chosen[0]} busy={busy} timer={timer}
      cancel={() => setChosen([])} send={clue => void act({ kind: 'clue', cards: chosen, clue })}/>}
    {playing && turn && s.clue && <Announcement narrator={match.seats[s.narrator].name} clue={s.clue} timer={timer}/>}
  </>
}

export default function DixitTable(props: TableProps) {
  const { match, controls } = props
  const s = match.state as State
  const { frame, timer } = useTableTime(props, s)
  const active = !match.finishedAt && match.seats.some(p => p.seat === match.seat && !p.left)
  const winners = match.finishedAt && frame.arrived ? match.seats.filter(p => p.place === 1 && s.scores[p.seat] >= s.targetScore) : []
  const cue = `${s.phase}-${frame.voters.length}`
  const previous = useRef(cue)
  const history = useRef<HTMLDivElement>(null)
  const [offerTarget, setOfferTarget] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if ((active || s.reveal) && previous.current !== cue) playSound('move')
    previous.current = cue
  }, [active, cue, s.reveal])
  if (!active && !match.finishedAt) return <div className="dx-left">Você saiu desta partida. {controls}</div>
  const departure = active && <Departure {...props} late={s.late} ballot={s.ballot}/>
  const heading = s.phase === 'colors' ? 'Escolha seu pino' : s.phase === 'continue' ? 'Partida em pausa' :
    s.clue ? `“${s.clue}”` : match.finishedAt ? 'Partida encerrada' : `Narração de ${match.seats[s.narrator].name}`
  return <section className="dx-game" aria-label="Mesa de Dixit">
    <div className="dx-world">
      <Night/>
      <div className="dx-wrap">
        <header className="dx-ribbon">
          <div className="dx-alerts">
            {s.ballot && departure}
            <div ref={setOfferTarget} aria-live="polite"/>
          </div>
          <div className="dx-round"><Icon name="compass" size={32}/>
            <div>Rodada {s.round}<small>Meta: {s.targetScore} pontos</small></div>
          </div>
          <div className="dx-headline">
            {s.clue && <span className="dx-kicker">Pista de {match.seats[s.narrator].name}</span>}
            <h2 className={heading.length > 35 ? 'long' : ''}>{heading}</h2>
          </div>
          <div className="dx-utilities">
            {s.phase === 'reveal' && !frame.counting && <small>Próxima mão</small>}
            {frame.counting && <small>Votos · {frame.voters.length}/{s.reveal!.order.length}</small>}
            {timer}
            <button type="button" aria-label="Ir ao histórico de pontos" title="Histórico de pontos" onClick={() => {
              history.current?.focus({ preventScroll: true })
              history.current?.scrollIntoView({ block: 'start' })
            }}><Icon name="history"/></button>
          </div>
        </header>
        {!s.ballot && departure}
        <div className={`dx-arena${s.phase === 'colors' ? ' choosing' : ''}`} data-phase={s.phase}>
          <Arena key={`${s.round}-${s.phase}-${s.plays[0]?.at ?? ''}`} {...props} s={s} frame={frame} timer={timer} winners={winners}/>
          {frame.flights.map(flight => <FlyingCard key={`${s.round}-${flight.kind}-${flight.index}`} flight={flight}/>)}
        </div>
        {s.phase !== 'colors' && <ScoreStrip state={s} seats={match.seats} frame={frame}/>}
      </div>
      {winners.length > 0 && frame.confetti && <Confetti/>}
    </div>
    <div className="dx-below" ref={history} tabIndex={-1}>
      <History state={s} seats={match.seats} counting={frame.counting}/>
      {(!match.finishedAt || frame.arrived) && <div className="dx-controls">
        <OfferTarget value={offerTarget}>{controls}</OfferTarget>
      </div>}
    </div>
  </section>
}
