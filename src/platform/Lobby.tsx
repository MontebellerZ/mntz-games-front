import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, errorText, type GameMode, type Lobby as LobbyData, type PublicRoom, type Room, type RoomDetails, type RoomMember } from './api'
import { FavoriteButton } from './FavoriteButton'
import { defaultMode, findMode, pace, useGameCards, useGames, type Game } from './games'
import type { useLobby } from './useLobby'
import { useResource } from './live'
import { forgetInvite, navigate } from './navigation'
import { notifications } from './notifications'
import { PlayerAvatar } from './PlayerAvatar'
import { PlayerLink } from './PlayerLink'
import { Eyebrow, Icon, Link, Loading, Notice, PageTitle } from './ui'

type LobbyResource = ReturnType<typeof useLobby>
type Act = (endpoint: string, method: 'DELETE' | 'POST', body?: unknown) => Promise<LobbyData | null>

const until = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

function useLobbyActions({ data, commit, reload }: LobbyResource) {
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    // The shared lobby snapshot may still refer to a match that just ended.
    if (data?.matchId) reload()
  }, [data?.matchId, reload])
  const act: Act = async (endpoint, method, body) => {
    if (lock.current) return null
    lock.current = true; setBusy(true)
    try {
      const state = await api<LobbyData>(endpoint, method, body)
      commit(state); reload()
      if (mounted.current && state.matchId) {
        forgetInvite()
        navigate(`/match/${encodeURIComponent(state.matchId)}`, true)
      }
      return state
    } catch (e) { if (mounted.current) notifications.error(errorText(e)); reload(); return null }
    finally { lock.current = false; setBusy(false) }
  }
  return { busy, act }
}

/** Seconds left until `deadline` by the local clock; once it runs out the lobby is read again. */
function useDeadline(deadline: string, onEnd: () => void) {
  const [now, setNow] = useState(() => Date.now())
  const left = Math.max(0, Date.parse(deadline) - now)
  const ticking = left > 0
  useEffect(() => {
    if (!ticking) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [ticking])
  useEffect(() => { if (!ticking) onEnd() }, [ticking, onEnd])
  return Math.ceil(left / 1000)
}

const label = (game: Game | undefined, room: { game: string; mode: string }) =>
  `${game?.name ?? room.game} · ${findMode(game, room.mode)?.name ?? room.mode}`

export function Lobby({ resource, code, game, category, waiting }: { resource: LobbyResource; code?: string; game?: string; category?: string; waiting: boolean }) {
  if (code) return <RoomInvite resource={resource} code={code}/>
  if (waiting) return <WaitingRoom resource={resource}/>
  if (resource.data?.room?.code) return <Loading text="Abrindo sala…"/>
  return <Tables resource={resource} initialGame={game} initialCategory={category}/>
}

function useActivityFocus(id?: string | null) {
  const activity = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (id && activity.current) {
      activity.current.focus({ preventScroll: true })
      if (activity.current.getBoundingClientRect().top < 0) activity.current.scrollIntoView({ block: 'start' })
    }
  }, [id])
  return activity
}

function WaitingRoom({ resource }: { resource: LobbyResource }) {
  const { data, error, reload } = resource
  const { busy, act } = useLobbyActions(resource)
  const games = useGames()
  const room = data?.room
  const activity = useActivityFocus(room?.checkDeadline ?? room?.code)
  const game = games.list?.find(g => g.id === room?.game)
  const problem = error || games.error
  return <div className="waiting-room lobby-activity" ref={activity} tabIndex={-1}>
    <header className="lobby-title"><h1>Sala de espera</h1></header>
    {problem && <Notice bad>{problem} <button className="inline" onClick={() => { reload(); games.reload() }}>Atualizar</button></Notice>}
    {room?.code ? <>
      {room.checkDeadline && <ReadyCheck key={room.checkDeadline} room={room} game={game} busy={busy} act={act} reload={reload}/>}
      <RoomPanel room={room} game={game} busy={busy} act={act}/>
    </> : !problem && <Loading text="Consultando a sala…"/>}
  </div>
}

function Member({ member, checking }: { member: RoomMember; checking: boolean }) {
  return <li className="room-member"><PlayerAvatar name={member.name} src={member.avatarUrl}/>
    <PlayerLink id={member.id} title={`Ver perfil de ${member.name}`}>{member.name}</PlayerLink>
    {member.host && <span className="pill">Anfitrião</span>}
    {checking && member.ready && <span className="pill online"><i/>Pronto</span>}</li>
}

