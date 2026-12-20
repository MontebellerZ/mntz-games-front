import { useEffect, useId, useRef, useState } from 'react'
import { api, errorText, type Lobby as LobbyData, type PublicRoom, type Room, type RoomDetails, type RoomMember } from './api'
import { defaultMode, findMode, pace, useGames, type Game } from './games'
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

export function Lobby({ resource, code, game }: { resource: LobbyResource; code?: string; game?: string }) {
  return code ? <RoomInvite resource={resource} code={code}/> : <Tables resource={resource} initialGame={game}/>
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
  const hint = !room.host ? 'O anfitrião inicia a partida; quando ele iniciar, confirme para começar.' :
    room.count >= room.minSeats ? 'Inicie a partida quando todos estiverem na sala.' :
      `Compartilhe o link. A partida pode começar com ${room.minSeats} jogadores.`
  return <section className="panel room-panel" aria-labelledby="room-title">
    <Eyebrow>{room.public ? 'Sala pública' : 'Sala privada'} · {label(game, room)}</Eyebrow>
    <h2 id="room-title">{room.host ? 'Sua sala' : `Sala de ${host?.name ?? 'outro jogador'}`}</h2><p>{hint}</p>
    <div className="copy-field"><label htmlFor={field}>Link da sala</label><span className="copy-row"><input id={field} ref={input} value={url} readOnly onFocus={e => e.currentTarget.select()}/><button type="button" className="btn quiet" onClick={() => void copy()}><Icon name="copy"/>Copiar</button></span></div>
    <h3 className="room-count">Jogadores <span>{room.count} de {room.capacity}</span></h3>
    <ul className="room-members">{room.members.map(m => <Member key={m.id} member={m} checking={checking}/>)}
      {Array.from({ length: free }, (_, i) => <li key={`free-${i}`} className="room-member free"><span className="free-seat" aria-hidden="true"/>Lugar livre</li>)}</ul>
    <div className="buttons">{room.host && <button type="button" className="btn primary" disabled={busy || checking || room.count < room.minSeats} onClick={() => void act('/lobby/room/start', 'POST')}><Icon name="play"/>Iniciar partida</button>}
      <button type="button" className="btn quiet" disabled={busy} onClick={() => void act('/lobby/room', 'DELETE')}>{room.host ? 'Fechar sala' : 'Sair da sala'}</button></div>
  </section>
}

function PublicRooms({ game, mine, blocked, busy, act }: { game: Game; mine: string | null; blocked: boolean; busy: boolean; act: Act }) {
  const rooms = useResource<PublicRoom[]>(`/lobby/rooms?game=${encodeURIComponent(game.id)}`, 10000)
  const list = rooms.data?.filter(room => room.code !== mine) ?? []
  async function join(code: string) {
    await act(`/lobby/rooms/${encodeURIComponent(code)}/join`, 'POST')
    rooms.reload()
  }
  return <section className="panel public-rooms" aria-labelledby="public-rooms-title">
    <div className="panel-heading"><span className="icon-tile"><Icon name="users" size={22}/></span><div><Eyebrow>Salas públicas</Eyebrow><h2 id="public-rooms-title">Mesas abertas</h2></div></div>
    {rooms.error && <Notice bad>{rooms.error} <button type="button" className="inline" onClick={rooms.reload}>Atualizar</button></Notice>}
    {!rooms.data ? !rooms.error && <Loading text="Procurando salas abertas…"/> : list.length ?
      <ul className="room-list">{list.map(room => <li key={room.code} className="room-item">
        <PlayerAvatar name={room.host} src={room.hostAvatarUrl}/>
        <div className="room-item-text"><strong>Sala de {room.host}</strong><small>{findMode(game, room.mode)?.name ?? room.mode} · {room.count} de {room.capacity} jogadores</small></div>
        <button type="button" className="btn quiet small" disabled={busy || blocked} onClick={() => void join(room.code)}>Entrar</button></li>)}</ul> :
      <p>Nenhuma sala aberta de {game.name} agora. Crie uma sala pública para outras pessoas entrarem.</p>}
  </section>
}

