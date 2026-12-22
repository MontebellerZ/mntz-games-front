import { useEffect, useId, useRef, useState, type Dispatch, type FormEvent, type PointerEvent, type SetStateAction } from 'react'
import { api, errorText, RequestError, type User } from '../../api'
import { notifications } from '../../notifications'
import { Icon, Link, Notice, PasswordInput } from '../../ui'
import { PlayerAvatar } from '../../PlayerAvatar'
import { ProfileBackground, ProfileCard } from './ProfileCard'

const RESEND_SECONDS = 60
const clean = (value: string) => value.trim().replace(/\s+/g, ' ')

function useActive() {
  const active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  return active
}

// Account endpoints never announce an expired session on their own, but these ones need a session.
function failure(error: unknown) {
  const expired = error instanceof RequestError && error.status === 401
  if (expired) window.dispatchEvent(new Event('session-expired'))
  notifications.error(errorText(error))
}

type Props = { user: User; onUser: (changes: Partial<Omit<User, 'id'>>) => void }

const imageFields = {
  avatar: { key: 'avatarUrl', title: 'Foto de perfil', noun: 'foto', maxMb: 10,
    help: 'A foto aparece junto ao seu nome no site.', saved: 'Foto de perfil atualizada.', removed: 'Foto de perfil removida.' },
  banner: { key: 'bannerUrl', title: 'Banner de perfil', noun: 'banner', maxMb: 15,
    help: 'O banner será exibido na proporção 4:1.', saved: 'Banner de perfil atualizado.', removed: 'Banner de perfil removido.' },
} as const
const cropZoom = { min: 1000, max: 3000, step: 25 }

function ProfileImages({ user, onUser, onEditBackground }: Props & { onEditBackground: () => void }) {
  const [editing, setEditing] = useState<keyof typeof imageFields | null>(null)
  return <>
    <ProfileCard name={user.name} avatarUrl={user.avatarUrl} bannerUrl={user.bannerUrl} own
      onEditAvatar={() => setEditing('avatar')} onEditBanner={() => setEditing('banner')} onEditBackground={onEditBackground}/>
    {editing && <ProfileImageDialog key={editing} kind={editing} user={user} onUser={onUser} onClose={() => setEditing(null)}/>}
  </>
}