/** Everyone in the room or proposal confirms within the deadline; the match starts as soon as all have confirmed. */
function ReadyCheck({ room, game, busy, act, reload }: { room: Room; game: Game | undefined; busy: boolean; act: Act; reload: () => void }) {
  const seconds = useDeadline(room.checkDeadline!, reload)
  const decline = room.proposal ? 'Recusar' : room.host ? 'Cancelar início' : 'Recusar e sair'
  return <section className="panel ready-check" aria-labelledby="ready-title">
    <div className="ready-head"><div><Eyebrow>{room.proposal ? 'Partida encontrada' : 'Início da partida'}</Eyebrow>
      <h2 id="ready-title">{room.ready ? 'Aguardando confirmações…' : 'Confirme para começar.'}</h2></div>
      <span className="ready-timer" role="timer" aria-label={`${seconds} segundos para confirmar`}><Icon name="clock" size={16}/>{seconds} s</span></div>
    <p aria-live="polite">{label(game, room)}. {room.readyCount} de {room.count} confirmados.</p>
    <div className="buttons">{!room.ready && <button type="button" className="btn primary" disabled={busy} onClick={() => void act('/lobby/ready', 'POST')}><Icon name="check"/>Confirmar</button>}
      <button type="button" className="btn quiet" disabled={busy} onClick={() => void act('/lobby/decline', 'POST')}>{decline}</button></div>
  </section>
}

function RoomPanel({ room, game, busy, act }: { room: Room; game: Game | undefined; busy: boolean; act: Act }) {
  const input = useRef<HTMLInputElement>(null)
  const field = useId()
  const url = `${location.origin}/invite/${encodeURIComponent(room.code ?? '')}`
  async function copy() {
    try { await navigator.clipboard.writeText(url); notifications.success('Link copiado.') }
    catch { input.current?.select(); notifications.error('Não foi possível copiar. Selecione e copie o link do convite.') }
  }
  const checking = Boolean(room.checkDeadline)
  const host = room.members.find(m => m.host)
  const free = Math.max(0, room.capacity - room.count)
  const hint = checking ? 'A partida começa assim que todos confirmarem.' :
    !room.host ? 'O anfitrião inicia a partida; quando ele iniciar, confirme para começar.' :
    room.count >= room.minSeats ? 'Inicie a partida quando todos estiverem na sala.' :
      `Compartilhe o link. A partida pode começar com ${room.minSeats} jogadores.`
  return <section className="panel room-panel" aria-labelledby="room-title">
    <div className="room-heading"><div>
      <Eyebrow>{room.public ? 'Sala pública' : 'Sala privada'} · {label(game, room)}</Eyebrow>
      <h2 id="room-title">{room.host ? 'Sua sala' : `Sala de ${host?.name ?? 'outro jogador'}`}</h2><p>{hint}</p>
    </div>{game && <div className="room-art" aria-hidden="true"><game.client.card.Art/></div>}</div>
    <div className="copy-field"><label htmlFor={field}>Link da sala</label><span className="copy-row"><input id={field} ref={input} value={url} readOnly onFocus={e => e.currentTarget.select()}/><button type="button" className="btn quiet" onClick={() => void copy()}><Icon name="copy"/>Copiar</button></span></div>
    <h3 className="room-count">Jogadores <span>{room.count} de {room.capacity}</span></h3>
    <ul className="room-members">{room.members.map(m => <Member key={m.id} member={m} checking={checking}/>)}
      {free > 0 && <li className="room-member free"><span className="free-seat" aria-hidden="true"/>{free} {free === 1 ? 'lugar livre' : 'lugares livres'}</li>}</ul>
    <div className="buttons">{room.host && <button type="button" className="btn primary" disabled={busy || checking || room.count < room.minSeats} onClick={() => void act('/lobby/room/start', 'POST')}><Icon name="play"/>Iniciar partida</button>}
      <button type="button" className="btn quiet" disabled={busy} onClick={() => void act('/lobby/room', 'DELETE')}>{room.host ? 'Fechar sala' : 'Sair da sala'}</button></div>
  </section>
}

