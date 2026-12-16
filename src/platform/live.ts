import { useCallback, useEffect, useRef, useState } from 'react'
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { api, errorText } from './api'

const refreshEvent = 'monteverso-refresh'
export const refreshAll = () => window.dispatchEvent(new Event(refreshEvent))
export type LinkStatus = 'connecting' | 'live' | 'polling'

export function useConnection(userId?: string) {
  const [status, setStatus] = useState<LinkStatus>('connecting')
  useEffect(() => {
    if (!userId) return
    let active = true
    let retry: ReturnType<typeof setTimeout>
    const hub = new HubConnectionBuilder().withUrl('/hub/game', { withCredentials: true })
      .withAutomaticReconnect().configureLogging(LogLevel.None).build()
    const ready = () => { if (active) { setStatus('live'); refreshAll() } }
    const start = () => {
      if (!active) return
      void hub.start().then(ready).catch(() => {
        if (active) { setStatus('polling'); retry = setTimeout(start, 8000) }
      })
    }
    hub.on('Refresh', refreshAll)
    hub.onreconnecting(() => { if (active) setStatus('polling') })
    hub.onreconnected(ready)
    hub.onclose(() => {
      if (active) { setStatus('polling'); clearTimeout(retry); retry = setTimeout(start, 5000) }
    })
    start()
    return () => { active = false; clearTimeout(retry); hub.off('Refresh', refreshAll); void hub.stop() }
  }, [userId])
  return status
}

type Snapshot<T> = { data: T; received: number }
type Accept<T> = (previous: T, next: T) => boolean

// One read in flight per resource; notifications arriving during a read trigger a trailing read.
export function useResource<T>(path: string, polling: number | ((data: T | null) => number), accept?: Accept<T>) {
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null)
  const [error, setError] = useState('')
  const trigger = useRef<() => void>(() => {})
  const epoch = useRef(0)
  const commit = useCallback((data: T, received = performance.now()) => {
    ++epoch.current
    setError('')
    setSnapshot(old => old && accept && !accept(old.data, data) ? old : { data, received })
  }, [accept])
  const reload = useCallback(() => trigger.current(), [])
  useEffect(() => {
    const controller = new AbortController()
    let busy = false, queued = false
    async function read() {
      if (controller.signal.aborted) return
      if (busy) { queued = true; return }
      busy = true
      const current = epoch.current, started = performance.now()
      try {
        const data = await api<T>(path, 'GET', undefined, controller.signal)
        if (!controller.signal.aborted && epoch.current === current) commit(data, (started + performance.now()) / 2)
      } catch (e) {
        if (!controller.signal.aborted && epoch.current === current) setError(errorText(e))
      } finally {
        busy = false
        if (queued) { queued = false; void read() }
      }
    }
    trigger.current = read
    const visible = () => { if (!document.hidden) void read() }
    window.addEventListener(refreshEvent, read)
    window.addEventListener('online', read)
    window.addEventListener('focus', read)
    document.addEventListener('visibilitychange', visible)
    void read()
    return () => {
      controller.abort()
      trigger.current = () => {}
      window.removeEventListener(refreshEvent, read)
      window.removeEventListener('online', read)
      window.removeEventListener('focus', read)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [path, commit])
  const pollMs = typeof polling === 'number' ? polling : polling(snapshot?.data ?? null)
  useEffect(() => {
    if (!pollMs) return
    const timer = setInterval(reload, pollMs)
    return () => clearInterval(timer)
  }, [pollMs, reload])
  return { data: snapshot?.data ?? null, received: snapshot?.received ?? 0, error, reload, commit }
}
