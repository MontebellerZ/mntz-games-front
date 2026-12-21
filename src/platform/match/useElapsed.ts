import { useEffect, useState } from 'react'

/**
 * Milliseconds since a snapshot arrived (`received`, from `performance.now()`), refreshed every `step` while some
 * countdown of that snapshot is still running, i.e. while `until` is ahead of the elapsed time.
 * Supply the snapshot's server time to keep a shared animation timeline from rewinding on a delayed refresh.
 */
export function useElapsed(until: number, received: number, step: number, serverNow = received) {
  const offset = serverNow - received
  const [now, setNow] = useState(() => performance.now() + offset)
  const elapsed = Math.max(0, now - serverNow)
  const ticking = until > elapsed
  useEffect(() => {
    if (!ticking) return
    const timer = setInterval(() => {
      const next = performance.now() + offset
      setNow(previous => Math.max(previous, next))
    }, step)
    return () => clearInterval(timer)
  }, [ticking, received, step, offset])
  return elapsed
}
