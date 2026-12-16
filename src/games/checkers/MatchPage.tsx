import { useEffect, useRef, useState, type RefObject } from 'react'
import { api, errorText, type Match, type MatchMove, type Side } from '../../platform/api'
import { useResource } from '../../platform/live'
import { navigate, setNavigationGuard } from '../../platform/navigation'
import { playSound, primeSound, setSoundOn, soundOn } from '../../platform/sound'
import { Eyebrow, Icon, Link, Loading, Notice } from '../../platform/ui'
import { notifications } from '../../platform/notifications'
import { PlayerAvatar } from '../../platform/PlayerAvatar'
import { PlayerLink } from '../../platform/PlayerLink'
import { MatchRating } from '../../platform/Ratings'
import { acceptMatch, advance, choices, clock, clockStarted, hasClock, moveRows, moveText, points, remaining, resultLabel, rhythmLabel, squareName } from './game'

const reasons: Record<string, string> = {
  timeout: 'Tempo esgotado', time: 'Tempo esgotado', resignation: 'Desistência', resigned: 'Desistência',
  agreement: 'Empate por acordo', drawagreement: 'Empate por acordo', repetition: 'Repetição de posição',
  nomoves: 'Sem lances disponíveis', nopieces: 'Sem peças', draw: 'Empate',
}
const reasonText = (m: Match) => m.reason ? reasons[m.reason.toLowerCase().replace(/[\s_-]/g, '')] ?? m.reason : 'Resultado confirmado pelo servidor.'
const color = (side: Side) => side === 'white' ? 'Brancas' : 'Pretas'
const opposite = (side: Side): Side => side === 'white' ? 'black' : 'white'
const playerName = (m: Match, side: Side) => side === 'white' ? m.whiteName : m.blackName
const playerAvatar = (m: Match, side: Side) => side === 'white' ? m.whiteAvatarUrl : m.blackAvatarUrl
// The opponent's name opens their profile; the player's own name stays plain text.
const PlayerName = ({ match, side }: { match: Match; side: Side }) => side === match.side ? <strong>{playerName(match, side)}</strong> :
  <strong><PlayerLink id={side === 'white' ? match.whiteId : match.blackId} title={`Ver perfil de ${playerName(match, side)}`}>{playerName(match, side)}</PlayerLink></strong>
function firstStart(id: string) {
  const key = `monteverso:started:${id}`
  try {
    if (sessionStorage.getItem(key)) return false
    sessionStorage.setItem(key, '1')
  } catch { /* Storage may be disabled. */ }
  return true
}
const pieceName: Record<string, string> = { w: 'pedra branca', W: 'dama branca', b: 'pedra preta', B: 'dama preta', '.': 'vazia' }

/** Milliseconds left of a server countdown measured from when its snapshot arrived; null when there is none. */
function useCountdown(ms: number | null, received: number) {
  const [now, setNow] = useState(() => performance.now())
  const left = ms === null ? null : Math.max(0, ms - Math.max(0, now - received))
  const ticking = left !== null && left > 0
  useEffect(() => {
    if (!ticking) return
    const timer = setInterval(() => setNow(performance.now()), 250)
    return () => clearInterval(timer)
  }, [ticking, received])
  return left
}

function Seat({ match, side, received, online, reload }: { match: Match; side: Side; received: number; online: boolean; reload: () => void }) {
  const [now, setNow] = useState(() => performance.now())
  const active = !match.result && (match.whiteToMove ? 'white' : 'black') === side
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(performance.now()), 1000)
    return () => clearInterval(timer)
  }, [active, received])
  const ms = remaining(match, now - received)[side === 'white' ? 0 : 1]
  const timed = hasClock(match.rhythm)
  const running = timed && clockStarted(active, match.graceMs, now - received)
  const flag = active && ms <= 0
  useEffect(() => { if (flag) reload() }, [flag, reload])
  return <div className={`seat ${active ? 'active' : ''}`}><span className={`seat-icon ${side}`}><i/></span><PlayerAvatar name={playerName(match, side)} src={playerAvatar(match, side)}/><div className="seat-player">
    <PlayerName match={match} side={side}/><small>{color(side)}{match.side === side && ' · Você'}{match.side && <> · <span className={`presence ${online ? 'on' : 'off'}`}><i/>{online ? 'Online' : 'Offline'}</span></>}</small></div>
    {timed && <span className={`clock ${running ? 'running' : ''} ${running && ms < 10000 ? 'urgent' : ''}`} aria-label={`Tempo das ${color(side).toLowerCase()}: ${clock(ms)}`}><Icon name="clock" size={16}/>{clock(ms)}</span>}</div>
}