function PublicRooms({ game, blocked, busy, act }: { game: Game; blocked: boolean; busy: boolean; act: Act }) {
  const rooms = useResource<PublicRoom[]>(`/lobby/rooms?game=${encodeURIComponent(game.id)}`, 10000)
  const list = rooms.data ?? []
  async function join(code: string) {
    if (!await act(`/lobby/rooms/${encodeURIComponent(code)}/join`, 'POST')) rooms.reload()
  }
  return <section id="mesas-abertas" className="panel public-rooms" aria-labelledby="public-rooms-title">
    <div className="panel-heading"><span className="icon-tile"><Icon name="users" size={22}/></span><div><Eyebrow>{game.name} · Salas públicas</Eyebrow><h2 id="public-rooms-title">Mesas abertas</h2></div>
      {rooms.data && !rooms.error && <span className="pill">{list.length} {list.length === 1 ? 'sala' : 'salas'}{list.length === 50 && ' exibidas'}</span>}</div>
    {rooms.error && <Notice bad>{rooms.error} <button type="button" className="inline" onClick={rooms.reload}>Atualizar</button></Notice>}
    {!rooms.data ? !rooms.error && <Loading text="Procurando salas abertas…"/> : list.length ?
      <ul className="room-list">{list.map(room => <li key={room.code} className="room-item">
        <PlayerAvatar name={room.host} src={room.hostAvatarUrl}/>
        <div className="room-item-text"><strong>Sala de {room.host}</strong><small>{findMode(game, room.mode)?.name ?? room.mode} · {room.count} de {room.capacity} jogadores</small></div>
        <button type="button" className="btn quiet small" disabled={busy || blocked} onClick={() => void join(room.code)}>Entrar</button></li>)}</ul> :
      !rooms.error && <p className="empty-rooms">Nenhuma sala aberta de {game.name} agora. Crie uma sala pública para outras pessoas entrarem.</p>}
  </section>
}

function GamePicker({ games, selected, locked, pick }: {
  games: Game[]; selected: Game; locked: boolean; pick: (id: string) => void
}) {
  const cards = useGameCards(games)
  return <div className="lobby-games" role="group" aria-label="Escolha um jogo">
    {cards.map(game => {
      const { id, name, client: { card } } = game
      const active = id === selected.id
      return <div className="lobby-game-card" key={id}>
        <button type="button" className="lobby-game" aria-label={name} aria-pressed={active} aria-describedby={`game-facts-${id}`}
          disabled={locked} onClick={() => { if (!active) pick(id) }}>
          <span className="lobby-game-info">
            <span className="data-label">{card.tag}</span>
            <strong>{name}{active && <span className="game-check"><Icon name="check" size={16}/></span>}</strong>
            <span className="lobby-game-facts" id={`game-facts-${id}`}>
              <small><Icon name="users" size={15}/>{card.players}</small>
              <small><Icon name="home" size={15}/>{game.roomCountText}</small>
            </span>
          </span>
          <span className="lobby-game-art" aria-hidden="true"><card.Art/></span>
        </button>
        <FavoriteButton game={game}/>
      </div>
    })}
  </div>
}

