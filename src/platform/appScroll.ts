const modalScrollClass = 'modal-scroll'
const appRoot = () => document.getElementById('root')

export function scrollPageToTop() {
  const root = appRoot()
  if (root && document.documentElement.classList.contains(modalScrollClass)) root.scrollTo(0, 0)
  else window.scrollTo(0, 0)
}

function isBackdrop(target: EventTarget | null, x: number, y: number) {
  if (!(target instanceof HTMLDialogElement) || !target.matches(':modal')) return false
  const { left, right, top, bottom } = target.getBoundingClientRect()
  return x < left || x >= right || y < top || y >= bottom
}

export function manageModalScroll() {
  const root = appRoot()
  if (!root) return

  const viewport = document.documentElement
  const setModalScroll = (open: boolean) => {
    if (open === viewport.classList.contains(modalScrollClass)) return
    // The browser paints its viewport scrollbar above the backdrop; an app scrollbar stays below it.
    if (open) {
      const y = window.scrollY
      viewport.classList.add(modalScrollClass)
      root.scrollTop = y
    } else {
      const y = root.scrollTop
      viewport.classList.remove(modalScrollClass)
      window.scrollTo(0, y)
    }
  }
  const sync = () => setModalScroll(Boolean(root.querySelector('dialog:modal')))
  const observer = new MutationObserver(sync)
  observer.observe(root, { subtree: true, childList: true, attributeFilter: ['open'] })
  sync()

  // Native modals leave the background inert, so backdrop gestures cannot reach the app scroller.
  const wheel = (event: WheelEvent) => {
    const { deltaMode } = event
    if (event.ctrlKey || !event.deltaY || !isBackdrop(event.target, event.clientX, event.clientY)) return
    const unit = deltaMode === WheelEvent.DOM_DELTA_LINE ? parseFloat(getComputedStyle(document.body).lineHeight)
      : deltaMode === WheelEvent.DOM_DELTA_PAGE ? root.clientHeight : 1
    event.preventDefault()
    root.scrollTop += event.deltaY * unit
  }

  let touchY: number | undefined
  function touchStart(event: TouchEvent) {
    const touch = event.touches[0]
    touchY = touch && event.touches.length === 1 && isBackdrop(event.target, touch.clientX, touch.clientY) ? touch.clientY : undefined
  }
  const touchMove = (event: TouchEvent) => {
    if (touchY === undefined || event.touches.length !== 1 || !viewport.classList.contains(modalScrollClass)) return
    const y = event.touches[0].clientY
    event.preventDefault()
    root.scrollTop += touchY - y
    touchY = y
  }

  root.addEventListener('wheel', wheel, { passive: false })
  root.addEventListener('touchstart', touchStart, { passive: true })
  root.addEventListener('touchmove', touchMove, { passive: false })
  return () => {
    observer.disconnect()
    setModalScroll(false)
    root.removeEventListener('wheel', wheel)
    root.removeEventListener('touchstart', touchStart)
    root.removeEventListener('touchmove', touchMove)
  }
}
