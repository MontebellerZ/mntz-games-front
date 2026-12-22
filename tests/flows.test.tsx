// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import type { CheckersState } from '../src/games/checkers/rules'
import type { State as DixitState } from '../src/games/dixit/timeline'
import type {
  GameInfo, GameMode, HistoryEntry, HistoryOpponent, Lobby, Match, PlayerRanks, PublicRoom, Rank, Room, RoomDetails, RoomMember, SeatView, Standings, User,
} from '../src/platform/api'
import type { GameClient, TableProps } from '../src/platform/games'
import { PlayerAvatar } from '../src/platform/PlayerAvatar'
import { useLobby } from '../src/platform/useLobby'
import { useResource } from '../src/platform/live'
import { useElapsed } from '../src/platform/match/useElapsed'

const hub = vi.hoisted(() => ({
  on: vi.fn(), off: vi.fn(), onreconnecting: vi.fn(), onreconnected: vi.fn(), onclose: vi.fn(),
  start: vi.fn(async () => {}), stop: vi.fn(async () => {}),
}))
const sound = vi.hoisted(() => ({
  playSound: vi.fn(), primeSound: vi.fn(() => () => {}), soundOn: vi.fn(() => true), setSoundOn: vi.fn(),
}))
vi.mock('../src/platform/sound', () => sound)
vi.mock('@microsoft/signalr', () => ({
  LogLevel: { None: 6 },
  HubConnectionBuilder: class {
    withUrl() { return this }
    withAutomaticReconnect() { return this }
    configureLogging() { return this }
    build() { return hub }
  },
}))
// A second game registered only in the tests: 3 to 5 seats, no clock, no draws and no seat looks. It proves that the
// platform (lobby, table page, dialogs, history, ranking) works for any game plugged through the GameClient contract.
vi.mock('../src/games', async importOriginal => {
  const original = await importOriginal<typeof import('../src/games')>()
  const { createElement: h } = await import('react')
  const { SeatCard } = await import('../src/platform/match/SeatCard')
  const Table = ({ match, busy, act, received, reload, connected, status }: TableProps) => h('div', { className: 'match-layout' },
    h('section', { 'aria-label': 'Mesa' }, ...match.seats.map(s => h(SeatCard, { key: s.seat, match, seat: s, received, reload, connected }))),
    h('aside', { className: 'match-sidebar' }, status,
      h('button', { type: 'button', disabled: busy || Boolean(match.finishedAt) || match.seat === null, onClick: () => void act({ bid: 1 }) }, 'Dar lance')))
  const auction: GameClient = {
    id: 'leilao', Table, rules: '',
    card: { serial: 'MV / 002', series: 'TESTE', tag: 'Leilão', summary: 'Lances às cegas.', players: '3 a 5 jogadores', duration: '20 min', Art: () => null },
  }
  return { ...original, games: [...original.games, auction] }
})

const user: User = { id: 'user', name: 'Lia', email: 'lia@example.test', avatarUrl: null, bannerUrl: null, isAdmin: false }
const season = { id: 1, startsOn: '2026-12-15', endsOn: null }
const rank: Rank = { category: 'Blitz', games: 8, league: 'Prata', division: 3, pdl: 45, seriesWins: null, seriesLosses: null, shields: 0 }

// Same rule as the server: initial + 40 × increment, in seconds.
function damasMode(id: string): GameMode {
  const [minutes, increment] = id.split('+').map(Number)
  const clock = id === 'sem-limite' ? null : { initialMs: minutes * 60000, incrementMs: increment * 1000 }
  const total = clock && minutes * 60 + 40 * increment
  const category = total === null ? 'Clássicas' : total < 180 ? 'Bullet' : total < 600 ? 'Blitz' : 'Rápidas'
  return { id, name: clock ? `${minutes} + ${increment}` : 'Sem limite', category, clock, minSeats: 2, maxSeats: 2, queueSeats: 2 }
}
const damas: GameInfo = {
  id: 'damas', name: 'Damas', modeLabel: 'Ritmo', agreedDraws: true, favorite: false, categories: ['Bullet', 'Blitz', 'Rápidas', 'Clássicas'],
  modes: ['3+0', '3+2', '5+0', '5+3', '10+0', '10+5', 'sem-limite'].map(damasMode),
}
const auctionMode: GameMode = { id: 'padrao', name: 'Padrão', category: null, clock: null, minSeats: 3, maxSeats: 5, queueSeats: 4 }
const leilao: GameInfo = { id: 'leilao', name: 'Leilão', modeLabel: 'Formato', agreedDraws: false, favorite: false, categories: [], modes: [auctionMode] }
/** Open on the server but unknown to this build of the site. */
const xadrez: GameInfo = { ...damas, id: 'xadrez', name: 'Xadrez' }

const lobby: Lobby = { queue: null, room: null, matchId: null, last: null }
const ticket = (mode = '5+0', game = 'damas') => ({ game, mode, queuedAt: '2026-01-01T00:00:00Z' })
const member = (id: string, name: string, extra: Partial<RoomMember> = {}): RoomMember =>
  ({ id, name, avatarUrl: null, host: false, ready: false, ...extra })
const room = (extra: Partial<Room> = {}): Room => ({
  code: 'XYZ', game: 'damas', mode: '5+0', capacity: 2, public: false, host: true, proposal: false,
  members: [member('user', 'Lia', { host: true })], count: 1, minSeats: 2, checkDeadline: null, ready: false, readyCount: 0, ...extra,
})
const future = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString()

const seat = (n: number, id: string, name: string, extra: Partial<SeatView> = {}): SeatView => ({
  seat: n, id, name, avatarUrl: null, clockMs: 300000, awaited: false, online: true, abandonMs: null, left: false, abandoned: false,
  place: null, outcome: null, drawOffered: false, drawDeclined: false, rematch: false, score: null, ...extra,
})
const boardWith = (pieces: Record<number, string>) => Array.from({ length: 64 }, (_, i) => pieces[i] ?? '.').join('')
// a3 = 40, c5 = 26, e7 = 12, a7 = 8: the white piece on a3 may capture twice, ending on e7 or a7.
const state: CheckersState = { board: boardWith({ 40: 'w', 33: 'b', 17: 'b' }), whiteToMove: true, legalMoves: [[40, 26, 12], [40, 26, 8]], moves: [] }
const match: Match = {
  id: 'mesa', game: 'damas', gameName: 'Damas', mode: '5+0', modeName: '5 + 0', category: 'Blitz', seat: 0,
  seats: [seat(0, 'user', 'Lia', { awaited: true }), seat(1, 'rui', 'Rui')], state, serverNow: '2026-01-01T00:00:00Z', version: 3,
  finishedAt: null, reason: null, graceMs: 0, agreedDraws: true, rematchId: null, rematchDeclined: false, canRematch: false, rating: null,
}
const auctionMatch: Match = {
  ...match, id: 'leilao-1', game: 'leilao', gameName: 'Leilão', mode: 'padrao', modeName: 'Padrão', category: null, version: 7,
  agreedDraws: false, state: {}, seats: [
    seat(0, 'user', 'Lia', { clockMs: null }), seat(1, 'rui', 'Rui', { clockMs: null, awaited: true }),
    seat(2, 'cris', 'Cris', { clockMs: null, awaited: true, online: false, abandonMs: 30000 }), seat(3, 'dani', 'Dani', { clockMs: null }),
  ],
}
/** The match as it ends: per-seat results in seat order, no one awaited and, in Damas, no legal moves left. */
const finished = (m: Match, results: Partial<SeatView>[], extra: Partial<Match> = {}): Match => ({
  ...m, version: m.version + 1, finishedAt: '2026-01-01T00:10:00Z', reason: 'resignation',
  state: m.game === 'damas' ? { ...(m.state as CheckersState), legalMoves: [] } : m.state,
  seats: m.seats.map((s, i) => ({ ...s, awaited: false, abandonMs: null, ...results[i] })), ...extra,
})
/** One more version of the match with changes to some seats. */
const update = (m: Match, seats: Record<number, Partial<SeatView>>, extra: Partial<Match> = {}): Match =>
  ({ ...m, version: m.version + 1, seats: m.seats.map(s => ({ ...s, ...seats[s.seat] })), ...extra })

const opponent = (id: string, name: string, extra: Partial<HistoryOpponent> = {}): HistoryOpponent =>
  ({ id, name, avatarUrl: null, seat: 1, place: null, outcome: null, left: false, ...extra })
const entry = (id: string, extra: Partial<HistoryEntry>): HistoryEntry => ({
  id, game: 'damas', gameName: 'Damas', mode: '5+0', modeName: '5 + 0', category: 'Blitz', seat: 0, place: null, outcome: null,
  reason: 'resignation', finishedAt: '2026-01-01T00:10:00Z', opponents: [], ...extra,
})

const json = (value: unknown) => Response.json(value)
const problem = (status: number, title: string, detail: string) => Response.json({ title, detail }, { status })
function loadCropPreview(dialog: HTMLElement, width = 1200, height = 800) {
  const image = dialog.querySelector<HTMLImageElement>('.profile-crop img')!
  Object.defineProperties(image, { naturalWidth: { value: width }, naturalHeight: { value: height } })
  fireEvent.load(image)
}

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>
let catalog: () => Response
let publicRooms: PublicRoom[]
const unexpected: string[] = []
/**
 * Stubs the API. The game catalog and the public room lists answer from shared fixtures; everything else goes to the
 * test's handler. A request the handler rejects, or a command without the anti-forgery header, fails the test.
 */
function serve(handler: Handler) {
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method !== 'GET' && new Headers(init.headers).get('X-Monteverso') !== '1') unexpected.push(`${init.method} ${url}: sem X-Monteverso`)
    if (url === '/api/games') return catalog()
    if (url === '/api/lobby/rooms/counts') {
      const counts: Record<string, number> = {}
      for (const room of publicRooms) counts[room.game] = (counts[room.game] ?? 0) + 1
      return json(counts)
    }
    const rooms = url.match(/^\/api\/lobby\/rooms\?game=(.+)$/)
    if (rooms) return json(publicRooms.filter(r => r.game === decodeURIComponent(rooms[1])))
    try { return await handler(url, init) }
    catch (e) {
      unexpected.push(`${init.method} ${url}: ${e instanceof Error ? e.message : String(e)}`)
      return problem(500, 'Falha no teste', 'Pedido inesperado.')
    }
  })
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}
const body = (init: RequestInit) => init.body === undefined ? undefined : JSON.parse(String(init.body))

/** A signed-in lobby that changes with the given commands ("POST /api/lobby/queue"); `sent` lists them with their bodies. */
function stubLobby(initial: Lobby, commands: Record<string, (current: Lobby, sent: any) => Lobby> = {}, other?: Handler) {
  let current = initial
  const sent: string[] = []
  const fetcher = serve(async (url, init) => {
    if (url === '/api/accounts/me') return json(user)
    if (url === '/api/lobby') return json(current)
    const key = `${init.method} ${url}`
    const command = commands[key]
    if (command) {
      const payload = body(init)
      sent.push(payload === undefined ? key : `${key} ${JSON.stringify(payload)}`)
      current = command(current, payload)
      return json(current)
    }
    if (other) return other(url, init)
    throw Error('sem resposta')
  })
  return { sent, fetcher, set: (next: Lobby) => { current = next } }
}

/** A signed-in table: GET returns the current match, each POST runs its command; other matches come from `tables`. */
function stubTable(initial: Match, commands: Record<string, (current: Match, sent: any) => Match> = {}) {
  let current = initial
  const posts: string[] = [], bodies: unknown[] = []
  const tables: Record<string, Match> = {}
  serve(async (url, init) => {
    if (url === '/api/accounts/me') return json(user)
    if (url === '/api/lobby') return json(lobby)
    if (init.method === 'POST') {
      if (!commands[url]) throw Error('comando sem resposta')
      posts.push(url)
      const payload = body(init)
      if (payload !== undefined) bodies.push(payload)
      current = commands[url](current, payload)
      return json(current)
    }
    if (url === `/api/matches/${current.id}`) return json(current)
    if (tables[url]) return json(tables[url])
    throw Error('sem resposta')
  })
  return { posts, bodies, tables, get: () => current, set: (next: Match) => { current = next } }
}
const refresh = () => act(() => hub.on.mock.calls.find(([event]) => event === 'Refresh')![1]())
const checked = () => screen.getByRole<HTMLInputElement>('radio', { checked: true }).value
const gameButton = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const categoryText = () => document.querySelector('.rhythm-panel p')?.textContent ?? null
const modes = () => document.querySelector<HTMLFieldSetElement>('fieldset.rhythms')!

beforeEach(() => {
  catalog = () => json([damas])
  publicRooms = []
  history.replaceState(null, '', '/')
  sessionStorage.clear()
})
afterEach(() => {
  cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.useRealTimers()
  expect(unexpected.splice(0)).toEqual([])
})

