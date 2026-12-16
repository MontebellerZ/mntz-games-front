import { useState } from 'react'

export function PlayerAvatar({ name, src, className = '' }: { name: string; src: string | null; className?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  return <span className={`avatar ${className}`} aria-hidden="true">
    {src && src !== failedSrc
      ? <img key={src} src={src} alt="" onError={() => setFailedSrc(src)}/>
      : <span>{name.slice(0, 1).toLocaleUpperCase('pt-BR')}</span>}
  </span>
}