function ProfileImageDialog({ user, onUser, kind, onClose }: Props & { kind: keyof typeof imageFields; onClose: () => void }) {
  const { key, title, noun, maxMb, help, saved, removed } = imageFields[kind]
  const current = user[key]
  const endpoint = `/accounts/${kind}`
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null)
  const [crop, setCrop] = useState({ x: 500, y: 500, zoom: cropZoom.min })
  const cropArea = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointerId: number; x: number; y: number; cropX: number; cropY: number } | null>(null)
  const previewUrl = useRef<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const inputId = useId()
  const active = useActive()
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  useEffect(() => () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
  }, [])
  useEffect(() => {
    const area = cropArea.current
    if (!area || !dimensions || busy) return

    const wheel = (event: WheelEvent) => {
      const { deltaMode } = event
      const { deltaY, ctrlKey, metaKey } = event
      if (!deltaY || ctrlKey || metaKey) return
      event.preventDefault()
      const unit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : deltaMode === WheelEvent.DOM_DELTA_PAGE ? area.clientHeight : 1
      const steps = Math.max(1, Math.round(Math.abs(deltaY) * unit / cropZoom.step))
      const change = -Math.sign(deltaY) * steps * cropZoom.step
      setCrop(previous => ({
        ...previous, zoom: Math.max(cropZoom.min, Math.min(cropZoom.max, previous.zoom + change)),
      }))
    }

    // React's wheel listener is passive, so use a native listener to prevent scrolling here.
    area.addEventListener('wheel', wheel, { passive: false })
    return () => area.removeEventListener('wheel', wheel)
  }, [busy, dimensions])

  function close() {
    dialog.current?.close()
    onClose()
  }

  function clearFile() {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = null
    if (input.current) input.current.value = ''
    setPreview(null)
    setFile(null)
    setDimensions(null)
    setCrop({ x: 500, y: 500, zoom: cropZoom.min })
  }

  function choose(file: File | undefined) {
    if (!file) { clearFile(); return }
    if ((file.type && !['image/png', 'image/jpeg'].includes(file.type)) || file.size === 0 || file.size > maxMb * 1024 * 1024) {
      clearFile()
      notifications.error(`Escolha uma imagem PNG ou JPEG de até ${maxMb} MB.`)
      return
    }
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = URL.createObjectURL(file)
    setPreview(previewUrl.current)
    setFile(file)
    setDimensions(null)
    setCrop({ x: 500, y: 500, zoom: cropZoom.min })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!file || !dimensions || busy) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('image', file, file.name)
      form.append('cropX', String(crop.x))
      form.append('cropY', String(crop.y))
      form.append('cropZoom', String(crop.zoom))
      const profile = await api<User>(endpoint, 'POST', form)
      onUser({ [key]: profile[key] })
      if (active.current) { clearFile(); notifications.success(saved); close() }
    } catch (e) { if (active.current) failure(e) }
    finally { if (active.current) setBusy(false) }
  }

  async function remove() {
    if (busy || !current) return
    setBusy(true)
    try {
      await api(endpoint, 'DELETE')
      onUser({ [key]: null })
      if (active.current) { clearFile(); notifications.success(removed); close() }
    } catch (e) { if (active.current) failure(e) }
    finally { if (active.current) setBusy(false) }
  }

  const src = preview ?? current
  const titleId = `${inputId}-title`
  const cropHelpId = `${inputId}-crop-help`
  const ratio = kind === 'banner' ? 4 : 1
  const zoom = crop.zoom / 1000
  const widthRatio = dimensions ? Math.max(1, dimensions.width / (dimensions.height * ratio)) * zoom : 1
  const heightRatio = dimensions ? Math.max(1, dimensions.height * ratio / dimensions.width) * zoom : 1
  const imageStyle = {
    width: `${widthRatio * 100}%`, height: `${heightRatio * 100}%`,
    left: `${(1 - widthRatio) * crop.x / 10}%`, top: `${(1 - heightRatio) * crop.y / 10}%`,
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start || start.pointerId !== event.pointerId) return
    const rect = event.currentTarget.getBoundingClientRect()
    const excessX = rect.width * (widthRatio - 1)
    const excessY = rect.height * (heightRatio - 1)
    const { clientX, clientY } = event
    const bound = (value: number) => Math.max(0, Math.min(1000, Math.round(value)))
    setCrop(previous => ({ ...previous,
      x: excessX > 0 ? bound(start.cropX - (clientX - start.x) * 1000 / excessX) : previous.x,
      y: excessY > 0 ? bound(start.cropY - (clientY - start.y) * 1000 / excessY) : previous.y,
    }))
  }
  const cropImage = preview && <div ref={cropArea} className={`profile-crop ${kind}`} role="group"
    aria-label="Ajustar posicionamento da imagem" aria-describedby={cropHelpId}
    tabIndex={!busy && dimensions ? 0 : -1} onKeyDown={event => {
      if (busy || !dimensions) return
      const directions: Record<string, { x: number; y: number }> = {
        ArrowLeft: { x: 50, y: 0 }, ArrowRight: { x: -50, y: 0 },
        ArrowUp: { x: 0, y: 50 }, ArrowDown: { x: 0, y: -50 },
      }
      const direction = directions[event.key]
      if (!direction) return
      event.preventDefault()
      setCrop(previous => ({ ...previous,
        x: widthRatio > 1 ? Math.max(0, Math.min(1000, previous.x + direction.x)) : previous.x,
        y: heightRatio > 1 ? Math.max(0, Math.min(1000, previous.y + direction.y)) : previous.y,
      }))
    }} onPointerDown={event => {
    if (busy || !dimensions || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, cropX: crop.x, cropY: crop.y }
  }} onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
    onLostPointerCapture={() => { drag.current = null }}>
    <img src={preview} alt={kind === 'banner' ? 'Prévia do banner de perfil' : 'Prévia da foto de perfil'}
      style={imageStyle} draggable={false} onLoad={event => {
        const { naturalWidth, naturalHeight } = event.currentTarget
        if (naturalWidth && naturalHeight) setDimensions({ width: naturalWidth, height: naturalHeight })
      }} onError={() => { clearFile(); notifications.error('Não foi possível abrir a imagem selecionada.') }}/>
  </div>
  return <dialog ref={dialog} className="leave-dialog profile-image-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    <form onSubmit={submit}>
      <h2 id={titleId}>{title}</h2>
      <p className="field-help">PNG ou JPEG de até {maxMb} MB. {help}</p>
      {kind === 'banner' ? <ProfileCard name={user.name} avatarUrl={user.avatarUrl} bannerUrl={src} own
        className="profile-banner-preview" bannerContent={preview ? cropImage : undefined}/> : <div className="profile-avatar-preview">
        {preview ? cropImage : <PlayerAvatar name={user.name} src={src}/>}
        <button type="button" className="profile-image-edit" disabled={busy}
          aria-label="Selecionar foto de perfil" title="Selecionar foto de perfil" onClick={() => input.current?.click()}><Icon name="pencil" size={21}/></button>
      </div>}
      <input ref={input} type="file" accept="image/png,image/jpeg" hidden
        disabled={busy} onChange={event => choose(event.currentTarget.files?.[0])}/>
      {preview && <div className="crop-controls">
        <label>
          <span aria-hidden="true">−</span>
          <input type="range" {...cropZoom} value={crop.zoom} disabled={busy || !dimensions}
            onChange={event => {
              const zoom = Number(event.target.value)
              setCrop(previous => ({ ...previous, zoom }))
            }}/>
          <span aria-hidden="true">+</span>
          <span className="crop-zoom-caption">Zoom</span>
        </label>
        <p id={cropHelpId} className="field-help">Arraste para posicionar. Use a roda do mouse sobre a imagem para ajustar o zoom.
          <span className="sr-only"> Para mover pelo teclado, selecione a imagem e use as teclas de seta.</span>
        </p>
      </div>}
      <div className="dialog-actions">
        {kind === 'banner' && <button type="button" className="btn quiet" disabled={busy}
          onClick={() => input.current?.click()}>Selecionar banner de perfil</button>}
        <button type="submit" className="btn primary" disabled={busy || !file || !dimensions}>{busy ? 'Aguarde…' : `Salvar ${noun}`}</button>
        {current && <button type="button" className="btn quiet" disabled={busy} onClick={() => void remove()}>Remover {noun}</button>}
        <button type="button" className="btn quiet" disabled={busy} onClick={close}>Cancelar</button>
      </div>
    </form>
  </dialog>
}

