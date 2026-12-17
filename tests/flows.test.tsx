// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { PlayerAvatar } from '../src/platform/PlayerAvatar'
import { useLobby } from '../src/platform/useLobby'
import { useResource } from '../src/platform/live'
import type { Lobby, Match, User } from '../src/platform/api'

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

const user: User = { id: 'user', name: 'Lia', email: 'lia@example.test', avatarUrl: null, bannerUrl: null, isAdmin: false }
const season = { id: 1, startsOn: '2026-12-15', endsOn: null }
const rank = { category: 'Blitz', games: 8, league: 'Prata', division: 3, pdl: 45, seriesWins: null, seriesLosses: null, shields: 0 }
const rhythms = ['3+0','3+2','5+0','5+3','10+0','10+5','sem-limite'].map(id => ({
  id, minutes: id === 'sem-limite' ? 0 : Number(id.split('+')[0]),
  increment: id === 'sem-limite' ? 0 : Number(id.split('+')[1]),
  category: id === 'sem-limite' ? 'Clássicas' : id.startsWith('10+') ? 'Rápidas' : 'Blitz',
}))
const lobby: Lobby = { rhythms, queue: null, invite: null, matchId: null, lastRhythm: null }
const match: Match = {
  id: 'mesa', rhythm: '5+0', whiteId: 'user', whiteName: 'Lia', whiteAvatarUrl: null, blackId: 'rui', blackName: 'Rui', blackAvatarUrl: null, side: 'white', version: 3,
  board: '.'.repeat(40) + 'w' + '.'.repeat(23), legalMoves: [[40, 26, 12], [40, 26, 8]],
  whiteToMove: true, serverNow: '2026-01-01T00:00:00Z', whiteMs: 300000, blackMs: 300000,
  result: null, reason: null, drawOfferedBy: null, moves: [], score: null, rating: null,
  graceMs: 0, whiteOnline: true, blackOnline: true, abandonMs: null, drawDeclinedBy: null,
  rematchBy: null, rematchId: null, rematchDeclined: false, canRematch: false,
}
const json = (value: unknown) => Response.json(value)
const problem = (status: number, title: string, detail: string) => Response.json({ title, detail }, { status })
function loadCropPreview(dialog: HTMLElement, width = 1200, height = 800) {
  const image = dialog.querySelector<HTMLImageElement>('.profile-crop img')!
  Object.defineProperties(image, { naturalWidth: { value: width }, naturalHeight: { value: height } })
  fireEvent.load(image)
}
beforeEach(() => {
  history.replaceState(null, '', '/')
  sessionStorage.clear()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.useRealTimers() })