function ModePicker({ game, mode, locked, pick }: {
  game: Game; mode: GameMode; locked: boolean; pick: (id: string) => void
}) {
  const options = game.modes.filter(m => !m.baseModeId)
  const ranked = Boolean(mode.category)
  const timed = Boolean(mode.phaseClock || mode.clock)
  const alternative = (rank: boolean, clock: boolean) =>
    options.find(m => Boolean(m.category) === rank && Boolean(m.phaseClock || m.clock) === clock)
  const otherRank = alternative(!ranked, timed)
  const otherClock = alternative(ranked, !timed)
  // Only replace the mode list when both switches uniquely identify every queue mode.
  const switches = options.length === 4 && otherRank && otherClock && alternative(!ranked, !timed)
  const title = `${game.modeLabel} da partida`
  return <section className="lobby-settings" aria-label={title}>
    <div className="rhythm-panel">
      <Eyebrow>{game.name} / Online</Eyebrow><h2>{title}</h2>
      {!switches && mode.category && <p>Categoria: <strong>{mode.category}</strong>. Cada categoria tem sua própria classificação.</p>}
    </div>
    {switches ? <div className="mode-switches">
      <button type="button" role="switch" aria-label="Ranqueada" aria-describedby="rank-description" aria-checked={ranked} disabled={locked} onClick={() => pick(otherRank.id)}>
        <Icon name="trophy" size={21}/>
        <span><strong>Ranqueada</strong><small id="rank-description">{ranked ? `Vale classificação · ${mode.category}` : 'Casual · Não altera seu ranking'}</small></span>
        <span className="switch-track" aria-hidden="true"/>
      </button>
      <button type="button" role="switch" aria-label="Relógio" aria-describedby="clock-description" aria-checked={timed} disabled={locked} onClick={() => pick(otherClock.id)}>
        <Icon name="clock" size={21}/>
        <span><strong>Relógio</strong><small id="clock-description">{timed ? pace(mode) : 'Sem limite de tempo'}</small></span>
        <span className="switch-track" aria-hidden="true"/>
      </button>
    </div> : <fieldset className="rhythms" disabled={locked}><legend className="sr-only">{title}</legend>
      {options.map(option => <label className={`rhythm ${mode.id === option.id ? 'selected' : ''}`} key={option.id}>
        <input type="radio" name="mode" value={option.id} checked={mode.id === option.id} onChange={() => pick(option.id)}/>
        <strong>{option.name}</strong><small>{pace(option, true)}</small></label>)}
    </fieldset>}
  </section>
}

