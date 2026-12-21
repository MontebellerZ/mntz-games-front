import { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { SeatView } from '../../platform/api'
import { Icon } from '../../platform/ui'
import type { State } from './timeline'
import { ink, trail } from './trail'

export function Pawn({ color, size }: { color: string; size: number }) {
  return <svg width={size * .8} height={size} viewBox="0 0 32 40" aria-hidden="true" className="dx-pawn">
    <ellipse cx="16" cy="35" rx="15.5" ry="4.8" fill="#0b0c27" opacity=".42"/>
    <path d="M11 17C2 10 8 1 16 1s14 9 5 16c1 6 3 9 6 12 5 2 4 6 1 7-8 3-16 3-24 0-3-1-4-5 1-7 3-3 5-6 6-12Z"
      fill={color} stroke="#251932" strokeWidth="1.6"/>
    <path d="M18 2c14 10-9 14-5 16l4 1c1 5 2 9-5 12l13-1c-4-3-5-7-5-13 8-5 5-13-2-15ZM3 33q13 4 26 0v2q-13 5-26 0Z" fill="#311736" opacity=".27"/>
    <path d="M10 10q0-5 6-5m-3 16-3 7" fill="none" stroke="white" opacity=".74" strokeWidth="2.6" strokeLinecap="round"/>
    <path d="M9 17q7 2 14 0M5 30q11 3 22 0" fill="none" stroke="#291d3b" strokeWidth="1.7"/>
    <path d="M10 18q6 2 12 0M5 31q11 3 22 0" fill="none" stroke="#fff6ca" strokeWidth="1.3"/>
  </svg>
}

function layout(target: number, seed: number) {
  const { cells, rows, columns } = trail(target, seed)
  const dx = 580 / columns, dy = 380 / rows
  const points = cells.map(({ column, row }, i) => ({
    x: 10 + dx * (column + .5 + Math.cos(seed + 13 * i) * .035),
    y: 10 + dy * (row + .5 + Math.sin(seed + 7 * i) * .035),
  }))
  return { points, radius: Math.min(dx, dy) * .32 }
}

const MapArt = memo(function MapArt({ map }: { map: ReturnType<typeof layout> }) {
  const id = useId()
  const { points, radius } = map
  const path = points.map(({ x, y }) => `${x},${y}`).join(' ')
  return <>
    <defs>
      <linearGradient id={`${id}-lake`} x1="0" x2=".3" y1="0" y2="1">
        <stop stopColor="#163659"/><stop offset=".62" stopColor="#33767e"/><stop offset="1" stopColor="#a2bf9d"/>
      </linearGradient>
      <pattern id={`${id}-stars`} width="107" height="74" patternUnits="userSpaceOnUse" fill="#fcf1c0">
        <circle cx="30" cy="10" r="1"/><circle cx="17" cy="58" r="1.6"/><circle cx="81" cy="38" r="1.2"/>
        <path d="M45 36l1.7 5 5 1.5-5 1-1.7 5-1.5-5-5-1 5-1.5Z"/>
      </pattern>
      <g id={`${id}-tree`}><path d="M0 0-12 30h5l-10 23h7l-13 25h46L10 53h7L7 30h5Z"/></g>
    </defs>
    <rect width="600" height="400" fill={`url(#${id}-lake)`}/>
    <circle cx="472" cy="84" r="70" fill="#ffe6af" opacity=".09"/>
    <circle cx="472" cy="84" r="52" fill="#ffe6af" opacity=".22"/>
    <rect width="600" height="400" fill={`url(#${id}-stars)`} opacity=".63"/>
    <path fill="#27405c" opacity=".55" d="M0 210 74 134 146 225 236 172 330 265 427 147 496 211 550 169 600 213V400H0Z"/>
    <path fill="#a4c8be" opacity=".3" d="m43 166 31-32 42 53-37-29-14 12 4-19Zm345 29 39-48 37 46-31-20-11 10-6-10Z"/>
    <path d="M0 252Q100 176 222 269T445 273Q550 212 600 254V400H0Z" fill="#133f4b" opacity=".67"/>
    <path d="M0 300Q118 355 238 308T490 302Q538 324 600 293V400H0Z" fill="#112d45"/>
    {Array.from({ length: 27 }, (_, i) => <use key={i} href={`#${id}-tree`} fill="#102d44"
      transform={`translate(${i * 24} ${258 + 21 * Math.sin(i)}) scale(${.62 + (i * 13 % 7) / 11})`}/>)}
    <rect x="6" y="6" width="588" height="388" rx="24" fill="none" stroke="#e9bc80" opacity=".68" strokeWidth="2"/>
    <g fill="none" strokeLinejoin="round" strokeLinecap="round">
      <polyline points={path} stroke="#0a2239" strokeWidth={radius * .57}/>
      <polyline points={path} stroke="#f4ba68" strokeWidth={radius * .35}/>
      <polyline points={path} stroke="#fff0ac" strokeWidth={radius * .1} strokeDasharray={`1 ${radius * .28}`}/>
    </g>
    {points.map(({ x, y }, i) => {
      const finish = i === points.length - 1
      const r = finish || !i ? radius * 1.2 : radius
      return <g key={i} transform={`translate(${x} ${y})`}>
        <circle cy={r * .11} r={r + 1} fill="#102038"/>
        <circle r={r} fill={finish ? '#f89759' : i % 5 ? '#fff3d0' : '#fbd078'} stroke="#73494b" strokeWidth={r * .08}/>
        <circle r={r * .85} fill="none" stroke={finish ? '#fff6bb' : '#c28d5d'} strokeWidth={r * .06}/>
        <text textAnchor="middle" y={r * .33} fontSize={r * (i === 100 ? .82 : 1.02)} fontWeight="800" fill="#372440">{i}</text>
      </g>
    })}
  </>
})

type BoardProps = { state: State; seats: SeatView[]; positions: number[]; celebrate: boolean }

function Map({ state, seats, positions, celebrate }: BoardProps) {
  const map = useMemo(() => layout(state.targetScore, state.boardSeed), [state.targetScore, state.boardSeed])
  const players = seats.filter(p => !p.left && state.colors[p.seat] !== null)
  return <svg viewBox="0 0 600 400" className="dx-map" role="img" aria-label={`Percurso até ${state.targetScore} pontos`}>
    <MapArt map={map}/>
    {players.map(({ seat, name }) => {
      const step = positions[seat]
      const group = players.filter(p => positions[p.seat] === step)
      const index = group.findIndex(p => p.seat === seat)
      const columns = Math.ceil(Math.sqrt(group.length)), rows = Math.ceil(group.length / columns)
      const size = map.radius * 2.42 / Math.max(rows, columns * .8)
      const row = Math.floor(index / columns)
      const rowSize = Math.min(columns, group.length - row * columns)
      const x = map.points[step].x + (index % columns - (rowSize - 1) / 2) * size * .77
      const y = map.points[step].y + (row - (rows - 1) / 2) * size * .88
      return <g key={seat} className="dx-token" style={{ transform: `translate(${x}px, ${y}px)` }}>
        <title>{name} · Casa {step}</title>
        <g className={celebrate && step === state.targetScore ? 'dx-jump' : undefined}>
          <g transform={`translate(${-size * .4} ${-size * .54})`}><Pawn color={ink(state, seat)} size={size}/></g>
        </g>
      </g>
    })}
  </svg>
}

function EnlargedBoard(props: BoardProps & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog className="dx-dialog dx-atlas" aria-label="Tabuleiro ampliado" ref={dialog} onClose={props.close}
    onClick={() => dialog.current?.close()}>
    <Map {...props}/>
    <button type="button" className="dx-close" aria-label="Fechar tabuleiro"><Icon name="close"/></button>
  </dialog>
}

export default function Board(props: BoardProps) {
  const [large, setLarge] = useState(false)
  return <div className="dx-board">
    <button type="button" className="dx-map-button" aria-label="Ampliar tabuleiro" onClick={() => setLarge(true)}>
      <Map {...props}/>
    </button>
    {large && <EnlargedBoard {...props} close={() => setLarge(false)}/>}
  </div>
}