type EditorProps = { busy: boolean; setBusy: Dispatch<SetStateAction<boolean>>; onClose: () => void }

function NameForm({ user, onUser, busy, setBusy, onClose }: Props & EditorProps) {
  const [name, setName] = useState(user.name)
  const active = useActive()
  const next = clean(name)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || next === user.name) return
    setBusy(true)
    try {
      const profile = await api<User>('/accounts/name', 'POST', { name: next })
      onUser({ name: profile.name })
      if (active.current) { notifications.success('Nome atualizado.'); onClose() }
    } catch (e) { if (active.current) failure(e) }
    finally { if (active.current) setBusy(false) }
  }

  return <form aria-labelledby="profile-editor-title" onSubmit={submit}>
    <h2 id="profile-editor-title">Nome de jogador</h2>
    <p className="field-help">Nome único exibido aos adversários, sem diferenciar maiúsculas.</p>
    <div className="settings-field">
      <input aria-labelledby="profile-editor-title" required maxLength={80} autoComplete="nickname" value={name} onChange={e => setName(e.target.value)}/>
    </div>
    <div className="dialog-actions"><button type="submit" className="btn primary" aria-label="Salvar nome" disabled={busy || next === user.name || next === ''}>{busy ? 'Aguarde…' : 'Salvar'}</button>
      <button type="button" className="btn quiet" disabled={busy} onClick={onClose}>Cancelar</button></div>
  </form>
}

