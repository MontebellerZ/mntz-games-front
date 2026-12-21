import { useState } from 'react'
import { api, errorText } from './api'
import { useGames, type Game } from './games'
import { notifications } from './notifications'
import { Icon } from './ui'

export function FavoriteButton({ game }: { game: Game }) {
  const { signedIn, reload } = useGames()
  const [saving, setSaving] = useState(false)
  if (!signedIn) return null
  const label = game.favorite ? `Remover ${game.name} dos favoritos` : `Favoritar ${game.name}`
  async function toggle() {
    setSaving(true)
    try {
      await api(`/games/${encodeURIComponent(game.id)}/favorite`, game.favorite ? 'DELETE' : 'PUT')
      reload()
    } catch (error) { notifications.error(errorText(error)) }
    finally { setSaving(false) }
  }
  return <button type="button" className="favorite-game" aria-label={label} title={label}
    aria-pressed={game.favorite} disabled={saving} onClick={() => void toggle()}><Icon name="star" size={20}/></button>
}
