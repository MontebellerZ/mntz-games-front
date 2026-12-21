import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { SeatView } from '../../platform/api'
import { Icon } from '../../platform/ui'
import back from './cards/verso.jpg'
import type { Flight, Frame, State } from './timeline'
import { ink } from './trail'

const images = import.meta.glob<string>('./cards/*.jpg', { eager: true, import: 'default' })
const image = (card: number) => images[`./cards/${card}.jpg`]

export function Piles({ frame }: { frame: Frame }) {
  return <div className="dx-piles">
    {(['deck', 'discard'] as const).map(key => {
      const count = frame[key], label = key === 'deck' ? 'Monte' : 'Descarte'
      const depth = Math.ceil(count / 7)
      return <div className="dx-pile" key={key} aria-label={`${label}: ${count} cartas`}>
        <div data-anchor={key}>
          {count ? <>
            <span style={{ height: depth }}/>
            <img src={back} alt="" style={{ transform: `translateY(-${depth}px)` }}/>
          </> : <Icon name="layers"/>}
          <b>{count}</b>
        </div>
        {label}
      </div>
    })}
  </div>
}

export function FlyingCard({ flight }: { flight: Flight }) {
  const ref = useRef<HTMLImageElement>(null)
  const { from, to, kind, index, duration, card } = flight
  const [age] = useState(flight.age)
  useLayoutEffect(() => {
    const el = ref.current!, arena = el.parentElement!
    const bounds = arena.getBoundingClientRect()
    for (const [name, anchor] of [['from', from], ['to', to]]) {
      const rect = arena.querySelector(`[data-anchor="${anchor}"]`)!.getBoundingClientRect()
      el.style.setProperty(`--${name}-x`, `${rect.x - bounds.x + rect.width / 2}px`)
      el.style.setProperty(`--${name}-y`, `${rect.y - bounds.y + rect.height / 2}px`)
      if (kind === 'collect' && name === 'from') el.style.width = `${rect.width}px`
    }
    el.style.setProperty('--sway', `${(index % 2 ? 1 : -1) * (24 + index % 4 * 13)}px`)
    // Delayed flights must not start with unresolved keyframe coordinates on the compositor.
    el.dataset.ready = ''
  }, [from, to, kind, index])
  return <img ref={ref} src={card ? image(card) : back} alt="" className={`dx-flight dx-${kind}-flight`}
    style={{ animationDuration: `${duration}ms`, animationDelay: `${-age}ms` }}/>
}

export function Backs({ count }: { count: number }) {
  return <div className="dx-backs" aria-label={`${count} ${count === 1 ? 'carta' : 'cartas'}`}>
    {Array.from({ length: count }, (_, i) => {
      const offset = i - (count - 1) / 2
      return <img key={i} src={back} alt="" style={{ transform: `translateY(${offset ** 2 * 1.1}%) rotate(${offset * 6}deg)` }}/>
    })}
  </div>
}

type CardProps = {
  card: number; position: number; label?: string; hand?: boolean; selected?: boolean; choose?: () => void
}