function Board({ match, prefix, busy, onSquare }: { match: Match; prefix: number[]; busy: boolean; onSquare: (sq: number) => void }) {
  const reverse = match.side === 'black'
  const turn = !busy && !match.result && (match.whiteToMove ? 'white' : 'black') === match.side
  const targets = turn ? choices(match.legalMoves, prefix) : []
  const starts = turn ? choices(match.legalMoves, []) : []
  const last = prefix.at(-1), origin = prefix[0]
  const recent = match.moves.at(-1)?.path ?? []
  return <div className="board-frame">
    <div className="ranks" aria-hidden="true">{Array.from(reverse ? '12345678' : '87654321', s => <span key={s}>{s}</span>)}</div>
    <div className="board-grid" role="group" aria-label="Tabuleiro de damas, 64 casas">{Array.from({ length: 64 }, (_,i) => {
      const sq = reverse ? 63 - i : i
      const dark = (sq % 8 + Math.floor(sq / 8)) % 2 === 1
      const piece = prefix.length > 1 && sq === last ? match.board[origin] : prefix.length > 1 && sq === origin ? '.' : match.board[sq]
      const option = targets.includes(sq), initial = starts.includes(sq)
      const landing = prefix.length > 0 && option
      const played = recent.includes(sq)
      return <button type="button" className={`cell ${dark ? 'dark' : 'light'} ${played ? 'recent' : ''} ${last === sq ? 'picked' : ''} ${prefix.includes(sq) ? 'trail' : ''} ${landing ? 'landing' : ''} ${option && !prefix.length ? 'movable' : ''}`} key={sq}
        aria-label={`${squareName(sq)}, ${pieceName[piece]}${played ? ', último lance' : ''}${landing ? ', destino disponível' : ''}${option && !prefix.length ? ', pode mover' : ''}`}
        aria-pressed={last === sq} disabled={!turn || (!option && !initial && sq !== last)} onClick={() => onSquare(sq)}>
        {piece && piece !== '.' && <span className={`stone ${piece.toLowerCase() === 'w' ? 'white' : 'black'}`}>{piece === piece.toUpperCase() && <Icon name="crown" size={20}/>}</span>}
        {landing && <span className="target"/>}
      </button>
    })}</div>
    <div className="files" aria-hidden="true">{Array.from(reverse ? 'hgfedcba' : 'abcdefgh', s => <span key={s}>{s}</span>)}</div>
  </div>
}

function MoveList({ moves }: { moves: MatchMove[] }) {
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = scroller.current
    if (element) element.scrollTop = element.scrollHeight
  }, [moves.length])
  const latest = moves.length - 1
  const cell = (move: MatchMove | undefined, index: number) =>
    <td className={index === latest ? 'latest' : undefined}>{move && <span>{moveText(move)}</span>}</td>
  return <section className="panel move-list" aria-labelledby="move-list-title">
    <div className="move-list-head"><h2 id="move-list-title">Lances</h2><span className="pill">{moves.length}</span></div>
    {moves.length ? <div className="move-scroll" ref={scroller}><table>
      <colgroup><col className="move-number"/><col/><col/></colgroup>
      <thead className="sr-only"><tr><th scope="col">Rodada</th><th scope="col">Brancas</th><th scope="col">Pretas</th></tr></thead>
      <tbody>{moveRows(moves).map(([white, black], i) => <tr key={i}><th scope="row">{i + 1}.</th>{cell(white, 2 * i)}{cell(black, 2 * i + 1)}</tr>)}</tbody>
    </table></div> : <p>Os lances aparecem aqui assim que a partida começar.</p>}
  </section>
}