describe('mesa e sessão', () => {
  it('cria e cancela um convite, entra na fila exata e vai à mesa quando chega Refresh', async () => {
    history.replaceState(null, '', '/lobby')
    let activeLobby = lobby
    const fetcher = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/me')) return json(user)
      if (url.endsWith('/invites')) {
        if (init.method === 'POST') {
          expect(JSON.parse(String(init.body))).toEqual({ rhythm: '10+5' })
          activeLobby = { ...lobby, invite: { code: 'XYZ', rhythm: '10+5', expiresAt: '2026-01-02T00:00:00Z' } }
        } else { expect(init.method).toBe('DELETE'); activeLobby = lobby }
      }
      if (url.endsWith('/queue')) {
        expect(JSON.parse(String(init.body))).toEqual({ rhythm: '10+5' })
        activeLobby = { ...lobby, queue: '10+5' }
      }
      if (url.endsWith('/mesa')) return json(match)
      return json(activeLobby)
    })
    vi.stubGlobal('fetch', fetcher)
    render(<App/>)
    expect(await screen.findAllByRole('radio')).toHaveLength(7)
    expect(screen.getByText('Sem relógio')).toBeTruthy()
    expect(screen.getByRole<HTMLInputElement>('radio', { checked: true }).value).toBe('5+0')
    fireEvent.click(screen.getByRole('radio', { name: /10 \+ 5/ }))
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(screen.getByRole<HTMLInputElement>('radio', { checked: true }).value).toBe('10+5')
    fireEvent.click(screen.getByRole('button', { name: 'Criar convite privado' }))
    const link = await screen.findByDisplayValue(`${location.origin}/invite/XYZ`)
    expect((link as HTMLInputElement).readOnly).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar convite' }))
    await waitFor(() => expect(screen.queryByText('Compartilhe sua mesa')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Buscar partida' }))
    await screen.findByRole('heading', { name: /Procurando adversário/ })
    activeLobby = { ...lobby, matchId: 'mesa' }
    act(() => hub.on.mock.calls.find(([event]) => event === 'Refresh')![1]())
    await screen.findByRole('group', { name: /64 casas/ })
    expect(location.pathname).toBe('/match/mesa')
  })

  it.each([
    ['10+5', '10+5'],
    ['sem-limite', 'sem-limite'],
    ['1+0', '5+0'],
  ])('pré-seleciona o último ritmo jogado (%s), se ainda disponível', async (lastRhythm, expected) => {
    history.replaceState(null, '', '/lobby')
    let activeLobby = { ...lobby, lastRhythm }
    const posts: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(activeLobby)
      if (url === '/api/lobby/queue' && init.method === 'POST') {
        posts.push(JSON.parse(String(init.body)))
        activeLobby = { ...activeLobby, queue: expected }
        return json(activeLobby)
      }
      throw Error(url)
    }))
    render(<App/>)
    await screen.findAllByRole('radio')
    expect(screen.getByRole<HTMLInputElement>('radio', { checked: true }).value).toBe(expected)
    fireEvent.click(screen.getByRole('radio', { name: /3 \+ 2/ }))
    fireEvent.click(screen.getByRole('link', { name: 'Catálogo' }))
    fireEvent.click(screen.getByRole('link', { name: 'Lobby' }))
    await screen.findAllByRole('radio')
    expect(screen.getByRole<HTMLInputElement>('radio', { checked: true }).value).toBe(expected)
    fireEvent.click(screen.getByRole('button', { name: 'Buscar partida' }))
    await screen.findByRole('heading', { name: /Procurando adversário/ })
    expect(posts).toEqual([{ rhythm: expected }])
  })

  it('retoma o convite após login, envia a trajetória completa e recupera o resultado na reconexão', async () => {
    history.replaceState(null, '', '/invite/ABC')
    let activeLobby = lobby, current = match
    const sent: unknown[] = []
    const fetcher = vi.fn(async (url: string, init: RequestInit) => {
      if (init.method !== 'GET') expect(new Headers(init.headers).get('X-Monteverso')).toBe('1')
      if (url === '/api/accounts/me') return new Response(null, { status: 401 })
      if (url === '/api/accounts/login') return json(user)
      if (url === '/api/lobby') return json(activeLobby)
      if (url === '/api/lobby/invites/ABC') return json({ host: 'Rui', hostAvatarUrl: null, rhythm: { id: '5+3', minutes: 5, increment: 3, category: 'Blitz' }, expiresAt: '2026-01-02T00:00:00Z', own: false })
      if (url === '/api/lobby/invites/ABC/accept') { activeLobby = { ...lobby, matchId: match.id }; return json(activeLobby) }
      if (url === '/api/matches/mesa') return json(current)
      if (url === '/api/matches/mesa/moves') {
        sent.push(JSON.parse(String(init.body)))
        current = { ...match, version: 4, legalMoves: [], whiteToMove: false, moves: [{ path: [40, 26, 8], capture: true }] }
        return json(current)
      }
      throw Error(url)
    })
    vi.stubGlobal('fetch', fetcher)
    render(<App/>)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: user.email } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-de-teste' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    const accept = await screen.findByRole<HTMLButtonElement>('button', { name: 'Aceitar convite' })
    const facts = screen.getByText('Quem convida').closest('dl')!
    expect([...facts.querySelectorAll('div')].map(row => row.textContent)).toEqual([
      'Quem convidaRRui', 'JogoDamas', 'CategoriaBlitz', 'Ritmo5 + 35 min por jogador · +3 s por lance',
    ])
    expect(screen.queryByText(/ABC/)).toBeNull()
    await waitFor(() => expect(accept.disabled).toBe(false))
    fireEvent.click(accept)
    const grid = await screen.findByRole('group', { name: /64 casas/ })
    expect(location.pathname).toBe('/match/mesa')
    expect(within(grid).getAllByRole('button')).toHaveLength(64)
    fireEvent.click(within(grid).getByRole('button', { name: /^a3,/ }))
    fireEvent.click(within(grid).getByRole('button', { name: /^c5,/ }))
    expect(sent).toHaveLength(0)
    expect(within(grid).getAllByRole('button', { name: /destino disponível/ })).toHaveLength(2)
    fireEvent.click(within(grid).getByRole('button', { name: /^a7,/ }))
    await screen.findByText('Vez do adversário.')
    expect(sent).toEqual([{ path: [40, 26, 8], version: 3 }])
    expect(within(grid).getByRole('button', { name: /^a7,.*último lance/ })).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Lances' })).getByText('a3xc5xa7')).toBeTruthy()
    current = { ...current, result: 'white', version: 5, reason: 'resignation', score: { white: 1.5, black: 0.5 } }
    act(() => hub.onreconnected.mock.calls[0][0]())
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Vitória' })).toBeTruthy()
    expect(within(dialog).getByText('Desistência')).toBeTruthy()
    expect(within(dialog).getByText('1,5')).toBeTruthy()
    expect(within(dialog).getByText('0,5')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('heading', { name: 'Vitória' })).toBeTruthy()
    expect(sound.playSound.mock.calls.map(([name]) => name)).toEqual(['start', 'capture', 'end'])
    expect(hub.on.mock.calls[0][0]).toBe('Refresh')
  })

  it('avisa quando o convite expirou e não oferece aceitar', async () => {
    history.replaceState(null, '', '/invite/VELHO')
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(lobby)
      if (url === '/api/lobby/invites/VELHO') return Response.json({ detail: 'Convite inválido, expirado ou já utilizado.' }, { status: 410 })
      throw Error(url)
    }))
    render(<App/>)
    await screen.findByText(/Convite inválido, expirado ou já utilizado/)
    expect(screen.queryByRole('button', { name: 'Aceitar convite' })).toBeNull()
    expect(screen.queryByText('Quem convida')).toBeNull()
    expect(screen.queryByText(/VELHO/)).toBeNull()
  })

  function stubTable(initial: Match, commands: Record<string, (current: Match) => Match>) {
    let current = initial
    const posts: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(lobby)
      if (init.method === 'POST') {
        posts.push(url)
        current = commands[url](current)
        return json(current)
      }
      if (url === `/api/matches/${current.id}`) return json(current)
      if (url.startsWith('/api/matches/')) return json(tables[url])
      throw Error(url)
    }))
    const tables: Record<string, Match> = {}
    return { posts, tables, set: (next: Match) => { current = next } }
  }
  const refresh = () => act(() => hub.on.mock.calls.find(([event]) => event === 'Refresh')![1]())

  it('recusa o empate, mostra quem caiu com o prazo de abandono e confirma antes de sair da mesa', async () => {
    history.replaceState(null, '', '/match/mesa')
    const { posts } = stubTable({ ...match, whiteToMove: false, legalMoves: [], drawOfferedBy: 'black', blackOnline: false, abandonMs: 45000 }, {
      '/api/matches/mesa/draw/decline': m => ({ ...m, version: 4, drawOfferedBy: null, drawDeclinedBy: 'white' }),
      '/api/matches/mesa/resign': m => ({ ...m, version: 5, result: 'black', reason: 'Desistência' }),
    })
    render(<App/>)
    const offer = await screen.findByRole('group', { name: 'Rui propôs empate.' })
    expect(screen.getByText(/^Rui desconectou\. Se não voltar, você vence por abandono em 0:4\d\.$/)).toBeTruthy()
    expect(document.querySelector('.presence.off')?.closest('.seat')?.textContent).toContain('Rui')
    expect(document.querySelector('.presence.on')?.closest('.seat')?.textContent).toContain('Lia')
    fireEvent.click(within(offer).getByRole('button', { name: 'Recusar' }))
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Rui propôs empate.' })).toBeNull())
    expect(posts).toEqual(['/api/matches/mesa/draw/decline'])
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Propor empate' }).disabled).toBe(false)

    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    fireEvent.click(screen.getByRole('link', { name: 'Lobby' }))
    let dialog = await screen.findByRole('dialog', { name: 'Sair da partida?' })
    expect(within(dialog).getByText(/contará como derrota/)).toBeTruthy()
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
    expect(posts).toEqual(['/api/matches/mesa/draw/decline', '/api/matches/mesa/resign'])
  })

  it('troca a categoria do ranking e não oferece configurações a uma conta comum', async () => {
    history.replaceState(null, '', '/ranking')
    const board = { season, game: 'Damas', categories: ['Blitz', 'Rápidas'], hasNext: false }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(lobby)
      if (url === '/api/ranking?category=Blitz&page=1') return json({ ...board,
        items: [{ position: 1, id: 'rui', name: 'Rui', avatarUrl: null, rank }] })
      if (url === '/api/ranking?category=R%C3%A1pidas&page=1') return json({ ...board, items: [] })
      throw Error(url)
    }))
    render(<App/>)
    expect((await screen.findByRole('link', { name: 'Rui' })).getAttribute('href')).toBe('/player/rui')
    expect(screen.getByText('45 PDL')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Configurações da temporada' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Rápidas' }))
    expect(await screen.findByText(/Ainda não há jogadores classificados/)).toBeTruthy()
    expect(screen.queryByText('45 PDL')).toBeNull()
  })

  it('repete a página que falhou, reinicia na primeira por categoria e ignora resposta antiga', async () => {
    history.replaceState(null, '', '/ranking')
    const board = { season, game: 'Damas', categories: ['Blitz', 'Rápidas'], hasNext: false }
    const player = { position: 1, id: 'rui', name: 'Rui', avatarUrl: null, rank }
    let retry = false
    let delayed = false
    let finish!: (response: Response) => void
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(lobby)
      if (url === '/api/ranking?category=Blitz&page=1') return json({ ...board, hasNext: true, items: [player] })
      if (url === '/api/ranking?category=Blitz&page=2') {
        if (!retry) return problem(503, 'Indisponível', 'Ranking indisponível.')
        if (delayed) return new Promise<Response>(resolve => { finish = resolve })
        return json({ ...board, items: [{ ...player, position: 21, name: 'Isa',
          rank: { ...rank, seriesWins: 1, seriesLosses: 1, pdl: null } }] })
      }
      if (url === '/api/ranking?category=R%C3%A1pidas&page=1') return json({ ...board, items: [] })
      throw Error(url)
    }))
    render(<App/>)
    const next = await screen.findByRole('button', { name: 'Próxima' })
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Anterior' }).disabled).toBe(true)
    fireEvent.click(next)
    await screen.findByText(/Ranking indisponível/)
    retry = true
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await screen.findByText('21º')
    expect(screen.getByText('MD3 · 1 × 1')).toBeTruthy()
    expect(screen.queryByText(/PDL/)).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Próxima' }).disabled).toBe(true)
    delayed = true
    act(() => window.dispatchEvent(new Event('focus')))
    fireEvent.click(screen.getByRole('button', { name: 'Rápidas' }))
    await screen.findByText(/classificados em Rápidas/)
    await act(async () => finish(json({ ...board, items: [player] })))
    expect(screen.queryByRole('link', { name: 'Rui' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Paginação do ranking' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Rápidas' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('não consulta nem permite administrar temporadas abrindo a URL sem permissão', async () => {
    history.replaceState(null, '', '/settings')
    const fetcher = vi.fn(async (url: string) => url.endsWith('/me') ? json(user) : json(lobby))
    vi.stubGlobal('fetch', fetcher)
    render(<App/>)
    await screen.findByRole('heading', { name: 'Caminho não encontrado.' })
    expect(fetcher.mock.calls.some(([url]) => url.startsWith('/api/seasons'))).toBe(false)
    expect(screen.queryByRole('button', { name: 'Iniciar temporada' })).toBeNull()
  })

  it('não sai da mesa se a rendição falhar e permite tentar novamente', async () => {
    history.replaceState(null, '', '/match/mesa')
    let attempts = 0
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(lobby)
      if (url === '/api/matches/mesa') return json(match)
      if (url === '/api/matches/mesa/resign') return ++attempts === 1 ?
        problem(503, 'Indisponível', 'Não foi possível desistir.') : json({ ...match, version: 4, result: 'black' })
      throw Error(url)
    }))
    render(<App/>)
    await screen.findByRole('group', { name: /64 casas/ })
    fireEvent.click(screen.getByRole('link', { name: 'Lobby' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sair da partida?' })
    const leave = within(dialog).getByRole('button', { name: 'Sair da partida' })
    fireEvent.click(leave)
    await screen.findByText('Não foi possível desistir.')
    expect(location.pathname).toBe('/match/mesa')
    expect(dialog.isConnected).toBe(true)
    expect(screen.queryByText(/PDL/)).toBeNull()
    fireEvent.click(leave)
    await waitFor(() => expect(location.pathname).toBe('/lobby'))
    expect(attempts).toBe(2)
  })

  it('reabre o resultado em Campeão sem divisão e com a perda e a penalidade individuais', async () => {
    history.replaceState(null, '', '/match/mesa')
    stubTable({ ...match, result: 'black', reason: 'Abandono por desconexão', legalMoves: [],
      rating: { season: 3, rank: { ...rank, league: 'Campeão', division: null, pdl: 245, shields: 3 },
        pdlChange: -45, abandoned: true } }, {})
    render(<App/>)
    await screen.findByText('Campeão')
    expect(screen.getByText('245 PDL')).toBeTruthy()
    expect(screen.getByText('-45 PDL')).toBeTruthy()
    expect(screen.getByText('Proteção contra rebaixamento: 3')).toBeTruthy()
    expect(screen.getByText('Penalidade por desconexão aplicada.')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('durante a MD5 não exibe PDL nem patente no resultado de abandono', async () => {
    history.replaceState(null, '', '/match/mesa')
    const table = stubTable(match, {})
    render(<App/>)
    await screen.findByRole('group', { name: /64 casas/ })
    table.set({ ...match, version: 4, result: 'black', reason: 'Abandono por desconexão', legalMoves: [],
      rating: { season: 4, rank: { ...rank, league: null, division: null, games: 4, pdl: null },
        pdlChange: null, abandoned: true } })
    refresh()
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('MD5 · 4 de 5')).toBeTruthy()
    expect(dialog.getByText('Penalidade por desconexão aplicada.')).toBeTruthy()
    expect(screen.queryByText(/PDL|Prata|Proteção contra rebaixamento/)).toBeNull()
  })

  it('permite ao admin iniciar sem data de fim e programar a virada depois', async () => {
    history.replaceState(null, '', '/ranking')
    const commands: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (url === '/api/accounts/me') return json({ ...user, isAdmin: true })
      if (url === '/api/lobby') return json(lobby)
      if (url.startsWith('/api/ranking?')) return json({ season: null, categories: [], items: [], hasNext: false })
      if (url === '/api/seasons/current') return json({ season: null, today: '2026-12-15' })
      commands.push(`${init.method} ${url}`)
      if (url === '/api/seasons') return json(season)
      if (url === '/api/seasons/1/end') return json({ ...season, ...JSON.parse(String(init.body)) })
      throw Error(url)
    }))
    render(<App/>)
    fireEvent.click(await screen.findByRole('link', { name: 'Configurações da temporada' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Iniciar temporada' }))
    const date = await screen.findByLabelText<HTMLInputElement>('Último dia da temporada')
    expect(date.min).toBe('2026-12-15')
    fireEvent.change(date, { target: { value: '2027-01-31' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar data' }))
    expect(await screen.findByText(/Fim em 31\/01\/2027/)).toBeTruthy()
    expect(commands).toEqual(['POST /api/seasons', 'PUT /api/seasons/1/end'])
  })

  it('abre pelo nome do adversário o perfil público dele com o histórico, sem email', async () => {
    history.replaceState(null, '', '/match/mesa')
    const finished: Match = { ...match, legalMoves: [], result: 'black', reason: 'Desistência', score: { white: 0, black: 1 } }
    const requested: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      requested.push(url)
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(lobby)
      if (url === '/api/matches/mesa') return json(finished)
      if (url === '/api/players/rui') return json({ id: 'rui', name: 'Rui', avatarUrl: null, bannerUrl: null })
      if (url === '/api/players/rui/ratings') return json({ season, game: 'Damas',
        ranks: [{ ...rank, pdl: null, seriesWins: 1, seriesLosses: 0 }] })
      if (url === '/api/players/user/ratings') return json({ season, game: 'Damas',
        ranks: [{ ...rank, league: null, division: null, pdl: null, games: 2 }] })
      if (url === '/api/matches/outra') return json({
        ...finished, id: 'outra', whiteId: 'cris', whiteName: 'Cris', side: null, canRematch: false, result: 'draw',
      })
      if (url === '/api/players/rui/history?page=1') return json({ hasNext: true, items: [
        { id: 'mesa', gameName: 'Damas', rhythm: '5+0', opponentId: 'user', opponent: 'Lia', opponentAvatarUrl: null, result: 'black', finishedAt: '2026-01-01T00:10:00Z', side: 'black' },
        { id: 'outra', gameName: 'Damas', rhythm: '3+0', opponentId: 'cris', opponent: 'Cris', opponentAvatarUrl: null, result: 'draw', finishedAt: '2026-01-01T00:00:00Z', side: 'white' },
      ] })
      if (url.startsWith('/api/players/rui/history?')) return json({ items: [], hasNext: false })
      if (url === '/api/players/user/history?page=1') return json({ hasNext: false, items: [
        { id: 'mesa', gameName: 'Damas', rhythm: '5+0', opponentId: 'rui', opponent: 'Rui', opponentAvatarUrl: null, result: 'black', finishedAt: '2026-01-01T00:10:00Z', side: 'white' },
      ] })
      throw Error(url)
    }))
    render(<App/>)
    await screen.findByText('Partida encerrada')
    const seats = document.querySelectorAll('.seat')
    expect(within(seats[1] as HTMLElement).queryByRole('link')).toBeNull()
    fireEvent.click(within(seats[0] as HTMLElement).getByRole('link', { name: 'Rui' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Rui' })).toBeTruthy()
    expect(location.pathname).toBe('/player/rui')
    expect(screen.queryByRole('link', { name: 'Editar perfil' })).toBeNull()
    expect(screen.queryByText(/@/)).toBeNull()
    expect(await screen.findByText(/MD3 · 1 × 0/)).toBeTruthy()
    expect(screen.queryByText(/PDL/)).toBeNull()
    const matches = screen.getByRole('heading', { name: 'Histórico de partidas' }).closest('section')!
    expect(await within(matches).findByRole('link', { name: 'Cris' })).toBeTruthy()
    expect(within(matches).getByText(/^Damas · 5\+0/)).toBeTruthy()
    expect(within(matches).getByText(/^Damas · 3\+0/)).toBeTruthy()
    expect(within(matches).getByText('Vitória').className).toContain('history-result--victory')
    expect(within(matches).getByText('Empate').className).toContain('history-result--draw')
    fireEvent.click(within(matches).getByRole('button', { name: 'Próxima' }))
    expect(await within(matches).findByText('Página 2')).toBeTruthy()
    fireEvent.change(within(matches).getByLabelText('Jogo'), { target: { value: 'Damas' } })
    fireEvent.change(within(matches).getByLabelText('Nome do adversário'), { target: { value: 'Cris' } })
    const againstMe = within(matches).getByRole('button', { name: 'Contra mim' })
    fireEvent.click(againstMe)
    expect(againstMe.getAttribute('aria-pressed')).toBe('true')
    expect(await within(matches).findByText('Nenhuma partida corresponde aos filtros.')).toBeTruthy()
    expect(requested).toContain('/api/players/rui/history?page=1&game=Damas&search=Cris&againstMe=true')
    fireEvent.click(againstMe)
    fireEvent.change(within(matches).getByLabelText('Nome do adversário'), { target: { value: '' } })
    fireEvent.change(within(matches).getByLabelText('Jogo'), { target: { value: '' } })
    expect(requested).not.toContain('/api/matches/history')
    fireEvent.click(await within(matches).findByRole('link', { name: 'Ver partida contra Cris' }))
    expect(await screen.findByText('Somente leitura')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Empate' })).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Mesa' })).getByRole('link', { name: 'Cris' }).getAttribute('href')).toBe('/player/cris')
    expect(screen.queryByRole('button', { name: 'Revanche' })).toBeNull()
    const board = screen.getByRole('group', { name: /Tabuleiro de damas/ })
    expect(within(board).getAllByRole('button').every(cell => (cell as HTMLButtonElement).disabled)).toBe(true)
    fireEvent.click(screen.getByRole('link', { name: 'Lia' }))
    expect(await screen.findByRole('heading', { name: 'Meu perfil' })).toBeTruthy()
    const mine = screen.getByRole('heading', { name: 'Histórico de partidas' }).closest('section')!
    expect(await screen.findByText(/MD5 · 2 de 5/)).toBeTruthy()
    expect(await within(mine).findByRole('link', { name: 'Ver partida contra Rui' })).toBeTruthy()
    expect(within(mine).getByText('Derrota').className).toContain('history-result--defeat')
    expect(within(mine).getByRole('link', { name: 'Rui' }).getAttribute('href')).toBe('/player/rui')
    expect(within(mine).getByLabelText('Jogo')).toBeTruthy()
    expect(within(mine).getByLabelText('Nome do adversário')).toBeTruthy()
    expect(within(mine).queryByRole('button', { name: 'Contra mim' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Editar perfil' })).toBeTruthy()
    expect(requested).not.toContain('/api/matches/history')
  })

  it('pede revanche, aguarda o adversário e entra na nova mesa com a carência do relógio', async () => {
    history.replaceState(null, '', '/match/mesa')
    const finished: Match = { ...match, legalMoves: [], result: 'black', reason: 'Abandono por desconexão', score: { white: 0, black: 1 }, canRematch: true }
    const table = stubTable(finished, { '/api/matches/mesa/rematch': m => ({ ...m, version: 4, rematchBy: 'white' }) })
    table.tables['/api/matches/nova'] = { ...match, id: 'nova', whiteId: 'rui', whiteName: 'Rui', blackId: 'user', blackName: 'Lia', side: 'black', legalMoves: [], graceMs: 5000 }
    render(<App/>)
    expect(await screen.findByText('Abandono por desconexão')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Revanche' }))
    expect(await screen.findByText('Revanche enviada. Aguardando Rui…')).toBeTruthy()
    expect(table.posts).toEqual(['/api/matches/mesa/rematch'])
    table.set({ ...finished, version: 5, rematchId: 'nova', canRematch: false })
    refresh()
    await waitFor(() => expect(location.pathname).toBe('/match/nova'))
    expect(await screen.findByText('O relógio começa em 5 s.')).toBeTruthy()
    expect(document.querySelector('.clock.running')).toBeNull()
  })

  it('preserva o contêiner global ao fechar o modal durante o pedido de revanche', async () => {
    history.replaceState(null, '', '/match/mesa')
    let current = match
    let finish!: (response: Response) => void
    let attempts = 0
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (url === '/api/accounts/me') return json(user)
      if (url === '/api/lobby') return json(lobby)
      if (url === '/api/matches/mesa/rematch' && init.method === 'POST') {
        if (++attempts === 1) return problem(409, 'Revanche indisponível.', 'Não foi possível pedir revanche.')
        return new Promise<Response>(resolve => { finish = resolve })
      }
      if (url === '/api/matches/mesa') return json(current)
      throw Error(url)
    }))
    render(<App/>)
    await screen.findByRole('group', { name: /64 casas/ })
    current = { ...match, version: 4, result: 'white', reason: 'resignation', canRematch: true,
      rating: { season: 1, rank, pdlChange: 23, abandoned: false } }
    refresh()
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('+23 PDL')).toBeTruthy()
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
  })

  it('esconde os relógios na partida sem limite de tempo', async () => {
    history.replaceState(null, '', '/match/mesa')
    stubTable({ ...match, rhythm: 'sem-limite', whiteMs: 0, blackMs: 0 }, {})
    render(<App/>)
    await screen.findByRole('group', { name: /64 casas/ })
    expect(screen.getByText('Sem limite')).toBeTruthy()
    expect(document.querySelector('.clock')).toBeNull()
  })

  it('não troca um resultado de mutação por uma leitura anterior mais lenta', async () => {
    let finish!: (response: Response) => void
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { finish = resolve })))
    const { result } = renderHook(() => useResource<Lobby>('/lobby', 0))
    act(() => result.current.commit({ ...lobby, queue: '3+2' }))
    await act(async () => finish(json(lobby)))
    expect(result.current.data?.queue).toBe('3+2')
  })

  it('renova somente a fila ativa a cada 25s, sem reinscrição quando o servidor expira a fila', async () => {
    vi.useFakeTimers()
    let queue: string | null = '5+3'
    const posts: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === 'POST') { posts.push(url); expect(init.body).toBeUndefined(); return new Response(null, { status: 204 }) }
      return json({ ...lobby, queue })
    }))
    const { result } = renderHook(() => useLobby())
    await act(async () => {})
    await act(async () => vi.advanceTimersByTimeAsync(25000))
    expect(posts).toEqual(['/api/lobby/presence'])
    queue = null
    await act(async () => result.current.reload())
    await act(async () => vi.advanceTimersByTimeAsync(50000))
    expect(posts).toEqual(['/api/lobby/presence'])
    expect(result.current.data?.queue).toBeNull()
  })
})

