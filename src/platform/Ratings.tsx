import { useState } from 'react'
import { api, errorText, type PlayerRanks, type Rank, type RatingResult, type Season, type Standings } from './api'
import { useResource } from './live'
import { notifications } from './notifications'
import { PlayerAvatar } from './PlayerAvatar'
import { PlayerLink } from './PlayerLink'
import { Icon, Link, Loading, Notice, PageTitle } from './ui'

const date = (iso: string) => iso.split('-').reverse().join('/')

function RankLabel({ rank }: { rank: Rank }) {
  if (!rank.league) return <span>MD5 · {rank.games} de 5</span>
  return <span className="rank-label">
    <strong>{rank.league}{rank.division && ` ${rank.division}`}</strong>
    {rank.seriesWins !== null ? <span>MD3 · {rank.seriesWins} × {rank.seriesLosses}</span> : <span>{rank.pdl} PDL</span>}
  </span>
}

function RankProgress({ rank }: { rank: Rank }) {
  return <><RankLabel rank={rank}/>
    {rank.seriesWins === null && rank.shields > 0 && <small>Proteção contra rebaixamento: {rank.shields}</small>}
  </>
}

export function MatchRating({ rating }: { rating: RatingResult }) {
  const { rank, pdlChange } = rating
  return <div className="match-rating">
    <small>Temporada {rating.season} · {rank.category}</small>
    <RankProgress rank={rank}/>
    {pdlChange !== null && <strong className={pdlChange < 0 ? 'loss' : 'gain'}>{pdlChange > 0 && '+'}{pdlChange} PDL</strong>}
    {rating.abandoned && <small>Penalidade por desconexão aplicada.</small>}
  </div>
}

function Retry({ error, reload }: { error: string; reload: () => void }) {
  return <Notice bad>{error} <button type="button" className="inline" onClick={reload}>Tentar novamente</button></Notice>
}

export function ProfileRanks({ id }: { id: string }) {
  const { data, error, reload } = useResource<PlayerRanks>(`/players/${encodeURIComponent(id)}/ratings`, 60000)
  if (error) return <Retry error={error} reload={reload}/>
  if (!data) return <Loading text="Consultando classificação…"/>
  if (!data.season) return null
  return <section className="panel profile-ranks">
    <div className="section-head"><h2>{data.game} · Temporada {data.season.id}</h2>
      <Link className="text-link" href="/ranking">Ver ranking <Icon name="arrow" size={16}/></Link>
    </div>
    <div className="rank-grid">{data.ranks.map(rank => <div key={rank.category}>
      <span className="data-label">{rank.category}</span>
      <RankProgress rank={rank}/>
    </div>)}</div>
  </section>
}

export function Ranking({ admin }: { admin: boolean }) {
  const [category, setCategory] = useState('Blitz')
  const [page, setPage] = useState(1)
  return <><PageTitle tag="Competição" title="Ranking">Complete as cinco partidas classificatórias de cada categoria para entrar na tabela.</PageTitle>
    <section className="panel standings">
      <RankingPage key={`${category}:${page}`} category={category} page={page} setPage={setPage}
        select={value => { setCategory(value); setPage(1) }}/>
    </section>
    {admin && <Link className="btn quiet season-settings" href="/settings">Configurações da temporada <Icon name="chevron" size={16}/></Link>}
  </>
}

function RankingPage({ category, page, setPage, select }: {
  category: string; page: number; setPage: (value: number) => void; select: (value: string) => void
}) {
  const { data, error, reload } = useResource<Standings>(`/ranking?category=${encodeURIComponent(category)}&page=${page}`, 60000)
  if (error) return <Retry error={error} reload={reload}/>
  if (!data) return <Loading text="Consultando ranking…"/>
  if (!data.season) return <Notice>A primeira temporada ainda não começou. Por enquanto, as partidas não valem pontos.</Notice>
  return <>
    <div className="section-head"><h2>{data.game} · Temporada {data.season.id}</h2>
      {data.season.endsOn && <span>Até {date(data.season.endsOn)}</span>}</div>
    <div className="buttons rank-categories" role="group" aria-label="Categoria de tempo">
      {data.categories.map(value => <button key={value} type="button" aria-pressed={value === category}
        className={`btn small ${category === value ? 'dark' : 'quiet'}`} onClick={() => select(value)}>{value}</button>)}
    </div>
    {data.items.length === 0 ? <p>Ainda não há jogadores classificados em {category}.</p> :
      <table><thead><tr><th scope="col">Pos.</th><th scope="col">Jogador</th><th scope="col">Classificação</th></tr></thead>
        <tbody>{data.items.map(row => <tr key={row.id}>
          <td>{row.position}º</td>
          <td><PlayerLink id={row.id}><PlayerAvatar name={row.name} src={row.avatarUrl}/>{row.name}</PlayerLink></td>
          <td><RankLabel rank={row.rank}/></td>
        </tr>)}</tbody>
      </table>}
    {(page > 1 || data.hasNext) && <nav className="history-pagination" aria-label="Paginação do ranking">
      <button className="btn quiet small" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
      <span>Página {page}</span>
      <button className="btn quiet small" disabled={!data.hasNext} onClick={() => setPage(page + 1)}>Próxima</button>
    </nav>}
  </>
}

export function SeasonSettings() {
  const { data, error, reload, commit } = useResource<{ season: Season | null; today: string }>('/seasons/current', 60000)
  const [busy, setBusy] = useState(false)
  const season = data?.season
  async function save(endsOn?: string) {
    if (!data || busy) return
    setBusy(true)
    try {
      const saved = season ? await api<Season>(`/seasons/${season.id}/end`, 'PUT', { endsOn }) :
        await api<Season>('/seasons', 'POST')
      commit({ ...data, season: saved })
      notifications.success(season ? 'Data de término salva.' : 'Temporada iniciada.')
    } catch (e) { notifications.error(errorText(e)); reload() }
    finally { setBusy(false) }
  }
  return <><PageTitle tag="Administração" title="Configurações da temporada">As datas seguem o horário de Brasília.</PageTitle>
    <section className="panel season-panel">
      {error ? <Retry error={error} reload={reload}/> : !data ? <Loading/> : !season ? <>
        <h2>Iniciar competição</h2>
        <p>As partidas encerradas a partir do início da temporada passarão a valer para a classificação.</p>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>Iniciar temporada</button>
      </> : <>
        <h2>Temporada {season.id}</h2>
        <p>Início em {date(season.startsOn)}. {season.endsOn ? `Fim em ${date(season.endsOn)}.` : 'Sem data de término definida.'}</p>
        <form key={`${season.id}:${season.endsOn}`} onSubmit={e => {
          e.preventDefault()
          void save(String(new FormData(e.currentTarget).get('endsOn')))
        }}>
          <label>Último dia da temporada<input type="date" name="endsOn" required min={data.today} defaultValue={season.endsOn ?? ''}/></label>
          <span>A próxima temporada começa automaticamente à meia-noite do dia seguinte.</span>
          <button className="btn primary" disabled={busy}>Salvar data</button>
        </form>
      </>}
    </section>
    <Link className="text-link season-settings" href="/ranking">Voltar ao ranking <Icon name="arrow" size={16}/></Link>
  </>
}
