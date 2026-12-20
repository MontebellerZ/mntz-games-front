import { useEffect } from 'react'
import { api, type Lobby } from './api'
import { useResource } from './live'

export function useLobby() {
  const resource = useResource<Lobby>('/lobby', state => state?.queue || state?.room ? 3500 : 15000)
  // Tickets and room seats expire unless renewed; any open page of the site renews them.
  const waiting = Boolean(resource.data?.queue || resource.data?.room)
  const reload = resource.reload
  useEffect(() => {
    if (!waiting) return
    let active = true
    const timer = setInterval(() => {
      void api('/lobby/presence', 'POST').catch(() => { if (active) reload() })
    }, 25000)
    return () => { active = false; clearInterval(timer) }
  }, [waiting, reload])
  return resource
}
