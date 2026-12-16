import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../src/platform/api'

afterEach(() => vi.unstubAllGlobals())

it.each(['POST', 'DELETE'] as const)('envia o cabeçalho e o cookie em %s', async method => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetcher)
  await api('/lobby/queue', method)
  const [url, init] = fetcher.mock.calls[0]
  expect(url).toBe('/api/lobby/queue')
  expect(init.credentials).toBe('same-origin')
  expect(new Headers(init.headers).get('X-Monteverso')).toBe('1')
})

it('apresenta os detalhes de validação de ProblemDetails', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
    title: 'Dados inválidos', errors: { email: ['Email inválido.'] },
  }, { status: 400 })))
  await expect(api('/accounts/register', 'POST', {})).rejects.toThrow('Email inválido.')
})