describe('links de email', () => {
  function stubLink(status = 204) {
    const calls: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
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
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url === '/api/accounts/me' ?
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
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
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
    vi.stubGlobal('fetch', fetcher)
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
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (url === '/api/accounts/me') return signedIn ? json(user) : new Response(null, { status: 401 })
      if (url.endsWith('/ratings')) return json({ season: null, game: 'Damas', ranks: [] })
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
    expect(await screen.findByRole('heading', { name: 'Meu perfil' })).toBeTruthy()
    expect(screen.queryByText(user.email)).toBeNull()
    expect(screen.getByRole('heading', { name: user.name }).closest('.panel')).toBeTruthy()
    const cover = document.querySelector<HTMLElement>('.profile-cover')!
    expect(cover.closest('.panel')).toBeNull()
    expect(cover.querySelector('.profile-images-avatar .avatar')?.textContent).toBe('L')
    expect(screen.queryByLabelText('Nome de jogador')).toBeNull()
    expect(screen.queryByLabelText('Email')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Ir para o lobby' })).toBeNull()
    const edit = screen.getByRole('link', { name: 'Editar perfil' })
    expect(edit.textContent).toBe('')
    fireEvent.click(edit)
    expect(await screen.findByRole('heading', { name: 'Editar perfil' })).toBeTruthy()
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
    expect(await screen.findByRole('heading', { name: 'Meu perfil' })).toBeTruthy()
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
    fireEvent.click(within(bannerDialog).getByRole('button', { name: 'Selecionar banner de perfil' }))
    expect(openBannerFile).toHaveBeenCalledOnce()
    expect(bannerInput.hidden).toBe(true)
    expect(bannerDialog.querySelector('.profile-banner-preview .profile-images-avatar img')?.getAttribute('src')).toBe(avatarUrl)
    fireEvent.change(bannerInput, { target: { files: [file] } })
    loadCropPreview(bannerDialog)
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
    expect(document.querySelector('.profile-cover .profile-images-avatar img')?.getAttribute('src')).toBe(avatarUrl)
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
    expect(await screen.findByRole('heading', { name: 'Editar perfil' })).toBeTruthy()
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
