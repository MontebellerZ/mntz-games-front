import { useEffect, useState } from 'react'

/**
 * Milliseconds since a snapshot arrived (`received`, from `performance.now()`), refreshed every `step` while some
 * countdown of that snapshot is still running, i.e. while `until` is ahead of the elapsed time.
 */
export function useElapsed(until: number, received: number, step: number) {
  const [now, setNow] = useState(() => performance.now())
  const elapsed = Math.max(0, now - received)
  const ticking = until > elapsed
  useEffect(() => {
    if (!ticking) return
    const timer = setInterval(() => setNow(performance.now()), step)
    return () => clearInterval(timer)
  }, [ticking, received, step])
  return elapsed
}
