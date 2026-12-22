import { useSyncExternalStore } from 'react'
import { scrollPageToTop } from './appScroll'

type Guard = { href: string; ask: (proceed: () => void) => void }
let guard: Guard | null = null
let internal = false

const subscribe = (notify: () => void) => {
  window.addEventListener('popstate', notify)
  return () => window.removeEventListener('popstate', notify)
}
export const useLocation = () => useSyncExternalStore(subscribe, () => location.pathname + location.search)

function go(href: string, replace: boolean) {
  history[replace ? 'replaceState' : 'pushState'](null, '', href)
  internal = true
  try { window.dispatchEvent(new Event('popstate')) } finally { internal = false }
  scrollPageToTop()
}

/** While registered, leaving the current page through the site asks first; the returned function removes it. */
export function setNavigationGuard(ask: Guard['ask']) {
  const current: Guard = { href: location.pathname + location.search, ask }
  guard = current
  return () => { if (guard === current) guard = null }
}

export function navigate(href: string, replace = false) {
  if (href === location.pathname + location.search) return
  const current = guard
  if (current) current.ask(() => { if (guard === current) guard = null; go(href, replace) })
  else go(href, replace)
}

// Back/forward already changed the address: put the guarded page back on top and leave only after confirmation.
// Going back from that restored entry always lands on the page the browser was heading to.
window.addEventListener('popstate', () => {
  const current = guard
  if (internal || !current || location.pathname + location.search === current.href) return
  history.pushState(null, '', current.href)
  current.ask(() => { if (guard === current) guard = null; history.back() })
})

export function safeNext(value: string | null) {
  return value && /^\/(?:(?:invite|room|match|player)\/[A-Za-z0-9_-]+|lobby(?:\?game=[A-Za-z0-9_-]+)?|profile(?:\/edit)?|history|ranking|settings)$/.test(value) ? value : null
}
export function rememberInvite(path: string) {
  if (safeNext(path)?.startsWith('/invite/')) {
    try { sessionStorage.setItem('pending-invite', path) } catch { /* Storage may be disabled. */ }
  }
}
export function pendingInvite() {
  try { return safeNext(sessionStorage.getItem('pending-invite')) } catch { return null }
}
export function forgetInvite() {
  try { sessionStorage.removeItem('pending-invite') } catch { /* Storage may be disabled. */ }
}
export function accountHref(mode: string, next: string | null) {
  return `/${mode}${safeNext(next) ? `?next=${encodeURIComponent(next!)}` : ''}`
}
