import { palette } from './trail'

export function Night() {
  return <svg className="dx-night" viewBox="0 0 1440 800" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <pattern id="dx-stars" width="217" height="143" patternUnits="userSpaceOnUse" fill="#fff0c4">
        <circle cx="28" cy="30" r="1.3"/><circle cx="143" cy="102" r="1"/><circle cx="119" cy="38" r=".8"/>
        <circle cx="208" cy="12" r=".8"/><circle cx="82" cy="120" r="1.5"/><circle cx="15" cy="77" r=".8"/>
        <path d="M55 62q0 7 6 7-6 0-6 7 0-7-6-7 6 0 6-7M176 45q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4"/>
      </pattern>
      <g id="dx-spruce"><path d="M0 0-16 55h8l-17 37h12l-19 43h64L13 92h12L8 55h8Z"/></g>
    </defs>
    <rect width="1440" height="800" fill="url(#dx-stars)" opacity=".52"/>
    <g opacity=".7" stroke="#f0b987" strokeWidth="1.8" fill="none">
      <path d="M-50 54Q160 174 285 32M1140 28Q1260 177 1490 50" opacity=".3"/>
      <path d="M69 103v38m0 0-5 9 5 9 5-9Zm112-41v21m0 0-4 7 4 7 4-7Zm1140-21v54m0 0-5 9 5 9 5-9Zm66-70v22m0 0-4 7 4 7 4-7Z"/>
    </g>
    <path fill="#9983af" opacity=".23" d="M0 465Q140 381 280 550T610 545T1100 474Q1290 610 1440 435V800H0Z"/>
    <path fill="#38335e" d="M0 529Q160 442 391 632T850 626T1152 569T1440 467V800H0Z"/>
    <path fill="#222449" d="M0 558Q87 620 345 674T980 637T1440 589V800H0Z"/>
    <g fill="#141e3d">
      {Array.from({ length: 44 }, (_, i) => <use key={i} href="#dx-spruce"
        transform={`translate(${i * 34} ${565 + Math.sin(i * 1.3) * 40 + 122 * Math.sin(i * .073)}) scale(${.62 + i * 7 % 11 / 12})`}/>)}
      <path d="M0 630Q490 810 886 715T1440 600V800H0Z"/>
    </g>
  </svg>
}

export function Balloon() {
  return <svg className="dx-balloon" viewBox="0 0 180 148" aria-hidden="true">
    <circle cx="116" cy="51" r="40" fill="#fcd681" opacity=".1"/>
    <path d="M139 32a30 30 0 0 1-45 38 32 32 0 1 0 45-38" fill="#fbe6aa"/>
    <g fill="#ffe8ba">
      <path d="M33 20q0 10 9 10-9 0-9 10 0-10-9-10 9 0 9-10M154 81q0 8 7 8-7 0-7 8 0-8-7-8 7 0 7-8M118 7l2 5 5 1-5 2-2 5-1-5-5-2 5-1Z"/>
      <circle cx="14" cy="65" r="2"/><circle cx="131" cy="96" r="2"/><circle cx="60" cy="8" r="2"/>
    </g>
    <g className="dx-drift">
      <path d="M60 100h28l-6 18H66Z" stroke="#ffd993" fill="none" strokeWidth="2"/>
      <path d="M64 116h20l-3 11H67Z" fill="#df9759" stroke="#ffd790" strokeWidth="2"/>
      <path d="M61 103C54 87 35 77 35 54a39 39 0 0 1 78 0c0 23-19 33-26 49Z" fill="#df6e60" stroke="#f8d8a4" strokeWidth="2"/>
      <path d="M73 16C38 35 60 78 68 103h12c8-25 30-68-5-87Z" fill="#ffce79"/>
      <path d="M74 16C57 41 73 79 74 103c2-24 18-62 0-87Z" fill="#f58f64"/>
      <path d="M37 62q11 14 20 0 17 17 34 0 10 14 20 0M52 89h44M60 102h28" stroke="#ffe5b1" strokeWidth="3" fill="none"/>
    </g>
    <g fill="#c7bddd" opacity=".7">
      <path d="M5 98q2-7 12-6 8-16 22 0 13-1 18 6ZM92 133q8-9 20-7 12-23 31-1 18-3 27 8Z"/>
    </g>
  </svg>
}

export function Confetti() {
  return <div className="dx-confetti" aria-hidden="true">
    {Array.from({ length: 92 }, (_, i) => <i key={i} style={{
      left: `${i * 37 % 100}%`, background: palette[i % palette.length][1],
      animationDelay: `${i * 113 % 1300}ms`, animationDuration: `${1600 + i * 181 % 1250}ms`,
    }}/>)}
  </div>
}
