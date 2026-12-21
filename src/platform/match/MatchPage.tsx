import { Suspense, useEffect, useRef, useState } from 'react'
import { api, errorText, type Match } from '../api'
import { useGames, type GameClient } from '../games'
import { useResource } from '../live'
import { navigate, setNavigationGuard } from '../navigation'
import { notifications } from '../notifications'
import { MatchRating } from '../Ratings'
import { playSound, primeSound, setSoundOn, soundOn } from '../sound'
import { Eyebrow, Icon, Link, Loading, Notice } from '../ui'
import { EndDialog, LeaveDialog } from './Dialogs'
import { acceptMatch, clock, exitWarning, names, outcomeLabel, points, reasonText, spectatorLabel } from './format'
import { Offer } from './Offer'
import { Rematch } from './Rematch'
import { useElapsed } from './useElapsed'

function firstStart(id: string) {
  const key = `monteverso:started:${id}`
  try {
    if (sessionStorage.getItem(key)) return false
    sessionStorage.setItem(key, '1')
  } catch { /* Storage may be disabled. */ }
  return true
}

type StatusProps = {
  match: Match; client: GameClient | undefined; busy: boolean; received: number; reload: () => void
  connected: boolean; send: (suffix: string) => void; unframed?: boolean
}

/** Turn, countdowns, draw offers, resignation and, at the end, result and rematch. The same for every game. */
function Status({ match, client, busy, received, reload, connected, send, unframed }: StatusProps) {
  const [confirm, setConfirm] = useState<'draw' | 'resign' | null>(null)
  const finished = Boolean(match.finishedAt)
  const total = match.seats.length, two = total === 2
  const me = match.seats.find(s => s.seat === match.seat)
  const others = match.seats.filter(s => s !== me && !s.left)
  const abandons = finished ? [] : match.seats.filter(s => s.abandonMs !== null)
  const elapsed = useElapsed(finished ? 0 : Math.max(match.graceMs, ...abandons.map(s => s.abandonMs!)), received, 250)
  const expired = abandons.some(s => s.abandonMs! <= elapsed)
  useEffect(() => { if (expired) reload() }, [expired, reload])
  const myTurn = Boolean(me?.awaited) && !finished
  const awaited = match.seats.filter(s => s.awaited && s !== me).map(s => s.name)
  const heading = finished ? me ? outcomeLabel(me, total) : spectatorLabel(match.seats) :
    me?.left ? 'Você saiu desta partida.' : myTurn ? 'Sua vez de jogar.' :
      me && two ? 'Vez do adversário.' : awaited.length ? `Vez de ${names(awaited)}.` : 'Aguardando a mesa.'
  const run = (suffix: string) => { setConfirm(null); send(suffix) }
  let body
  if (finished) {
    const ordered = me ? [me, ...match.seats.filter(s => s !== me)] : match.seats
    const scored = ordered.every(s => s.score !== null)
    const [a, b] = ordered
    body = <>{!me && <p>Somente leitura</p>}<p>{reasonText(match.reason)}</p>
      {match.rating && <MatchRating rating={match.rating} voteOnAbandonment={match.voteOnAbandonment}/>}
      {scored && <div className="score-line"><span className="data-label">Placar do confronto</span>
        <strong>{two ? `${a.name} ${points(a.score!)} – ${points(b.score!)} ${b.name}` : ordered.map(s => `${s.name} ${points(s.score!)}`).join(' · ')}</strong></div>}
      <Rematch match={match} busy={busy} send={send} note={client?.rematchNote}/>
      <div className="stack"><Link href="/lobby" className="btn primary">Nova partida <Icon name="arrow"/></Link><Link href="/history" className="btn quiet">Ver histórico</Link></div></>
  } else if (me && !me.left) {
    const graceLeft = Math.max(0, match.graceMs - elapsed)
    const offering = others.filter(s => s.drawOffered).map(s => s.name)
    const refused = others.filter(s => s.drawDeclined).map(s => s.name)
    const anyOffer = me.drawOffered || offering.length > 0
    const draws = match.agreedDraws
    const collective = match.voteOnAbandonment
    const proposal = collective ? 'desistência coletiva' : 'empate'
    const agreement = collective ? 'Todos precisam aceitar para encerrar sem penalidade nem alteração no ranking.' :
      two ? 'A partida termina empatada se o adversário aceitar.' : 'A partida termina empatada se todos aceitarem.'
    const asking = confirm === 'draw' && (anyOffer || !draws) ? null : confirm
    body = <>{myTurn && client?.turnHint && <p>{client.turnHint}</p>}
      {graceLeft > 0 && <p className="grace-line" role="status"><Icon name="clock" size={15}/>O relógio começa em {Math.ceil(graceLeft / 1000)} s.</p>}
      {abandons.map(seat => {
        const left = Math.max(0, seat.abandonMs! - elapsed)
        return left > 0 && <Notice bad key={seat.seat}>{collective ? `${seat.name} desconectou. Votação de eliminação disponível em ${clock(left)}.` :
          seat === me ? `Sua conexão caiu. Jogue em ${clock(left)} para não perder por abandono.` :
          two ? `${seat.name} desconectou. Se não voltar, você vence por abandono em ${clock(left)}.` :
            `${seat.name} desconectou. Se não voltar, sai da partida por abandono em ${clock(left)}.`}</Notice>
      })}
      {!connected && myTurn && <Notice bad>Sem conexão com a mesa. {collective ? 'Os demais podem votar pela sua eliminação após o prazo.' : 'Na sua vez, ficar desconectado além do limite encerra a partida por abandono.'}</Notice>}
      {draws && me.drawOffered && <Notice>Sua proposta de {proposal} aguarda resposta.</Notice>}
      {draws && refused.length > 0 && !anyOffer && <Notice>{names(refused)} {refused.length > 1 ? 'recusaram' : 'recusou'} {collective ? 'a desistência coletiva' : 'o empate'}.</Notice>}
      {draws && offering.length > 0 && !me.drawOffered && <Offer busy={busy}
        title={`${names(offering)} ${offering.length > 1 ? 'propuseram' : 'propôs'} ${proposal}.`}
        accept={() => run('/draw')} decline={() => run('/draw/decline')}>
        {collective ? agreement : two ? 'Aceitar encerra a partida empatada; recusar mantém o jogo.' : 'A partida termina empatada quando todos aceitarem; recusar mantém o jogo.'}
      </Offer>}
      {asking ? <div className="confirm-box"><strong>{asking === 'resign' ? collective ? 'Sair da partida?' : 'Desistir desta partida?' : `Propor ${proposal}?`}</strong>
        <p>{asking === 'draw' ? agreement : collective ? exitWarning(match) : two ? 'A vitória será do adversário.' : 'Você ficará em último lugar e a partida seguirá sem você.'}</p>
        <div className="buttons"><button className="btn dark" disabled={busy} onClick={() => run(`/${asking}`)}>Confirmar</button><button className="btn quiet" onClick={() => setConfirm(null)}>Voltar</button></div></div> :
        <div className="match-actions">{draws && <button className="btn quiet small" disabled={busy || anyOffer || refused.length > 0} onClick={() => setConfirm('draw')}><Icon name="scale" size={15}/>Propor {proposal}</button>}
          <button className="btn subtle small" disabled={busy} onClick={() => setConfirm('resign')}><Icon name="flag" size={15}/>{collective ? 'Sair da partida' : 'Desistir'}</button></div>}</>
  } else body = <Link className="text-link" href="/lobby">Voltar ao lobby <Icon name="arrow" size={16}/></Link>
  if (unframed) return body
  return <section className="panel move-panel"><Eyebrow>{finished ? 'Partida encerrada' : 'Situação da mesa'}</Eyebrow>
    <h2 aria-live="polite">{heading}</h2>{body}</section>
}