function Rematch({ match, busy, act }: { match: Match & { side: Side }; busy: boolean; act: (suffix: string) => void }) {
  const other = opposite(match.side), name = playerName(match, other)
  const present = other === 'white' ? match.whiteOnline : match.blackOnline
  let content
  if (match.rematchId) content = <p className="rematch-note"><Link className="text-link" href={`/match/${encodeURIComponent(match.rematchId)}`}>Abrir a revanche <Icon name="arrow" size={16}/></Link></p>
  else if (match.rematchDeclined) content = <p className="rematch-note">Revanche recusada.</p>
  else if (!match.canRematch) return null
  else if (match.rematchBy === other) content = <div className="offer-box" role="group" aria-labelledby="rematch-offer">
    <strong id="rematch-offer">{name} quer revanche.</strong>
    <p>{present ? 'As cores são invertidas na nova partida.' : `${name} saiu da mesa; a revanche só começa com os dois presentes.`}</p>
    <div className="offer-actions"><button type="button" className="btn primary small" disabled={busy || !present} onClick={() => act('/rematch')}>Aceitar</button>
      <button type="button" className="btn quiet small" disabled={busy} onClick={() => act('/rematch/decline')}>Recusar</button></div></div>
  else if (match.rematchBy === match.side) content = <p className="rematch-wait" role="status"><span className="spinner"/>Revanche enviada. Aguardando {name}…</p>
  else content = <button type="button" className="btn dark wide" disabled={busy} onClick={() => act('/rematch')}><Icon name="rematch"/>Revanche</button>
  return <div className="rematch">{content}</div>
}

function EndDialog({ match, busy, dialogRef, act, onClose }: {
  match: Match & { side: Side; result: NonNullable<Match['result']> }; busy: boolean; dialogRef: RefObject<HTMLDialogElement | null>; act: (suffix: string) => void; onClose: () => void
}) {
  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [dialogRef])
  const outcome = match.result === 'draw' ? 'draw' : match.result === match.side ? 'win' : 'loss'
  const seat = (side: Side) => <div className="end-player"><span className={`seat-icon ${side}`}><i/></span><PlayerAvatar name={playerName(match, side)} src={playerAvatar(match, side)}/>
    <PlayerName match={match} side={side}/><small>{side === match.side ? 'Você' : color(side)}</small></div>
  return <dialog ref={dialogRef} className={`end-dialog ${outcome}`} aria-labelledby="end-title" onClose={onClose}
    onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
    <header className="end-banner">
      <button type="button" className="icon-button dialog-close" aria-label="Fechar" onClick={() => dialogRef.current?.close()}><Icon name="close"/></button>
      <span className="end-mark"><Icon name={outcome === 'win' ? 'trophy' : outcome === 'draw' ? 'scale' : 'flag'} size={26}/></span>
      <h2 id="end-title">{resultLabel(match.result, match.side)}</h2><p>{reasonText(match)}</p>
    </header>
    <div className="end-body">
      {match.rating && <MatchRating rating={match.rating}/>}
      {match.score && <div className="end-score"><span className="data-label">Placar do confronto</span>
        <div className="end-players">{seat(match.side)}
          <div className="end-points"><strong>{points(match.score[match.side])}</strong><span aria-hidden="true">–</span><strong>{points(match.score[opposite(match.side)])}</strong></div>
          {seat(opposite(match.side))}</div></div>}
      <Rematch match={match} busy={busy} act={act}/>
      <div className="end-actions"><Link href="/lobby" className="btn primary">Nova partida</Link><Link href="/history" className="btn quiet">Ver histórico</Link></div>
    </div>
  </dialog>
}