function Tables({ resource, initialGame, initialCategory }: { resource: LobbyResource; initialGame?: string; initialCategory?: string }) {
  const { data, error: loadError, reload } = resource
  const games = useGames()
  const { busy, act } = useLobbyActions(resource)
  const [picked, setPicked] = useState(initialGame)
  const [modes, setModes] = useState<Record<string, string>>({})
  const [seats, setSeats] = useState<number | null>(null)
  const [target, setTarget] = useState<number | null>(null)
  const [publicRoom, setPublicRoom] = useState(false)
  const [creating, setCreating] = useState(false)
  const list = games.list ?? []
  // Queue proposals stay in the lobby, unlike rooms with an invitation code.
  const current = data?.queue ?? data?.room
  const last = data?.last
  const game = list.find(g => g.id === current?.game) ?? list.find(g => g.id === picked) ?? list.find(g => g.id === last?.game) ?? list[0]
  const categoryMode = game?.id === initialGame && initialCategory ? game.modes.find(m => m.category === initialCategory) : undefined
  const selected = game && (findMode(game, current?.game === game.id ? current.mode : modes[game.id]) ??
    (game.id === initialGame && !modes[game.id] ? categoryMode : undefined) ??
    defaultMode(game, last?.game === game.id ? last.mode : undefined))
  const mode = findMode(game, selected?.baseModeId ?? selected?.id)
  const variants = game && mode ? game.modes.filter(m => m.id === mode.id || m.baseModeId === mode.id) : []
  const roomMode = current ? selected : variants.find(m => m.targetScore === target) ?? mode
  const active = Boolean(data?.queue || data?.room || data?.matchId)
  const locked = busy || active
  const room = data?.room
  const activity = useActivityFocus(room?.checkDeadline ?? data?.queue?.queuedAt)
  const capacity = mode ? Math.min(mode.maxSeats, Math.max(mode.minSeats, seats ?? mode.maxSeats)) : 0
  const problem = loadError || games.error
  const status = problem && <Notice bad>{problem} <button type="button" className="inline" onClick={() => { reload(); games.reload() }}>Atualizar</button></Notice>
  return <><header className="lobby-title"><h1>Lobby de jogos</h1>
    {data && mode && <a className="text-link" href="#mesas-abertas">Ver mesas abertas <Icon name="arrow" size={16}/></a>}
  </header>{status}
    {(!data || !games.list) && !problem && <Loading text="Consultando suas mesas…"/>}
    {data && games.list && !mode && <Notice>Nenhum jogo disponível no momento.</Notice>}
    {data && game && mode && roomMode && <>
      {data.matchId && <Notice>Você tem uma partida em andamento. <Link href={`/match/${encodeURIComponent(data.matchId)}`}>Voltar à mesa</Link></Notice>}
      {current && <div ref={activity} tabIndex={-1} className="lobby-activity">
        {room?.checkDeadline && <ReadyCheck key={room.checkDeadline} room={room} game={list.find(g => g.id === room.game)} busy={busy} act={act} reload={reload}/>}
        {data.queue && !room?.checkDeadline && <section className="waiting-panel"><span className="spinner"/><div>
          <h3>{(findMode(game, data.queue.mode)?.queueSeats ?? 2) > 2 ? 'Procurando jogadores…' : 'Procurando adversário…'}</h3>
          <p>Fila {label(game, data.queue)}. Mantenha esta página aberta; a mesa abrirá automaticamente.</p></div>
          <button type="button" className="btn quiet" disabled={busy} onClick={() => void act('/lobby/queue', 'DELETE')}>Sair da fila</button></section>}
      </div>}
      <GamePicker games={list} selected={game} locked={locked}
        pick={id => { setPicked(id); setSeats(null); setTarget(null) }}/>
      <div className="lobby-stage">
        <aside className="panel lobby-play" aria-label="Jogar">
          <ModePicker game={game} mode={mode} locked={locked} pick={id => setModes({ ...modes, [game.id]: id })}/>
          <section className="play-quick" aria-labelledby="queue-title">
            <div className="play-heading"><span className="icon-tile"><Icon name="bolt" size={20}/></span>
              <div><h3 id="queue-title">Partida rápida</h3><p>Entre na fila e confirme quando a mesa estiver pronta.</p></div></div>
            <div className="queue-summary" aria-live="polite"><span><Icon name="users" size={17}/>{mode.queueSeats} jogadores</span>
              <span><Icon name="layers" size={17}/>{mode.name}</span></div>
            <button type="button" className="btn primary wide" disabled={locked} onClick={() => void act('/lobby/queue', 'POST', { game: game.id, mode: mode.id })}>Buscar partida<Icon name="arrow"/></button>
          </section>
          <div className="play-divider" aria-hidden="true"><span>ou</span></div>
          <button type="button" className="btn quiet wide play-create" aria-describedby="create-hint" disabled={locked} onClick={() => setCreating(true)}>
            <Icon name="link"/>Criar sala</button>
          <p className="play-hint" id="create-hint">Convide por link e personalize a mesa.</p>
        </aside>
        <PublicRooms key={game.id} game={game} blocked={active} busy={busy} act={act}/>
      </div>
      {creating && !active && <RoomDialog game={game} mode={roomMode} onClose={() => setCreating(false)}
        create={async () => { if (await act('/lobby/rooms', 'POST', { game: game.id, mode: roomMode.id, seats: capacity, public: publicRoom })) setCreating(false) }}>
        {mode.minSeats < mode.maxSeats && <label>Lugares<select value={capacity} onChange={e => setSeats(Number(e.target.value))}>
          {Array.from({ length: mode.maxSeats - mode.minSeats + 1 }, (_, i) => mode.minSeats + i).map(n => <option key={n} value={n}>{n} jogadores</option>)}</select></label>}
        {roomMode.targetScore && <label>Meta de pontos<select value={roomMode.targetScore} onChange={e => setTarget(Number(e.target.value))}>
          {variants.map(m => m.targetScore!).sort((a, b) => a - b).map(n => <option key={n} value={n}>{n} pontos</option>)}</select></label>}
        <label className="check-option"><input type="checkbox" checked={publicRoom} onChange={e => setPublicRoom(e.target.checked)}/>
          <span>Sala pública<small>{publicRoom ? 'Qualquer pessoa pode entrar pelo lobby.' : 'Desmarcada, a sala é acessível apenas por convite.'}</small></span></label>
      </RoomDialog>}
    </>}
  </>
}

function RoomDialog({ game, mode, create, onClose, children }: {
  game: Game; mode: GameMode; create: () => Promise<unknown>; onClose: () => void; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [sending, setSending] = useState(false)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    try { await create() } finally { setSending(false) }
  }
  return <dialog ref={ref} className="leave-dialog room-dialog" aria-labelledby="create-title" onClose={onClose}
    onCancel={event => { if (sending) event.preventDefault() }}>
    <form onSubmit={e => void submit(e)}>
      <div className="panel-heading"><span className="icon-tile"><Icon name="home" size={22}/></span>
        <div><Eyebrow>Convite por link</Eyebrow><h2 id="create-title">Sala personalizada</h2></div></div>
      <p className="room-dialog-mode"><strong>{game.name}</strong> · {mode.name}<small>{pace(mode)}</small></p>
      <fieldset className="room-options" disabled={sending}><legend className="sr-only">Opções da sala</legend>{children}</fieldset>
      <div className="leave-actions">
        <button type="button" className="btn quiet" disabled={sending} onClick={() => ref.current?.close()}>Cancelar</button>
        <button type="submit" className="btn dark" disabled={sending}><Icon name="link"/>Criar sala</button>
      </div>
    </form>
  </dialog>
}