// Finished tables keep polling while a rematch can still be asked, so the seats and the offer stay current.
const polling = (state: Match | null) => !state?.finishedAt ? 3500 : state.canRematch ? 5000 : 0

/** The table page of every game: loads the match, sends actions and hosts the game's own table component. */
export function MatchPage({ id }: { id: string }) {
  const base = `/matches/${encodeURIComponent(id)}`
  const resource = useResource<Match>(base, polling, acceptMatch)
  const { reload, received } = resource
  const m = resource.data
  const client = useGames().client(m?.game ?? '')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const [sound, setSound] = useState(soundOn)
  const [finished, setFinished] = useState<boolean | null>(null)
  const [showEnd, setShowEnd] = useState(false)
  const heard = useRef<boolean | null>(null)
  const [leaving, setLeaving] = useState<{ proceed: () => void } | null>(null)
  const seenRematch = useRef<string | null | undefined>(undefined)
  const done = Boolean(m?.finishedAt)
  if (m && finished !== done) {
    setFinished(done)
    if (finished === false) setShowEnd(true)
  }
  const me = m?.seats.find(s => s.seat === m.seat)
  const playing = Boolean(m && !done && me && !me.left)
  useEffect(() => {
    if (!playing) return
    const release = setNavigationGuard(proceed => setLeaving({ proceed }))
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => { release(); window.removeEventListener('beforeunload', warn) }
  }, [playing])
  // Only a rematch that starts while this table is open moves the player; old tables opened later stay put.
  const rematchId = m ? m.rematchId : undefined
  useEffect(() => {
    if (rematchId === undefined) return
    if (seenRematch.current === null && rematchId) navigate(`/match/${encodeURIComponent(rematchId)}`, true)
    seenRematch.current = rematchId
  }, [rematchId])
  useEffect(() => primeSound(), [])
  // Start and end belong to the platform; each game plays the sounds of its own moves.
  useEffect(() => {
    if (!m) return
    const before = heard.current
    heard.current = done
    if (before === null) {
      if (!done && m.version === 0 && firstStart(m.id)) playSound('start')
    } else if (done && !before) playSound('end', 0.25)
  }, [m, done])
  async function send(suffix: string, body?: unknown) {
    if (!m || m.seat === null || lock.current) return null
    setBusy(true); lock.current = true
    const started = performance.now()
    try {
      const next = await api<Match>(base + suffix, 'POST', body)
      resource.commit(next, (started + performance.now()) / 2)
      return next
    } catch (e) { notifications.error(errorText(e)); return null }
    finally { lock.current = false; setBusy(false); reload() }
  }
  const retry = resource.error && <Notice bad>{resource.error} <button className="inline" onClick={reload}>Atualizar mesa</button></Notice>
  if (!m) return <>{retry}{!resource.error && <Loading text="Recuperando a posição da mesa…"/>}<Link className="text-link" href="/lobby">Voltar ao lobby</Link></>
  const match = m
  const act = async (action: unknown, options?: { concurrent: boolean }) =>
    Boolean(await send('/actions', options?.concurrent ? { action } : { action, version: match.version }))
  const post = (suffix: string) => void send(suffix)
  async function leave() {
    const next = await send('/resign')
    if (next && (next.finishedAt || next.seats.find(s => s.seat === next.seat)?.left)) leaving?.proceed()
  }
  function toggleSound() {
    setSoundOn(!sound)
    setSound(!sound)
  }
  const connected = !resource.error
  const table = { match, busy, received, reload, connected }
  const status = <Status {...table} client={client} send={post}/>
  const controls = <Status {...table} client={client} send={post} unframed/>
  const timed = match.seats.some(s => s.clockMs !== null)
  return <><header className={`table-heading${client?.fullWidth ? ' full-width' : ''}`}><div><Eyebrow>{client ? `Mesa online / ${client.card.tag}` : 'Mesa online'}</Eyebrow><h1>{match.gameName}</h1></div>
    <div className="table-tools"><button type="button" className="icon-button" aria-pressed={sound} aria-label="Sons da partida" title={sound ? 'Desativar sons' : 'Ativar sons'} onClick={toggleSound}>
      <Icon name={sound ? 'volume' : 'mute'}/></button><span className="pill">{timed && <Icon name="clock" size={15} />}{match.modeName}</span></div></header>{retry}
    {client ? <Suspense fallback={<Loading text="Preparando a mesa…"/>}>
      <client.Table {...table} act={act} command={post} controls={controls} status={status}/>
    </Suspense> : <div className="match-layout"><Notice bad>Esta versão do site não sabe exibir a mesa de {match.gameName}. Atualize a página para carregar a versão mais recente.</Notice>
      <aside className="match-sidebar">{status}</aside></div>}
    {done && me && showEnd && client?.endDialog !== false && <EndDialog match={match} client={client} busy={busy} send={post} onClose={() => setShowEnd(false)}/>}
    {leaving && playing && <LeaveDialog match={match} onStay={() => setLeaving(null)} onLeave={() => void leave()} busy={busy}/>}
  </>
}
