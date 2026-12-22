import { useEffect, useRef, useState, type ReactNode } from 'react'
import logo from './assets/brand/monteverso-logo.svg'
import logoLight from './assets/brand/monteverso-logo-light.svg'
import symbol from './assets/brand/monteverso-symbol.svg'
import { api, errorText, RequestError, type User } from './platform/api'
import { accountHref, forgetInvite, navigate, rememberInvite, safeNext, useLocation } from './platform/navigation'
import { useConnection, type LinkStatus } from './platform/live'
import { Icon, Link, Loading, Notice, PageTitle, type IconName } from './platform/ui'
import { Catalog, Home } from './platform/Explore'
import { Lobby } from './platform/Lobby'
import { useLobby } from './platform/useLobby'
import { Account, type AccountMode } from './platform/pages/account/Account'
import { MyHistory, OtherPlayer, Player } from './platform/pages/account/Player'
import { ProfileSettings } from './platform/pages/account/ProfileSettings'
import { EmailChangeLink } from './platform/pages/account/EmailChangeLink'
import { MatchPage } from './platform/match/MatchPage'
import { GamesProvider } from './platform/GamesProvider'
import { featuredGameId, games } from './games'
import { Notifications } from './platform/ToastRegion'
import { notifications } from './platform/notifications'
import { manageModalScroll } from './platform/appScroll'
import { PlayerAvatar } from './platform/PlayerAvatar'
import { Ranking, SeasonSettings } from './platform/Ratings'
import 'react-toastify/dist/ReactToastify.css'
import './App.scss'

const pages: [string, string, IconName][] = [
  ['/', 'Início', 'home'], ['/catalog', 'Catálogo', 'grid'], ['/lobby', 'Lobby', 'users'],
  ['/ranking', 'Ranking', 'trophy'],
]
const modes = ['login', 'register', 'confirm', 'resend', 'forgot', 'reset']

function Shell({ path, user, children, status, roomHref }: { path: string; user: User | null; children: ReactNode; status?: LinkStatus; roomHref?: string }) {
  const [openPath, setOpenPath] = useState('')
  const open = openPath === path
  useEffect(() => {
    const close = () => setOpenPath('')
    window.addEventListener('popstate', close)
    return () => window.removeEventListener('popstate', close)
  }, [])
  const home = path === '/'
  return <div className={`app-shell${home ? ' home' : ''}`}><a className="skip" href="#main">Pular para o conteúdo</a>
    <header className="site-header"><div className="header-inner">
      <Link href="/" className="brand" aria-label="Monteverso — Início"><img src={home ? logoLight : logo} alt="Monteverso"/></Link>
      <nav className={`main-nav ${open ? 'open' : ''}`} aria-label="Navegação principal" id="main-nav">{pages.map(([href,label,icon]) => {
        const room = href === '/lobby' && roomHref
        const target = room || href
        return <Link key={href} href={target} onClick={() => setOpenPath('')} aria-current={path === target ? 'page' : undefined}><Icon name={icon} size={16}/>{room ? 'Sala de espera' : label}</Link>
      })}</nav>
      <div className="header-actions">{user ? <Link className="user-chip" href="/profile"><PlayerAvatar name={user.name} src={user.avatarUrl}/><span>{user.name}</span></Link> :
        <Link className="btn dark sign-in" href={accountHref('login', safeNext(path))}><Icon name="login" size={16}/>Entrar</Link>}
        <button className="menu-toggle" aria-label={open ? 'Fechar menu' : 'Abrir menu'} aria-expanded={open} aria-controls="main-nav" onClick={() => setOpenPath(open ? '' : path)}><Icon name={open ? 'close' : 'menu'} size={22}/></button></div>
    </div></header>
    <main className="content" id="main" tabIndex={-1}>{children}</main>
    <footer><div className="footer-inner"><span className="footer-brand"><img src={symbol} alt=""/>Monteverso <span> / </span> Seu universo de jogos.</span>
      {status ? <span className="footer-status"><i className={status === 'live' ? 'live' : ''}/>{status === 'live' ? 'Conectado em tempo real' : status === 'connecting' ? 'Conectando…' : 'Reconectando · atualização periódica'}</span> : <span className="data-label">CLUBE DE JOGOS DE TABULEIRO</span>}</div></footer>
  </div>
}