function EmailForm({ user, onUser, busy, setBusy, onClose }: Props & EditorProps) {
  const [stage, setStage] = useState<'edit' | 'password' | 'code'>('edit')
  const [email, setEmail] = useState(user.email)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [info, setInfo] = useState('')
  const [wait, setWait] = useState(0)
  // Kept in memory only, so the code can be sent again without asking for the password twice.
  const pending = useRef<{ email: string; password: string } | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const active = useActive()
  useEffect(() => {
    form.current?.querySelector<HTMLInputElement>('input')?.focus()
  }, [stage])
  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait(w => w - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  async function send(address: string, secret: string) {
    await api('/accounts/email', 'POST', { email: address, password: secret })
    pending.current = { email: address, password: secret }
    if (!active.current) return
    setPassword(''); setCode(''); setWait(RESEND_SECONDS); setStage('code')
    setInfo(`Enviamos um código de 6 dígitos para ${address}. Ele vale por 15 minutos. Confira também a pasta de spam.`)
  }

  function openPassword(e: FormEvent) {
    e.preventDefault()
    if (busy || email.trim().toLowerCase() === user.email.toLowerCase()) return
    setPassword(''); setStage('password')
  }

  async function request(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try { await send(email.trim(), password) }
    catch (e) { if (active.current) failure(e) }
    finally { if (active.current) setBusy(false) }
  }

  async function resend() {
    const last = pending.current
    if (busy || wait > 0 || !last) return
    setBusy(true)
    try { await send(last.email, last.password) }
    catch (e) { if (active.current) failure(e) }
    finally { if (active.current) setBusy(false) }
  }

  async function confirm(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const profile = await api<User>('/accounts/email/confirm', 'POST', { code })
      pending.current = null
      onUser({ email: profile.email })
      if (!active.current) return
      notifications.success(`Email atualizado para ${profile.email}. Use-o na próxima vez que entrar.`)
      onClose()
    } catch (e) { if (active.current) failure(e) }
    finally { if (active.current) setBusy(false) }
  }

  return stage === 'edit' ? <form ref={form} aria-labelledby="profile-editor-title" onSubmit={openPassword}>
      <h2 id="profile-editor-title">Email</h2>
      <p className="field-help">Seu email só muda depois da confirmação no novo endereço.</p>
      <div className="settings-field">
        <input aria-labelledby="profile-editor-title" type="email" required maxLength={254} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/>
      </div>
      <div className="dialog-actions"><button type="submit" className="btn primary" aria-label="Salvar email" disabled={busy || email.trim().toLowerCase() === user.email.toLowerCase()}>Salvar</button>
        <button type="button" className="btn quiet" disabled={busy} onClick={onClose}>Cancelar</button></div>
    </form> : stage === 'password' ? <form ref={form} onSubmit={request}>
        <h2 id="profile-editor-title">Confirmar alteração de email</h2>
        <p>Digite sua senha atual para enviar o código para {email.trim()}.</p>
        <PasswordInput label="Senha atual" toggleLabel="senha atual" required maxLength={256} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/>
        <div className="dialog-actions"><button type="submit" className="btn primary" disabled={busy}>{busy ? 'Aguarde…' : 'Enviar código'}</button>
          <button type="button" className="btn quiet" disabled={busy} onClick={() => { setPassword(''); setStage('edit') }}>Cancelar</button></div>
      </form> : <form ref={form} onSubmit={confirm}>
        <h2 id="profile-editor-title">Confirmar novo email</h2>
        {info && <Notice>{info}</Notice>}
        <label>Código de 6 dígitos<input className="code-input" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" title="Digite os 6 números do código" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000"/></label>
        <p className="field-help">Seu email só muda depois desta confirmação. Até lá, você continua entrando com {user.email}.</p>
        <div className="dialog-actions"><button type="submit" className="btn primary" disabled={busy}>{busy ? 'Aguarde…' : 'Confirmar novo email'}</button>
          <button type="button" className="btn quiet" disabled={busy} onClick={onClose}>Fechar</button></div>
        <div className="code-resend">Não recebeu o código?
          <button type="button" className="inline" disabled={busy || wait > 0} onClick={() => void resend()}>{wait > 0 ? `Reenviar código em ${wait}s` : 'Reenviar código'}</button></div>
      </form>
}

