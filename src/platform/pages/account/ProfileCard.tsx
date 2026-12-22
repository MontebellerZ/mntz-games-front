import type { ReactNode } from 'react'
import { Icon, Link } from '../../ui'
import { PlayerAvatar } from '../../PlayerAvatar'

export function ProfileCard({ name, avatarUrl, bannerUrl, own, showEditLink, onEditAvatar, onEditBanner, bannerContent, className = '', headingLevel = 2 }: {
  name: string
  avatarUrl: string | null
  bannerUrl: string | null
  own: boolean
  showEditLink?: boolean
  onEditAvatar?: () => void
  onEditBanner?: () => void
  bannerContent?: ReactNode
  className?: string
  headingLevel?: 1 | 2
}) {
  const NameHeading = headingLevel === 1 ? 'h1' : 'h2'
  return <section className={`panel profile-card ${className}`} aria-label="Identidade do jogador">
    <div className="profile-cover">
      {bannerContent ?? (bannerUrl && <img className="profile-images-banner" src={bannerUrl} alt="Banner de perfil"/>)}
      {onEditBanner && <button type="button" className="profile-image-edit banner-edit" aria-label="Alterar banner de perfil"
        title="Alterar banner de perfil" onClick={onEditBanner}><Icon name="pencil" size={17}/>Trocar capa</button>}
    </div>
    <div className="profile-cover-info">
      <div className="profile-images-avatar"><PlayerAvatar name={name} src={avatarUrl}/></div>
      <div className="profile-name"><span className="data-label">{own ? 'Seu perfil público' : 'Jogador do Monteverso'}</span><NameHeading>{name}</NameHeading></div>
      {onEditAvatar ? <button type="button" className="profile-image-edit quiet avatar-edit" aria-label="Alterar foto de perfil" onClick={onEditAvatar}>
        <Icon name="pencil" size={17}/>Trocar foto</button> :
        showEditLink && <Link href="/profile/edit" className="btn quiet" aria-label="Editar perfil"><Icon name="pencil" size={16}/>Editar perfil</Link>}
    </div>
  </section>
}