function NotFound() {
  return <><PageTitle title="Caminho não encontrado." tag="Erro 404">Esta página não existe ou o endereço está incompleto.</PageTitle><Link className="btn primary" href="/">Voltar ao início <Icon name="arrow"/></Link></>
}
function publicPage(path: string) {
  return path === '/' ? <Home featuredId={featuredGameId}/> : path === '/catalog' ? <Catalog/> : null
}
function PrivateSite({ path, query, user, logout, login, updateProfile }: { path: string; query: URLSearchParams; user: User; logout: () => void; login: (u: User) => void; updateProfile: (changes: Partial<Omit<User, 'id'>>) => void }) {
  const status = useConnection(user.id)
  const lobby = useLobby()
  const wasWaiting = useRef(false)
  const lastMatch = useRef<string | null | undefined>(undefined)
  const state = lobby.data
  const roomHref = state?.room?.code ? `/room/${encodeURIComponent(state.room.code)}` : undefined
  const waiting = /^\/room\/[A-Za-z0-9_-]+$/.test(path)
  const roomGame = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!state || state.matchId) return
    if (roomHref && (waiting || path === '/lobby')) {
      roomGame.current = state.room?.game
      navigate(roomHref, true)
    } else if (waiting) {
      navigate(roomGame.current ? `/lobby?game=${encodeURIComponent(roomGame.current)}` : '/lobby', true)
    }
  }, [path, waiting, roomHref, state])
  // A match that appears after the queue, a room or a rematch (seen without a match before) takes the player to the table.
  useEffect(() => {
    if (!state) return
    if (state.matchId && (waiting || wasWaiting.current || lastMatch.current === null)) {
      forgetInvite()
      navigate(`/match/${encodeURIComponent(state.matchId)}`, true)
    }
    wasWaiting.current = Boolean(state.queue || state.room)
    lastMatch.current = state.matchId
  }, [state, waiting])
  const [busy, setBusy] = useState(false)
  async function signOut() {
    setBusy(true)
    try { await api('/accounts/logout', 'POST'); forgetInvite(); logout(); navigate('/') }
    catch (e) { notifications.error(errorText(e)) }
    finally { setBusy(false) }
  }
  let page = publicPage(path)
  const mode = path.slice(1)
  if (path === '/profile') page = <Player user={user} footer={<button className="btn quiet sign-out" disabled={busy}
    onClick={() => void signOut()}><Icon name="login"/>Sair da conta</button>}/>
  else if (path === '/history') page = <MyHistory user={user}/>
  else if (path === '/ranking') page = <Ranking key={`${query.get('game') ?? ''}:${query.get('category') ?? ''}`} admin={user.isAdmin}
    game={query.get('game') ?? undefined} category={query.get('category') ?? undefined} userId={user.id}/>
  else if (path === '/settings' && user.isAdmin) page = <SeasonSettings/>
  else if (path === '/profile/edit') page = <ProfileSettings user={user} onUser={updateProfile}/>
  else if (/^\/player\/[A-Za-z0-9_-]+$/.test(path)) {
    const id = path.split('/')[2]
    page = id === user.id ? <Player user={user}/> : <OtherPlayer key={id} id={id} viewer={user}/>
  }
  else if (path === '/lobby' || waiting || /^\/invite\/[A-Za-z0-9_-]+$/.test(path)) page = <Lobby key={`${path}?${query.get('game') ?? ''}:${query.get('category') ?? ''}`} resource={lobby} code={path.startsWith('/invite/') ? path.split('/')[2] : undefined} waiting={waiting} game={query.get('game') ?? undefined} category={query.get('category') ?? undefined}/>
  else if (path === '/email-change') page = <EmailChangeLink key={String(query)} token={query.get('token') ?? ''} signedIn onUser={login}/>
  else if (/^\/match\/[A-Za-z0-9_-]+$/.test(path)) page = <MatchPage key={path} id={path.split('/')[2]}/>
  else if (modes.includes(mode)) page = mode === 'login' || mode === 'register' ?
    <><PageTitle tag="Sessão ativa" title="Você já está conectado.">Sua conta está pronta para jogar.</PageTitle><Link className="btn primary" href={safeNext(query.get('next')) ?? '/lobby'}>Continuar <Icon name="arrow"/></Link></> :
    <Account key={`${path}?${query}`} mode={mode as AccountMode} query={query} onLogin={login}/>
  return <Shell path={path} user={user} status={status} roomHref={roomHref}>
    {status === 'polling' && (path === '/lobby' || waiting || path.startsWith('/match/') || path.startsWith('/invite/')) &&
      <Notice>Reconectando ao serviço em tempo real. A mesa continua sendo consultada; o relógio não pausa.</Notice>}
    {page ?? <NotFound/>}</Shell>
}

