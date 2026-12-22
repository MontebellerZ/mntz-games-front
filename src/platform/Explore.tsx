import { useState } from 'react'
import mountains from '../assets/brand/montanhas-background.png'
import logoLight from '../assets/brand/monteverso-logo-light.svg'
import { FavoriteButton } from './FavoriteButton'
import { useGameCards, useGames, type Game } from './games'
import { Icon, Link, Loading, Notice, PageTitle } from './ui'

type ListedGame = Game & { roomCountText: string }
const lobbyHref = (game: Game) => `/lobby?game=${encodeURIComponent(game.id)}`

function GameFacts({ game }: { game: ListedGame }) {
  const { card } = game.client
  return <div className="facts">
    <span><Icon name="users" size={16}/>{card.players}</span><span><Icon name="clock" size={16}/>{card.duration}</span>
    <span className="open-room-count"><Icon name="home" size={16}/>{game.roomCountText}</span>
  </div>
}

function GameCard({ game }: { game: ListedGame }) {
  const { card } = game.client
  return <article className="game-card">
    <FavoriteButton game={game}/>
    <div className="game-print" aria-hidden="true"><span className="print-n">{card.serial}</span><div className="catalog-art"><card.Art featured/></div><span className="print-caption">{card.series}</span></div>
    <div className="game-info"><div className="game-tags"><span className="pill online"><i /> Disponível</span><span className="data-label">{card.tag.toUpperCase()}</span></div>
      <h3>{game.name}</h3><p>{card.summary}</p>
      <GameFacts game={game}/>
      {game.client.rules && <details className="game-rules"><summary>Como jogar</summary><p>{game.client.rules}</p></details>}
      <Link className="text-link" href={lobbyHref(game)}>Entrar no lobby <Icon name="arrow" size={16} /></Link>
    </div>
  </article>
}

function Spotlight({ game }: { game: ListedGame }) {
  const { card, rules } = game.client
  const [expanded, setExpanded] = useState(false)
  return <section className="spotlight" aria-labelledby="spotlight-label"><div className="spotlight-inner home-wrap">
    <div className="spotlight-heading">
      <span className="data-label" id="spotlight-label"><Icon name="star" size={16}/>Jogo em destaque</span>
      <h2>{game.name}</h2>
    </div>
    <div className="spotlight-art" aria-hidden="true"><card.Art featured/></div>
    <div className="spotlight-body">
      <p>{card.summary}</p>
      <GameFacts game={game}/>
      <div className="buttons">
        <Link className="btn primary" href={lobbyHref(game)}>Jogar {game.name} <Icon name="arrow"/></Link>
        {rules && <button type="button" className="spotlight-toggle" aria-expanded={expanded} aria-controls="spotlight-rules"
          onClick={() => setExpanded(!expanded)}>Como jogar <Icon name="chevron" size={16}/></button>}
      </div>
    </div>
    {rules && <p id="spotlight-rules" hidden={!expanded}>{rules}</p>}
  </div></section>
}

function HomeShortcuts() {
  return <nav className="home-shortcuts home-wrap" aria-label="Atalhos">
    <Link className="shortcut" href="/lobby">
      <span className="shortcut-icon"><Icon name="users" size={22}/></span>
      <span className="shortcut-text"><strong>Jogue com amigos</strong><span>Crie uma sala privada e envie o link para o grupo.</span></span>
      <Icon name="arrow" size={18}/>
    </Link>
    <Link className="shortcut" href="/ranking">
      <span className="shortcut-icon"><Icon name="trophy" size={22}/></span>
      <span className="shortcut-text"><strong>Ranking da temporada</strong><span>Veja quem está na liderança de cada jogo.</span></span>
      <Icon name="arrow" size={18}/>
    </Link>
  </nav>
}

function GameShelf({ games }: { games: ListedGame[] }) {
  return <section className="collection home-wrap" aria-labelledby="shelf-title">
    <div className="section-head">
      <h2 id="shelf-title">Escolha seu jogo</h2>
      <Link className="text-link" href="/catalog">Ver catálogo <Icon name="arrow" size={16}/></Link>
    </div>
    <div className="game-shelf">{games.map(game => {
      const { card } = game.client
      return <article key={game.id}>
        <Link className="shelf-game" href={lobbyHref(game)}>
          <div className="game-print" aria-hidden="true"><card.Art/></div>
          <div className="shelf-info">
            <span className="data-label">{card.tag}</span>
            <h3>{game.name}<Icon name="arrow" size={20}/></h3>
            <GameFacts game={game}/>
          </div>
        </Link>
        <FavoriteButton game={game}/>
      </article>
    })}</div>
  </section>
}

/** The catalog state shared by the home and catalog pages: loading, failure with retry, or the games. */
function useCatalog() {
  const { list, error, reload } = useGames()
  const fallback = !list ? error ? <Notice bad>{error} <button className="inline" onClick={reload}>Tentar novamente</button></Notice> :
    <Loading text="Carregando os jogos…"/> : !list.length ? <Notice>Nenhum jogo disponível no momento.</Notice> : null
  return { list: useGameCards(list ?? []), fallback }
}

export function Home({ featuredId }: { featuredId: string }) {
  const { list, fallback } = useCatalog()
  const featured = list.find(game => game.id === featuredId) ?? list[0]
  return <>
    <div className="home-stage">
    <section className="hero">
      <img className="hero-backdrop" src={mountains} alt="" fetchPriority="high"/>
      <div className="hero-copy">
        <h1><img className="hero-logo" src={logoLight} alt="Monteverso"/></h1>
        <p className="hero-slogan">Seu universo de jogos.</p>
        <p>Encontre sua mesa, convide alguém e descubra o prazer de jogar uma boa partida.</p>
        <div className="buttons"><Link className="btn primary" href="/lobby">Jogar agora <Icon name="arrow"/></Link><Link className="hero-more" href="/catalog">Explorar catálogo <Icon name="chevron" size={15}/></Link></div>
      </div>
    </section>
      {fallback ? <div className="home-wrap home-fallback">{fallback}</div> : <Spotlight key={featured.id} game={featured}/>}
      <HomeShortcuts/>
    </div>
    {list.length > 0 && <GameShelf games={list}/>}
  </>
}

export function Catalog() {
  const { list, fallback } = useCatalog()
  return <><div className="catalog-intro"><PageTitle tag="Coleção Monteverso" title="Catálogo de jogos">Conheça os jogos disponíveis e escolha sua próxima mesa.</PageTitle><div className="catalog-ornament" aria-hidden="true"><Icon name="star" size={30}/><Icon name="layers" size={46}/></div></div>
    <div className="section-head"><h2>Disponíveis agora</h2>{list.length > 0 && <span className="pill">{String(list.length).padStart(2, '0')} {list.length > 1 ? 'jogos' : 'jogo'}</span>}</div>
    {fallback ?? <div className="catalog-list">{list.map(game => <GameCard key={game.id} game={game}/>)}</div>}
  </>
}