function PasswordForm({ busy, setBusy, onClose }: EditorProps) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const active = useActive()
  const requirements = [
    { label: 'Mínimo de 8 caracteres', met: password.length >= 8 && password.length <= 256 },
    { label: 'Letras maiúsculas e minúsculas', met: /[A-Z]/.test(password) && /[a-z]/.test(password) },
    { label: 'Um número', met: /[0-9]/.test(password) },
    { label: 'Um símbolo', met: /[^a-zA-Z0-9]/.test(password) },
    { label: 'Senha atual informada', met: current.trim().length > 0 && current.length <= 256 },
    { label: 'Diferente da senha atual', met: password.length > 0 && password !== current },
    { label: 'Confirmação igual à nova senha', met: password.length > 0 && password === confirmation },
  ]
  const valid = requirements.every(requirement => requirement.met)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !valid) return
    setBusy(true)
    try {
      await api('/accounts/password', 'POST', { currentPassword: current, newPassword: password })
      if (active.current) { notifications.success('Senha atualizada.'); onClose() }
    } catch (e) { if (active.current) failure(e) }
    finally { if (active.current) setBusy(false) }
  }

  return <form aria-labelledby="profile-editor-title" onSubmit={submit}>
    <h2 id="profile-editor-title">Senha</h2>
    <p className="field-help">Preencha os campos e atenda aos requisitos para salvar.</p>
    <PasswordInput label="Senha atual" toggleLabel="senha atual" required maxLength={256} autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)}/>
    <PasswordInput label="Nova senha" toggleLabel="nova senha" required minLength={8} maxLength={256} autoComplete="new-password" aria-describedby="password-requirements" value={password} onChange={e => setPassword(e.target.value)}/>
    <PasswordInput label="Confirmar nova senha" toggleLabel="confirmação da nova senha" required minLength={8} maxLength={256} autoComplete="new-password" aria-invalid={confirmation.length > 0 && password !== confirmation} aria-describedby={confirmation.length > 0 && password !== confirmation ? 'password-mismatch' : undefined} value={confirmation} onChange={e => setConfirmation(e.target.value)}/>
    {confirmation.length > 0 && password !== confirmation && <p className="field-help" id="password-mismatch">As novas senhas não coincidem.</p>}
    <ul className="password-requirements" id="password-requirements" aria-label="Requisitos para salvar a senha">
      {requirements.map(({ label, met }) => <li key={label} className={met ? 'met' : 'unmet'}>
        <Icon name={met ? 'check' : 'close'} size={15}/><span>{label}</span><span className="sr-only">: {met ? 'atendido' : 'não atendido'}</span>
      </li>)}
    </ul>
    <div className="dialog-actions"><button type="submit" className="btn primary" aria-label="Salvar senha" disabled={busy || !valid}>{busy ? 'Aguarde…' : 'Salvar'}</button>
      <button type="button" className="btn quiet" disabled={busy} onClick={onClose}>Cancelar</button></div>
  </form>
}

type ProfileField = 'name' | 'email' | 'password'

function ProfileEditor({ kind, user, onUser, onClose }: Props & { kind: ProfileField; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { dialog.current?.showModal() }, [])
  function close() { dialog.current?.close(); onClose() }
  const editor = { busy, setBusy, onClose: close }
  return <dialog ref={dialog} className={`leave-dialog profile-data-dialog${kind === 'password' ? ' profile-password-dialog' : ''}`} aria-labelledby="profile-editor-title"
    onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    {kind === 'name' ? <NameForm user={user} onUser={onUser} {...editor}/>
      : kind === 'email' ? <EmailForm user={user} onUser={onUser} {...editor}/>
        : <PasswordForm {...editor}/>}
  </dialog>
}

