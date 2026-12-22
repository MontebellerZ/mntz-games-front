import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, errorText, type User } from '../../api'
import { accountHref, forgetInvite, navigate, pendingInvite, safeNext } from '../../navigation'
import { notifications } from '../../notifications'
import { BoardArt, Eyebrow, Icon, Link, Notice, PasswordInput } from '../../ui'

const modes = {
  login: ['Boas-vindas de volta.', 'Entre para encontrar sua próxima partida.', 'Entrar'],
  register: ['Junte-se ao clube.', 'Crie sua conta e confirme seu email para começar.', 'Criar conta'],
  forgot: ['Recuperar senha', 'Enviaremos um código de recuperação para seu email.', 'Enviar código'],
  reset: ['Definir nova senha', 'Digite o código que enviamos por email e escolha uma nova senha.', 'Salvar nova senha'],
  confirm: ['Confirmar email', 'Digite o código de 6 dígitos que enviamos para seu email.', 'Confirmar email'],
  resend: ['Confirmar email', 'Informe seu email e enviaremos um código para confirmar sua conta.', 'Enviar código'],
} as const
export type AccountMode = keyof typeof modes

const linkSubtitles = {
  confirm: '',
  reset: 'Escolha uma senha nova para voltar à sua conta.',
}
const doneTitles: Partial<Record<AccountMode, string>> = { confirm: 'Email confirmado', reset: 'Senha atualizada' }
const RESEND_SECONDS = 60
const sentText = (kind: 'register' | 'resend' | 'forgot', email: string) => ({
  register: `Enviamos um código de 6 dígitos para ${email}.`,
  resend: `Se houver uma confirmação pendente para ${email}, enviamos um novo código.`,
  forgot: `Se houver uma conta com ${email}, enviamos um código de recuperação.`,
})[kind] + ' Ele vale por 15 minutos. Confira também a pasta de spam.'

