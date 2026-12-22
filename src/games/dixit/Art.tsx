import back from './cards/verso.jpg'
import left from './cards/12.jpg'
import right from './cards/31.jpg'
import dove from './cards/41.jpg'
import carousel from './cards/74.jpg'
import { Night } from './Scene'
import './Art.scss'

export default function Art({ featured = false }: { featured?: boolean }) {
  const cards = featured ? [left, dove, carousel] : [left, back, right]
  return <>
    {featured && <span className="dx-art-sky"><Night/></span>}
    <span className={`dx-fan${featured ? ' featured' : ''}`}>
      {cards.map(src => <img key={src} src={src} alt="" width={684} height={989} loading="lazy"/>)}
    </span>
  </>
}