function LeaveDialog({ onStay, onLeave, busy }: { onStay: () => void; onLeave: () => void; busy: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return <dialog ref={ref} className="leave-dialog" aria-labelledby="leave-title" aria-describedby="leave-text" onClose={onStay}
    onCancel={event => { if (busy) event.preventDefault() }}>
    <h2 id="leave-title">Sair da partida?</h2>
    <p id="leave-text">Sair agora encerrará a partida e contará como derrota por desistência.</p>
    <div className="leave-actions"><button type="button" className="btn primary" autoFocus disabled={busy} onClick={() => ref.current?.close()}>Continuar na partida</button>
      <button type="button" className="btn quiet" disabled={busy} onClick={onLeave}>Sair da partida</button></div>
  </dialog>
}

// Finished tables keep polling while a rematch can still be asked, so the seats and the offer stay current.
const polling = (state: Match | null) => !state?.result ? 3500 : state.canRematch ? 5000 : 0

export function MatchPage({ id }: { id: string }) {
  const base = `/matches/${encodeURIComponent(id)}`
  const resource = useResource<Match>(base, polling, acceptMatch)
  const { reload, received } = resource
  const m = resource.data
  const [selection, setSelection] = useState<{ version: number; path: number[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const endDialog = useRef<HTMLDialogElement>(null)
  const [confirm, setConfirm] = useState<'draw' | 'resign' | null>(null)
  const [sound, setSound] = useState(soundOn)
  const [finished, setFinished] = useState<boolean | null>(null)
  const [showEnd, setShowEnd] = useState(false)
  const heard = useRef<{ moves: number; finished: boolean } | null>(null)
  const [leaving, setLeaving] = useState<{ proceed: () => void } | null>(null)
  const seenRematch = useRef<string | null | undefined>(undefined)
  if (m && finished !== !!m.result) {
    setFinished(!!m.result)
    if (finished === false) setShowEnd(true)
  }
  const playing = Boolean(m && !m.result)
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
  const graceLeft = useCountdown(m && !m.result && m.graceMs > 0 ? m.graceMs : null, received)
  const abandonLeft = useCountdown(m && !m.result ? m.abandonMs : null, received)
  const abandoned = abandonLeft === 0
  useEffect(() => { if (abandoned) reload() }, [abandoned, reload])
  useEffect(() => primeSound(), [])
  useEffect(() => {
    if (!m) return
    const before = heard.current
    heard.current = { moves: m.moves.length, finished: !!m.result }
    if (!before) {
      if (!m.result && !m.moves.length && firstStart(m.id)) playSound('start')
      return
    }
    const played = m.moves.length > before.moves
    if (played) playSound(m.moves.at(-1)!.capture ? 'capture' : 'move')
    if (m.result && !before.finished) playSound('end', played ? 0.25 : 0)
  }, [m])
  const prefix = m && selection?.version === m.version && !m.result ? selection.path : []
  const turn = m && (m.whiteToMove ? 'white' : 'black') === m.side && !m.result
  async function action(suffix: string, body?: unknown) {
    if (!m?.side || lock.current) return
    setBusy(true); lock.current = true; setConfirm(null)
    const started = performance.now()
    try {
      const next = await api<Match>(base + suffix, 'POST', body)
      resource.commit(next, (started + performance.now()) / 2)
      return next
    } catch (e) { notifications.error(errorText(e)) }
    finally { lock.current = false; setBusy(false); setSelection(null); resource.reload() }
  }
  function choose(sq: number) {
    if (!m || !turn || lock.current) return
    const next = advance(m.legalMoves, prefix, sq)
    if (next) {
      setSelection({ version: m.version, path: next.path })
      if (next.complete) void action('/moves', { path: next.path, version: m.version })
    } else if (prefix.at(-1) === sq) setSelection(null)
    else if (choices(m.legalMoves, []).includes(sq)) setSelection({ version: m.version, path: [sq] })
  }
  const sideOther = m?.side === 'white' ? 'black' : 'white'
  const retry = resource.error && <Notice bad>{resource.error} <button className="inline" onClick={reload}>Atualizar mesa</button></Notice>
  if (!m) return <>{retry}{!resource.error && <Loading text="Recuperando a posição da mesa…"/>}<Link className="text-link" href="/lobby">Voltar ao lobby</Link></>
  const drawMine = m.drawOfferedBy === m.side, drawTheirs = m.drawOfferedBy === sideOther
  const drawRefused = m.drawDeclinedBy === sideOther
  const asking = confirm === 'draw' && m.drawOfferedBy ? null : confirm
  const result = m.result
  const otherName = playerName(m, sideOther)
  const bottomSide = m.side ?? 'white'
  const topSide = opposite(bottomSide)
  const online = (side: Side) => side === m.side ? !resource.error : side === 'white' ? m.whiteOnline : m.blackOnline
  const mover: Side = m.whiteToMove ? 'white' : 'black'
  const act = (suffix: string) => void action(suffix)
  function toggleSound() {
    setSoundOn(!sound)
    setSound(!sound)
  }
  async function leave() {
    const next = await action('/resign')
    if (next?.result) leaving?.proceed()
  }
  return <><header className="table-heading"><div><Eyebrow>Mesa online / Estratégia</Eyebrow><h1>Damas</h1></div>
    <div className="table-tools"><button type="button" className="icon-button" aria-pressed={sound} aria-label="Sons da partida" title={sound ? 'Desativar sons' : 'Ativar sons'} onClick={toggleSound}>
      <Icon name={sound ? 'volume' : 'mute'}/></button><span className="pill">{hasClock(m.rhythm) && <Icon name="clock" size={15} />}{rhythmLabel(m.rhythm)}</span></div></header>{retry}
    <div className="match-layout"><section className="table-surface" aria-label="Mesa">
      <Seat match={m} side={topSide} received={received} online={online(topSide)} reload={reload}/>
      <Board match={m} prefix={prefix} busy={busy} onSquare={choose}/>
      <Seat match={m} side={bottomSide} received={received} online={online(bottomSide)} reload={reload}/>
    </section><aside className="match-sidebar"><section className="panel move-panel"><Eyebrow>{result ? 'Partida encerrada' : 'Situação da mesa'}</Eyebrow>
      <h2 aria-live="polite">{result ? resultLabel(result, m.side) : turn ? 'Sua vez de jogar.' : 'Vez do adversário.'}</h2>
      {result ? <>{!m.side && <p>Somente leitura</p>}<p>{reasonText(m)}</p>
        {m.rating && <MatchRating rating={m.rating}/>}
        {m.score && <div className="score-line"><span className="data-label">Placar do confronto</span>
          <strong>{playerName(m, bottomSide)} {points(m.score[bottomSide])} – {points(m.score[topSide])} {playerName(m, topSide)}</strong></div>}
        {m.side && <Rematch match={{ ...m, side: m.side }} busy={busy} act={act}/>}
        <div className="stack"><Link href="/lobby" className="btn primary">Nova partida <Icon name="arrow"/></Link><Link href="/history" className="btn quiet">Ver histórico</Link></div></> :
        <>{turn && <p>Selecione uma peça disponível e toque na casa de destino.</p>}
          {graceLeft !== null && graceLeft > 0 && <p className="grace-line" role="status"><Icon name="clock" size={15}/>O relógio começa em {Math.ceil(graceLeft / 1000)} s.</p>}
          {abandonLeft !== null && abandonLeft > 0 && <Notice bad>{mover === m.side ? `Sua conexão caiu. Jogue em ${clock(abandonLeft)} para não perder por abandono.` :
            `${otherName} desconectou. Se não voltar, você vence por abandono em ${clock(abandonLeft)}.`}</Notice>}
          {resource.error && turn && <Notice bad>Sem conexão com a mesa. Na sua vez, mais de 1 minuto desconectado encerra a partida por abandono.</Notice>}
          {drawMine && <Notice>Sua proposta de empate aguarda resposta.</Notice>}
          {drawRefused && !m.drawOfferedBy && <Notice>{otherName} recusou o empate.</Notice>}
          {drawTheirs && <div className="offer-box" role="group" aria-labelledby="draw-offer"><strong id="draw-offer">{otherName} propôs empate.</strong>
            <p>Aceitar encerra a partida empatada; recusar mantém o jogo.</p>
            <div className="offer-actions"><button type="button" className="btn primary small" disabled={busy} onClick={() => act('/draw')}>Aceitar</button>
              <button type="button" className="btn quiet small" disabled={busy} onClick={() => act('/draw/decline')}>Recusar</button></div></div>}
          {asking ? <div className="confirm-box"><strong>{asking === 'resign' ? 'Desistir desta partida?' : 'Propor empate?'}</strong><p>{asking === 'resign' ? 'A vitória será do adversário.' : 'A partida termina empatada se o adversário aceitar.'}</p>
            <div className="buttons"><button className="btn dark" disabled={busy} onClick={() => act(`/${asking}`)}>Confirmar</button><button className="btn quiet" onClick={() => setConfirm(null)}>Voltar</button></div></div> :
            <div className="match-actions"><button className="btn quiet small" disabled={busy || Boolean(m.drawOfferedBy) || drawRefused} onClick={() => setConfirm('draw')}><Icon name="scale" size={15}/>Propor empate</button>
              <button className="btn subtle small" disabled={busy} onClick={() => setConfirm('resign')}><Icon name="flag" size={15}/>Desistir</button></div>}</>}
      </section>
      <MoveList moves={m.moves}/>
      <details className="panel board-help"><summary>Como usar o tabuleiro</summary><p>As peças destacadas têm lances disponíveis. Toque na peça escolhida para desfazer a seleção. Nas capturas múltiplas, escolha cada salto na ordem. O último lance fica destacado no tabuleiro. Damas são identificadas por uma coroa. Seu lado fica sempre embaixo.</p></details>
    </aside></div>
    {result && m.side && showEnd && <EndDialog match={{ ...m, result, side: m.side }} busy={busy} dialogRef={endDialog} act={act} onClose={() => setShowEnd(false)}/>}
    {leaving && !result && <LeaveDialog onStay={() => setLeaving(null)} onLeave={() => void leave()} busy={busy}/>}
  </>
}