function ProfileBackgroundDialog({ user, onUser, onClose }: Props & { onClose: () => void }) {
  const [backgroundMode, setBackgroundMode] = useState<'default' | 'color' | 'image'>(
    user.profileBackgroundUrl ? 'image' : user.profileBackgroundColor ? 'color' : 'default')
  const [backgroundColor, setBackgroundColor] = useState(user.profileBackgroundColor ?? '#DCE8D7')
  const [opacity, setOpacity] = useState(user.profileBackgroundOpacity ?? 20)
  const [backgroundImage, setBackgroundImage] = useState<File | null>(null)
  const [backgroundPreviewUrl, setBackgroundPreviewUrl] = useState<string | null>(null)
  const backgroundPreviewRef = useRef<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [backgroundBusy, setBackgroundBusy] = useState(false)
  const backgroundActive = useActive()

  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => () => {
    if (backgroundPreviewRef.current) URL.revokeObjectURL(backgroundPreviewRef.current)
  }, [])

  const close = () => { dialog.current?.close(); onClose() }
  const clearBackgroundImage = () => {
    if (backgroundPreviewRef.current) URL.revokeObjectURL(backgroundPreviewRef.current)
    backgroundPreviewRef.current = null
    setBackgroundPreviewUrl(null)
    setBackgroundImage(null)
  }
  const chooseBackgroundImage = (file?: File) => {
    if (!file) return
    if ((file.type && !['image/jpeg', 'image/png'].includes(file.type)) || !file.size || file.size > 15 * 1024 * 1024) {
      notifications.error('Escolha uma imagem JPEG ou PNG de até 15 MB.')
      return
    }
    clearBackgroundImage()
    const preview = URL.createObjectURL(file)
    backgroundPreviewRef.current = preview
    setBackgroundPreviewUrl(preview)
    setBackgroundImage(file)
    setBackgroundMode('image')
  }
  const hasSavedBackground = Boolean(user.profileBackgroundColor || user.profileBackgroundUrl)
  const backgroundDirty = backgroundMode === 'default'
    ? hasSavedBackground
    : backgroundMode === 'color'
      ? user.profileBackgroundColor !== backgroundColor || Boolean(user.profileBackgroundUrl)
      : Boolean(backgroundImage) || (Boolean(user.profileBackgroundUrl) && opacity !== (user.profileBackgroundOpacity ?? 20))
  const previewColor = backgroundMode === 'color' ? backgroundColor : null
  const previewImage = backgroundMode === 'image' ? backgroundPreviewUrl ?? user.profileBackgroundUrl : null

  const saveBackground = async () => {
    if (backgroundBusy || !backgroundDirty) return
    setBackgroundBusy(true)
    try {
      let updated: User
      if (backgroundMode === 'default') {
        updated = await api('/accounts/background', 'DELETE')
      } else if (backgroundMode === 'color') {
        updated = await api('/accounts/background/color', 'PUT', { color: backgroundColor })
      } else if (backgroundImage) {
        const form = new FormData()
        form.append('image', backgroundImage)
        form.append('opacity', String(opacity))
        updated = await api('/accounts/background', 'POST', form)
      } else {
        updated = await api('/accounts/background/opacity', 'PUT', { opacity })
      }
      onUser({ profileBackgroundColor: updated.profileBackgroundColor, profileBackgroundUrl: updated.profileBackgroundUrl,
        profileBackgroundOpacity: updated.profileBackgroundOpacity })
      if (backgroundActive.current) {
        notifications.success(backgroundMode === 'default' ? 'Fundo padrão restaurado.' : 'Fundo do perfil atualizado.')
        close()
      }
    } catch (error) {
      if (backgroundActive.current) failure(error)
    } finally {
      if (backgroundActive.current) setBackgroundBusy(false)
    }
  }

  return <dialog ref={dialog} className="leave-dialog background-dialog" aria-labelledby="background-dialog-title"
    onCancel={event => { event.preventDefault(); if (!backgroundBusy) close() }}>
    <div className="background-dialog-heading">
      <div><span className="background-dialog-eyebrow">SEU PERFIL, SEU ESTILO</span>
        <h2 id="background-dialog-title">Fundo do perfil</h2>
        <p>Escolha o cenário que acompanha seu perfil público.</p></div>
      <button type="button" className="icon-button" aria-label="Fechar" disabled={backgroundBusy} onClick={close}><Icon name="close"/></button>
    </div>
    <div className="background-preview" aria-label="Prévia do fundo">
      <ProfileBackground color={previewColor} imageUrl={previewImage} opacity={opacity}/>
      <div className="background-preview-content">
        <span className="background-preview-label">PRÉVIA DO PERFIL</span>
        <div className="background-preview-card">
          <PlayerAvatar name={user.name} src={user.avatarUrl}/>
          <div><strong>{user.name}</strong><span>Seu perfil público</span></div>
        </div>
        <div className="background-preview-lines" aria-hidden="true"><span/><span/></div>
      </div>
    </div>
    <div className="background-dialog-body">
      <div className="profile-background-modes" role="radiogroup" aria-label="Tipo de fundo">
        {([
          ['default', 'Padrão', 'O visual original'],
          ['color', 'Cor sólida', 'Escolha sua cor'],
          ['image', 'Imagem', 'Uma imagem sua'],
        ] as const).map(([mode, label, description]) => <label className="profile-background-mode" key={mode}>
          <input type="radio" name="profile-background-mode" checked={backgroundMode === mode} disabled={backgroundBusy}
            onChange={() => setBackgroundMode(mode)}/>
          <span><strong>{label}</strong><small>{description}</small></span>
        </label>)}
      </div>
      {backgroundMode === 'color' && <label className="profile-background-color-picker" htmlFor="profile-background-color">
        Cor de fundo
        <span><input id="profile-background-color" type="color" value={backgroundColor} disabled={backgroundBusy}
          onChange={event => setBackgroundColor(event.target.value.toUpperCase())}/>{backgroundColor}</span>
      </label>}
      {backgroundMode === 'image' && <div className="background-image-options">
        <input ref={input} type="file" accept="image/png,image/jpeg" hidden disabled={backgroundBusy}
          onChange={event => { chooseBackgroundImage(event.currentTarget.files?.[0]); event.currentTarget.value = '' }}/>
        <button type="button" className="background-upload" disabled={backgroundBusy} onClick={() => input.current?.click()}>
          <span className="background-upload-icon"><Icon name="layers" size={21}/></span>
          <span><strong>{previewImage ? 'Escolher outra imagem' : 'Escolher uma imagem'}</strong>
            <small>{backgroundImage ? backgroundImage.name : 'JPEG ou PNG · até 15 MB'}</small></span>
          <Icon name="arrow" size={18}/>
        </button>
        {previewImage && <div className="background-opacity">
          <div><label htmlFor="profile-background-opacity">Intensidade da imagem</label><output htmlFor="profile-background-opacity">{opacity}%</output></div>
          <input id="profile-background-opacity" type="range" min="0" max="100" step="1" value={opacity} disabled={backgroundBusy}
            onChange={event => setOpacity(Number(event.currentTarget.value))}/>
          <div className="background-opacity-hints"><span>Mais suave</span><span>Mais intensa</span></div>
        </div>}
      </div>}
    </div>
    <div className="dialog-actions background-dialog-actions">
      <button type="button" className="btn quiet" disabled={backgroundBusy} onClick={close}>Cancelar</button>
      <button type="button" className="btn dark" disabled={backgroundBusy || !backgroundDirty ||
        (backgroundMode === 'image' && !previewImage)} onClick={() => void saveBackground()}>
        {backgroundBusy ? 'Salvando…' : backgroundMode === 'default' ? 'Restaurar padrão' : 'Salvar fundo'}
      </button>
    </div>
  </dialog>
}