function Zoom({ card, position, choose, selected, close }: CardProps & { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog className="dx-dialog dx-zoomed" aria-label={`Carta ${position} ampliada`} ref={ref} onClose={close}
    onClick={e => { if (e.target === e.currentTarget) ref.current?.close() }}>
    <button type="button" className="dx-close" aria-label="Fechar" onClick={() => ref.current?.close()}><Icon name="close"/></button>
    <img src={image(card)} alt={`Carta ${position}`} onClick={() => ref.current?.close()}/>
    {choose && <button type="button" className="dx-action" onClick={() => { ref.current?.close(); choose() }}>
      {selected ? 'Desmarcar carta' : 'Selecionar carta'}
    </button>}
  </dialog>
}

export function Card(props: CardProps) {
  const { card, position, label, selected, choose, hand } = props
  const [zoom, setZoom] = useState(false)
  const name = `${hand ? 'Carta da mão' : 'Carta'} ${position}`
  return <div className="dx-card" data-picked={selected || undefined}>
    <button type="button" className="dx-face" disabled={!choose} aria-label={label ? `${name} · ${label}` : name}
      aria-pressed={selected} onClick={choose}>
      <img src={image(card)} alt="" draggable={false}/>
      <span>{selected ? <Icon name="check" size={15}/> : position}</span>
    </button>
    <button type="button" className="dx-zoom" aria-label={`Ampliar ${name.toLowerCase()}`} onClick={() => setZoom(true)}>
      <Icon name="eye" size={16}/>
    </button>
    {zoom && <Zoom {...props} close={() => setZoom(false)}/>}
  </div>
}

export function Spread({ state: s, frame, seats, pick, selected }: {
  state: State; frame: Frame; seats: SeatView[]; pick?: (card: number) => void; selected?: number
}) {
  const result = frame.collecting || (s.reveal && !frame.counting) ? s.previous : null
  const cards = frame.collecting ? s.previous!.cards.map(item => item.card) : s.table
  return <div className={`dx-spread${frame.collecting ? ' collecting' : ''}`} data-size={cards.length} aria-label="Cartas da mesa">
    {cards.map((card, i) => {
      const own = s.own.includes(card)
      const owner = result?.cards[i].owner
      const answer = owner === result?.narrator && owner !== undefined
      const label = owner !== undefined ? seats[owner].name : own ? 'Sua carta' : s.vote === card ? 'Seu voto' : undefined
      const voters = frame.voters.filter(voter => s.previous!.votes[voter] === card)
      return <div key={card} className={`dx-slot${answer ? ' dx-answer' : ''}`} data-anchor={`card-${i}`}>
        <Card card={card} position={i + 1} label={label} selected={!result && (selected === card || s.vote === card)}
          choose={pick && !own ? () => pick(card) : undefined}/>
        {label && <span className="dx-owner" title={label} style={{ borderColor: owner === undefined ? undefined : ink(s, owner) }}>
          {answer && <Icon name="star" size={12}/>}{label}
        </span>}
        {voters.length > 0 && <div className="dx-voters">
          {voters.map(voter => <span key={voter} style={{ background: ink(s, voter) }} title={seats[voter].name}
            aria-label={`${seats[voter].name} votou na carta ${i + 1}`}>{seats[voter].name.slice(0, 1)}</span>)}
        </div>}
      </div>
    })}
  </div>
}

export function Compose({ card, busy, send, cancel, timer }: {
  card: number; busy: boolean; send: (text: string) => void; cancel: () => void; timer: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState('')
  useEffect(() => {
    ref.current?.showModal()
    ref.current?.querySelector('input')?.focus()
  }, [])
  return <dialog className="dx-dialog dx-composer" ref={ref} aria-label="Dar uma pista"
    onCancel={e => { if (busy) e.preventDefault() }} onClose={cancel}>
    <form onSubmit={e => {
      e.preventDefault()
      if (text.trim() && !busy) send(text.trim())
    }}>
      <button type="button" className="dx-close" aria-label="Trocar carta" disabled={busy} onClick={() => ref.current?.close()}>
        <Icon name="close"/>
      </button>
      <img src={image(card)} alt="Sua carta escolhida"/>
      <label>Sua pista
        <input value={text} onChange={e => setText(e.target.value)} maxLength={200} required autoComplete="off"
          placeholder="Uma palavra, uma ideia…" disabled={busy}/>
      </label>
      <div>{timer}<button type="submit" className="dx-action" disabled={busy || !text.trim()}>Enviar pista <Icon name="arrow"/></button></div>
    </form>
  </dialog>
}

export function Announcement({ narrator, clue, timer }: { narrator: string; clue: string; timer: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className="dx-dialog dx-announcement" aria-labelledby="dx-new-clue">
    <span className="dx-kicker">Pista de {narrator}</span>
    <h2 id="dx-new-clue">“{clue}”</h2>
    {timer}
    <button type="button" className="dx-action" onClick={() => ref.current?.close()}>OK</button>
  </dialog>
}
