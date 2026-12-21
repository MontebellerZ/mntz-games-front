import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ToastContainer } from 'react-toastify'

export function Notifications() {
  const [layer] = useState(() => {
    const element = document.createElement('div')
    element.className = 'notification-layer'
    element.setAttribute('popover', 'manual')
    return element
  })
  useLayoutEffect(() => {
    function syncLayer() {
      const dialogs = document.querySelectorAll('dialog[open]')
      // A native modal makes elements outside it inert; the popover keeps toasts at viewport level.
      const parent = dialogs.item(dialogs.length - 1) ?? document.body
      if (layer.parentElement !== parent) {
        layer.hidePopover?.()
        parent.appendChild(layer)
      }
      if (!layer.matches(':popover-open')) layer.showPopover?.()
    }
    const observer = new MutationObserver(syncLayer)
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
    syncLayer()
    return () => { observer.disconnect(); layer.remove() }
  }, [layer])

  return createPortal(<ToastContainer
    position="top-right"
    autoClose={6000}
    limit={4}
    newestOnTop
    pauseOnHover
    role="status"
    aria-label="Notificações"
    closeButton={({ closeToast }) => <button type="button" className="Toastify__close-button toast-close" aria-label="Fechar notificação" onClick={closeToast}>×</button>}
  />, layer)
}
