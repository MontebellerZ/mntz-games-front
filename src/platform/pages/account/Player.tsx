import { Fragment, useState, type ReactNode } from 'react'
import { useResource } from '../../live'
import type { HistoryEntry, HistoryPage, PlayerProfile, User } from '../../api'
import { useGames } from '../../games'
import { names, outcomeLabel, outcomeTone } from '../../match/format'
import { Icon, Link, Loading, Notice, PageTitle } from '../../ui'
import { PlayerAvatar } from '../../PlayerAvatar'
import { PlayerLink } from '../../PlayerLink'
import { ProfileRanks } from '../../Ratings'
import { ProfileBackground, ProfileCard } from './ProfileCard'

const when = (item: HistoryEntry) => item.finishedAt ? new Date(item.finishedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''
const matchDetails = (item: HistoryEntry) => [item.gameName, item.modeName, when(item)].filter(Boolean).join(' · ')

function Opponents({ item, viewerId }: { item: HistoryEntry; viewerId: string }) {
  if (!item.opponents.length) return <>Partida sem adversários</>
  if (item.opponents.length > 3) return <>Contra {item.opponents[0].id === viewerId ? 'você' : item.opponents[0].name} e mais {item.opponents.length - 1}</>
  return <>Contra {item.opponents.map((o, i) => <Fragment key={o.id}>{i > 0 && (i === item.opponents.length - 1 ? ' e ' : ', ')}
    {o.id === viewerId ? <Link href="/profile">você</Link> : <PlayerLink id={o.id}>{o.name}</PlayerLink>}</Fragment>)}</>
}

function AllOpponents({ item, viewerId }: { item: HistoryEntry; viewerId: string }) {
  return <details className="history-opponents"><summary>Ver todos os adversários</summary>
    <div>{item.opponents.map((o, i) => <Fragment key={o.id}>{i > 0 && ', '}
      {o.id === viewerId ? <Link href="/profile">você</Link> : <PlayerLink id={o.id}>{o.name}</PlayerLink>}</Fragment>)}</div>
  </details>
}

function HistoryRows({ entries, own, viewerId, filtered }: {
  entries: HistoryEntry[]; own: boolean; viewerId: string; filtered: boolean
}) {
  return <>
    {entries.length === 0 && <div className="empty"><div className="icon-tile"><Icon name="history" size={26}/></div><h3>Nenhuma partida por aqui.</h3>
      {filtered ? <p>Nenhuma partida corresponde aos filtros.</p> :
        own ? <><p>Quando uma mesa terminar, o resultado aparece aqui.</p><Link className="btn quiet" href="/lobby">Buscar partida <Icon name="arrow" size={16}/></Link></> :
          <p>Este jogador ainda não terminou nenhuma partida.</p>}</div>}
    {entries.map(item => {
      const first = item.opponents[0]
      return <div className="history-item" key={item.id}>
        <PlayerAvatar name={first?.name ?? item.gameName} src={first?.avatarUrl ?? null} className="history-avatar"/><span className="history-player">
          <strong><Opponents item={item} viewerId={viewerId}/></strong>
          {item.opponents.length > 3 && <AllOpponents item={item} viewerId={viewerId}/>}
          <small>{matchDetails(item)}</small></span>
        <span className={`pill history-result history-result--${outcomeTone(item.outcome)}`}>{outcomeLabel(item, item.opponents.length + 1)}</span>
        <Link className="text-link history-match-link" href={`/match/${encodeURIComponent(item.id)}`}
          aria-label={item.opponents.length ? `Ver partida de ${item.gameName} contra ${names(item.opponents.map(o => o.name))}` : `Ver partida de ${item.gameName}`}>
          Ver partida <Icon name="chevron" size={16}/></Link>
      </div>
    })}
  </>
}

function HistoryStatus({ error, reload }: { error: string; reload: () => void }) {
  return error ? <Notice bad>{error} <button className="inline" onClick={reload}>Tentar novamente</button></Notice> : <Loading/>
}

function HistoryResults({ path, page, setPage, own, viewerId, filtered }: {
  path: string; page: number; setPage: (page: number) => void; own: boolean; viewerId: string; filtered: boolean
}) {
  const { data, error, reload } = useResource<HistoryPage>(path, 0)
  return <>
    {(!data || error) && <HistoryStatus error={error} reload={reload}/>}
    {data && <HistoryRows entries={data.items} own={own} viewerId={viewerId} filtered={filtered}/>}
    {data && (page > 1 || data.hasNext) && <nav className="history-pagination" aria-label="Paginação do histórico">
      <button type="button" className="btn quiet small" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
      <span>Página {page}</span>
      <button type="button" className="btn quiet small" disabled={!data.hasNext} onClick={() => setPage(page + 1)}>Próxima</button>
    </nav>}
  </>
}

/** Paged, filterable history; "Contra mim" only makes sense on someone else's profile. */
function History({ playerId, viewerId, title = 'Histórico de partidas' }: { playerId: string; viewerId: string; title?: string }) {
  const own = playerId === viewerId
  const games = useGames()
  const [page, setPage] = useState(1)
  const [game, setGame] = useState('')
  const [search, setSearch] = useState('')
  const [againstMe, setAgainstMe] = useState(false)
  const query = new URLSearchParams({ page: String(page) })
  if (game) query.set('game', game)
  if (search.trim()) query.set('search', search.trim())
  if (againstMe && !own) query.set('againstMe', 'true')
  const path = `/players/${encodeURIComponent(playerId)}/history?${query}`
  return <section className="panel history-panel">
    <div className="section-head"><h2>{title}</h2></div>
    <div className="history-filters">
      <label>Jogo<select value={game} onChange={event => { setGame(event.target.value); setPage(1) }}>
        <option value="">Todos os jogos</option>{games.list?.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select></label>
      <label>Nome do adversário<input type="search" value={search} maxLength={80} onChange={event => { setSearch(event.target.value); setPage(1) }}/></label>
      {!own && <button type="button" className={`btn ${againstMe ? 'primary' : 'quiet'}`} aria-pressed={againstMe}
        onClick={() => { setAgainstMe(!againstMe); setPage(1) }}>Contra mim</button>}
    </div>
    <HistoryResults key={path} path={path} page={page} setPage={setPage} own={own} viewerId={viewerId}
      filtered={Boolean(game || search.trim() || (againstMe && !own))}/>
  </section>
}

/** Shared profile body: the same structure for the viewer and for other players; only editing is owner-only. */
function ProfileView({ player, viewer, footer }: { player: PlayerProfile; viewer: User; footer?: ReactNode }) {
  const own = player.id === viewer.id
  return <div className="player-profile-backdrop">
    <ProfileBackground color={player.profileBackgroundColor} imageUrl={player.profileBackgroundUrl} opacity={player.profileBackgroundOpacity}/>
    <ProfileCard name={player.name} avatarUrl={player.avatarUrl} bannerUrl={player.bannerUrl} own={own} showEditLink={own} headingLevel={1}/>
    <ProfileRanks id={player.id}/>
    <History playerId={player.id} viewerId={viewer.id}/>
    {footer}
  </div>
}

export function Player({ user, footer }: { user: User; footer?: ReactNode }) {
  return <ProfileView player={user} viewer={user} footer={footer}/>
}

export function MyHistory({ user }: { user: User }) {
  return <><PageTitle tag="Área do jogador" title="Histórico de partidas">Reveja seus confrontos e resultados.</PageTitle>
    <History playerId={user.id} viewerId={user.id} title="Partidas encerradas"/>
  </>
}

/** Public profile of another player: identity and finished matches, never the email. */
export function OtherPlayer({ id, viewer }: { id: string; viewer: User }) {
  const profile = useResource<PlayerProfile>(`/players/${encodeURIComponent(id)}`, 0)
  const player = profile.data
  return <>{!player && !profile.error && <PageTitle tag="Jogador" title="Perfil do jogador">Identidade e partidas no Monteverso.</PageTitle>}
    {profile.error && <Notice bad>{profile.error} <button className="inline" onClick={profile.reload}>Tentar novamente</button></Notice>}
    {!player && !profile.error && <Loading/>}
    {player && <ProfileView player={player} viewer={viewer}/>}
  </>
}