export function Account({ mode, query, nextPath, onLogin }: {
  mode: AccountMode; query: URLSearchParams; nextPath?: string; onLogin: (user: User) => void
}) {
  const next = safeNext(nextPath ?? query.get('next')) ?? pendingInvite()
  // The email button carries only an opaque token; the server finds the account from it.
  const token = query.get('token') ?? ''
  const linkConfirm = mode === 'confirm' && token !== ''
  // Without the email link, the code step only opens after the player asks for (or already has) a code.
  const [stage, setStage] = useState<AccountMode>(token ? mode : mode === 'confirm' ? 'resend' : mode === 'reset' ? 'forgot' : mode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(linkConfirm)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [done, setDone] = useState('')
  const [wait, setWait] = useState(0)
  const active = useRef(true)
  // Kept in memory only, so confirming right after sign-up can log the player in.
  const signup = useRef<{ email: string; password: string } | null>(null)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait(w => w - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])
  // Opening the confirmation link is enough; the guard keeps StrictMode from spending the link twice.
  const confirming = useRef(false)
  useEffect(() => {
    if (!linkConfirm || confirming.current) return
    confirming.current = true
    api('/accounts/confirm', 'POST', { token })
      .then(() => { if (active.current) setDone('Seu email foi confirmado. Você já pode entrar.') })
      .catch(e => { if (active.current) setError(errorText(e)) })
      .finally(() => { if (active.current) setBusy(false) })
  }, [linkConfirm, token])

  const verify = stage === 'confirm' || stage === 'reset'
  const linkMode = verify && stage === mode && token !== ''
  const codeStep = verify && !linkMode
  const emailStep = stage === 'resend' || stage === 'forgot'
  const hasPassword = stage === 'login' || stage === 'register' || stage === 'reset'
  const [defaultTitle, defaultSubtitle, action] = modes[stage]
  const title = done ? doneTitles[stage] ?? defaultTitle : defaultTitle
  const subtitle = done ? '' : linkMode ? linkSubtitles[stage as 'confirm' | 'reset'] : defaultSubtitle

  async function finish(message: string) {
    const login = signup.current
    signup.current = null
    if (stage === 'confirm' && login && login.email === email.trim()) {
      try {
        const user = await api<User>('/accounts/login', 'POST', login)
        onLogin(user)
        if (active.current) { forgetInvite(); navigate(next ?? '/lobby', true) }
        return
      } catch { message = 'Seu email foi confirmado. Entre com sua senha para começar.' }
    }
    if (active.current) setDone(message)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    const address = email.trim()
    try {
      const body = {
        ...(!linkMode && { email: address }),
        ...(hasPassword && { password }),
        ...(stage === 'register' && { name: name.trim() }),
        ...(verify && (linkMode ? { token } : { code })),
      }
      const data = await api<User>(`/accounts/${stage}`, 'POST', body)
      if (!active.current) {
        // A successful login still established a cookie, even if the player left the form.
        if (stage === 'login') onLogin(data)
        return
      }
      if (stage === 'login') { forgetInvite(); onLogin(data); navigate(next ?? '/lobby', true); return }
      if (stage === 'register' || stage === 'resend' || stage === 'forgot') {
        if (stage === 'register') signup.current = { email: address, password }
        setPassword(''); setCode('')
        setInfo(sentText(stage, address)); setWait(RESEND_SECONDS)
        setStage(stage === 'forgot' ? 'reset' : 'confirm')
        return
      }
      setPassword(''); setInfo('')
      await finish(stage === 'confirm' ? 'Seu email foi confirmado. Você já pode entrar.' : 'Senha atualizada. Entre usando sua nova senha.')
    } catch (e) { if (active.current) { if (linkMode) setError(errorText(e)); else notifications.error(errorText(e)) } }
    finally { if (active.current) setBusy(false) }
  }

  async function resendCode() {
    const address = email.trim()
    if (busy || wait > 0) return
    if (!address) { notifications.error('Informe seu email para receber um novo código.'); return }
    setBusy(true); setError(''); setInfo('')
    try {
      const kind = stage === 'reset' ? 'forgot' : 'resend'
      await api(`/accounts/${kind}`, 'POST', { email: address })
      if (!active.current) return
      setCode(''); setInfo(sentText(kind, address)); setWait(RESEND_SECONDS)
    } catch (e) { if (active.current) notifications.error(errorText(e)) }
    finally { if (active.current) setBusy(false) }
  }

  function enterCode(form: HTMLFormElement | null) {
    if (busy || !form?.reportValidity()) return
    setError(''); setCode('')
    setInfo(`Use o código do email mais recente enviado para ${email.trim()}.`)
    setStage(stage === 'forgot' ? 'reset' : 'confirm')
  }

  function changeEmail() {
    setError(''); setInfo(''); setCode(''); setPassword('')
    setStage(stage === 'reset' ? 'forgot' : 'resend')
  }

  const requestAgain = accountHref(stage === 'reset' ? 'forgot' : 'resend', next)
  return <section className="account-layout">
    <aside className="account-poster"><Eyebrow>Clube Monteverso</Eyebrow><h2>Toda partida abre<br/>um novo caminho.</h2><BoardArt/><div className="figure-caption"><span>FIG. 01</span> DAMAS</div></aside>
    <div className="account-form panel"><Eyebrow>Sua conta</Eyebrow><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}
      {next?.startsWith('/invite/') && <Notice>Seu convite está guardado. Você voltará à mesa depois de entrar.</Notice>}
      {done ? <><Notice>{done}</Notice><Link className="btn primary" href={accountHref('login', next)}>Ir para o login <Icon name="arrow"/></Link></> :
        linkConfirm ? error ? <Notice bad>{error} <Link href={requestAgain}>Solicitar novo código</Link></Notice> : <Notice>Confirmando seu email…</Notice> :
        <form onSubmit={submit}>
          {info && <Notice>{info}</Notice>}
          {stage === 'register' && <label>Nome de jogador<input required maxLength={80} autoComplete="nickname" value={name} onChange={e => setName(e.target.value)} placeholder="Como quer ser chamado?"/></label>}
          {!verify && <label>Email<input type="email" required maxLength={254} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="seu@email.com"/></label>}
          {codeStep && <><label htmlFor="account-code">Código de 6 dígitos</label><input id="account-code" className="code-input" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" title="Digite os 6 números do código" aria-describedby="code-help" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000"/><small className="field-help" id="code-help">Digite apenas os números do código mais recente enviado para seu email.</small></>}
          {hasPassword && <PasswordInput label={stage === 'reset' ? 'Nova senha' : 'Senha'} toggleLabel={stage === 'reset' ? 'nova senha' : 'senha'} required maxLength={256} minLength={stage === 'login' ? undefined : 8} aria-describedby={stage === 'login' ? undefined : 'password-help'} autoComplete={stage === 'login' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} />}
          {hasPassword && stage !== 'login' && <small className="field-help" id="password-help">Use pelo menos 8 caracteres, com maiúscula, minúscula, número e símbolo.</small>}
          {stage === 'login' && <Link className="form-link" href={accountHref('forgot', next)}>Esqueci a senha</Link>}
          {error && <Notice bad>{error}{linkMode && <> <Link href={requestAgain}>Solicitar novo código</Link></>}</Notice>}
          <button type="submit" className="btn primary wide" disabled={busy}>{busy ? 'Aguarde…' : action}<Icon name="arrow"/></button>
          {codeStep && <div className="code-resend">Não recebeu o código?
            <button type="button" className="inline" disabled={busy || wait > 0} onClick={resendCode}>{wait > 0 ? `Reenviar código em ${wait}s` : 'Reenviar código'}</button></div>}
          {codeStep && <div className="code-resend"><button type="button" className="inline" disabled={busy} onClick={changeEmail}>Usar outro email</button></div>}
          {emailStep && <div className="code-resend">Já recebeu o código?
            <button type="button" className="inline" disabled={busy} onClick={e => enterCode(e.currentTarget.form)}>Digitar código</button></div>}
        </form>}
      <div className="account-links">{stage === 'login' ? <><span>Ainda não tem conta? <Link href={accountHref('register', next)}>Cadastre-se</Link></span>
        <Link href={accountHref('confirm', next)}>Confirmar email com código</Link></> :
        !done && <Link href={accountHref('login', next)}>Voltar ao login</Link>}</div>
    </div>
  </section>
}