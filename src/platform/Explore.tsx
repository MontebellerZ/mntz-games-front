import mountains from '../assets/brand/montanhas-background.png'
import logoLight from '../assets/brand/monteverso-logo-light.svg'
import { FavoriteButton } from './FavoriteButton'
import { useGameCards, useGames, type Game } from './games'
import { Eyebrow, Icon, Link, Loading, Notice, PageTitle } from './ui'

function GameCard({ game }: { game: Game & { roomCountText: string } }) {
  const { card } = game.client
  return <article className="game-card">
    <FavoriteButton game={game}/>
    <div className="game-print" aria-hidden="true"><span className="print-n">{card.serial}</span><card.Art/><span className="print-caption">{card.series}</span></div>
    <div className="game-info"><div className="game-tags"><span className="pill online"><i /> Disponível</span><span className="data-label">{card.tag.toUpperCase()}</span></div>
      <h3>{game.name}</h3><p>{card.summary}</p>
      <div className="facts">
        <span><Icon name="users" size={16}/>{card.players}</span><span><Icon name="clock" size={16}/>{card.duration}</span>
        <span className="open-room-count"><Icon name="home" size={16}/>{game.roomCountText}</span>
      </div>
      <Link className="text-link" href={`/lobby?game=${encodeURIComponent(game.id)}`}>Entrar no lobby <Icon name="arrow" size={16} /></Link>
    </div>
  </article>
}

/** The catalog state shared by the home and catalog pages: loading, failure with retry, or the games. */
function useCatalog() {
  const { list, error, reload } = useGames()
  const fallback = !list ? error ? <Notice bad>{error} <button className="inline" onClick={reload}>Tentar novamente</button></Notice> :
    <Loading text="Carregando os jogos…"/> : !list.length ? <Notice>Nenhum jogo disponível no momento.</Notice> : null
  return { list: useGameCards(list ?? []), fallback }
}

export function Home() {
  const { list, fallback } = useCatalog()
  return <>
    <section className="hero">
      <img className="hero-backdrop" src={mountains} alt="" fetchPriority="high"/>
      <div className="hero-copy">
        <h1><img className="hero-logo" src={logoLight} alt="Monteverso"/></h1>
        <p className="hero-slogan">Seu universo de jogos.</p>
        <p>Encontre sua mesa, convide alguém e descubra o prazer de jogar uma boa partida.</p>
        <div className="buttons"><Link className="btn primary" href="/lobby">Jogar agora <Icon name="arrow"/></Link><Link className="hero-more" href="/catalog">Explorar catálogo <Icon name="chevron" size={15}/></Link></div>
      </div>
    </section>
    <section className="collection"><div className="section-head"><div><Eyebrow>Na plataforma</Eyebrow><h2>Jogo em destaque</h2></div>
      <Link className="text-link" href="/catalog">Ver catálogo <Icon name="arrow" size={16}/></Link></div>
      <div className="featured-layout">{fallback ?? <GameCard game={list[0]}/>}<aside className="invite-promo"><div className="icon-tile"><Icon name="link" size={22}/></div>
        <Eyebrow>Mesa privada</Eyebrow><h3>Melhor com companhia.</h3><p>Crie uma sala e compartilhe o link com quem vai jogar com você.</p>
        <Link href="/lobby" className="text-link">Criar uma sala <Icon name="arrow" size={16}/></Link></aside></div>
    </section>
  </>
}

export function Catalog() {
  const { list, fallback } = useCatalog()
  const rules = list.filter(game => game.client.rules)
  return <><PageTitle tag="Coleção Monteverso" title="Catálogo de jogos">Conheça os jogos disponíveis e escolha sua próxima mesa.</PageTitle>
    <div className="section-head"><h2>Disponíveis agora</h2>{list.length > 0 && <span className="pill">{String(list.length).padStart(2, '0')} {list.length > 1 ? 'jogos' : 'jogo'}</span>}</div>
    {fallback ?? <div className="catalog-list">{list.map(game => <GameCard key={game.id} game={game}/>)}</div>}
    {rules.length > 0 && <section className="panel rule-intro"><div className="icon-tile"><Icon name="layers"/></div><div><h3>Antes da primeira partida</h3>
      {rules.map(game => <p key={game.id}>{game.client.rules}</p>)}</div></section>}
  </>
}