function Tables({ resource, initialGame }: { resource: LobbyResource; initialGame?: string }) {
  const { data, error: loadError, reload } = resource
  const games = useGames()
  const { busy, act } = useLobbyActions(resource)
  const [picked, setPicked] = useState(initialGame)
  const [modes, setModes] = useState<Record<string, string>>({})
  const [seats, setSeats] = useState<number | null>(null)
  const [publicRoom, setPublicRoom] = useState(false)
  const list = games.list ?? []
  // While queued or seated the choice is locked to that game and mode.
  const current = data?.queue ?? data?.room
  const last = data?.last
  const game = list.find(g => g.id === current?.game) ?? list.find(g => g.id === picked) ?? list.find(g => g.id === last?.game) ?? list[0]
  const mode = game && (findMode(game, current?.game === game.id ? current.mode : modes[game.id]) ??
    defaultMode(game, last?.game === game.id ? last.mode : undefined))
  const active = Boolean(data?.queue || data?.room || data?.matchId)
  const locked = busy || active
  const capacity = mode ? Math.min(mode.maxSeats, Math.max(mode.minSeats, seats ?? mode.maxSeats)) : 0
  const problem = loadError || games.error
  const status = problem && <Notice bad>{problem} <button type="button" className="inline" onClick={() => { reload(); games.reload() }}>Atualizar</button></Notice>
  const room = data?.room
  return <><PageTitle tag={`${game?.name ?? 'Jogos'} / Online`} title="Lobby de jogos">Escolha como quer jogar e encontre sua mesa.</PageTitle>{status}
    {(!data || !games.list) && !problem && <Loading text="Consultando suas mesas…"/>}
    {data && games.list && !mode && <Notice>Nenhum jogo disponível no momento.</Notice>}
    {data && game && mode && <>
      {data.matchId && <Notice>Você tem uma partida em andamento. <Link href={`/match/${encodeURIComponent(data.matchId)}`}>Voltar à mesa</Link></Notice>}
      {room?.checkDeadline && <ReadyCheck key={room.checkDeadline} room={room} game={list.find(g => g.id === room.game)} busy={busy} act={act} reload={reload}/>}
      {data.queue && !room?.checkDeadline && <section className="waiting-panel"><span className="spinner"/><div>
        <h3>{(findMode(game, data.queue.mode)?.queueSeats ?? 2) > 2 ? 'Procurando jogadores…' : 'Procurando adversário…'}</h3>
        <p>Fila {label(game, data.queue)}. Mantenha esta página aberta; a mesa abrirá automaticamente.</p></div>
        <button type="button" className="btn quiet" disabled={busy} onClick={() => void act('/lobby/queue', 'DELETE')}>Sair da fila</button></section>}
      {room && !room.proposal && <RoomPanel room={room} game={list.find(g => g.id === room.game)} busy={busy} act={act}/>}
      <div className="lobby-layout"><div className="panel rhythm-panel"><div className="panel-heading"><span className="icon-tile"><Icon name="clock" size={22}/></span><div><Eyebrow>Passo 01</Eyebrow><h2>{game.modeLabel} da partida</h2></div></div>
        {list.length > 1 && <label className="game-select">Jogo<select value={game.id} disabled={locked} onChange={e => { setPicked(e.target.value); setSeats(null) }}>
          {list.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
        {mode.category && <p>Categoria: <strong>{mode.category}</strong>. Cada categoria tem sua própria classificação.</p>}
        <fieldset className="rhythms" disabled={locked}><legend className="sr-only">{game.modeLabel} da partida</legend>{game.modes.map(option =>
          <label className={`rhythm ${mode.id === option.id ? 'selected' : ''}`} key={option.id}>
            <input type="radio" name="mode" value={option.id} checked={mode.id === option.id} onChange={() => { setModes({ ...modes, [game.id]: option.id }); setSeats(null) }}/>
            <strong>{option.name}</strong><small>{pace(option, true)}</small></label>)}</fieldset>
      </div>
      <section className="panel send-panel"><Eyebrow>Passo 02</Eyebrow><h2>Encontre sua mesa</h2>
        <p>Entre na fila para jogar contra {mode.queueSeats > 2 ? 'outras pessoas' : 'outra pessoa'} em {game.name} · {mode.name}.</p>
        <button type="button" className="btn primary wide" disabled={locked} onClick={() => void act('/lobby/queue', 'POST', { game: game.id, mode: mode.id })}><Icon name="users"/>Buscar partida</button>
        <div className="or"><span/>ou<span/></div>
        <div className="room-options">
          {mode.minSeats < mode.maxSeats && <label>Lugares<select value={capacity} disabled={locked} onChange={e => setSeats(Number(e.target.value))}>
            {Array.from({ length: mode.maxSeats - mode.minSeats + 1 }, (_, i) => mode.minSeats + i).map(n => <option key={n} value={n}>{n} jogadores</option>)}</select></label>}
          <label className="check-option"><input type="checkbox" checked={publicRoom} disabled={locked} onChange={e => setPublicRoom(e.target.checked)}/>
            <span>Sala pública<small>Aparece no lobby para qualquer jogador entrar. Sem marcar, só entra quem tiver o link.</small></span></label>
        </div>
        <button type="button" className="btn quiet wide" disabled={locked} onClick={() => void act('/lobby/rooms', 'POST', { game: game.id, mode: mode.id, seats: capacity, public: publicRoom })}><Icon name="link"/>Criar sala</button>
      </section></div>
      <PublicRooms key={game.id} game={game} mine={room?.code ?? null} blocked={active} busy={busy} act={act}/></>}
  </>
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
    else if (!state.matchId) { forgetInvite(); navigate('/lobby', true) }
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
      <ul className="room-members">{details.members.map(m => <Member key={m.id} member={m} checking={details.checking}/>)}</ul>
      <p>Ao entrar, você aguarda na sala até o anfitrião iniciar a partida.{!details.public && ` O link vale até ${until(details.expiresAt)}.`}</p></>}
      {!details && !room.error && <Loading text="Abrindo convite…"/>}
      {problem && <Notice bad>{problem} <button type="button" className="inline" onClick={() => { resource.reload(); room.reload() }}>Atualizar</button></Notice>}
      {details?.own && <Notice>Esta é a sua sala. Compartilhe o link com outra pessoa.</Notice>}
      {details?.joined && !details.own && <Notice>Você já está nesta sala.</Notice>}
      {details && !details.joined && (details.checking ? <Notice>A sala está confirmando o início da partida.</Notice> : full && <Notice>A sala está cheia.</Notice>)}
      {elsewhere && <Notice>Ao entrar, você sai {elsewhere}.</Notice>}
      {data?.matchId && <Notice>Você já tem uma partida em andamento. <Link href={`/match/${encodeURIComponent(data.matchId)}`}>Voltar à mesa</Link></Notice>}
      <div className="buttons">{details && !details.joined && <button type="button" className="btn primary" disabled={!data || busy || details.checking || full || Boolean(data.matchId || room.error)} onClick={() => void join()}>{busy ? 'Aguarde…' : 'Entrar na sala'}<Icon name="arrow"/></button>}
        <Link className="btn quiet" href="/lobby" onClick={forgetInvite}>{details?.joined ? 'Ir para o lobby' : 'Voltar ao lobby'}</Link></div></section></>
}
