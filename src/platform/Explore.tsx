import mountains from '../assets/brand/montanhas-background.png'
import logoLight from '../assets/brand/monteverso-logo-light.svg'
import { BoardArt, Eyebrow, Icon, Link, PageTitle } from './ui'

function GameCard() {
  return <article className="game-card">
    <div className="game-print" aria-hidden="true"><span className="print-n">MV / 001</span><BoardArt variant="card" /><span className="print-caption">SÉRIE CLÁSSICOS</span></div>
    <div className="game-info"><div className="game-tags"><span className="pill online"><i /> Disponível</span><span className="data-label">ESTRATÉGIA</span></div>
      <h3>Damas</h3><p>O clássico de 64 casas. Capture em sequência, promova suas pedras e planeje o próximo lance.</p>
      <div className="facts"><span><Icon name="users" size={16}/>2 jogadores</span><span><Icon name="clock" size={16}/>3–10 min ou sem limite</span></div>
      <Link className="text-link" href="/lobby">Entrar no lobby <Icon name="arrow" size={16} /></Link>
    </div>
  </article>
}

export function Home() {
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
      <div className="featured-layout"><GameCard/><aside className="invite-promo"><div className="icon-tile"><Icon name="link" size={22}/></div>
        <Eyebrow>Mesa privada</Eyebrow><h3>Melhor com companhia.</h3><p>Crie um convite e compartilhe o link com quem vai jogar do outro lado.</p>
        <Link href="/lobby" className="text-link">Criar um convite <Icon name="arrow" size={16}/></Link></aside></div>
    </section>
  </>
}

export function Catalog() {
  return <><PageTitle tag="Coleção Monteverso" title="Catálogo de jogos">Conheça os jogos disponíveis e escolha sua próxima mesa.</PageTitle>
    <div className="section-head"><h2>Disponíveis agora</h2><span className="pill">01 jogo</span></div>
    <GameCard/>
    <section className="panel rule-intro"><div className="icon-tile"><Icon name="layers"/></div><div><h3>Antes da primeira partida</h3>
      <p>Em Damas, a captura é obrigatória e vale a lei da maioria: escolha uma sequência que capture o maior número de peças. Na mesa, os destinos permitidos aparecem a cada toque.</p></div></section>
  </>
}
