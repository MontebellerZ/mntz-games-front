import type { AnchorHTMLAttributes } from 'react'
import { Link } from './ui'

/** Name of a player that opens their public profile; every game uses it for the opponents shown at the table. */
export function PlayerLink({ id, className, ...rest }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { id: string }) {
  return <Link {...rest} href={`/player/${encodeURIComponent(id)}`} className={`player-link${className ? ` ${className}` : ''}`}/>
}