export function ProfileSettings({ user, onUser }: Props) {
  const [editing, setEditing] = useState<ProfileField | null>(null)
  const [editingBackground, setEditingBackground] = useState(false)
  return <div className="profile-editor-backdrop">
    <ProfileBackground color={user.profileBackgroundColor} imageUrl={user.profileBackgroundUrl} opacity={user.profileBackgroundOpacity}/>
    <header className="profile-editor-heading"><h1>Editando perfil</h1></header>
    <section className="settings" aria-label="Dados da conta">
      <ProfileImages user={user} onUser={onUser} onEditBackground={() => setEditingBackground(true)}/>
      <section className="panel player-data" aria-labelledby="player-data-title">
        <h2 id="player-data-title">Dados do jogador</h2>
        <dl>{([
          { key: 'name', label: 'Nome de jogador', value: user.name },
          { key: 'email', label: 'Email', value: user.email },
          { key: 'password', label: 'Senha', value: '********' },
        ] as const).map(({ key, label, value }) => <div className="player-data-row" key={key}>
          <div><dt>{label}</dt><dd>{value}</dd></div>
          <button type="button" className="icon-button" aria-label={`Editar ${label.toLowerCase()}`}
            title={`Editar ${label.toLowerCase()}`} onClick={() => setEditing(key)}><Icon name="pencil"/></button>
        </div>)}</dl>
      </section>
      {editing && <ProfileEditor kind={editing} user={user} onUser={onUser} onClose={() => setEditing(null)}/>}
      {editingBackground && <ProfileBackgroundDialog user={user} onUser={onUser} onClose={() => setEditingBackground(false)}/>}
    </section>
    <Link href="/profile" className="btn quiet">Voltar ao perfil</Link>
  </div>
}