export default function App() {
  useEffect(manageModalScroll, [])
  return <><Notifications/><AppContent/></>
}

function AppContent() {
  const url = useLocation()
  const [pathPart, search = ''] = url.split('?')
  const path = pathPart.replace(/\/+$/, '') || '/'
  const query = new URLSearchParams(search)
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const revision = useRef(0)
  function login(u: User) { ++revision.current; setUser(u); setError(''); setChecking(false) }
  useEffect(() => {
    const controller = new AbortController()
    const initial = revision.current
    void api<User>('/accounts/me', 'GET', undefined, controller.signal).then(result => {
      if (!controller.signal.aborted && revision.current === initial) setUser(result)
    }).catch(e => {
      if (!controller.signal.aborted && revision.current === initial && !(e instanceof RequestError && e.status === 401)) setError(errorText(e))
    }).finally(() => { if (!controller.signal.aborted) setChecking(false) })
    const expired = () => { ++revision.current; setUser(null); setChecking(false); setError('') }
    window.addEventListener('session-expired', expired)
    return () => { controller.abort(); window.removeEventListener('session-expired', expired) }
  }, [retry])
  useEffect(() => {
    if (!user && !checking) rememberInvite(path)
    const label = pages.find(([href]) => href === path)?.[1] ?? (path === '/settings' ? 'Configurações da temporada' : path === '/profile' ? 'Perfil' : path === '/history' ? 'Histórico' : path === '/profile/edit' ? 'Editar perfil' : path.startsWith('/player/') ? 'Jogador' : path.startsWith('/match/') ? 'Mesa' : path.startsWith('/room/') ? 'Sala de espera' : path.startsWith('/invite/') ? 'Convite' : 'Conta')
    document.title = `${label} · Monteverso`
  }, [path, user, checking])
  if (user) return <GamesProvider key={user.id} clients={games} signedIn>
    <PrivateSite path={path} query={query} user={user} logout={() => setUser(null)} login={login}
      updateProfile={changes => setUser(current => current?.id === user.id ? { ...current, ...changes } : current)}/>
  </GamesProvider>
  const mode = path.slice(1)
  const protectedPath = safeNext(url) ?? safeNext(path)
  let page = publicPage(path)
  if (page && !checking) page = <GamesProvider clients={games}>{page}</GamesProvider>
  if (path === '/email-change') page = checking ? <Loading text="Verificando sua sessão…"/> : <EmailChangeLink key={search} token={query.get('token') ?? ''} signedIn={false} onUser={login}/>
  else if (protectedPath || modes.includes(mode)) page = checking ? <Loading text="Verificando sua sessão…"/> :
    error && protectedPath ? <Notice bad>{error} <button className="inline" onClick={() => { setChecking(true); setError(''); setRetry(n => n+1) }}>Verificar sessão novamente</button></Notice> :
    <Account key={url} mode={protectedPath ? 'login' : mode as AccountMode} query={query} nextPath={protectedPath ?? undefined} onLogin={login}/>
  return <Shell path={path} user={null}>{page ?? <NotFound/>}</Shell>
}
