import { useEffect } from 'react'
import { api, type Lobby } from './api'
import { useResource } from './live'

export function useLobby() {
  const resource = useResource<Lobby>('/lobby', state => state?.queue || state?.invite ? 3500 : 15000)
  const queue = resource.data?.queue
  const reload = resource.reload
  useEffect(() => {
    if (!queue) return
    let active = true
    const timer = setInterval(() => {
      void api('/lobby/presence', 'POST').catch(() => { if (active) reload() })
    }, 25000)
    return () => { active = false; clearInterval(timer) }
  }, [queue, reload])
  return resource
}