describe('lobby', () => {
  const toMatch: Handler = async url => {
    if (url === '/api/matches/mesa') return json(match)
    throw Error('sem resposta')
  }

  it('escolhe o ritmo com a categoria, entra e sai da fila e abre a mesa quando a partida começa', async () => {
    const lobbyApi = stubLobby(lobby, {
      'POST /api/lobby/queue': (_, sent) => ({ ...lobby, queue: ticket(sent.mode, sent.game) }),
      'DELETE /api/lobby/queue': () => lobby,
    }, toMatch)
    history.replaceState(null, '', '/lobby')
    render(<App/>)
    expect(await screen.findByRole('heading', { name: 'Ritmo da partida' })).toBeTruthy()
    expect(screen.getByText('Damas / Online')).toBeTruthy()
    expect(screen.getAllByRole('radio')).toHaveLength(7)
    expect(checked()).toBe('5+0')
    expect(categoryText()).toBe('Categoria: Blitz. Cada categoria tem sua própria classificação.')
    expect(screen.getByText('Sem relógio')).toBeTruthy()
    expect(screen.queryByLabelText('Jogo')).toBeNull()
    expect(screen.queryByLabelText('Lugares')).toBeNull()
    const queue = within(screen.getByRole('region', { name: 'Partida rápida' }))
    expect(queue.getByText('2 jogadores')).toBeTruthy()
    expect(queue.getByText('5 + 0')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /10 \+ 5/ }))
    expect(categoryText()).toBe('Categoria: Rápidas. Cada categoria tem sua própria classificação.')
    fireEvent.click(screen.getByRole('radio', { name: /Sem limite/ }))
    expect(categoryText()).toBe('Categoria: Clássicas. Cada categoria tem sua própria classificação.')
    fireEvent.click(screen.getByRole('radio', { name: /10 \+ 5/ }))
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(checked()).toBe('10+5')

    fireEvent.click(screen.getByRole('button', { name: 'Buscar partida' }))
    expect(await screen.findByRole('heading', { name: 'Procurando adversário…' })).toBeTruthy()
    expect(screen.getByText('Fila Damas · 10 + 5. Mantenha esta página aberta; a mesa abrirá automaticamente.')).toBeTruthy()
    expect(modes().disabled).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Criar sala' }).disabled).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Buscar partida' }).disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Sair da fila' }))
    await waitFor(() => expect(screen.queryByText('Procurando adversário…')).toBeNull())
    expect(modes().disabled).toBe(false)
    expect(checked()).toBe('10+5')

    fireEvent.click(screen.getByRole('button', { name: 'Buscar partida' }))
    await screen.findByText('Procurando adversário…')
    lobbyApi.set({ ...lobby, matchId: 'mesa' })
    await refresh()
    await waitFor(() => expect(location.pathname).toBe('/match/mesa'))
    expect(await screen.findByRole('group', { name: /64 casas/ })).toBeTruthy()
    expect(lobbyApi.sent).toEqual([
      'POST /api/lobby/queue {"game":"damas","mode":"10+5"}', 'DELETE /api/lobby/queue', 'POST /api/lobby/queue {"game":"damas","mode":"10+5"}',
    ])
  })

  it.each([
    ['o último ritmo jogado', [damas], { game: 'damas', mode: '10+5' }, '10+5'],
    ['o último ritmo, mesmo sem relógio', [damas], { game: 'damas', mode: 'sem-limite' }, 'sem-limite'],
    ['5 + 0 quando o último ritmo não existe mais', [damas], { game: 'damas', mode: '1+0' }, '5+0'],
    ['Damas em 5 + 0 quando o último jogo não está neste site', [damas, xadrez], { game: 'xadrez', mode: '10+5' }, '5+0'],
  ])('começa com %s e volta a ele ao reabrir o lobby', async (_, games, last, expected) => {
    catalog = () => json(games)
    const lobbyApi = stubLobby({ ...lobby, last }, { 'POST /api/lobby/queue': (current, sent) => ({ ...current, queue: ticket(sent.mode, sent.game) }) })
    history.replaceState(null, '', '/lobby')
    render(<App/>)
    await screen.findByRole('heading', { name: 'Ritmo da partida' })
    expect(checked()).toBe(expected)
    expect(screen.queryByLabelText('Jogo')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: /3 \+ 2/ }))
    expect(checked()).toBe('3+2')
    fireEvent.click(screen.getByRole('link', { name: 'Catálogo' }))
    await screen.findByRole('heading', { name: 'Catálogo de jogos' })
    fireEvent.click(screen.getByRole('link', { name: 'Lobby' }))
    await screen.findByRole('heading', { name: 'Ritmo da partida' })
    expect(checked()).toBe(expected)
    fireEvent.click(screen.getByRole('button', { name: 'Buscar partida' }))
    await screen.findByText('Procurando adversário…')
    expect(lobbyApi.sent).toEqual([`POST /api/lobby/queue {"game":"damas","mode":"${expected}"}`])
  })

  it('pede a confirmação da partida encontrada na fila e volta ao lobby quando o jogador recusa', async () => {
    const proposal = room({ mode: '3+2', code: null, host: false, proposal: true, members: [], count: 2, checkDeadline: future(20) })
    const lobbyApi = stubLobby({ ...lobby, queue: ticket('3+2'), room: proposal }, {
      'POST /api/lobby/ready': current => ({ ...current, room: { ...current.room!, ready: true, readyCount: 1 } }),
      'POST /api/lobby/decline': () => lobby,
    })
    history.replaceState(null, '', '/lobby')
    render(<App/>)
    const check = await screen.findByRole('region', { name: 'Confirme para começar.' })
    expect(within(check).getByText('Partida encontrada')).toBeTruthy()
    expect(within(check).getByText('Damas · 3 + 2. 0 de 2 confirmados.')).toBeTruthy()
    expect(within(check).getByRole('timer').getAttribute('aria-label')).toMatch(/^(19|20) segundos para confirmar$/)
    expect(screen.queryByText('Procurando adversário…')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Sua sala' })).toBeNull()
    expect(checked()).toBe('3+2')
    expect(modes().disabled).toBe(true)

    fireEvent.click(within(check).getByRole('button', { name: 'Confirmar' }))
    expect(await within(check).findByRole('heading', { name: 'Aguardando confirmações…' })).toBeTruthy()
    expect(within(check).getByText('Damas · 3 + 2. 1 de 2 confirmados.')).toBeTruthy()
    expect(within(check).queryByRole('button', { name: 'Confirmar' })).toBeNull()

    fireEvent.click(within(check).getByRole('button', { name: 'Recusar' }))
    await waitFor(() => expect(screen.queryByRole('timer')).toBeNull())
    expect(location.pathname).toBe('/lobby')
    expect(modes().disabled).toBe(false)
    expect(checked()).toBe('5+0')
    expect(lobbyApi.sent).toEqual(['POST /api/lobby/ready', 'POST /api/lobby/decline'])
  })

  it('relê o lobby quando o prazo de confirmação acaba', async () => {
    let reads = 0
    const expired = { ...lobby, queue: ticket(), room: room({ code: null, host: false, proposal: true, members: [], count: 2, checkDeadline: future(-1) }) }
    serve(async url => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(++reads === 1 ? expired : { ...lobby, queue: ticket() })
      throw Error('sem resposta')
    })
    history.replaceState(null, '', '/lobby')
    render(<App/>)
    expect(await screen.findByText('Procurando adversário…')).toBeTruthy()
    expect(reads).toBeGreaterThanOrEqual(2)
    expect(screen.queryByRole('timer')).toBeNull()
  })

  it('cria uma sala privada, copia o link e abre a mesa quando todos confirmam o início', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('negado'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const withRui = room({ mode: '3+0', members: [member('user', 'Lia', { host: true }), member('rui', 'Rui')], count: 2 })
    const lobbyApi = stubLobby(lobby, {
      'POST /api/lobby/rooms': (_, sent) => ({ ...lobby, room: room({ game: sent.game, mode: sent.mode, capacity: sent.seats, public: sent.public }) }),
      'POST /api/lobby/room/start': current => ({ ...current, room: { ...current.room!, checkDeadline: future(60) } }),
      'POST /api/lobby/ready': current => ({ ...current, room: {
        ...current.room!, ready: true, readyCount: 1, members: current.room!.members.map(m => m.id === 'user' ? { ...m, ready: true } : m),
      } }),
    }, toMatch)
    history.replaceState(null, '', '/lobby')
    render(<App/>)
    fireEvent.click(await screen.findByRole('radio', { name: /3 \+ 0/ }))
    expect(categoryText()).toBe('Categoria: Blitz. Cada categoria tem sua própria classificação.')
    fireEvent.click(screen.getByRole('button', { name: 'Criar sala' }))
    const options = await screen.findByRole('dialog', { name: 'Sala personalizada' })
    expect(options.querySelector('.room-dialog-mode')!.textContent).toContain('Damas · 3 + 0')
    fireEvent.click(within(options).getByRole('button', { name: 'Criar sala' }))

    const panel = await screen.findByRole('region', { name: 'Sua sala' })
    expect(location.pathname).toBe('/room/XYZ')
    expect(screen.queryByRole('heading', { name: 'Lobby de jogos' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Buscar partida' })).toBeNull()
    expect(within(panel).getByText('Sala privada · Damas · 3 + 0')).toBeTruthy()
    expect(within(panel).getByText('Compartilhe o link. A partida pode começar com 2 jogadores.')).toBeTruthy()
    const link = within(panel).getByLabelText<HTMLInputElement>('Link da sala')
    expect(link.value).toBe(`${location.origin}/invite/XYZ`)
    expect(link.readOnly).toBe(true)
    expect(within(panel).getByText('1 de 2')).toBeTruthy()
    expect(within(panel).getByText('1 lugar livre')).toBeTruthy()
    expect(within(panel).getByText('Anfitrião').closest('li')!.textContent).toContain('Lia')
    expect(within(panel).getByRole<HTMLButtonElement>('button', { name: 'Iniciar partida' }).disabled).toBe(true)
    expect(screen.queryByRole('radio')).toBeNull()

    fireEvent.click(within(panel).getByRole('button', { name: 'Copiar' }))
    expect(await screen.findByText('Link copiado.')).toBeTruthy()
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/invite/XYZ`)
    fireEvent.click(within(panel).getByRole('button', { name: 'Copiar' }))
    expect(await screen.findByText('Não foi possível copiar. Selecione e copie o link do convite.')).toBeTruthy()

    lobbyApi.set({ ...lobby, room: withRui })
    await refresh()
    expect(await within(panel).findByText('Inicie a partida quando todos estiverem na sala.')).toBeTruthy()
    expect(within(panel).getByText('2 de 2')).toBeTruthy()
    expect(within(panel).queryByText('Lugar livre')).toBeNull()
    expect(within(panel).getByRole('link', { name: 'Rui' }).getAttribute('href')).toBe('/player/rui')

    fireEvent.click(within(panel).getByRole('button', { name: 'Iniciar partida' }))
    const check = await screen.findByRole('region', { name: 'Confirme para começar.' })
    expect(within(check).getByText('Início da partida')).toBeTruthy()
    expect(within(check).getByRole('button', { name: 'Cancelar início' })).toBeTruthy()
    expect(within(panel).getByRole<HTMLButtonElement>('button', { name: 'Iniciar partida' }).disabled).toBe(true)
    expect(within(panel).queryByText('Pronto')).toBeNull()

    fireEvent.click(within(check).getByRole('button', { name: 'Confirmar' }))
    expect(await within(check).findByText('Damas · 3 + 0. 1 de 2 confirmados.')).toBeTruthy()
    expect(within(panel).getByText('Pronto').closest('li')!.textContent).toContain('Lia')

    lobbyApi.set({ ...lobby, matchId: 'mesa' })
    await refresh()
    await waitFor(() => expect(location.pathname).toBe('/match/mesa'))
    expect(await screen.findByRole('group', { name: /64 casas/ })).toBeTruthy()
    expect(lobbyApi.sent).toEqual([
      'POST /api/lobby/rooms {"game":"damas","mode":"3+0","seats":2,"public":false}', 'POST /api/lobby/room/start', 'POST /api/lobby/ready',
    ])
  })

  it('troca de jogo, escolhe os lugares e cria uma sala pública para vários jogadores', async () => {
    catalog = () => json([damas, leilao])
    const lobbyApi = stubLobby(lobby, {
      'POST /api/lobby/rooms': (_, sent) => ({ ...lobby, room: room({ game: sent.game, mode: sent.mode, capacity: sent.seats, public: sent.public, minSeats: 3 }) }),
      'DELETE /api/lobby/room': () => lobby,
      'POST /api/lobby/queue': (_, sent) => ({ ...lobby, queue: ticket(sent.mode, sent.game) }),
    })
    history.replaceState(null, '', '/lobby')
    render(<App/>)
    const picker = await screen.findByRole('group', { name: 'Escolha um jogo' })
    expect(within(picker).getAllByRole('button', { name: /^(Damas|Leilão)$/ }).map(b => b.getAttribute('aria-label'))).toEqual(['Damas', 'Leilão'])
    expect(gameButton('Damas').getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('combobox', { name: 'Jogo' })).toBeNull()

    fireEvent.click(gameButton('Leilão'))
    expect(await screen.findByRole('heading', { name: 'Formato da partida' })).toBeTruthy()
    expect(screen.getByText('Leilão / Online')).toBeTruthy()
    expect(screen.getAllByRole<HTMLInputElement>('radio').map(r => r.value)).toEqual(['padrao'])
    expect(checked()).toBe('padrao')
    expect(screen.getByRole('radio', { name: /Padrão/ })).toBeTruthy()
    expect(categoryText()).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Partida rápida' })).getByText('4 jogadores')).toBeTruthy()
    expect(screen.queryByLabelText('Lugares')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Criar sala' }))
    const options = within(await screen.findByRole('dialog', { name: 'Sala personalizada' }))
    const seats = options.getByLabelText<HTMLSelectElement>('Lugares')
    expect([...seats.options].map(o => o.textContent)).toEqual(['3 jogadores', '4 jogadores', '5 jogadores'])
    expect(seats.value).toBe('5')

    fireEvent.change(seats, { target: { value: '4' } })
    fireEvent.click(options.getByRole('checkbox', { name: /Sala pública/ }))
    fireEvent.click(options.getByRole('button', { name: 'Criar sala' }))
    const panel = await screen.findByRole('region', { name: 'Sua sala' })
    expect(within(panel).getByText('Sala pública · Leilão · Padrão')).toBeTruthy()
    expect(within(panel).getByText('1 de 4')).toBeTruthy()
    expect(within(panel).getByText('3 lugares livres')).toBeTruthy()
    expect(within(panel).getByText('Compartilhe o link. A partida pode começar com 3 jogadores.')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Escolha um jogo' })).toBeNull()
    expect(screen.queryByLabelText('Lugares')).toBeNull()

    fireEvent.click(within(panel).getByRole('button', { name: 'Fechar sala' }))
    await screen.findByRole('heading', { name: 'Lobby de jogos' })
    expect(location.pathname).toBe('/lobby')
    expect(gameButton('Leilão').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Buscar partida' }))
    expect(await screen.findByRole('heading', { name: 'Procurando jogadores…' })).toBeTruthy()
    expect(screen.getByText('Fila Leilão · Padrão. Mantenha esta página aberta; a mesa abrirá automaticamente.')).toBeTruthy()
    expect(lobbyApi.sent).toEqual([
      'POST /api/lobby/rooms {"game":"leilao","mode":"padrao","seats":4,"public":true}',
      'DELETE /api/lobby/room',
      'POST /api/lobby/queue {"game":"leilao","mode":"padrao"}',
    ])
  })

  it('recupera a sala após recarregar, permite voltar pelo menu e retorna ao lobby quando ela fecha', async () => {
    const lobbyApi = stubLobby({ ...lobby, room: room() })
    history.replaceState(null, '', '/room/XYZ')
    render(<App/>)
    await screen.findByRole('region', { name: 'Sua sala' })
    fireEvent.click(screen.getByRole('link', { name: 'Catálogo' }))
    fireEvent.click(screen.getByRole('link', { name: 'Sala de espera' }))
    await screen.findByRole('region', { name: 'Sua sala' })
    lobbyApi.set(lobby)
    await refresh()
    await screen.findByRole('heading', { name: 'Lobby de jogos' })
    expect(location.pathname).toBe('/lobby')
    expect(lobbyApi.sent).toEqual([])
  })

  it('prioriza favoritos no lobby e no catálogo sem trocar o jogo selecionado e permite desfavoritar', async () => {
    let favorite = false
    catalog = () => json([damas, { ...leilao, favorite }])
    const methods: string[] = []
    stubLobby(lobby, {}, async (url, init) => {
      if (url !== '/api/games/leilao/favorite') throw Error('sem resposta')
      methods.push(init.method!)
      favorite = init.method === 'PUT'
      return new Response(null, { status: 204 })
    })
    history.replaceState(null, '', '/lobby')
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Favoritar Leilão' }))
    await screen.findByRole('button', { name: 'Remover Leilão dos favoritos', pressed: true })
    const picker = within(screen.getByRole('group', { name: 'Escolha um jogo' }))
    expect(picker.getAllByRole('button')[0]).toBe(gameButton('Leilão'))
    expect(gameButton('Damas').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('link', { name: 'Catálogo' }))
    expect(screen.getAllByRole('heading', { level: 3 })[0].textContent).toBe('Leilão')
    fireEvent.click(gameButton('Remover Leilão dos favoritos'))
    await screen.findByRole('button', { name: 'Favoritar Leilão', pressed: false })
    expect(screen.getAllByRole('heading', { level: 3 })[0].textContent).toBe('Damas')
    expect(methods).toEqual(['PUT', 'DELETE'])
  })

  it('mostra no início um jogo disponível quando o destaque está fora do catálogo', async () => {
    catalog = () => json([xadrez, damas])
    stubLobby(lobby)
    render(<App/>)
    const spotlight = within(await screen.findByRole('region', { name: 'Jogo em destaque' }))
    expect(spotlight.getByRole('link', { name: 'Jogar Damas' }).getAttribute('href')).toBe('/lobby?game=damas')
    expect(screen.queryByText('Dixit')).toBeNull()
  })

  it('lista no catálogo só os jogos deste site, com o atalho para o lobby de cada um', async () => {
    catalog = () => json([damas, xadrez, leilao])
    stubLobby(lobby)
    history.replaceState(null, '', '/catalog')
    render(<App/>)
    expect(await screen.findByText('02 jogos')).toBeTruthy()
    expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual(['Damas', 'Leilão'])
    expect(screen.getByText('ESTRATÉGIA')).toBeTruthy()
    expect(screen.getByText('LEILÃO')).toBeTruthy()
    expect(screen.queryByText('Xadrez')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Antes da primeira partida' })).toBeNull()
    const links = screen.getAllByRole('link', { name: 'Entrar no lobby' })
    expect(links.map(l => l.getAttribute('href'))).toEqual(['/lobby?game=damas', '/lobby?game=leilao'])
    const rules = screen.getAllByText('Como jogar')[0].closest('details')!
    fireEvent.click(screen.getAllByText('Como jogar')[0])
    expect(rules.open).toBe(true)
    expect(location.pathname).toBe('/catalog')

    fireEvent.click(links[1])
    expect(await screen.findByRole('heading', { name: 'Formato da partida' })).toBeTruthy()
    expect(location.pathname + location.search).toBe('/lobby?game=leilao')
    expect(gameButton('Leilão').getAttribute('aria-pressed')).toBe('true')
  })

  it('mostra a falha do catálogo e tenta de novo', async () => {
    let attempts = 0
    catalog = () => ++attempts === 1 ? problem(503, 'Indisponível', 'Catálogo indisponível.') : json([damas])
    // Without the real-time link no other read of the catalog happens; only the button can retry.
    hub.start.mockImplementationOnce(() => new Promise<void>(() => {}))
    stubLobby(lobby)
    history.replaceState(null, '', '/catalog')
    render(<App/>)
    expect((await screen.findByRole('alert')).textContent).toContain('Catálogo indisponível.')
    expect(attempts).toBe(1)
    expect(screen.queryByText(/\d+ jogos?$/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('01 jogo')).toBeTruthy()
    expect(screen.queryByText(/Catálogo indisponível/)).toBeNull()
    expect(attempts).toBe(2)
  })

  it('atualiza o total de salas de cada cartão sem precisar selecionar o jogo', async () => {
    catalog = () => json([damas, leilao])
    const roomInfo = { game: 'leilao', mode: 'padrao', host: 'Rui', hostAvatarUrl: null, count: 1, capacity: 5, createdAt: future(0) }
    publicRooms = [{ ...roomInfo, code: 'A' }]
    stubLobby(lobby)
    history.replaceState(null, '', '/lobby')
    render(<App/>)
    await screen.findByText('1 sala aberta')
    expect(within(gameButton('Damas')).getByText('0 salas abertas')).toBeTruthy()
    expect(within(gameButton('Leilão')).getByText('1 sala aberta')).toBeTruthy()
    publicRooms.push({ ...roomInfo, code: 'B' })
    await refresh()
    expect(await within(gameButton('Leilão')).findByText('2 salas abertas')).toBeTruthy()
    expect(gameButton('Damas').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('link', { name: 'Catálogo' }))
    expect(await screen.findByText('2 salas abertas')).toBeTruthy()
    expect(screen.getByText('0 salas abertas')).toBeTruthy()
  })

  it('lista as salas públicas do jogo escolhido e entra numa delas', async () => {
    catalog = () => json([damas, leilao])
    publicRooms = [
      { code: 'RUI', game: 'damas', mode: '10+5', host: 'Rui', hostAvatarUrl: null, count: 1, capacity: 2, createdAt: '2026-01-01T00:00:00Z' },
      { code: 'CRI', game: 'leilao', mode: 'padrao', host: 'Cris', hostAvatarUrl: null, count: 2, capacity: 5, createdAt: '2026-01-01T00:00:00Z' },
    ]
    const joined = room({
      code: 'RUI', mode: '10+5', host: false, public: true, members: [member('rui', 'Rui', { host: true }), member('user', 'Lia')], count: 2,
    })
    const lobbyApi = stubLobby(lobby, {
      'POST /api/lobby/rooms/RUI/join': () => ({ ...lobby, room: joined }),
      'POST /api/lobby/decline': () => lobby,
    })
    history.replaceState(null, '', '/lobby')
    render(<App/>)
    const open = () => screen.getByRole('region', { name: 'Mesas abertas' })
    expect(await screen.findByText('Sala de Rui')).toBeTruthy()
    expect(within(open()).getByText('10 + 5 · 1 de 2 jogadores')).toBeTruthy()
    expect(within(open()).queryByText('Sala de Cris')).toBeNull()

    fireEvent.click(gameButton('Leilão'))
    expect(within(open()).queryByText('Sala de Rui')).toBeNull()
    expect(await within(open()).findByText('Sala de Cris')).toBeTruthy()
    expect(within(open()).getByText('Padrão · 2 de 5 jogadores')).toBeTruthy()

    fireEvent.click(gameButton('Damas'))
    await within(open()).findByText('Sala de Rui')
    fireEvent.click(within(open()).getByRole('button', { name: 'Entrar' }))
    const panel = await screen.findByRole('region', { name: 'Sala de Rui' })
    expect(within(panel).getByText('Sala pública · Damas · 10 + 5')).toBeTruthy()
    expect(within(panel).getByText('O anfitrião inicia a partida; quando ele iniciar, confirme para começar.')).toBeTruthy()
    expect(within(panel).getByText('Anfitrião').closest('li')!.textContent).toContain('Rui')
    expect(within(panel).queryByRole('button', { name: 'Iniciar partida' })).toBeNull()
    expect(within(panel).getByRole('button', { name: 'Sair da sala' })).toBeTruthy()
    expect(location.pathname).toBe('/room/RUI')
    expect(screen.queryByRole('region', { name: 'Mesas abertas' })).toBeNull()

    lobbyApi.set({ ...lobby, room: { ...joined, checkDeadline: future(60) } })
    await refresh()
    const check = await screen.findByRole('region', { name: 'Confirme para começar.' })
    expect(within(check).getByText('Início da partida')).toBeTruthy()
    fireEvent.click(within(check).getByRole('button', { name: 'Recusar e sair' }))
    await screen.findByRole('heading', { name: 'Lobby de jogos' })
    expect(location.pathname).toBe('/lobby')
    expect(lobbyApi.sent).toEqual(['POST /api/lobby/rooms/RUI/join', 'POST /api/lobby/decline'])
  })
})

describe('convites', () => {
  const details = (extra: Partial<RoomDetails> = {}): RoomDetails => ({
    code: 'ABC', game: 'damas', mode: '5+3', capacity: 2, public: false, host: 'Rui', hostAvatarUrl: null,
    members: [member('rui', 'Rui', { host: true })], expiresAt: '2026-01-02T00:00:00Z', own: false, joined: false, checking: false, ...extra,
  })
  const facts = () => [...screen.getByText('Quem convida').closest('dl')!.querySelectorAll(':scope > div')].map(row => row.textContent)
  const notices = () => [...document.querySelectorAll('.invite-detail .notice')].map(n => n.textContent)

  it('retoma o convite após o login, entra na sala e joga quando o anfitrião inicia a partida', async () => {
    history.replaceState(null, '', '/invite/ABC')
    let signedIn = false, current = lobby
    let table: Match = { ...match, mode: '5+3', modeName: '5 + 3', version: 0 }
    const sent: string[] = [], bodies: unknown[] = []
    const inRoom = room({ code: 'ABC', mode: '5+3', host: false, members: [member('rui', 'Rui', { host: true }), member('user', 'Lia')], count: 2 })
    serve(async (url, init) => {
      if (url === '/api/accounts/me') return signedIn ? json(user) : new Response(null, { status: 401 })
      if (init.method === 'POST') sent.push(url)
      if (url === '/api/accounts/login') { signedIn = true; return json(user) }
      if (url === '/api/lobby') return json(current)
      if (url === '/api/lobby/rooms/ABC') return json(details(current.room ? { joined: true, members: current.room.members } : {}))
      if (url === '/api/lobby/rooms/ABC/join') { current = { ...lobby, room: inRoom }; return json(current) }
      if (url === '/api/lobby/ready') { current = { ...lobby, matchId: 'mesa' }; return json(current) }
      if (url === '/api/matches/mesa/actions') {
        bodies.push(body(init))
        table = update(table, { 0: { awaited: false }, 1: { awaited: true } }, {
          state: { board: boardWith({ 8: 'w' }), whiteToMove: false, legalMoves: [], moves: [{ path: [40, 26, 8], capture: true }] },
        })
        return json(table)
      }
      if (url === '/api/matches/mesa') return json(table)
      throw Error('sem resposta')
    })
    render(<App/>)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: user.email } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-de-teste' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    const enter = await screen.findByRole<HTMLButtonElement>('button', { name: 'Entrar na sala' })
    expect(location.pathname).toBe('/invite/ABC')
    expect(screen.getByText('Mesa privada')).toBeTruthy()
    await waitFor(() => expect(facts()).toEqual([
      'Quem convidaRRui', 'JogoDamas', 'CategoriaBlitz', 'Ritmo5 + 35 min por jogador · +3 s por lance', 'Jogadores1 de 2',
    ]))
    expect(screen.getByText(/O link vale até/)).toBeTruthy()
    expect(screen.queryByText(/ABC/)).toBeNull()
    expect(notices()).toEqual([])
    await waitFor(() => expect(enter.disabled).toBe(false))

    fireEvent.click(enter)
    const panel = await screen.findByRole('region', { name: 'Sala de Rui' })
    expect(location.pathname).toBe('/room/ABC')
    expect(within(panel).getByText('Sala privada · Damas · 5 + 3')).toBeTruthy()
    expect(within(panel).getByText('O anfitrião inicia a partida; quando ele iniciar, confirme para começar.')).toBeTruthy()

    current = { ...lobby, room: { ...inRoom, checkDeadline: future(60) } }
    await refresh()
    fireEvent.click(within(await screen.findByRole('region', { name: 'Confirme para começar.' })).getByRole('button', { name: 'Confirmar' }))
    const grid = await screen.findByRole('group', { name: /64 casas/ })
    expect(location.pathname).toBe('/match/mesa')
    expect(within(grid).getAllByRole('button')).toHaveLength(64)
    expect(within(grid).getAllByRole('button', { name: /pode mover/ }).map(b => b.getAttribute('aria-label'))).toEqual(['a3, pedra branca, pode mover'])

    fireEvent.click(within(grid).getByRole('button', { name: /^a3,/ }))
    fireEvent.click(within(grid).getByRole('button', { name: /^c5,/ }))
    expect(bodies).toHaveLength(0)
    expect(within(grid).getAllByRole('button', { name: /destino disponível/ }).map(b => b.getAttribute('aria-label')!.slice(0, 2))).toEqual(['a7', 'e7'])
    fireEvent.click(within(grid).getByRole('button', { name: /^a7,/ }))
    expect(await screen.findByRole('heading', { name: 'Vez do adversário.' })).toBeTruthy()
    expect(bodies).toEqual([{ action: { path: [40, 26, 8] }, version: 0 }])
    expect(within(grid).getByRole('button', { name: 'a7, pedra branca, último lance' })).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Lances' })).getByText('a3xc5xa7')).toBeTruthy()

    table = finished(table, [{ outcome: 'win', place: 1, score: 1.5 }, { outcome: 'loss', place: 2, score: 0.5 }])
    act(() => hub.onreconnected.mock.calls[0][0]())
    const dialog = await screen.findByRole('dialog', { name: 'Vitória' })
    expect(within(dialog).getByText('Desistência')).toBeTruthy()
    expect([...dialog.querySelectorAll('.end-points strong')].map(s => s.textContent)).toEqual(['1,5', '0,5'])
    expect([...dialog.querySelectorAll('.end-player small')].map(s => s.textContent)).toEqual(['Você', 'Pretas'])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('heading', { name: 'Vitória' })).toBeTruthy()
    expect(document.querySelector('.score-line strong')!.textContent).toBe('Lia 1,5 – 0,5 Rui')
    expect(sound.playSound.mock.calls.map(([name]) => name)).toEqual(['start', 'capture', 'end'])
    expect(sent).toEqual(['/api/accounts/login', '/api/lobby/rooms/ABC/join', '/api/lobby/ready', '/api/matches/mesa/actions'])
  })

  it('avisa quando o convite expirou e não oferece entrar', async () => {
    history.replaceState(null, '', '/invite/VELHO')
    stubLobby(lobby, {}, async url => {
      if (url === '/api/lobby/rooms/VELHO') return problem(410, 'Convite expirado.', 'Convite inválido, expirado ou já utilizado.')
      throw Error('sem resposta')
    })
    render(<App/>)
    expect((await screen.findByRole('alert')).textContent).toContain('Convite inválido, expirado ou já utilizado.')
    expect(screen.queryByRole('button', { name: 'Entrar na sala' })).toBeNull()
    expect(screen.queryByText('Quem convida')).toBeNull()
    expect(screen.queryByText(/VELHO/)).toBeNull()
    expect(screen.getByRole('link', { name: 'Voltar ao lobby' }).getAttribute('href')).toBe('/lobby')
  })

  const rui = member('rui', 'Rui', { host: true })
  it.each<[string, Partial<Lobby>, Partial<RoomDetails>, string[], boolean | null, string]>([
    ['da própria sala', { room: room({ code: 'ABC' }) },
      { own: true, joined: true, host: 'Lia', members: [member('user', 'Lia', { host: true })] },
      ['Esta é a sua sala. Compartilhe o link com outra pessoa.'], null, 'Voltar à sala'],
    ['de quem já está na sala', { room: room({ code: 'ABC', host: false }) },
      { joined: true, members: [rui, member('user', 'Lia')] }, ['Você já está nesta sala.'], null, 'Voltar à sala'],
    ['de uma sala cheia', {}, { members: [rui, member('cris', 'Cris')] }, ['A sala está cheia.'], true, 'Voltar ao lobby'],
    ['de uma sala confirmando o início', {}, { checking: true }, ['A sala está confirmando o início da partida.'], true, 'Voltar ao lobby'],
    ['de quem está na fila', { queue: ticket() }, {}, ['Ao entrar, você sai da fila.'], false, 'Voltar ao lobby'],
    ['de quem está em outra sala', { room: room() }, {}, ['Ao entrar, você sai da sua sala atual.'], false, 'Voltar ao lobby'],
    ['de quem tem uma partida em andamento', { matchId: 'mesa' }, {},
      ['Você já tem uma partida em andamento. Voltar à mesa'], true, 'Voltar ao lobby'],
  ])('avisa no convite %s', async (_, state, extra, expected, disabled, back) => {
    history.replaceState(null, '', '/invite/ABC')
    stubLobby({ ...lobby, ...state }, {}, async url => {
      if (url === '/api/lobby/rooms/ABC') return json(details(extra))
      throw Error('sem resposta')
    })
    render(<App/>)
    await screen.findByText('Quem convida')
    await waitFor(() => expect(notices()).toEqual(expected))
    const button = screen.queryByRole<HTMLButtonElement>('button', { name: 'Entrar na sala' })
    if (disabled === null) expect(button).toBeNull()
    else await waitFor(() => expect(button!.disabled).toBe(disabled))
    expect(screen.getByRole('link', { name: back }).getAttribute('href')).toBe(extra.joined ? '/room/ABC' : '/lobby')
    expect(location.pathname).toBe('/invite/ABC')
  })

  it('mostra o convite de uma sala pública de outro jogo com o formato e os lugares, e entra nela', async () => {
    catalog = () => json([damas, leilao])
    history.replaceState(null, '', '/invite/CRI')
    const cris = member('cris', 'Cris', { host: true }), dani = member('dani', 'Dani')
    const lobbyApi = stubLobby(lobby, {
      'POST /api/lobby/rooms/CRI/join': () => ({ ...lobby, room: room({
        code: 'CRI', game: 'leilao', mode: 'padrao', capacity: 5, public: true, host: false, minSeats: 3,
        members: [cris, dani, member('user', 'Lia')], count: 3,
      }) }),
    }, async url => {
      if (url === '/api/lobby/rooms/CRI') {
        return json(details({ code: 'CRI', game: 'leilao', mode: 'padrao', capacity: 5, public: true, host: 'Cris', members: [cris, dani] }))
      }
      throw Error('sem resposta')
    })
    render(<App/>)
    await screen.findByText('Quem convida')
    await waitFor(() => expect(facts()).toEqual(['Quem convidaCCris', 'JogoLeilão', 'FormatoPadrãoSem relógio', 'Jogadores2 de 5']))
    expect(screen.getByText('Sala pública')).toBeTruthy()
    expect(screen.getByText('Ao entrar, você aguarda na sala até o anfitrião iniciar a partida.')).toBeTruthy()
    expect(notices()).toEqual([])
    const enter = screen.getByRole<HTMLButtonElement>('button', { name: 'Entrar na sala' })
    await waitFor(() => expect(enter.disabled).toBe(false))

    fireEvent.click(enter)
    const panel = await screen.findByRole('region', { name: 'Sala de Cris' })
    expect(location.pathname).toBe('/room/CRI')
    expect(within(panel).getByText('Sala pública · Leilão · Padrão')).toBeTruthy()
    expect(within(panel).getByText('3 de 5')).toBeTruthy()
    expect(within(panel).getByText('2 lugares livres')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Escolha um jogo' })).toBeNull()
    expect(lobbyApi.sent).toEqual(['POST /api/lobby/rooms/CRI/join'])
  })
})

describe('mesa de Damas', () => {
  /** Rui's turn: Lia has no legal move. */
  const waiting = (extra: Partial<Match> = {}): Match =>
    update(match, { 0: { awaited: false }, 1: { awaited: true } }, { state: { ...state, whiteToMove: false, legalMoves: [] }, ...extra })
  const seatNames = () => [...document.querySelectorAll('.seat-player strong')].map(s => s.textContent)
  const seatDetails = () => [...document.querySelectorAll('.seat-player small')].map(s => s.textContent)

  it('recusa e propõe empate, mostra quem caiu com o prazo de abandono e confirma antes de sair da mesa', async () => {
    history.replaceState(null, '', '/match/mesa')
    const table = stubTable(update(waiting(), { 1: { online: false, abandonMs: 45000, drawOffered: true } }), {
      '/api/matches/mesa/draw/decline': m => update(m, { 0: { drawDeclined: true }, 1: { drawOffered: false } }),
      '/api/matches/mesa/draw': m => update(m, { 0: { drawOffered: true, drawDeclined: false } }),
      '/api/matches/mesa/resign': m => finished(m, [{ outcome: 'loss', place: 2 }, { outcome: 'win', place: 1 }]),
    })
    render(<App/>)
    const offer = await screen.findByRole('group', { name: 'Rui propôs empate.' })
    expect(screen.getByText('Mesa online / Estratégia')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Damas')
    const pill = document.querySelector('.table-tools .pill')!
    expect(pill.textContent).toBe('5 + 0')
    expect(pill.querySelector('svg')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Vez do adversário.' })).toBeTruthy()
    expect(screen.queryByText('Selecione uma peça disponível e toque na casa de destino.')).toBeNull()
    expect(within(offer).getByText('Aceitar encerra a partida empatada; recusar mantém o jogo.')).toBeTruthy()
    expect(screen.getByText(/^Rui desconectou\. Se não voltar, você vence por abandono em 0:4\d\.$/)).toBeTruthy()
    expect(seatNames()).toEqual(['Rui', 'Lia'])
    expect(seatDetails()).toEqual(['Pretas · Offline', 'Brancas · Você · Online'])
    const surface = within(screen.getByRole('region', { name: 'Mesa' }))
    expect(surface.getByRole('link', { name: 'Rui' }).getAttribute('href')).toBe('/player/rui')
    expect(surface.queryByRole('link', { name: 'Lia' })).toBeNull()

    fireEvent.click(within(offer).getByRole('button', { name: 'Recusar' }))
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Rui propôs empate.' })).toBeNull())
    const propose = screen.getByRole<HTMLButtonElement>('button', { name: 'Propor empate' })
    expect(propose.disabled).toBe(false)
    expect(screen.queryByText(/recusou o empate/)).toBeNull()

    fireEvent.click(propose)
    expect(screen.getByText('Propor empate?')).toBeTruthy()
    expect(screen.getByText('A partida termina empatada se o adversário aceitar.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByText('Sua proposta de empate aguarda resposta.')).toBeTruthy()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Propor empate' }).disabled).toBe(true)

    table.set(update(table.get(), { 0: { drawOffered: false }, 1: { drawDeclined: true } }))
    await refresh()
    expect(await screen.findByText('Rui recusou o empate.')).toBeTruthy()
    expect(screen.queryByText('Sua proposta de empate aguarda resposta.')).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Propor empate' }).disabled).toBe(true)

    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    fireEvent.click(screen.getByRole('link', { name: 'Lobby' }))
    let dialog = await screen.findByRole('dialog', { name: 'Sair da partida?' })
    expect(within(dialog).getByText('Sair agora encerrará a partida e contará como derrota por desistência.')).toBeTruthy()
    expect(location.pathname).toBe('/match/mesa')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar na partida' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    history.pushState(null, '', '/history')
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')) })
    dialog = await screen.findByRole('dialog', { name: 'Sair da partida?' })
    expect(location.pathname).toBe('/match/mesa')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar na partida' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('link', { name: 'Lobby' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Sair da partida?' })).getByRole('button', { name: 'Sair da partida' }))
    await waitFor(() => expect(location.pathname).toBe('/lobby'))
    expect(table.posts).toEqual(['/api/matches/mesa/draw/decline', '/api/matches/mesa/draw', '/api/matches/mesa/resign'])
    const after = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })

  it('não sai da mesa se a desistência falhar e permite tentar novamente', async () => {
    history.replaceState(null, '', '/match/mesa')
    let attempts = 0
    serve(async url => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(lobby)
      if (url === '/api/matches/mesa') return json(match)
      if (url === '/api/matches/mesa/resign') return ++attempts < 3 ? problem(503, 'Indisponível', 'Não foi possível desistir.') :
        json(finished(match, [{ outcome: 'loss', place: 2 }, { outcome: 'win', place: 1 }]))
      throw Error('sem resposta')
    })
    render(<App/>)
    expect(await screen.findByRole('heading', { name: 'Sua vez de jogar.' })).toBeTruthy()
    expect(screen.getByText('Selecione uma peça disponível e toque na casa de destino.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Desistir' }))
    expect(screen.getByText('Desistir desta partida?')).toBeTruthy()
    expect(screen.getByText('A vitória será do adversário.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect((await screen.findByText('Não foi possível desistir.')).closest('.Toastify__toast')).toBeTruthy()
    expect(attempts).toBe(1)
    expect(screen.getByRole('heading', { name: 'Sua vez de jogar.' })).toBeTruthy()
    expect(screen.queryByText('Desistir desta partida?')).toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Lobby' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sair da partida?' })
    const leave = within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Sair da partida' })
    fireEvent.click(leave)
    await waitFor(() => expect(attempts).toBe(2))
    await waitFor(() => expect(leave.disabled).toBe(false))
    expect(location.pathname).toBe('/match/mesa')
    expect(dialog.isConnected).toBe(true)
    expect(screen.queryByText(/PDL/)).toBeNull()

    fireEvent.click(leave)
    await waitFor(() => expect(location.pathname).toBe('/lobby'))
    expect(attempts).toBe(3)
  })

  it('reabre o resultado em Campeão sem divisão e com a perda e a penalidade individuais', async () => {
    history.replaceState(null, '', '/match/mesa')
    stubTable(finished(match, [{ outcome: 'loss', place: 2, abandoned: true }, { outcome: 'win', place: 1 }], {
      reason: 'Abandono por desconexão',
      rating: { season: 3, rank: { ...rank, league: 'Campeão', division: null, pdl: 245, shields: 3 }, pdlChange: -45, abandoned: true },
    }))
    render(<App/>)
    expect(await screen.findByRole('heading', { name: 'Derrota' })).toBeTruthy()
    expect(screen.getByText('Abandono por desconexão')).toBeTruthy()
    expect(screen.getByText('Temporada 3 · Blitz')).toBeTruthy()
    expect(screen.getByText('Campeão')).toBeTruthy()
    expect(screen.getByText('245 PDL')).toBeTruthy()
    expect(screen.getByText('-45 PDL').className).toBe('loss')
    expect(screen.getByText('Proteção contra rebaixamento: 3')).toBeTruthy()
    expect(screen.getByText('Penalidade por desconexão aplicada.')).toBeTruthy()
    expect(screen.queryByText('Somente leitura')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('.score-line')).toBeNull()
  })

  it('durante a MD5 não exibe PDL nem patente no resultado de abandono', async () => {
    history.replaceState(null, '', '/match/mesa')
    const table = stubTable(match)
    render(<App/>)
    await screen.findByRole('group', { name: /64 casas/ })
    table.set(finished(match, [{ outcome: 'loss', place: 2, abandoned: true }, { outcome: 'win', place: 1 }], {
      reason: 'Abandono por desconexão',
      rating: { season: 4, rank: { ...rank, league: null, division: null, games: 4, pdl: null }, pdlChange: null, abandoned: true },
    }))
    await refresh()
    const dialog = within(await screen.findByRole('dialog', { name: 'Derrota' }))
    expect(dialog.getByText('Abandono por desconexão')).toBeTruthy()
    expect(dialog.getByText('MD5 · 4 de 5')).toBeTruthy()
    expect(dialog.getByText('Penalidade por desconexão aplicada.')).toBeTruthy()
    expect(screen.queryByText(/PDL|Prata|Proteção contra rebaixamento/)).toBeNull()
    expect(sound.playSound.mock.calls.map(([name]) => name)).toEqual(['end'])
  })

  it('pede revanche, aguarda o adversário e entra na nova mesa com as cores invertidas e a carência do relógio', async () => {
    history.replaceState(null, '', '/match/mesa')
    const ended = finished(match, [{ outcome: 'loss', place: 2, score: 0 }, { outcome: 'win', place: 1, score: 1 }],
      { reason: 'Abandono por desconexão', canRematch: true })
    const table = stubTable(ended, { '/api/matches/mesa/rematch': m => update(m, { 0: { rematch: true } }) })
    table.tables['/api/matches/nova'] = {
      ...match, id: 'nova', seat: 1, version: 0, graceMs: 5000, state: { ...state, legalMoves: [] },
      seats: [seat(0, 'rui', 'Rui', { awaited: true }), seat(1, 'user', 'Lia')],
    }
    render(<App/>)
    expect(await screen.findByText('Abandono por desconexão')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('.score-line strong')!.textContent).toBe('Lia 0 – 1 Rui')
    fireEvent.click(screen.getByRole('button', { name: 'Revanche' }))
    expect(await screen.findByText('Revanche enviada. Aguardando Rui…')).toBeTruthy()
    expect(table.posts).toEqual(['/api/matches/mesa/rematch'])

    table.set(update(table.get(), {}, { rematchId: 'nova', canRematch: false }))
    await refresh()
    await waitFor(() => expect(location.pathname).toBe('/match/nova'))
    expect(await screen.findByText('O relógio começa em 5 s.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Vez do adversário.' })).toBeTruthy()
    expect(seatNames()).toEqual(['Rui', 'Lia'])
    expect(seatDetails()).toEqual(['Brancas · Online', 'Pretas · Você · Online'])
    expect(document.querySelector('.ranks')!.textContent).toBe('12345678')
    expect(screen.getByLabelText('Tempo das pretas: 5:00')).toBeTruthy()
    expect(screen.getByLabelText('Tempo das brancas: 5:00')).toBeTruthy()
    expect(document.querySelector('.clock.running')).toBeNull()
    expect(sound.playSound.mock.calls.map(([name]) => name)).toEqual(['start'])
  })

  it('mostra a revanche pedida pelo adversário, bloqueia o aceite quando ele sai e recusa', async () => {
    history.replaceState(null, '', '/match/mesa')
    const ended = finished(match, [{ outcome: 'draw', place: 1, score: 0.5 }, { outcome: 'draw', place: 1, score: 0.5, rematch: true }],
      { reason: 'agreement', canRematch: true })
    const table = stubTable(ended, { '/api/matches/mesa/rematch/decline': m => update(m, {}, { rematchDeclined: true, canRematch: false }) })
    const offer = () => screen.getByRole('group', { name: 'Rui quer revanche.' })
    render(<App/>)
    await screen.findByRole('group', { name: 'Rui quer revanche.' })
    expect(screen.getByRole('heading', { name: 'Empate' })).toBeTruthy()
    expect(screen.getByText('Empate por acordo')).toBeTruthy()
    expect(document.querySelector('.score-line strong')!.textContent).toBe('Lia 0,5 – 0,5 Rui')
    expect(within(offer()).getByText('As cores são invertidas na nova partida.')).toBeTruthy()
    expect(within(offer()).getByRole<HTMLButtonElement>('button', { name: 'Aceitar' }).disabled).toBe(false)

    table.set(update(table.get(), { 1: { online: false } }))
    await refresh()
    expect(await within(offer()).findByText('Rui saiu da mesa; a revanche só começa com os dois presentes.')).toBeTruthy()
    expect(within(offer()).getByRole<HTMLButtonElement>('button', { name: 'Aceitar' }).disabled).toBe(true)
    expect(within(offer()).getByRole<HTMLButtonElement>('button', { name: 'Recusar' }).disabled).toBe(false)

    fireEvent.click(within(offer()).getByRole('button', { name: 'Recusar' }))
    expect(await screen.findByText('Revanche recusada.')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Rui quer revanche.' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Revanche' })).toBeNull()
    expect(table.posts).toEqual(['/api/matches/mesa/rematch/decline'])
  })

  it('preserva o contêiner global ao fechar o modal durante o pedido de revanche', async () => {
    history.replaceState(null, '', '/match/mesa')
    let current = match
    let finish!: (response: Response) => void
    let attempts = 0
    serve(async (url, init) => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(lobby)
      if (url === '/api/matches/mesa/rematch' && init.method === 'POST') {
        if (++attempts === 1) return problem(409, 'Revanche indisponível.', 'Não foi possível pedir revanche.')
        return new Promise<Response>(resolve => { finish = resolve })
      }
      if (url === '/api/matches/mesa') return json(current)
      throw Error('sem resposta')
    })
    render(<App/>)
    await screen.findByRole('group', { name: /64 casas/ })
    current = finished(match, [{ outcome: 'win', place: 1, score: 1 }, { outcome: 'loss', place: 2, score: 0 }],
      { canRematch: true, rating: { season: 1, rank, pdlChange: 23, abandoned: false } })
    await refresh()
    const dialog = await screen.findByRole('dialog', { name: 'Vitória' })
    expect(within(dialog).getByText('+23 PDL').className).toBe('gain')
    expect(within(dialog).getByText('Prata 3')).toBeTruthy()
    expect(within(dialog).getByText('45 PDL')).toBeTruthy()
    expect(within(dialog).queryByText(/Penalidade/)).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revanche' }))
    const message = await within(dialog).findByText('Não foi possível pedir revanche.')
    expect(message.closest('.Toastify__toast')).toBeTruthy()
    const layer = message.closest('.notification-layer')
    expect(layer).toBeTruthy()
    expect(document.querySelectorAll('.Toastify')).toHaveLength(1)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revanche' }))
    await waitFor(() => expect(finish).toBeTypeOf('function'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    await act(async () => finish(problem(409, 'Revanche indisponível.', 'A revanche expirou.')))
    const expired = await screen.findByText('A revanche expirou.')
    expect(expired.closest('.Toastify__toast')).toBeTruthy()
    expect(expired.closest('.notification-layer')).toBe(layer)
    expect(expired.closest('dialog')).toBeNull()
    expect(screen.getByText('Não foi possível pedir revanche.').closest('.notification-layer')).toBe(layer)
    expect(attempts).toBe(2)
  })

  it('esconde os relógios na partida sem limite de tempo', async () => {
    history.replaceState(null, '', '/match/mesa')
    stubTable({ ...match, mode: 'sem-limite', modeName: 'Sem limite', seats: match.seats.map(s => ({ ...s, clockMs: null })) })
    render(<App/>)
    await screen.findByRole('group', { name: /64 casas/ })
    const pill = document.querySelector('.table-tools .pill')!
    expect(pill.textContent).toBe('Sem limite')
    expect(pill.querySelector('svg')).toBeNull()
    expect(document.querySelector('.clock')).toBeNull()
    expect(document.querySelectorAll('.seat')).toHaveLength(2)
  })

  it('mantém a situação da mesa de um jogo que esta versão do site não conhece', async () => {
    catalog = () => json([damas, xadrez])
    history.replaceState(null, '', '/match/mesa')
    stubTable({ ...match, game: 'xadrez', gameName: 'Xadrez', state: {} })
    render(<App/>)
    expect((await screen.findByRole('alert')).textContent)
      .toBe('Esta versão do site não sabe exibir a mesa de Xadrez. Atualize a página para carregar a versão mais recente.')
    expect(screen.getByText('Mesa online')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Xadrez')
    expect(screen.getByRole('heading', { name: 'Sua vez de jogar.' })).toBeTruthy()
    expect(screen.queryByText('Selecione uma peça disponível e toque na casa de destino.')).toBeNull()
    expect(document.querySelector('.seat')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Desistir' }))
    expect(screen.getByText('A vitória será do adversário.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(screen.queryByText('Desistir desta partida?')).toBeNull()
    expect(screen.getByRole('button', { name: 'Propor empate' })).toBeTruthy()
  })
})

describe('Dixit', () => {
  const mode: GameMode = { ...auctionMode, id: 'casual', name: 'Casual sem relógio · 30 pts', targetScore: 30, maxSeats: 8 }
  const phaseClock = '90 s para narrar · 60 s para escolher · 45 s para votar'
  const game: GameInfo = { id: 'dixit', name: 'Dixit', modeLabel: 'Modo', agreedDraws: true, favorite: false, categories: ['Geral'],
    modes: [mode,
      { ...mode, id: 'casual-tempo', phaseClock, name: 'Casual com relógio · 30 pts' },
      { ...mode, id: 'ranqueada', category: 'Geral', name: 'Ranqueada sem relógio · 30 pts' },
      { ...mode, id: 'ranqueada-tempo', category: 'Geral', phaseClock, name: 'Ranqueada com relógio · 30 pts' },
    ].flatMap(m => [m, { ...m, id: `${m.id}-45`, targetScore: 45, baseModeId: m.id, name: m.name.replace('30', '45') }]) }
  const state: DixitState = { round: 1, phase: 'play', narrator: 1, clue: 'A lua', hand: [3, 5, 7, 9, 11, 13, 15],
    submitted: 1, table: [], own: [], scores: [0, 0, 0], targetScore: 30, late: [], ballot: null, vote: null,
    boardSeed: 43, colors: [0, 2, 5], colorEndsAt: null, deal: null, reveal: null, history: [], previous: null,
    handCounts: [7, 6, 7], plays: [{ seat: 1, at: '2025-12-31T23:59:55Z', count: 1 }], deckCount: 63, discardCount: 0 }
  const table: Match = { ...auctionMatch, id: 'dx', game: game.id, gameName: game.name, mode: mode.id, modeName: mode.name,
    seats: auctionMatch.seats.slice(0, 3).map(s => ({ ...s, awaited: s.seat !== 1 })), voteOnAbandonment: true, agreedDraws: true, state }
  // The table is a lazy chunk (src/games/dixit/client.ts) whose first import takes seconds under load. Loaded here, that
  // time no longer runs down the clocks or the default waits of whichever test happens to render the table first.
  beforeAll(async () => { await import('../src/games/dixit/Table') })
  beforeEach(() => { catalog = () => json([damas, game]); history.replaceState(null, '', '/match/dx') })

  it('mantém o Dixit em destaque no início e prioriza os favoritos na lista de jogos', async () => {
    history.replaceState(null, '', '/')
    catalog = () => json([damas, game, { ...leilao, favorite: true }])
    stubLobby(lobby)
    render(<App/>)
    const spotlight = within(await screen.findByRole('region', { name: 'Jogo em destaque' }))
    expect(spotlight.getByRole('heading', { name: 'Dixit' })).toBeTruthy()
    const shelf = within(screen.getByRole('region', { name: 'Escolha seu jogo' }))
    expect(shelf.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual(['Leilão', 'Damas', 'Dixit'])
    fireEvent.click(spotlight.getByRole('button', { name: 'Como jogar', expanded: false }))
    expect(spotlight.getByText(/O primeiro narrador é sorteado/).hidden).toBe(false)
    fireEvent.click(spotlight.getByRole('link', { name: 'Jogar Dixit' }))
    expect(await screen.findByRole('button', { name: 'Dixit', pressed: true })).toBeTruthy()
  })

  it('preserva a escolha do destaque para quem precisa entrar na conta antes de jogar', async () => {
    history.replaceState(null, '', '/')
    serve(async url => {
      if (url === '/api/accounts/me') return new Response(null, { status: 401 })
      if (url === '/api/accounts/login') return json(user)
      if (url === '/api/lobby') return json(lobby)
      throw Error('sem resposta')
    })
    render(<App/>)
    fireEvent.click(await screen.findByRole('link', { name: 'Jogar Dixit' }))
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: user.email } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'Senha-de-teste1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('button', { name: 'Dixit', pressed: true })).toBeTruthy()
    expect(location.pathname + location.search).toBe('/lobby?game=dixit')
  })

  it('alterna ranking e relógio independentemente, mantendo lugares e meta da sala', async () => {
    history.replaceState(null, '', '/lobby?game=dixit')
    const { sent } = stubLobby(lobby, { 'POST /api/lobby/rooms': () => lobby })
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Criar sala' }))
    let options = within(await screen.findByRole('dialog', { name: 'Sala personalizada' }))
    const target = options.getByRole<HTMLSelectElement>('combobox', { name: 'Meta de pontos' })
    expect(target.value).toBe('30')
    fireEvent.change(target, { target: { value: '45' } })
    fireEvent.change(options.getByLabelText('Lugares'), { target: { value: '5' } })
    fireEvent.click(options.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getAllByRole('switch')).toHaveLength(2)
    const rank = screen.getByRole('switch', { name: 'Ranqueada', checked: false })
    const clock = screen.getByRole('switch', { name: 'Relógio', checked: false })
    fireEvent.click(rank)
    expect(screen.getByText('Ranqueada sem relógio · 30 pts')).toBeTruthy()
    fireEvent.click(clock)
    expect(screen.getByText('Ranqueada com relógio · 30 pts')).toBeTruthy()
    expect(screen.getByText(phaseClock)).toBeTruthy()
    fireEvent.click(rank)
    expect(screen.getByText('Casual com relógio · 30 pts')).toBeTruthy()
    expect(clock.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Criar sala' }))
    options = within(await screen.findByRole('dialog', { name: 'Sala personalizada' }))
    expect(options.getByRole<HTMLSelectElement>('combobox', { name: 'Meta de pontos' }).value).toBe('45')
    expect(options.getByLabelText<HTMLSelectElement>('Lugares').value).toBe('5')
    fireEvent.click(options.getByRole('button', { name: 'Criar sala' }))
    await waitFor(() => expect(sent).toEqual(['POST /api/lobby/rooms {"game":"dixit","mode":"casual-tempo-45","seats":5,"public":false}']))
  })

  it('restaura as opções do último modo e trava a escolha na fila de 30 pontos', async () => {
    history.replaceState(null, '', '/lobby')
    const { sent } = stubLobby({ ...lobby, last: { game: 'dixit', mode: 'ranqueada-tempo-45' } }, {
      'POST /api/lobby/queue': (_, value) => ({ ...lobby, queue: ticket(value.mode, value.game) }),
    })
    render(<App/>)
    expect(await screen.findAllByRole('switch', { checked: true })).toHaveLength(2)
    fireEvent.click(gameButton('Damas'))
    expect(checked()).toBe('5+0')
    fireEvent.click(gameButton('Dixit'))
    fireEvent.click(gameButton('Criar sala'))
    const options = await screen.findByRole('dialog', { name: 'Sala personalizada' })
    fireEvent.change(within(options).getByLabelText('Meta de pontos'), { target: { value: '45' } })
    fireEvent.click(within(options).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(gameButton('Buscar partida'))
    await screen.findByText('Procurando jogadores…')
    expect(sent).toEqual(['POST /api/lobby/queue {"game":"dixit","mode":"ranqueada-tempo"}'])
    expect(screen.getAllByRole<HTMLButtonElement>('switch').every(b => b.disabled)).toBe(true)
    expect(gameButton('Damas').disabled).toBe(true)
  })

  it('mostra escolhas simultâneas e permite trocar de pino mesmo com todos prontos', async () => {
    const colors = { ...state, phase: 'colors', colors: [0, 1, null], colorEndsAt: '2026-01-01T00:00:30Z',
      clue: null, hand: [], handCounts: [0, 0, 0], deckCount: 84, plays: [], submitted: 0 }
    const { bodies } = stubTable({ ...table, seat: 2, state: colors }, {
      '/api/matches/dx/actions': (m, body) => update(m, {}, { state: { ...colors, colors: [0, 1, body.action.color] } }),
    })
    render(<App/>)
    expect((await screen.findByRole<HTMLButtonElement>('button', { name: 'Coral · Lia' }, { timeout: 5000 })).disabled).toBe(true)
    expect(document.querySelector('.dx-south .dx-name')?.textContent).toBe('Cris')
    fireEvent.click(gameButton('Azul'))
    await screen.findByRole('button', { name: 'Azul · sua cor', pressed: true })
    fireEvent.click(gameButton('Menta'))
    await screen.findByRole('button', { name: 'Menta · sua cor', pressed: true })
    expect(gameButton('Azul').disabled).toBe(false)
    expect(screen.getByRole('timer').textContent).toMatch(/^(29|30) s$/)
    expect(bodies).toEqual([{ action: { kind: 'color', color: 3 } }, { action: { kind: 'color', color: 2 } }])
  })

  it('abre a carta do narrador com o campo de pista e só mostra os versos das outras mãos', async () => {
    const clue = { ...state, phase: 'clue', narrator: 0, clue: null, submitted: 0, handCounts: [7, 7, 7], plays: [] }
    const { bodies } = stubTable({ ...table, state: clue }, {
      '/api/matches/dx/actions': m => update(m, { 0: { awaited: false } }, { state: { ...state, narrator: 0, own: [3], hand: state.hand.slice(1) } }),
    })
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Carta 1' }))
    const backs = [...document.querySelectorAll<HTMLImageElement>('.dx-opponent img')]
    expect(backs).toHaveLength(14)
    expect(backs.every(img => img.src.includes('verso.jpg'))).toBe(true)
    const dialog = within(screen.getByRole('dialog', { name: 'Dar uma pista' }))
    expect(dialog.getByAltText('Sua carta escolhida')).toBeTruthy()
    expect(gameButton('Enviar pista').disabled).toBe(true)
    fireEvent.change(dialog.getByLabelText('Sua pista'), { target: { value: ' A lua ' } })
    fireEvent.click(gameButton('Enviar pista'))
    await screen.findByText('Aguardando as outras cartas.')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(bodies).toEqual([{ action: { kind: 'clue', cards: [3], clue: 'A lua' }, version: 7 }])
  })

  it('o OK é local, não reinicia o relógio e não reaparece a cada atualização', async () => {
    const api = stubTable(update(table, { 0: { clockMs: 60000 } }))
    render(<App/>)
    const dialog = await screen.findByRole('dialog', { name: '“A lua”' })
    expect(within(dialog).getByRole('timer').textContent).toBe('1:00')
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }))
    api.set(update(table, { 0: { clockMs: 53000 } }, { serverNow: '2026-01-01T00:00:07Z' }))
    refresh()
    await waitFor(() => expect(screen.getByRole('timer').textContent).toBe('0:53'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: '“A lua”' })).toBeTruthy()
    expect(api.posts).toEqual([])
  })

  it('joga duas cartas, bloqueia os próprios votos e oferece desistência coletiva', async () => {
    const { bodies } = stubTable(table, {
      '/api/matches/dx/actions': m => update(m, {}, { state: { ...state, phase: 'vote', own: [3, 7], table: [7, 6, 3, 2, 1],
        submitted: 5, hand: [5, 9, 11, 13, 15], handCounts: [5, 6, 5] } }),
    })
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }))
    fireEvent.click(gameButton('Carta 1'))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Enviar cartas (1/2)' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Carta 3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar cartas (2/2)' }))
    const own = await screen.findAllByRole<HTMLButtonElement>('button', { name: /· Sua carta/ })
    expect(own.map(b => b.disabled)).toEqual([true, true])
    fireEvent.click(screen.getByRole('button', { name: 'Carta 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar voto' }))
    const clueAt = state.plays[0].at
    await waitFor(() => expect(bodies).toEqual([{ action: { kind: 'play', cards: [3, 7], clueAt } }, { action: { kind: 'vote', card: 6, clueAt } }]))
    expect(screen.queryByRole('button', { name: 'Desistir' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Propor desistência coletiva' })).toBeTruthy()
  })

  it('recebe a votação de desistência acima da mesa e mantém a seleção de cartas ao recusar', async () => {
    const api = stubTable(table, {
      '/api/matches/dx/draw/decline': m => update(m, { 0: { drawDeclined: true }, 1: { drawOffered: false } }),
    })
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }, { timeout: 5000 }))
    fireEvent.click(gameButton('Carta 1'))
    api.set(update(api.get(), { 1: { drawOffered: true } }))
    await refresh()
    const offer = await screen.findByRole('group', { name: 'Rui propôs desistência coletiva.' })
    expect(offer.compareDocumentPosition(gameButton('Ampliar tabuleiro')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(gameButton('Sair da partida').closest('.dx-controls')).toBeTruthy()
    fireEvent.click(within(offer).getByRole('button', { name: 'Recusar' }))
    await waitFor(() => expect(offer.isConnected).toBe(false))
    expect(gameButton('Carta 1').getAttribute('aria-pressed')).toBe('true')
    expect(api.posts).toEqual(['/api/matches/dx/draw/decline'])
  })

  it('move só o pedido de revanche recebido para cima do tabuleiro até o jogador responder', async () => {
    const ended = finished(table, [{}, {}, { online: true }], { state: { ...state, phase: 'end', hand: [] }, canRematch: true })
    const api = stubTable(ended, {
      '/api/matches/dx/rematch': m => update(m, { 0: { rematch: true } }),
    })
    render(<App/>)
    expect((await screen.findByRole('button', { name: 'Revanche' }, { timeout: 5000 })).closest('.dx-controls')).toBeTruthy()
    api.set(update(ended, { 1: { rematch: true } }))
    await refresh()
    const offer = await screen.findByRole('group', { name: 'Rui quer revanche.' })
    expect(offer.compareDocumentPosition(gameButton('Ampliar tabuleiro')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(within(offer).getByRole('button', { name: 'Aceitar' }))
    await screen.findByText('Revanche enviada. Aguardando Cris…')
    expect(offer.isConnected).toBe(false)
    expect(api.posts).toEqual(['/api/matches/dx/rematch'])
  })

  it('abre o aviso de abandono sem permitir confirmar antes dos 15 segundos', async () => {
    const delayed = { ...state, late: [{ target: 2, retryAt: null, confirmAt: null }] }
    const { bodies } = stubTable({ ...table, state: delayed }, {
      '/api/matches/dx/actions': m => update(m, {}, { state: { ...delayed, late: [{ target: 2, retryAt: null, confirmAt: '2026-01-01T00:00:15Z' }] } }),
    })
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Propor eliminação de Cris' }))
    const dialog = await screen.findByRole('dialog', { name: 'Propor eliminação de Cris?' })
    expect(within(dialog).getByRole<HTMLButtonElement>('button', { name: /Abrir votação/ }).disabled).toBe(true)
    expect(bodies).toEqual([{ action: { kind: 'warn', target: 2 }, version: 7 }])
  })

  it('respeita a contagem na reconexão e celebra os primeiros sem cobrir a mesa com o diálogo genérico', async () => {
    const result = { round: 1, clue: 'A lua', narrator: 1, gains: [5, 4, 0], bonuses: [1, 0, 0], votes: [6, null, 7],
      cards: [7, 6, 3, 2, 1].map((card, i) => ({ card, owner: [0, 1, 0, 2, 2][i] })) }
    const revealing = { ...state, phase: 'reveal', previous: result, history: [result], scores: [5, 4, 0],
      submitted: 5, table: result.cards.map(c => c.card), reveal: { order: [0, 2], intervalMs: 750,
        startedAt: '2026-01-01T00:00:00Z', resultsAt: '2026-01-01T00:00:01.500Z', endsAt: '2026-01-01T00:00:11.500Z' } }
    const api = stubTable({ ...table, state: revealing, serverNow: '2026-01-01T00:00:00.800Z' })
    render(<App/>)
    await screen.findByText('Lia votou na carta 2.')
    expect(screen.queryByRole('timer')).toBeNull()
    expect(screen.queryByText('4 por narração')).toBeNull()
    api.set(update(api.get(), {}, { serverNow: '2026-01-01T00:00:01.500Z' }))
    refresh()
    expect((await screen.findByRole('timer')).textContent).toBe('10 s')
    expect(screen.getByText('4 por acerto + 1 por voto')).toBeTruthy()
    expect(screen.getByLabelText('Cris votou na carta 1')).toBeTruthy()
    api.set(finished(api.get(), [{ place: 1, outcome: 'win' }, { place: 1, outcome: 'win' }, { place: 3, outcome: 'loss' }], {
      state: { ...revealing, phase: 'end', hand: [], scores: [33, 31, 18] }, serverNow: '2026-01-01T00:00:03.000Z', canRematch: true,
    }))
    refresh()
    await screen.findByRole('heading', { name: 'Lia e Rui' })
    expect(document.querySelectorAll('.dx-jump')).toHaveLength(2)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Revanche' })).toBeTruthy()
  })
})

describe('mesa de um jogo com vários jogadores', () => {
  const seatDetails = () => [...document.querySelectorAll('.seat-player small')].map(s => s.textContent)

  it('mostra quem está na vez, quem caiu, envia a ação do jogo e sai da mesa por desistência sem encerrar a partida', async () => {
    catalog = () => json([damas, leilao])
    history.replaceState(null, '', '/match/leilao-1')
    const table = stubTable(auctionMatch, {
      '/api/matches/leilao-1/actions': m => update(m, {}),
      '/api/matches/leilao-1/resign': m => update(m, { 0: { left: true, place: 4, outcome: 'loss' } }),
    })
    render(<App/>)
    expect(await screen.findByRole('heading', { name: 'Vez de Rui e Cris.' })).toBeTruthy()
    expect(screen.getByText('Mesa online / Leilão')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Leilão')
    const pill = document.querySelector('.table-tools .pill')!
    expect(pill.textContent).toBe('Padrão')
    expect(pill.querySelector('svg')).toBeNull()
    expect(screen.getByText(/^Cris desconectou\. Se não voltar, sai da partida por abandono em 0:[23]\d\.$/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Propor empate' })).toBeNull()
    expect(document.querySelectorAll('.seat')).toHaveLength(4)
    expect(document.querySelectorAll('.seat.active')).toHaveLength(2)
    expect(document.querySelector('.seat-icon')).toBeNull()
    expect(document.querySelector('.clock')).toBeNull()
    expect(seatDetails()).toEqual(['Você · Online', 'Online', 'Offline', 'Online'])

    fireEvent.click(screen.getByRole('button', { name: 'Dar lance' }))
    await waitFor(() => expect(table.bodies).toEqual([{ action: { bid: 1 }, version: 7 }]))

    fireEvent.click(screen.getByRole('button', { name: 'Desistir' }))
    expect(screen.getByText('Você ficará em último lugar e a partida seguirá sem você.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    fireEvent.click(screen.getByRole('link', { name: 'Lobby' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sair da partida?' })
    expect(within(dialog).getByText('Sair agora contará como desistência: você ficará em último lugar e a partida seguirá sem você.')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sair da partida' }))
    await waitFor(() => expect(location.pathname).toBe('/lobby'))
    expect(table.posts).toEqual(['/api/matches/leilao-1/actions', '/api/matches/leilao-1/resign'])
  })

  it('ao fim mostra a classificação com os pontos e espera todos os presentes para a revanche', async () => {
    catalog = () => json([damas, leilao])
    history.replaceState(null, '', '/match/leilao-1')
    const table = stubTable(auctionMatch, { '/api/matches/leilao-1/rematch': m => update(m, { 0: { rematch: true } }) })
    render(<App/>)
    await screen.findByRole('heading', { name: 'Vez de Rui e Cris.' })
    table.set(finished(auctionMatch, [
      { outcome: 'loss', place: 2, score: 12 }, { outcome: 'win', place: 1, score: 20, rematch: true },
      { outcome: 'loss', place: 4, score: 0, left: true, abandoned: true }, { outcome: 'loss', place: 3, score: 7.5 },
    ], { reason: 'Fim do leilão', canRematch: true }))
    await refresh()
    const dialog = await screen.findByRole('dialog', { name: '2º lugar' })
    expect(within(dialog).getByText('Fim do leilão')).toBeTruthy()
    expect([...dialog.querySelectorAll('.end-standing')].map(row => [
      row.querySelector('.end-place')!.textContent, row.querySelector('.end-standing-name strong')!.textContent,
      row.querySelector('.end-standing-points')!.textContent,
    ])).toEqual([['1º', 'Rui', '20'], ['2º', 'Lia', '12'], ['3º', 'Dani', '7,5'], ['4º', 'Cris', '0']])
    expect(dialog.querySelector('.end-players')).toBeNull()
    expect(dialog.querySelector('.seat-icon')).toBeNull()
    expect(within(dialog).getByRole('link', { name: 'Rui' }).getAttribute('href')).toBe('/player/rui')
    expect(document.querySelector('.score-line strong')!.textContent).toBe('Lia 12 · Rui 20 · Cris 0 · Dani 7,5')
    expect(document.querySelector('.move-panel h2')!.textContent).toBe('2º lugar')

    const offer = within(within(dialog).getByRole('group', { name: 'Rui quer revanche.' }))
    expect(offer.getByText('Cris saiu da mesa; a revanche só começa com todos presentes.')).toBeTruthy()
    fireEvent.click(offer.getByRole('button', { name: 'Aceitar' }))
    expect(await within(dialog).findByText('Revanche enviada. Aguardando Cris e Dani…')).toBeTruthy()
    expect(table.posts).toEqual(['/api/matches/leilao-1/rematch'])
    expect(sound.playSound.mock.calls.map(([name]) => name)).toEqual(['end'])
  })

  it('mostra a quem não jogou só o resultado, sem presença, revanche ou diálogo', async () => {
    catalog = () => json([damas, leilao])
    history.replaceState(null, '', '/match/leilao-1')
    stubTable(finished({ ...auctionMatch, seat: null }, [
      { outcome: 'loss', place: 3, score: 4 }, { outcome: 'win', place: 1, score: 20 },
      { outcome: 'loss', place: 4, score: 0 }, { outcome: 'win', place: 1, score: 20 },
    ], { reason: null, canRematch: true }))
    render(<App/>)
    expect(await screen.findByRole('heading', { name: 'Vitória de Rui e Dani' })).toBeTruthy()
    expect(screen.getByText('Somente leitura')).toBeTruthy()
    expect(screen.getByText('Resultado confirmado pelo servidor.')).toBeTruthy()
    expect(document.querySelector('.score-line strong')!.textContent).toBe('Lia 4 · Rui 20 · Cris 0 · Dani 20')
    expect(seatDetails()).toEqual(['', '', '', ''])
    expect(within(screen.getByRole('region', { name: 'Mesa' })).getAllByRole('link').map(a => a.textContent)).toEqual(['Lia', 'Rui', 'Cris', 'Dani'])
    expect(screen.queryByRole('button', { name: 'Revanche' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Dar lance' }).disabled).toBe(true)
  })
})

describe('ranking', () => {
  const standings = (items: Standings['items'] = [], extra: Partial<Standings> = {}): Standings =>
    ({ season, game: 'damas', categories: damas.categories, hasNext: false, items, ...extra })
  const row = (position: number, id: string, name: string, extra: Partial<Rank> = {}) => ({ position, id, name, avatarUrl: null, rank: { ...rank, ...extra } })
  const playerRatings = (game = 'damas', category = 'Blitz', games = 2): PlayerRanks =>
    ({ season, game, ranks: [{ ...rank, category, games, league: null, division: null, pdl: null }] })
  const pressed = (group: string) => within(screen.getByRole('group', { name: group })).getAllByRole('button')
    .map(b => [b.textContent, b.getAttribute('aria-pressed')])

  it('abre na primeira categoria jogável, troca de categoria e não oferece configurações a uma conta comum', async () => {
    history.replaceState(null, '', '/ranking')
    const fetcher = stubLobby(lobby, {}, async url => {
      if (url === '/api/games/damas/ranking?category=Blitz&page=1') return json(standings([row(1, 'rui', 'Rui')]))
      if (url === '/api/games/damas/ranking?category=R%C3%A1pidas&page=1') return json(standings())
      if (url === '/api/players/user/ratings/damas') return json(playerRatings())
      throw Error('sem resposta')
    }).fetcher
    render(<App/>)
    expect((await screen.findByRole('link', { name: 'Rui' })).getAttribute('href')).toBe('/player/rui')
    expect(screen.getByRole('heading', { name: 'Damas · Temporada 1' })).toBeTruthy()
    expect(screen.getByText('1º')).toBeTruthy()
    expect(screen.getByText('Prata 3')).toBeTruthy()
    expect(screen.getByText('45 PDL')).toBeTruthy()
    expect(await screen.findByText('2 de 5 partidas classificatórias')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Jogar classificatórias' }).getAttribute('href'))
      .toBe('/lobby?game=damas&category=Blitz')
    expect(pressed('Categoria')).toEqual([['Bullet', 'false'], ['Blitz', 'true'], ['Rápidas', 'false'], ['Clássicas', 'false']])
    expect(screen.queryByRole('group', { name: 'Jogo' })).toBeNull()
    expect(screen.queryByText(/^Até /)).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Paginação do ranking' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Configurações da temporada' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Rápidas' }))
    expect(await screen.findByText('Ainda não há jogadores classificados em Rápidas.')).toBeTruthy()
    expect(screen.queryByText('45 PDL')).toBeNull()
    expect(pressed('Categoria')).toEqual([['Bullet', 'false'], ['Blitz', 'false'], ['Rápidas', 'true'], ['Clássicas', 'false']])
    expect(fetcher.mock.calls.some(([url]) => String(url).includes('category=Bullet'))).toBe(false)
  })

  it('repete a página que falhou, reinicia na primeira por categoria e ignora resposta antiga', async () => {
    history.replaceState(null, '', '/ranking')
    let retry = false, delayed = false
    let finish!: (response: Response) => void
    stubLobby(lobby, {}, async url => {
      if (url === '/api/games/damas/ranking?category=Blitz&page=1') return json(standings([row(1, 'rui', 'Rui')], { hasNext: true, season: { ...season, endsOn: '2027-01-31' } }))
      if (url === '/api/games/damas/ranking?category=Blitz&page=2') {
        if (!retry) return problem(503, 'Indisponível', 'Ranking indisponível.')
        if (delayed) return new Promise<Response>(resolve => { finish = resolve })
        return json(standings([row(21, 'isa', 'Isa', { seriesWins: 1, seriesLosses: 1, pdl: null })]))
      }
      if (url === '/api/games/damas/ranking?category=R%C3%A1pidas&page=1') return json(standings())
      if (url === '/api/players/user/ratings/damas') return json(playerRatings())
      throw Error('sem resposta')
    })
    render(<App/>)
    const next = await screen.findByRole('button', { name: 'Próxima' })
    expect(screen.getByText('Até 31/01/2027')).toBeTruthy()
    expect(screen.getByText('Página 1')).toBeTruthy()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Anterior' }).disabled).toBe(true)
    fireEvent.click(next)
    await screen.findByText(/Ranking indisponível/)
    retry = true
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await screen.findByText('21º')
    expect(screen.getByText('Página 2')).toBeTruthy()
    expect(screen.getByText('MD3 · 1 × 1')).toBeTruthy()
    expect(screen.queryByText(/PDL/)).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Próxima' }).disabled).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Anterior' }).disabled).toBe(false)
    delayed = true
    act(() => window.dispatchEvent(new Event('focus')))
    fireEvent.click(screen.getByRole('button', { name: 'Rápidas' }))
    await screen.findByText('Ainda não há jogadores classificados em Rápidas.')
    await act(async () => finish(json(standings([row(1, 'rui', 'Rui')]))))
    expect(screen.queryByRole('link', { name: 'Rui' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Paginação do ranking' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Rápidas' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('não consulta nem permite administrar temporadas abrindo a URL sem permissão', async () => {
    history.replaceState(null, '', '/settings')
    const { fetcher } = stubLobby(lobby)
    render(<App/>)
    await screen.findByRole('heading', { name: 'Caminho não encontrado.' })
    expect(fetcher.mock.calls.some(([url]) => String(url).startsWith('/api/seasons'))).toBe(false)
    expect(screen.queryByRole('button', { name: 'Iniciar temporada' })).toBeNull()
  })

  it('permite ao admin iniciar sem data de fim e programar a virada depois', async () => {
    history.replaceState(null, '', '/ranking')
    const commands: string[] = []
    serve(async (url, init) => {
      if (url === '/api/accounts/me') return json({ ...user, isAdmin: true })
      if (url === '/api/lobby') return json(lobby)
      if (url.startsWith('/api/games/damas/ranking?')) return json(standings([], { season: null }))
      if (url === '/api/seasons/current') return json({ season: null, today: '2026-12-15' })
      commands.push(`${init.method} ${url}`)
      if (url === '/api/seasons') return json(season)
      if (url === '/api/seasons/1/end') return json({ ...season, ...body(init) })
      throw Error('sem resposta')
    })
    render(<App/>)
    expect(await screen.findByText('A primeira temporada ainda não começou. Por enquanto, as partidas não valem pontos.')).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Configurações da temporada' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Iniciar temporada' }))
    const date = await screen.findByLabelText<HTMLInputElement>('Último dia da temporada')
    expect(screen.getByText(/Sem data de término definida\./)).toBeTruthy()
    expect(date.min).toBe('2026-12-15')
    fireEvent.change(date, { target: { value: '2027-01-31' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar data' }))
    expect(await screen.findByText(/Fim em 31\/01\/2027/)).toBeTruthy()
    expect(commands).toEqual(['POST /api/seasons', 'PUT /api/seasons/1/end'])
  })

  it('abre no jogo pedido pela URL, com a categoria única dele, e troca de jogo pelos botões', async () => {
    catalog = () => json([damas, { ...leilao, categories: ['Geral'] }])
    history.replaceState(null, '', '/ranking?game=leilao')
    stubLobby(lobby, {}, async url => {
      if (url === '/api/players/user/ratings/leilao') return json(playerRatings('leilao', 'Geral', 8))
      if (url === '/api/players/user/ratings/damas') return json(playerRatings())
      if (url === '/api/games/leilao/ranking?category=Geral&page=1') {
        return json(standings([row(1, 'dani', 'Dani', { category: 'Geral', league: 'Ouro', division: 1, pdl: 12 })], { game: 'leilao', categories: ['Geral'] }))
      }
      if (url === '/api/games/damas/ranking?category=Blitz&page=1') return json(standings([row(1, 'rui', 'Rui')]))
      throw Error('sem resposta')
    })
    render(<App/>)
    expect(await screen.findByRole('link', { name: 'Dani' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Leilão · Temporada 1' })).toBeTruthy()
    expect(screen.getByText('Ouro 1')).toBeTruthy()
    expect(pressed('Jogo')).toEqual([['Damas', 'false'], ['Leilão', 'true']])
    expect(pressed('Categoria')).toEqual([['Geral', 'true']])

    fireEvent.click(screen.getByRole('button', { name: 'Damas' }))
    expect(await screen.findByRole('link', { name: 'Rui' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Damas · Temporada 1' })).toBeTruthy()
    expect(pressed('Jogo')).toEqual([['Damas', 'true'], ['Leilão', 'false']])
    expect(screen.getByRole('button', { name: 'Blitz' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('avisa quando nenhum jogo tem ranking', async () => {
    catalog = () => json([leilao])
    history.replaceState(null, '', '/ranking?game=leilao')
    const { fetcher } = stubLobby(lobby)
    render(<App/>)
    expect(await screen.findByText('Nenhum jogo tem ranking no momento.')).toBeTruthy()
    expect(fetcher.mock.calls.some(([url]) => String(url).includes('/ranking?'))).toBe(false)
  })

  it('abre o lobby na categoria indicada pelo progresso classificatório', async () => {
    history.replaceState(null, '', '/lobby?game=damas&category=Cl%C3%A1ssicas')
    stubLobby(lobby)
    render(<App/>)
    await screen.findByRole('button', { name: 'Criar sala' })
    expect(document.querySelector('.rhythm.selected')?.textContent).toContain('Sem limite')
  })
})

describe('perfis e histórico', () => {
  const rows = (section: HTMLElement) => [...section.querySelectorAll('.history-item')].map(item => [
    item.querySelector('.history-player strong')!.textContent, item.querySelector('.history-player small')!.textContent!.replace(/ · [\d/]+,? [\d:]+$/, ''),
    item.querySelector('.history-result')!.textContent, item.querySelector('.history-result')!.className.replace(/.*history-result--/, ''),
  ])

  it('abre pelo nome do adversário o perfil público com ranking e histórico de vários jogos, filtra e assiste a uma partida', async () => {
    catalog = () => json([damas, leilao])
    history.replaceState(null, '', '/match/mesa')
    const lia = (extra: Partial<HistoryOpponent>) => opponent('user', 'Lia', { seat: 0, ...extra })
    const spectated = finished({ ...match, id: 'outra', seat: null, mode: '3+0', modeName: '3 + 0',
      seats: [seat(0, 'cris', 'Cris', { awaited: true }), seat(1, 'rui', 'Rui')] },
    [{ outcome: 'draw', place: 1, score: 0.5 }, { outcome: 'draw', place: 1, score: 0.5 }], { reason: 'agreement' })
    const fetcher = serve(async url => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(lobby)
      if (url === '/api/matches/mesa') return json(finished(match, [{ outcome: 'loss', place: 2, score: 0 }, { outcome: 'win', place: 1, score: 1 }]))
      if (url === '/api/matches/outra') return json(spectated)
      if (url === '/api/players/rui') return json({ id: 'rui', name: 'Rui', avatarUrl: null, bannerUrl: null })
      if (url === '/api/players/rui/ratings/damas') return json({ season, game: 'damas', ranks: [
        { ...rank, pdl: null, seriesWins: 1, seriesLosses: 0 }, { ...rank, category: 'Rápidas', league: null, division: null, pdl: null, games: 2 },
      ] })
      if (url === '/api/players/user/ratings/damas') return json({ season, game: 'damas', ranks: [{ ...rank, league: null, division: null, pdl: null, games: 2 }] })
      if (url === '/api/players/rui/history?page=1') return json({ hasNext: true, items: [
        entry('mesa', { seat: 1, place: 1, outcome: 'win', opponents: [lia({ place: 2, outcome: 'loss' })] }),
        entry('outra', { seat: 1, place: 1, outcome: 'draw', mode: '3+0', modeName: '3 + 0', reason: 'agreement',
          opponents: [opponent('cris', 'Cris', { seat: 0, place: 1, outcome: 'draw' })] }),
        entry('leilao-1', { game: 'leilao', gameName: 'Leilão', mode: 'padrao', modeName: 'Padrão', category: null, seat: 1, place: 3, outcome: 'loss',
          opponents: [lia({ place: 2, outcome: 'loss' }), opponent('cris', 'Cris', { seat: 2, place: 4, outcome: 'loss' }),
            opponent('dani', 'Dani', { seat: 3, place: 1, outcome: 'win' }), opponent('eli', 'Eli', { seat: 4, place: 2, outcome: 'loss' })] }),
      ] })
      if (url === '/api/players/rui/history?page=2') return json({ hasNext: false, items: [
        entry('antiga', { seat: 1, place: 1, outcome: 'win', opponents: [opponent('dani', 'Dani', { seat: 0, place: 2, outcome: 'loss' })] }),
      ] })
      if (url.startsWith('/api/players/rui/history?')) return json({ hasNext: false, items: [] })
      if (url === '/api/players/user/history?page=1') return json({ hasNext: false, items: [
        entry('mesa', { place: 2, outcome: 'loss', opponents: [opponent('rui', 'Rui', { place: 1, outcome: 'win' })] }),
      ] })
      throw Error('sem resposta')
    })
    const urls = () => fetcher.mock.calls.map(([url]) => String(url))
    render(<App/>)
    await screen.findByText('Partida encerrada')
    expect(screen.queryByRole('link', { name: 'Ver histórico' })).toBeNull()
    const seats = document.querySelectorAll<HTMLElement>('.seat')
    expect(within(seats[1]).queryByRole('link')).toBeNull()
    fireEvent.click(within(seats[0]).getByRole('link', { name: 'Rui' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Rui' })).toBeTruthy()
    expect(location.pathname).toBe('/player/rui')
    expect(screen.queryByRole('link', { name: 'Editar perfil' })).toBeNull()
    expect(screen.queryByText(/@/)).toBeNull()
    const ranks = (await screen.findByRole('heading', { name: 'Damas · Temporada 1' })).closest('section')!
    expect([...ranks.querySelectorAll('.rank-grid > div')].map(cell => cell.textContent)).toEqual(['BlitzPrata 3MD3 · 1 × 0', 'RápidasMD5 · 2 de 5'])
    expect(within(ranks).getByRole('link', { name: 'Ver ranking' }).getAttribute('href')).toBe('/ranking?game=damas')
    expect(screen.queryByText(/PDL/)).toBeNull()

    const matches = screen.getByRole('heading', { name: 'Histórico de partidas' }).closest('section')!
    await within(matches).findByRole('link', { name: 'Ver partida de Leilão contra Lia, Cris, Dani e Eli' })
    expect(rows(matches)).toEqual([
      ['Contra você', 'Damas · 5 + 0', 'Vitória', 'victory'],
      ['Contra Cris', 'Damas · 3 + 0', 'Empate', 'draw'],
      ['Contra você e mais 3', 'Leilão · Padrão', '3º lugar', 'defeat'],
    ])
    fireEvent.click(within(matches).getByText('Ver todos os adversários'))
    expect(within(matches).getAllByRole('link', { name: 'você' }).map(a => a.getAttribute('href'))).toEqual(['/profile', '/profile'])
    expect(within(matches).getByRole('link', { name: 'Eli' }).getAttribute('href')).toBe('/player/eli')
    expect(within(matches).getByRole('link', { name: 'Ver partida de Leilão contra Lia, Cris, Dani e Eli' }).getAttribute('href')).toBe('/match/leilao-1')
    expect([...within(matches).getByLabelText<HTMLSelectElement>('Jogo').options].map(o => [o.value, o.text]))
      .toEqual([['', 'Todos os jogos'], ['damas', 'Damas'], ['leilao', 'Leilão']])

    fireEvent.click(within(matches).getByRole('button', { name: 'Próxima' }))
    expect(await within(matches).findByText('Página 2')).toBeTruthy()
    expect(rows(matches)).toEqual([['Contra Dani', 'Damas · 5 + 0', 'Vitória', 'victory']])
    expect(within(matches).getByRole<HTMLButtonElement>('button', { name: 'Próxima' }).disabled).toBe(true)

    fireEvent.change(within(matches).getByLabelText('Jogo'), { target: { value: 'damas' } })
    fireEvent.change(within(matches).getByLabelText('Nome do adversário'), { target: { value: '  Cris ' } })
    const againstMe = within(matches).getByRole('button', { name: 'Contra mim' })
    fireEvent.click(againstMe)
    expect(againstMe.getAttribute('aria-pressed')).toBe('true')
    expect(await within(matches).findByText('Nenhuma partida corresponde aos filtros.')).toBeTruthy()
    expect(within(matches).queryByRole('navigation')).toBeNull()
    expect(urls()).toContain('/api/players/rui/history?page=1&game=damas')
    expect(urls()).toContain('/api/players/rui/history?page=1&game=damas&search=Cris')
    expect(urls()).toContain('/api/players/rui/history?page=1&game=damas&search=Cris&againstMe=true')
    fireEvent.click(againstMe)
    fireEvent.change(within(matches).getByLabelText('Nome do adversário'), { target: { value: '' } })
    fireEvent.change(within(matches).getByLabelText('Jogo'), { target: { value: '' } })

    fireEvent.click(await within(matches).findByRole('link', { name: 'Ver partida de Damas contra Cris' }))
    expect(await screen.findByText('Somente leitura')).toBeTruthy()
    expect(location.pathname).toBe('/match/outra')
    expect(screen.getByRole('heading', { name: 'Empate' })).toBeTruthy()
    expect(screen.getByText('Empate por acordo')).toBeTruthy()
    expect(document.querySelector('.score-line strong')!.textContent).toBe('Cris 0,5 – 0,5 Rui')
    const surface = within(screen.getByRole('region', { name: 'Mesa' }))
    expect(surface.getAllByRole('link').map(a => [a.textContent, a.getAttribute('href')])).toEqual([['Rui', '/player/rui'], ['Cris', '/player/cris']])
    expect(document.querySelector('.presence')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Revanche' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    const board = screen.getByRole('group', { name: /Tabuleiro de damas/ })
    expect(within(board).getAllByRole<HTMLButtonElement>('button').every(cell => cell.disabled)).toBe(true)

    fireEvent.click(screen.getByRole('link', { name: 'Lia' }))
    expect(await screen.findByRole('region', { name: 'Identidade do jogador' })).toBeTruthy()
    const mine = screen.getByRole('heading', { name: 'Histórico de partidas' }).closest('section')!
    expect(await screen.findByText('MD5 · 2 de 5')).toBeTruthy()
    await within(mine).findByRole('link', { name: 'Ver partida de Damas contra Rui' })
    expect(rows(mine)).toEqual([['Contra Rui', 'Damas · 5 + 0', 'Derrota', 'defeat']])
    expect(within(mine).getByRole('link', { name: 'Rui' }).getAttribute('href')).toBe('/player/rui')
    expect(within(mine).getByLabelText('Jogo')).toBeTruthy()
    expect(within(mine).getByLabelText('Nome do adversário')).toBeTruthy()
    expect(within(mine).queryByRole('button', { name: 'Contra mim' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Editar perfil' })).toBeTruthy()
    expect([...new Set(urls().filter(url => url.includes('/ratings/')))]).toEqual(['/api/players/rui/ratings/damas', '/api/players/user/ratings/damas'])
  })

  it('mostra no histórico próprio o vazio com o caminho para o lobby', async () => {
    history.replaceState(null, '', '/history')
    stubLobby(lobby, {}, async url => {
      if (url === '/api/players/user/history?page=1') return json({ hasNext: false, items: [] })
      throw Error('sem resposta')
    })
    render(<App/>)
    expect(await screen.findByText('Quando uma mesa terminar, o resultado aparece aqui.')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1, name: 'Histórico de partidas' })).toBeTruthy()
    expect(screen.getByText('Reveja seus confrontos e resultados.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Partidas encerradas' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Buscar partida' }).getAttribute('href')).toBe('/lobby')
    const navigation = screen.getByRole('navigation', { name: 'Navegação principal' })
    expect(within(navigation).queryByRole('link', { name: 'Perfil' })).toBeNull()
    expect(within(navigation).queryByRole('link', { name: 'Histórico' })).toBeNull()
    expect(document.querySelector('.user-chip')?.getAttribute('href')).toBe('/profile')
    expect(document.title).toBe('Histórico · Monteverso')
  })
})

describe('recursos compartilhados', () => {
  it('não volta a animação da mesa quando uma leitura chega depois do quadro que já foi exibido', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(({ server, received }) => server + useElapsed(3000, received, 50, server),
      { initialProps: { server: 1000, received: performance.now() } })
    act(() => { vi.advanceTimersByTime(400) })
    expect(result.current).toBe(1400)
    rerender({ server: 1320, received: performance.now() })
    expect(result.current).toBe(1400)
    act(() => { vi.advanceTimersByTime(100) })
    expect(result.current).toBe(1420)
  })

  it('não troca um resultado de mutação por uma leitura anterior mais lenta', async () => {
    let finish!: (response: Response) => void
    serve(() => new Promise<Response>(resolve => { finish = resolve }))
    const { result } = renderHook(() => useResource<Lobby>('/lobby', 0))
    act(() => result.current.commit({ ...lobby, queue: ticket('3+2') }))
    await act(async () => finish(json(lobby)))
    expect(result.current.data?.queue).toEqual(ticket('3+2'))
  })

  it.each<[string, Partial<Lobby>]>([
    ['na fila', { queue: ticket() }],
    ['em uma sala', { room: room() }],
  ])('renova a presença a cada 25 s somente enquanto está %s', async (_, waitingState) => {
    vi.useFakeTimers()
    let current: Lobby = { ...lobby, ...waitingState }
    const posts: string[] = []
    serve(async (url, init) => {
      if (init.method === 'POST') { posts.push(url); expect(init.body).toBeUndefined(); return new Response(null, { status: 204 }) }
      if (url === '/api/lobby') return json(current)
      throw Error('sem resposta')
    })
    const { result } = renderHook(() => useLobby())
    await act(async () => {})
    await act(async () => vi.advanceTimersByTimeAsync(25000))
    expect(posts).toEqual(['/api/lobby/presence'])
    current = lobby
    await act(async () => result.current.reload())
    await act(async () => vi.advanceTimersByTimeAsync(50000))
    expect(posts).toEqual(['/api/lobby/presence'])
    expect(result.current.data).toEqual(lobby)
  })
})

describe('links de email', () => {
  function stubLink(status = 204) {
    const calls: unknown[] = []
    serve(vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/me')) return new Response(null, { status: 401 })
      calls.push([url, JSON.parse(String(init.body))])
      return status === 204 ? new Response(null, { status }) :
        Response.json({ title: 'Link inválido ou expirado.', detail: 'Este link expirou.' }, { status })
    }))
    return calls
  }

  it('confirma sozinho só com o token, sem campos e sem confiar em next externo', async () => {
    history.replaceState(null, '', '/confirm?token=A%2B%2FB%3D&next=https%3A%2F%2Fexample.test')
    const calls = stubLink()
    render(<App/>)
    await waitFor(() => expect(screen.getByRole('link', { name: 'Ir para o login' }).getAttribute('href')).toBe('/login'))
    expect(screen.getByRole('heading', { name: 'Email confirmado' })).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(document.querySelector('.account-form form')).toBeNull()
    expect(calls).toEqual([['/api/accounts/confirm', { token: 'A+/B=' }]])
  })

  it('mostra o erro do link de confirmação e oferece pedir um novo código', async () => {
    history.replaceState(null, '', '/confirm?token=velho')
    stubLink(400)
    render(<App/>)
    expect(await screen.findByText(/Este link expirou\./)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Solicitar novo código' }).getAttribute('href')).toBe('/resend')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('no link de recuperação pede só a nova senha', async () => {
    history.replaceState(null, '', '/reset?token=A%2B%2FB%3D&next=https%3A%2F%2Fexample.test')
    const calls = stubLink()
    render(<App/>)
    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: 'nova-senha-de-teste' } })
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    await waitFor(() => expect(screen.getByRole('link', { name: 'Ir para o login' }).getAttribute('href')).toBe('/login'))
    expect(calls).toEqual([['/api/accounts/reset', { password: 'nova-senha-de-teste', token: 'A+/B=' }]])
  })
})

describe('notificações de conta', () => {
  it('mostra o erro de login como toast sem remover o formulário', async () => {
    history.replaceState(null, '', '/login')
    serve(vi.fn(async (url: string) => url === '/api/accounts/me' ?
      new Response(null, { status: 401 }) : problem(400, 'Login inválido', 'Email ou senha incorretos.')))
    render(<App/>)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: user.email } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-incorreta' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    const message = await screen.findByText('Email ou senha incorretos.')
    expect(message.closest('.Toastify__toast')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeTruthy()
  })
})

describe('códigos de email', () => {
  function stubAccounts() {
    const calls: unknown[] = []
    serve(vi.fn(async (url: string, init: RequestInit) => {
      if (url === '/api/accounts/me') return new Response(null, { status: 401 })
      if (init.method === 'GET') return json(lobby)
      calls.push([url, JSON.parse(String(init.body))])
      if (url === '/api/accounts/login') return json(user)
      if (url === '/api/accounts/confirm' || url === '/api/accounts/reset') return new Response(null, { status: 204 })
      return json({ message: 'ok' })
    }))
    return calls
  }

  it('cadastra, confirma pelo código e entra direto no lobby', async () => {
    history.replaceState(null, '', '/register')
    const calls = stubAccounts()
    render(<App/>)
    fireEvent.change(await screen.findByLabelText('Nome de jogador'), { target: { value: 'Lia' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'Senha-de-teste1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    const code = await screen.findByLabelText<HTMLInputElement>('Código de 6 dígitos')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Reenviar código em \d+s$/ }).disabled).toBe(true)
    fireEvent.change(code, { target: { value: '12 34-567' } })
    expect(code.value).toBe('123456')
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar email' }))
    await waitFor(() => expect(location.pathname).toBe('/lobby'))
    expect(calls).toEqual([
      ['/api/accounts/register', { name: 'Lia', email: user.email, password: 'Senha-de-teste1' }],
      ['/api/accounts/confirm', { email: user.email, code: '123456' }],
      ['/api/accounts/login', { email: user.email, password: 'Senha-de-teste1' }],
    ])
  })

  it('recupera a senha com o código enviado por email', async () => {
    history.replaceState(null, '', '/forgot')
    const calls = stubAccounts()
    render(<App/>)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: user.email } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar código' }))
    fireEvent.change(await screen.findByLabelText('Código de 6 dígitos'), { target: { value: '654321' } })
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: 'Nova-senha1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    await screen.findByRole('link', { name: 'Ir para o login' })
    expect(calls).toEqual([
      ['/api/accounts/forgot', { email: user.email }],
      ['/api/accounts/reset', { email: user.email, code: '654321', password: 'Nova-senha1' }],
    ])
  })

  it('em /confirm pede só o email e mostra o código depois do envio', async () => {
    history.replaceState(null, '', '/confirm')
    const calls = stubAccounts()
    render(<App/>)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: user.email } })
    expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar código' }))
    await screen.findByLabelText('Código de 6 dígitos')
    expect(screen.queryByLabelText('Email')).toBeNull()
    expect(screen.getByText(/enviamos um novo código/).textContent).toContain(user.email)
    const resend = screen.getByRole<HTMLButtonElement>('button', { name: /^Reenviar código em \d+s$/ })
    expect(resend.disabled).toBe(true)
    fireEvent.click(resend)
    expect(calls).toEqual([['/api/accounts/resend', { email: user.email }]])
  })

  it('em /reset aceita um código já recebido, reenvia na própria tela e permite trocar o email', async () => {
    history.replaceState(null, '', '/reset')
    const calls = stubAccounts()
    render(<App/>)
    const enter = await screen.findByRole('button', { name: 'Digitar código' })
    expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull()
    fireEvent.click(enter)
    expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } })
    fireEvent.click(enter)
    expect(screen.getByLabelText('Código de 6 dígitos')).toBeTruthy()
    expect(screen.getByLabelText('Nova senha')).toBeTruthy()
    expect(calls).toEqual([])
    const resend = screen.getByRole<HTMLButtonElement>('button', { name: 'Reenviar código' })
    fireEvent.click(resend)
    await screen.findByText(/enviamos um código de recuperação/)
    expect(resend.disabled).toBe(true)
    expect(calls).toEqual([['/api/accounts/forgot', { email: user.email }]])
    fireEvent.click(screen.getByRole('button', { name: 'Usar outro email' }))
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe(user.email)
    expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull()
  })
})

describe('visibilidade de senha', () => {
  it.each([
    ['/login', 'Senha', 'senha'],
    ['/register', 'Senha', 'senha'],
    ['/reset?token=teste', 'Nova senha', 'nova senha'],
  ])('mostra e oculta a senha em %s sem enviar o formulário', async (path, label, toggleLabel) => {
    history.replaceState(null, '', path)
    const fetcher = vi.fn(async () => new Response(null, { status: 401 }))
    serve(fetcher)
    render(<App/>)
    const input = await screen.findByLabelText<HTMLInputElement>(label)
    fireEvent.change(input, { target: { value: 'Senha-teste1!' } })
    expect(input.type).toBe('password')
    const show = screen.getByRole('button', { name: `Mostrar ${toggleLabel}` })
    expect(show.getAttribute('aria-controls')).toBe(input.id)
    fireEvent.click(show)
    expect(input.type).toBe('text')
    expect(input.value).toBe('Senha-teste1!')
    fireEvent.click(screen.getByRole('button', { name: `Ocultar ${toggleLabel}` }))
    expect(input.type).toBe('password')
    expect(input.value).toBe('Senha-teste1!')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

describe('dados da conta', () => {
  it('mostra a inicial do jogador somente sem foto ou quando a imagem falha', () => {
    const { container, rerender } = render(<PlayerAvatar name="Lia" src={null}/>)
    expect(container.textContent).toBe('L')
    rerender(<PlayerAvatar name="Lia" src="/avatar.webp"/>)
    expect(container.textContent).toBe('')
    fireEvent.error(container.querySelector('img')!)
    expect(container.textContent).toBe('L')
    rerender(<PlayerAvatar name="Lia" src="/nova.webp"/>)
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/nova.webp')
    expect(container.textContent).toBe('')
  })

  function stubSession(signedIn: boolean, answer: (url: string, body: unknown) => Response) {
    const calls: unknown[] = []
    serve(vi.fn(async (url: string, init: RequestInit) => {
      if (url === '/api/accounts/me') return signedIn ? json(user) : new Response(null, { status: 401 })
      if (url.includes('/ratings/')) return json({ season: null, game: 'Damas', ranks: [] })
      if (init.method === 'GET') return url.includes('/history?') ? json({ items: [], hasNext: false }) : json(lobby)
      const body = init.body instanceof FormData ? init.body : init.body === undefined ? undefined : JSON.parse(String(init.body))
      calls.push([url, body])
      return answer(url, body)
    }))
    return calls
  }

  it('controla cada senha do perfil e do modal de email separadamente', async () => {
    history.replaceState(null, '', '/profile/edit')
    const calls = stubSession(true, () => new Response(null, { status: 202 }))
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Editar senha' }))
    const current = screen.getByLabelText<HTMLInputElement>('Senha atual')
    const password = screen.getByLabelText<HTMLInputElement>('Nova senha')
    const confirmation = screen.getByLabelText<HTMLInputElement>('Confirmar nova senha')
    for (const input of [current, password, confirmation]) expect(input.type).toBe('password')
    fireEvent.change(password, { target: { value: 'Senha-nova1!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar nova senha' }))
    expect(password.type).toBe('text')
    expect(password.value).toBe('Senha-nova1!')
    expect(current.type).toBe('password')
    expect(confirmation.type).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar confirmação da nova senha' }))
    expect(confirmation.type).toBe('text')
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar nova senha' }))
    expect(password.type).toBe('password')
    expect(confirmation.type).toBe('text')

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Editar email' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'nova@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar email' }))
    const dialog = screen.getByRole('dialog', { name: 'Confirmar alteração de email' })
    const modalPassword = within(dialog).getByLabelText<HTMLInputElement>('Senha atual')
    fireEvent.change(modalPassword, { target: { value: 'Senha-antiga1!' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mostrar senha atual' }))
    expect(modalPassword.type).toBe('text')
    expect(modalPassword.value).toBe('Senha-antiga1!')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar email' }))
    const reopened = screen.getByRole('dialog', { name: 'Confirmar alteração de email' })
    expect(within(reopened).getByLabelText<HTMLInputElement>('Senha atual').type).toBe('password')
    expect(calls).toHaveLength(0)
  })

  it('mantém o perfil apenas para visualização e abre a edição separadamente', async () => {
    history.replaceState(null, '', '/profile')
    stubSession(true, () => new Response(null, { status: 204 }))
    render(<App/>)
    const profileCard = await screen.findByRole('region', { name: 'Identidade do jogador' })
    expect(screen.queryByText(user.email)).toBeNull()
    expect(within(profileCard).getByRole('heading', { name: user.name }).closest('.profile-cover-info')).toBeTruthy()
    expect(profileCard.querySelector('.profile-cover')).toBeTruthy()
    expect(profileCard.querySelector('.profile-images-avatar .avatar')?.textContent).toBe('L')
    expect(screen.queryByLabelText('Nome de jogador')).toBeNull()
    expect(screen.queryByLabelText('Email')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Ir para o lobby' })).toBeNull()
    const edit = screen.getByRole('link', { name: 'Editar perfil' })
    expect(edit.textContent).toBe('Editar perfil')
    fireEvent.click(edit)
    expect(await screen.findByRole('heading', { name: 'Editando perfil' })).toBeTruthy()
    expect(location.pathname).toBe('/profile/edit')
    const data = screen.getByRole('region', { name: 'Dados do jogador' })
    expect(within(data).getByText(user.name)).toBeTruthy()
    expect(within(data).getByText(user.email)).toBeTruthy()
    expect(within(data).getByText('********')).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: 'Nome de jogador' })).toBeNull()
    fireEvent.click(within(data).getByRole('button', { name: 'Editar nome de jogador' }))
    expect(screen.getByRole('textbox', { name: 'Nome de jogador' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(within(data).getByRole('button', { name: 'Editar email' }))
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Email' }).value).toBe(user.email)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(within(data).getByRole('button', { name: 'Editar senha' }))
    expect(screen.getByLabelText('Nova senha')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('link', { name: 'Voltar ao perfil' }))
    expect(await screen.findByRole('region', { name: 'Identidade do jogador' })).toBeTruthy()
  })

  it('troca o nome, normaliza os espaços e mostra o conflito de nome repetido', async () => {
    history.replaceState(null, '', '/profile/edit')
    const calls = stubSession(true, (_, body) => (body as { name: string }).name === 'Rui' ?
      problem(409, 'Esse nome de jogador já está em uso.', 'Escolha outro nome.') : json({ ...user, name: 'Lia Maria' }))
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Editar nome de jogador' }))
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Nome de jogador' })
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar nome' })
    expect(input.value).toBe('Lia')
    expect(save.disabled).toBe(true)
    fireEvent.change(input, { target: { value: 'Rui' } })
    fireEvent.click(save)
    expect((await screen.findByText('Escolha outro nome.')).closest('.Toastify__toast')).toBeTruthy()
    fireEvent.change(input, { target: { value: '  Lia   Maria ' } })
    fireEvent.click(save)
    expect((await screen.findByText('Nome atualizado.')).closest('.Toastify__toast')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Dados do jogador' })).getByText('Lia Maria')).toBeTruthy()
    expect(within(document.querySelector<HTMLElement>('.user-chip')!).getByText('Lia Maria')).toBeTruthy()
    expect(calls).toEqual([['/api/accounts/name', { name: 'Rui' }], ['/api/accounts/name', { name: 'Lia Maria' }]])
  })

  it('troca o email só depois de confirmar o código enviado ao novo endereço', async () => {
    history.replaceState(null, '', '/profile/edit')
    let requests = 0
    const calls = stubSession(true, url => url === '/api/accounts/email' ?
      ++requests <= 2 ? problem(400, 'Senha atual incorreta.', 'Confirme a sua senha para trocar o email.') : new Response(null, { status: 202 }) :
      json({ ...user, email: 'nova@example.test' }))
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Editar email' }))
    const email = screen.getByRole<HTMLInputElement>('textbox', { name: 'Email' })
    expect(email.value).toBe(user.email)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar email' }).disabled).toBe(true)
    fireEvent.change(email, { target: { value: 'nova@example.test' } })
    expect(screen.getByRole('dialog', { name: 'Email' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar email' }))
    const passwordDialog = screen.getByRole('dialog', { name: 'Confirmar alteração de email' })
    expect(calls).toHaveLength(0)
    fireEvent.change(within(passwordDialog).getByLabelText('Senha atual'), { target: { value: 'errada' } })
    fireEvent.click(within(passwordDialog).getByRole('button', { name: 'Enviar código' }))
    expect((await within(passwordDialog).findByText('Confirme a sua senha para trocar o email.')).closest('.Toastify__toast')).toBeTruthy()
    fireEvent.click(within(passwordDialog).getByRole('button', { name: 'Enviar código' }))
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(within(passwordDialog).getAllByText('Confirme a sua senha para trocar o email.')).toHaveLength(1)
    expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull()
    fireEvent.change(within(passwordDialog).getByLabelText('Senha atual'), { target: { value: 'Senha-de-teste1' } })
    fireEvent.click(within(passwordDialog).getByRole('button', { name: 'Enviar código' }))
    const code = await screen.findByLabelText<HTMLInputElement>('Código de 6 dígitos')
    expect(screen.getByRole('dialog', { name: 'Confirmar novo email' })).toBeTruthy()
    expect(screen.getByText('Enviamos um código de 6 dígitos para nova@example.test. Ele vale por 15 minutos. Confira também a pasta de spam.')).toBeTruthy()
    expect(within(screen.getByRole('dialog')).queryByLabelText('Senha atual')).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Reenviar código em \d+s$/ }).disabled).toBe(true)
    // Nothing changes until the code is confirmed.
    expect(screen.getByText(`Seu email só muda depois desta confirmação. Até lá, você continua entrando com ${user.email}.`)).toBeTruthy()
    fireEvent.change(code, { target: { value: '12 34-56' } })
    expect(code.value).toBe('123456')
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar novo email' }))
    expect((await screen.findByText(/Email atualizado para nova@example\.test/)).closest('.Toastify__toast')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Dados do jogador' })).getByText('nova@example.test')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(calls).toEqual([
      ['/api/accounts/email', { email: 'nova@example.test', password: 'errada' }],
      ['/api/accounts/email', { email: 'nova@example.test', password: 'errada' }],
      ['/api/accounts/email', { email: 'nova@example.test', password: 'Senha-de-teste1' }],
      ['/api/accounts/email/confirm', { code: '123456' }],
    ])
  })

  it('exige reiniciar o fluxo após fechar ou sair da edição', async () => {
    history.replaceState(null, '', '/profile/edit')
    const calls = stubSession(true, () => new Response(null, { status: 202 }))
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Editar email' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'nova@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar email' }))
    let dialog = screen.getByRole('dialog', { name: 'Confirmar alteração de email' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(calls).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar email' }))
    dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Senha atual'), { target: { value: 'Senha-de-teste1' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enviar código' }))
    dialog = await screen.findByRole('dialog', { name: 'Confirmar novo email' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Digitar código' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Editar email' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'nova@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar email' }))
    dialog = screen.getByRole('dialog', { name: 'Confirmar alteração de email' })
    expect(within(dialog).getByLabelText<HTMLInputElement>('Senha atual').value).toBe('')
    expect(within(dialog).queryByLabelText('Código de 6 dígitos')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('link', { name: 'Voltar ao perfil' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Editar perfil' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Editar email' }))
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Email' })).toHaveProperty('value', user.email)
    expect(screen.queryByRole('button', { name: 'Digitar código' })).toBeNull()
    expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull()
    expect(calls).toHaveLength(1)
  })

  it('usa o contêiner global para email em uso e preserva o toast ao fechar o modal', async () => {
    history.replaceState(null, '', '/profile/edit')
    stubSession(true, () => Response.json({ title: 'Esse email já está vinculado a outra conta.' }, { status: 409 }))
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Editar email' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'beto@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar email' }))
    const dialog = screen.getByRole('dialog', { name: 'Confirmar alteração de email' })
    fireEvent.change(within(dialog).getByLabelText('Senha atual'), { target: { value: 'Senha-de-teste1' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enviar código' }))
    const message = await screen.findByText('Esse email já está vinculado a outra conta.')
    expect(message.closest('.Toastify__toast')).toBeTruthy()
    const layer = message.closest('.notification-layer')
    expect(layer).toBeTruthy()
    expect(document.querySelectorAll('.Toastify')).toHaveLength(1)
    expect(within(dialog.querySelector('form')!).queryByText('Esse email já está vinculado a outra conta.')).toBeNull()
    expect(screen.queryByLabelText('Código de 6 dígitos')).toBeNull()
    expect(screen.queryByText(/Enviamos um código/)).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Email' })).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(message.closest('dialog')).toBeNull())
    expect(screen.getByText('Esse email já está vinculado a outra conta.').closest('.notification-layer')).toBe(layer)
  })

  it('mostra fora do modal o erro de sessão expirada ao trocar o email', async () => {
    history.replaceState(null, '', '/profile/edit')
    stubSession(true, () => problem(401, 'Sessão expirada', 'Entre novamente para continuar.'))
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Editar email' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'nova@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar email' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Senha atual'), { target: { value: 'senha' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enviar código' }))
    const message = await screen.findByText('Entre novamente para continuar.')
    expect(message.closest('.Toastify__toast')).toBeTruthy()
    expect(message.closest('dialog')).toBeNull()
    await screen.findByRole('button', { name: 'Entrar' })
  })

  it('atualiza a checklist de senha ao digitar, confirmar e apagar', async () => {
    history.replaceState(null, '', '/profile/edit')
    stubSession(true, () => new Response(null, { status: 204 }))
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Editar senha' }))
    const current = screen.getByLabelText<HTMLInputElement>('Senha atual')
    const password = screen.getByLabelText<HTMLInputElement>('Nova senha')
    const confirmation = screen.getByLabelText<HTMLInputElement>('Confirmar nova senha')
    const list = screen.getByRole('list', { name: 'Requisitos para salvar a senha' })
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar senha' })
    const status = (label: string, met: boolean) => {
      const item = within(list).getByText(label).closest('li')!
      expect(item.classList.contains(met ? 'met' : 'unmet')).toBe(true)
      expect(within(item).getByText(met ? ': atendido' : ': não atendido')).toBeTruthy()
    }

    const labels = ['Mínimo de 8 caracteres', 'Letras maiúsculas e minúsculas', 'Um número', 'Um símbolo', 'Senha atual informada', 'Diferente da senha atual', 'Confirmação igual à nova senha']
    expect(within(list).getAllByRole('listitem').map(item => item.firstElementChild?.nextElementSibling?.textContent)).toEqual(labels)
    for (const label of labels) status(label, false)
    fireEvent.change(password, { target: { value: 'Abcde1!' } })
    status('Mínimo de 8 caracteres', false)
    for (const label of ['Letras maiúsculas e minúsculas', 'Um número', 'Um símbolo']) status(label, true)
    fireEvent.change(password, { target: { value: 'Abcdef1!' } })
    status('Mínimo de 8 caracteres', true)
    expect(save.disabled).toBe(true)
    fireEvent.change(current, { target: { value: 'senha-atual' } })
    fireEvent.change(confirmation, { target: { value: 'Abcdef1!' } })
    status('Senha atual informada', true)
    status('Confirmação igual à nova senha', true)
    expect(save.disabled).toBe(false)
    fireEvent.change(password, { target: { value: 'senha-atual' } })
    fireEvent.change(confirmation, { target: { value: 'senha-atual' } })
    status('Diferente da senha atual', false)
    expect(save.disabled).toBe(true)
    fireEvent.change(password, { target: { value: 'Abcdef1!' } })
    fireEvent.change(confirmation, { target: { value: 'Abcdef1!' } })
    status('Diferente da senha atual', true)
    expect(save.disabled).toBe(false)
    fireEvent.change(password, { target: { value: 'abcdef1!' } })
    status('Letras maiúsculas e minúsculas', false)
    status('Confirmação igual à nova senha', false)
    expect(save.disabled).toBe(true)
    fireEvent.change(password, { target: { value: 'ABCDEF1!' } })
    status('Letras maiúsculas e minúsculas', false)
    fireEvent.change(password, { target: { value: '' } })
    for (const label of ['Mínimo de 8 caracteres', 'Letras maiúsculas e minúsculas', 'Um número', 'Um símbolo', 'Diferente da senha atual']) status(label, false)
  })

  it('abre editores separados e descarta a seleção ao cancelar o modal', async () => {
    history.replaceState(null, '', '/profile/edit')
    const calls = stubSession(true, () => json(user))
    render(<App/>)
    const editAvatar = await screen.findByRole('button', { name: 'Alterar foto de perfil' })
    expect(screen.queryByRole('heading', { name: 'Banner de perfil' })).toBeNull()
    expect(screen.queryByLabelText('Selecionar foto de perfil')).toBeNull()
    fireEvent.click(editAvatar)
    const avatarDialog = screen.getByRole('dialog', { name: 'Foto de perfil' })
    expect(screen.queryByLabelText('Selecionar banner de perfil')).toBeNull()
    const avatarInput = avatarDialog.querySelector<HTMLInputElement>('input[type=file]')!
    const openFile = vi.spyOn(avatarInput, 'click')
    fireEvent.click(within(avatarDialog).getByRole('button', { name: 'Selecionar foto de perfil' }))
    expect(openFile).toHaveBeenCalledOnce()
    expect(avatarInput.hidden).toBe(true)
    fireEvent.change(avatarInput, {
      target: { files: [new File(['image'], 'avatar.png', { type: 'image/png' })] },
    })
    loadCropPreview(avatarDialog)
    expect(within(avatarDialog).getByRole<HTMLButtonElement>('button', { name: 'Salvar foto' }).disabled).toBe(false)
    fireEvent.click(within(avatarDialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(editAvatar)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar foto' }).disabled).toBe(true)
    fireEvent(screen.getByRole('dialog', { name: 'Foto de perfil' }), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Alterar banner de perfil' }))
    expect(screen.getByRole('dialog', { name: 'Banner de perfil' })).toBeTruthy()
    expect(screen.queryByLabelText('Selecionar foto de perfil')).toBeNull()
    expect(calls).toHaveLength(0)
  })

  it('envia, exibe e remove a foto de perfil usando FormData', async () => {
    history.replaceState(null, '', '/profile/edit')
    const calls = stubSession(true, (url, body) => json({
      ...user,
      avatarUrl: url === '/api/accounts/avatar' && body instanceof FormData ? '/api/avatars/user/12345678-1234-1234-1234-123456789012' : null,
    }))
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Alterar foto de perfil' }))
    const input = screen.getByRole('dialog', { name: 'Foto de perfil' }).querySelector<HTMLInputElement>('input[type=file]')!
    const file = new File([new Uint8Array(3 * 1024 * 1024)], 'profile.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [file] } })
    const dialog = screen.getByRole('dialog', { name: 'Foto de perfil' })
    loadCropPreview(dialog)
    expect(within(dialog).getAllByRole('slider')).toHaveLength(1)
    fireEvent.keyDown(within(dialog).getByRole('group', { name: 'Ajustar posicionamento da imagem' }), { key: 'ArrowLeft' })
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Zoom' }), { target: { value: '1500' } })
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar foto' })
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    const saved = await screen.findByText('Foto de perfil atualizada.')
    expect(saved.closest('.Toastify__toast')).toBeTruthy()
    const payload = (calls[0] as [string, FormData])[1]
    expect(payload.get('image')).toMatchObject({ name: file.name, type: file.type, size: file.size })
    expect([payload.get('cropX'), payload.get('cropY'), payload.get('cropZoom')]).toEqual(['550', '500', '1500'])
    expect(document.querySelector('.user-chip .avatar img')?.getAttribute('src')).toBe('/api/avatars/user/12345678-1234-1234-1234-123456789012')

    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Alterar foto de perfil' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remover foto' }))
    expect((await screen.findByText('Foto de perfil removida.')).closest('.Toastify__toast')).toBeTruthy()
    expect((calls[1] as [string, undefined])[0]).toBe('/api/accounts/avatar')
    expect(document.querySelector('.user-chip .avatar img')).toBeNull()
  })

  it('envia, mostra no perfil e remove o banner sem alterar a foto', async () => {
    history.replaceState(null, '', '/profile/edit')
    const bannerUrl = '/api/banners/user/12345678-1234-1234-1234-123456789012'
    const avatarUrl = '/api/avatars/user/12345678-1234-1234-1234-123456789012'
    const calls = stubSession(true, (url, body) => {
      if (url === '/api/accounts/avatar') return json({ ...user, avatarUrl })
      return body instanceof FormData ? json({ ...user, bannerUrl }) : new Response(null, { status: 204 })
    })
    render(<App/>)
    const file = new File(['image'], 'cover.jpg', { type: 'image/jpeg' })
    fireEvent.click(await screen.findByRole('button', { name: 'Alterar foto de perfil' }))
    fireEvent.change(screen.getByRole('dialog', { name: 'Foto de perfil' }).querySelector<HTMLInputElement>('input[type=file]')!, { target: { files: [file] } })
    loadCropPreview(screen.getByRole('dialog', { name: 'Foto de perfil' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar foto' }))
    await screen.findByText('Foto de perfil atualizada.')

    fireEvent.click(screen.getByRole('button', { name: 'Alterar banner de perfil' }))
    const bannerDialog = screen.getByRole('dialog', { name: 'Banner de perfil' })
    const bannerInput = bannerDialog.querySelector<HTMLInputElement>('input[type=file]')!
    const openBannerFile = vi.spyOn(bannerInput, 'click')
    const previewCard = within(bannerDialog).getByRole('region', { name: 'Identidade do jogador' })
    expect(within(previewCard).queryByRole('button')).toBeNull()
    expect(within(previewCard).queryByRole('link', { name: 'Editar perfil' })).toBeNull()
    fireEvent.click(within(bannerDialog).getByRole('button', { name: 'Selecionar banner de perfil' }))
    expect(openBannerFile).toHaveBeenCalledOnce()
    expect(bannerInput.hidden).toBe(true)
    expect(bannerDialog.querySelector('.profile-banner-preview .profile-images-avatar img')?.getAttribute('src')).toBe(avatarUrl)
    fireEvent.change(bannerInput, { target: { files: [file] } })
    loadCropPreview(bannerDialog)
    expect(within(bannerDialog).getByText('Seu perfil público')).toBeTruthy()
    expect(bannerDialog.querySelector('.profile-cover')?.classList.contains('profile-crop')).toBe(false)
    const cropArea = within(bannerDialog).getByRole('group', { name: 'Ajustar posicionamento da imagem' })
    const zoom = within(bannerDialog).getByRole<HTMLInputElement>('slider', { name: 'Zoom' })
    fireEvent.keyDown(cropArea, { key: 'ArrowDown' })
    expect(fireEvent.wheel(cropArea, { deltaY: -10000 })).toBe(false)
    expect(zoom.value).toBe('3000')
    fireEvent.wheel(cropArea, { deltaY: 100 })
    expect(zoom.value).toBe('2900')
    expect(within(bannerDialog).getByRole('img', { name: 'Prévia do banner de perfil' })).toBeTruthy()
    expect(bannerDialog.querySelector('.profile-banner-preview .profile-images-avatar img')?.getAttribute('src')).toBe(avatarUrl)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar banner' }))
    await screen.findByText('Banner de perfil atualizado.')
    const [url, form] = calls[1] as [string, FormData]
    expect(url).toBe('/api/accounts/banner')
    expect(form.get('image')).toMatchObject({ name: file.name, type: file.type })
    expect([form.get('cropX'), form.get('cropY'), form.get('cropZoom')]).toEqual(['500', '450', '2900'])

    fireEvent.click(screen.getByRole('link', { name: 'Voltar ao perfil' }))
    expect((await screen.findByRole('img', { name: 'Banner de perfil' })).getAttribute('src')).toBe(bannerUrl)
    expect(document.querySelector('.profile-card .profile-images-avatar img')?.getAttribute('src')).toBe(avatarUrl)
    expect(screen.queryByText(user.email)).toBeNull()
    expect(document.querySelector('.user-chip .avatar img')?.getAttribute('src')).toBe(avatarUrl)
    fireEvent.click(screen.getByRole('link', { name: 'Editar perfil' }))
    fireEvent.click(screen.getByRole('button', { name: 'Alterar banner de perfil' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remover banner' }))
    await screen.findByText('Banner de perfil removido.')
    expect(calls[2]).toEqual(['/api/accounts/banner', undefined])
    fireEvent.click(screen.getByRole('link', { name: 'Voltar ao perfil' }))
    expect(screen.queryByRole('img', { name: 'Banner de perfil' })).toBeNull()
    expect(document.querySelector('.user-chip .avatar img')?.getAttribute('src')).toBe(avatarUrl)
  })

  it('salva a cor personalizada do fundo e permite restaurar o padrão', async () => {
    history.replaceState(null, '', '/profile/edit')
    const calls = stubSession(true, (url, body) => {
      if (url === '/api/accounts/background/color' && body && typeof body === 'object' && 'color' in body)
        return json({ ...user, profileBackgroundColor: body.color, profileBackgroundUrl: null })
      if (url === '/api/accounts/background') return json({ ...user, profileBackgroundColor: null, profileBackgroundUrl: null })
      return new Response(null, { status: 400 })
    })
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Trocar fundo' }))
    fireEvent.click(screen.getByRole('radio', { name: /Cor sólida/ }))
    fireEvent.change(document.getElementById('profile-background-color')!, { target: { value: '#123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar fundo' }))
    await screen.findByText('Fundo do perfil atualizado.')
    expect(calls[0]).toEqual(['/api/accounts/background/color', { color: '#123456' }])
    expect(document.querySelector('.profile-editor-backdrop > .profile-background-color')?.getAttribute('style')).toContain('#123456')

    fireEvent.click(screen.getByRole('button', { name: 'Trocar fundo' }))
    fireEvent.click(screen.getByRole('radio', { name: /Padrão/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar padrão' }))
    await screen.findByText('Fundo padrão restaurado.')
    expect(calls[1]).toEqual(['/api/accounts/background', undefined])
    expect(document.querySelector('.profile-background-color')).toBeNull()
  })

  it('ajusta a intensidade da imagem salva sem reenviá-la e descarta alterações canceladas', async () => {
    history.replaceState(null, '', '/profile/edit')
    const imageUrl = '/api/backgrounds/user/current'
    const calls = stubSession(true, (url, body) => {
      if (url === '/api/accounts/background' && body instanceof FormData)
        return json({ ...user, profileBackgroundUrl: imageUrl, profileBackgroundColor: null, profileBackgroundOpacity: Number(body.get('opacity')) })
      if (url === '/api/accounts/background/opacity' && body && typeof body === 'object' && 'opacity' in body)
        return json({ ...user, profileBackgroundUrl: imageUrl, profileBackgroundColor: null, profileBackgroundOpacity: body.opacity })
      return new Response(null, { status: 400 })
    })
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Trocar fundo' }))
    fireEvent.click(screen.getByRole('radio', { name: /Imagem/ }))
    const dialog = screen.getByRole('dialog', { name: 'Fundo do perfil' })
    const file = new File(['image'], 'fundo.png', { type: 'image/png' })
    fireEvent.change(dialog.querySelector('input[type=file]')!, { target: { files: [file] } })
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Intensidade da imagem' }), { target: { value: '65' } })
    expect(dialog.querySelector<HTMLElement>('.profile-background-image')?.style.opacity).toBe('0.65')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar fundo' }))
    await screen.findByText('Fundo do perfil atualizado.')
    expect((calls[0] as [string, FormData])[1].get('opacity')).toBe('65')

    fireEvent.click(screen.getByRole('button', { name: 'Trocar fundo' }))
    fireEvent.change(screen.getByRole('slider', { name: 'Intensidade da imagem' }), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(calls).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Trocar fundo' }))
    expect(screen.getByRole<HTMLInputElement>('slider', { name: 'Intensidade da imagem' }).value).toBe('65')
    fireEvent.change(screen.getByRole('slider', { name: 'Intensidade da imagem' }), { target: { value: '80' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar fundo' }))
    await waitFor(() => expect(calls[1]).toEqual(['/api/accounts/background/opacity', { opacity: 80 }]))
    expect(document.querySelector<HTMLElement>('.profile-editor-backdrop > .profile-background-image')?.style.opacity).toBe('0.8')
  })

  it('valida a confirmação da nova senha e trata erro e sucesso do servidor', async () => {
    history.replaceState(null, '', '/profile/edit')
    let attempts = 0
    const calls = stubSession(true, () => ++attempts === 1 ?
      problem(400, 'Senha atual incorreta.', 'Confirme a sua senha para alterá-la.') : new Response(null, { status: 204 }))
    render(<App/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Editar senha' }))
    const current = screen.getByLabelText<HTMLInputElement>('Senha atual')
    const password = screen.getByLabelText<HTMLInputElement>('Nova senha')
    const confirmation = screen.getByLabelText<HTMLInputElement>('Confirmar nova senha')
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar senha' })
    expect(save.disabled).toBe(true)
    fireEvent.change(current, { target: { value: '  ' } })
    fireEvent.change(password, { target: { value: 'Abcdef1!' } })
    fireEvent.change(confirmation, { target: { value: 'Abcdef1!' } })
    expect(save.disabled).toBe(true)
    fireEvent.change(current, { target: { value: 'Senha-antiga1!' } })
    for (const invalid of ['Abc1!', 'abcdef1!', 'ABCDEF1!', 'Abcdefg!', 'Abcdef12']) {
      fireEvent.change(password, { target: { value: invalid } })
      fireEvent.change(confirmation, { target: { value: invalid } })
      expect(save.disabled).toBe(true)
    }
    fireEvent.change(password, { target: { value: 'Senha-nova1!' } })
    fireEvent.change(confirmation, { target: { value: 'Senha-outra1!' } })
    expect(save.disabled).toBe(true)
    expect(await screen.findByText('As novas senhas não coincidem.')).toBeTruthy()
    expect(calls).toHaveLength(0)
    fireEvent.change(confirmation, { target: { value: 'Senha-nova1!' } })
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    expect((await screen.findByText('Confirme a sua senha para alterá-la.')).closest('.Toastify__toast')).toBeTruthy()
    fireEvent.click(save)
    const saved = await screen.findByText('Senha atualizada.')
    expect(saved.closest('.Toastify__toast')).toBeTruthy()
    expect(saved.closest('form')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Editar senha' }))
    expect(screen.getByLabelText<HTMLInputElement>('Senha atual').value).toBe('')
    expect(screen.getByLabelText<HTMLInputElement>('Nova senha').value).toBe('')
    expect(screen.getByLabelText<HTMLInputElement>('Confirmar nova senha').value).toBe('')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar senha' }).disabled).toBe(true)
    expect(calls).toEqual([
      ['/api/accounts/password', { currentPassword: 'Senha-antiga1!', newPassword: 'Senha-nova1!' }],
      ['/api/accounts/password', { currentPassword: 'Senha-antiga1!', newPassword: 'Senha-nova1!' }],
    ])
  })

  it('preserva a página de edição como destino após o login', async () => {
    history.replaceState(null, '', '/profile/edit')
    stubSession(false, () => json(user))
    render(<App/>)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: user.email } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'Senha-antiga1!' } })
    expect(screen.queryByLabelText('Nome de jogador')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('heading', { name: 'Editando perfil' })).toBeTruthy()
    expect(location.pathname).toBe('/profile/edit')
  })

  it('no link de troca de email confirma só com o token, sem sessão, e leva ao login', async () => {
    history.replaceState(null, '', '/email-change?token=A%2B%2FB%3D')
    const calls = stubSession(false, () => new Response(null, { status: 204 }))
    render(<App/>)
    expect(await screen.findByRole('heading', { name: 'Email atualizado' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ir para o login' }).getAttribute('href')).toBe('/login')
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(calls).toEqual([['/api/accounts/email/confirm', { token: 'A+/B=' }]])
  })

  it('no link de troca de email com a sessão aberta atualiza o email e oferece voltar ao perfil', async () => {
    history.replaceState(null, '', '/email-change?token=abc')
    const calls = stubSession(true, () => json({ ...user, email: 'nova@example.test' }))
    render(<App/>)
    expect(await screen.findByText(/Seu email agora é nova@example\.test/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ir para o perfil' }).getAttribute('href')).toBe('/profile')
    expect(calls).toEqual([['/api/accounts/email/confirm', { token: 'abc' }]])
  })

  it('mostra o erro de um link de troca de email vencido', async () => {
    history.replaceState(null, '', '/email-change?token=velho')
    stubSession(false, () => problem(400, 'Link inválido ou expirado.', 'Este link expirou.'))
    render(<App/>)
    expect(await screen.findByText('Este link expirou.')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Não foi possível trocar o email' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ir para o login' })).toBeTruthy()
  })
})