/** The page behind a room link: who invites, the game, the seats taken, and the way in. */
function RoomInvite({ resource, code }: { resource: LobbyResource; code: string }) {
  const path = `/lobby/rooms/${encodeURIComponent(code)}`
  const room = useResource<RoomDetails>(path, 10000)
  const games = useGames()
  const { busy, act } = useLobbyActions(resource)
  const { data } = resource, details = room.data
  const problem = room.error || resource.error
  const game = games.list?.find(g => g.id === details?.game)
  const mode = findMode(game, details?.mode)
  const full = details ? details.members.length >= details.capacity : false
  const elsewhere = data && details && !details.joined && (data.queue ? 'da fila' : data.room ? 'da sua sala atual' : null)
  async function join() {
    const state = await act(`${path}/join`, 'POST')
    if (!state) room.reload()
    else if (state.room?.code) { forgetInvite(); navigate(`/room/${encodeURIComponent(state.room.code)}`, true) }
  }
  return <><PageTitle tag={details?.public ? 'Sala pública' : 'Mesa privada'} title="Convite para jogar">Confira os detalhes da sala antes de entrar.</PageTitle>
    <section className="panel invite-detail"><div className="icon-tile"><Icon name="link" size={24}/></div><Eyebrow>Convite recebido</Eyebrow><h2>Detalhes da sala</h2>
      {details && <><dl className="invite-facts">
        <div><dt>Quem convida</dt><dd className="invite-host"><PlayerAvatar name={details.host} src={details.hostAvatarUrl}/>{details.host}</dd></div>
        <div><dt>Jogo</dt><dd>{game?.name ?? details.game}</dd></div>
        {mode?.category && <div><dt>Categoria</dt><dd>{mode.category}</dd></div>}
        <div><dt>{game?.modeLabel ?? 'Modo'}</dt><dd>{mode?.name ?? details.mode}{mode && <small>{pace(mode)}</small>}</dd></div>
        <div><dt>Jogadores</dt><dd>{details.members.length} de {details.capacity}</dd></div>
      </dl>
      {!details.joined && <button type="button" className="btn primary invite-join" disabled={!data || busy || details.checking || full || Boolean(data.matchId || room.error)} onClick={() => void join()}>{busy ? 'Aguarde…' : 'Entrar na sala'}<Icon name="arrow"/></button>}
      <ul className="room-members">{details.members.map(m => <Member key={m.id} member={m} checking={details.checking}/>)}</ul>
      <p>Ao entrar, você aguarda na sala até o anfitrião iniciar a partida.{!details.public && ` O link vale até ${until(details.expiresAt)}.`}</p></>}
      {!details && !room.error && <Loading text="Abrindo convite…"/>}
      {problem && <Notice bad>{problem} <button type="button" className="inline" onClick={() => { resource.reload(); room.reload() }}>Atualizar</button></Notice>}
      {details?.own && <Notice>Esta é a sua sala. Compartilhe o link com outra pessoa.</Notice>}
      {details?.joined && !details.own && <Notice>Você já está nesta sala.</Notice>}
      {details && !details.joined && (details.checking ? <Notice>A sala está confirmando o início da partida.</Notice> : full && <Notice>A sala está cheia.</Notice>)}
      {elsewhere && <Notice>Ao entrar, você sai {elsewhere}.</Notice>}
      {data?.matchId && <Notice>Você já tem uma partida em andamento. <Link href={`/match/${encodeURIComponent(data.matchId)}`}>Voltar à mesa</Link></Notice>}
      <div className="buttons"><Link className="btn quiet" href={details?.joined ? `/room/${encodeURIComponent(code)}` : '/lobby'} onClick={forgetInvite}>{details?.joined ? 'Voltar à sala' : 'Voltar ao lobby'}</Link></div></section></>
}
