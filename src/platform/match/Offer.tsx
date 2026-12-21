import { useContext, useId } from 'react'
import { createPortal } from 'react-dom'
import { OfferTarget } from '../games'

export function Offer({ title, children, busy, blocked, accept, decline }: {
  title: string; children: string; busy: boolean; blocked?: boolean; accept: () => void; decline: () => void
}) {
  const target = useContext(OfferTarget)
  const id = useId()
  const offer = <div className="offer-box" role="group" aria-labelledby={id}>
    <strong id={id}>{title}</strong>
    <p>{children}</p>
    <div className="offer-actions">
      <button type="button" className="btn primary small" disabled={busy || blocked} onClick={accept}>Aceitar</button>
      <button type="button" className="btn quiet small" disabled={busy} onClick={decline}>Recusar</button>
    </div>
  </div>
  return target ? createPortal(offer, target) : offer
}
