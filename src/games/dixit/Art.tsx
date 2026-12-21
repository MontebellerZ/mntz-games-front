import back from './cards/verso.jpg'
import left from './cards/12.jpg'
import right from './cards/31.jpg'

export default function Art() {
  return <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
    {[left, back, right].map((src, i) => <img key={src} src={src} alt="" loading="lazy" style={{
      width: '25%', maxHeight: 148, objectFit: 'contain', borderRadius: '7%',
      transform: `translate(${(1 - i) * 21}%, ${i === 1 ? -6 : 5}%) rotate(${(i - 1) * 14}deg)`,
      boxShadow: '0 5px 12px #183a3240', zIndex: i === 1 ? 1 : 0,
    }}/>)}
  </div>
}
