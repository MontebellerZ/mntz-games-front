import { useId, useState, type AnchorHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { navigate } from './navigation'

const paths = {
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  chevron: 'm9 5 7 7-7 7',
  home: 'm3 10 9-7 9 7v11h-7v-7h-4v7H3z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  users: 'M15 20v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2m13-7a5 5 0 0 1 5 5v2M12 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0m4-3a4 4 0 0 1 0 7',
  user: 'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  pencil: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zm9-13 4 4',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  eyeOff: 'M3 3l18 18M10.6 5.1A11 11 0 0 1 12 5c6.5 0 10 7 10 7a15 15 0 0 1-3.1 3.9M6.2 6.2A15.4 15.4 0 0 0 2 12s3.5 7 10 7c1.6 0 3-.4 4.2-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  login: 'M14 3h6v18h-6m-4-5 4-4-4-4m-7 4h11',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',
  history: 'M3 11a9 9 0 1 1 2 7M3 4v7h7m2-5v6l4 2',
  layers: 'm2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  flag: 'M5 22V3m0 1c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  link: 'm10 14 4-4m-6 2-3 3a4 4 0 0 0 6 6l4-4m1-5 3-3a4 4 0 0 0-6-6l-4 4',
  check: 'm4 12 5 5L20 6',
  star: 'm12 2 3.1 6.4 7 .95-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-.95z',
  mountain: 'm2 19 7-12 4 6 3-9 6 15z',
  bolt: 'm13 2-9 13h7l-1 7 10-14h-7z',
  close: 'm5 5 14 14M19 5 5 19',
  crown: 'm2 6 5 5 5-7 5 7 5-5-3 12H5zM6 21h12',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  play: 'm8 4 12 8-12 8z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  compass: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0m-6-3-2 5-5 2 2-5z',
  copy: 'M8 8h13v13H8zM16 8V3H3v13h5',
  volume: 'M4 9h4l5-4v14l-5-4H4zm12 0a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11',
  mute: 'M4 9h4l5-4v14l-5-4H4zm13 0 5 6m0-6-5 6',
  trophy: 'M7 4h10v5a5 5 0 0 1-10 0zm0 2H4a3 3 0 0 0 3 5m10-5h3a3 3 0 0 1-3 5m-5 3v4m-4 3h8m-6-3h4',
  scale: 'M12 3v18m-6 0h12M4 7h16M7 7l-3 7a3 3 0 0 0 6 0zm10 0-3 7a3 3 0 0 0 6 0z',
  rematch: 'M4 12a8 8 0 0 1 14-5.3M20 3v4h-4m4 5a8 8 0 0 1-14 5.3M4 21v-4h4',
}
export type IconName = keyof typeof paths
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}
export function PasswordInput({ label, toggleLabel, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> & { label: string; toggleLabel: string }) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const action = `${visible ? 'Ocultar' : 'Mostrar'} ${toggleLabel}`
  return <div className="password-field">
    <label htmlFor={id}>{label}</label>
    <div className="password-input"><input {...props} id={id} type={visible ? 'text' : 'password'}/>
      <button type="button" className="password-toggle" aria-label={action} title={action} aria-controls={id} disabled={props.disabled} onClick={() => setVisible(value => !value)}>
        <Icon name={visible ? 'eyeOff' : 'eye'} size={19}/>
      </button>
    </div>
  </div>
}
export function Link({ href = '/', onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...rest} href={href} onClick={e => {
    onClick?.(e)
    if (!e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey &&
      !rest.target && href.startsWith('/') && !href.startsWith('//')) { e.preventDefault(); navigate(href) }
  }} />
}
export function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="eyebrow"><span className="eyebrow-line" />{children}</span>
}
export function PageTitle({ tag, title, children }: { tag: string; title: string; children?: ReactNode }) {
  return <header className="page-title"><Eyebrow>{tag}</Eyebrow><h1>{title}</h1>{children && <p>{children}</p>}</header>
}
export function Notice({ children, bad = false }: { children: ReactNode; bad?: boolean }) {
  return <div className={`notice${bad ? ' error' : ''}`} role={bad ? 'alert' : 'status'}>{children}</div>
}
export function Loading({ text = 'Carregando…' }: { text?: string }) {
  return <div className="loading" role="status"><span className="spinner" />{text}</div>
}
export function BoardArt({ variant = 'hero' }: { variant?: 'hero' | 'card' }) {
  const id = useId()
  const dense = variant === 'hero'
  const n = 8, unit = 28
  const transform = 'matrix(1 .43 -.82 .5 262 36)'
  const pawns = [[1, 0], [3, 0], [5, 0], [7, 0], [0, 1], [4, 1], [6, 1], [3, 2], [5, 2], [2, 3], [6, 3],
    [1, 4], [4, 5], [6, 5], [1, 6], [3, 6], [5, 6], [7, 6], [0, 7], [2, 7], [4, 7], [6, 7]]
  return <svg viewBox="0 0 530 295" className={`board-art art-${variant}`} aria-hidden="true">
    <defs>
      <pattern id={id + 'dots'} width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r=".9" fill="currentColor" opacity=".3" /></pattern>
      <linearGradient id={id + 'edge'}><stop stopColor="#284841" /><stop offset=".48" stopColor="#93a688" /><stop offset=".49" stopColor="#334c3e" /><stop offset="1" stopColor="#667f66" /></linearGradient>
    </defs>
    <rect width="530" height="295" fill={`url(#${id}dots)`} opacity=".45" />
    {dense && <g fill="none" stroke="#a9c5a6" strokeWidth="1" opacity=".25">{Array.from({ length: 10 }, (_, i) =>
      <path key={i} d={`M${-95+i*2} ${210+i*8}Q20 ${112+i*7} 70 ${144+i*8}T174 ${121+i*7}T287 ${90+i*7}T425 ${38+i*8}T565 ${46+i*9}`} />)}</g>}
    <g transform="translate(-18 2)">
      <ellipse cx="273" cy="202" rx="177" ry="38" fill="#102f29" opacity=".18" />
      <path d="M253 27 498 132 498 143 301 263 57 157 57 146Z" fill={`url(#${id}edge)`} />
      <path d="M253 27 498 132 301 252 57 146Z" fill="#c5c6a9" />
      <g transform={transform}>{Array.from({ length: n*n }, (_, i) =>
        <rect key={i} x={(i%8)*unit} y={Math.floor(i/8)*unit} width={unit+.25} height={unit+.25} fill={(i%8 + Math.floor(i/8))%2 ? '#527762' : '#e5e3c9'} />)}</g>
      {pawns.map(([c,r]) => {
        const x=(c+.5)*unit, y=(r+.5)*unit, dark=r<=3
        return <g key={`${r}.${c}`} transform={`translate(${262+x-.82*y} ${36+.43*x+.5*y})`}>
          <ellipse cx="2" cy="2" rx="14.8" ry="8" fill="#132f27" opacity=".22" />
          <path d="M-14 0v-4h28v4a14 7 0 0 1-28 0" fill={dark ? '#122d28' : '#b5833a'} />
          <ellipse cy="-4" rx="14" ry="7.5" fill={dark ? '#2b4941' : '#f3bd62'} stroke={dark ? '#8ca294' : '#ffde8a'} strokeWidth="1.2" />
          <ellipse cy="-4" rx="9.5" ry="4.6" fill="none" stroke={dark ? '#819a88' : '#af8037'} />
        </g>
      })}
    </g>
  </svg>
}
