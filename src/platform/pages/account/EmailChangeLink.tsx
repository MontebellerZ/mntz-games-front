import { useEffect, useRef, useState } from 'react'
import { api, errorText, type User } from '../../api'
import { Icon, Link, Loading, Notice, PageTitle } from '../../ui'

type Result = { state: 'working' } | { state: 'done'; email: string | null } | { state: 'failed'; message: string }

// The email button carries only an opaque token, so it works in any browser, signed in or not.
export function EmailChangeLink({ token, signedIn, onUser }: { token: string; signedIn: boolean; onUser: (user: User) => void }) {
  const [result, setResult] = useState<Result>(token ? { state: 'working' } : { state: 'failed', message: 'Este link está incompleto. Peça um novo código no seu perfil.' })
  const active = useRef(true)
  const started = useRef(false)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  // Opening the link is enough; the guard keeps StrictMode from spending it twice.
  useEffect(() => {
    if (!token || started.current) return
    started.current = true
    api<User | undefined>('/accounts/email/confirm', 'POST', { token })
      .then(profile => {
        if (profile) onUser(profile)
        if (active.current) setResult({ state: 'done', email: profile?.email ?? null })
      })
      .catch(e => { if (active.current) setResult({ state: 'failed', message: errorText(e) }) })
  }, [token, onUser])

  const failed = result.state === 'failed'
  return <>
    <PageTitle tag="Sua conta" title={failed ? 'Não foi possível trocar o email' : result.state === 'done' ? 'Email atualizado' : 'Confirmando novo email'}/>
    <div className="panel link-result">
      {result.state === 'working' && <Loading text="Confirmando seu novo email…"/>}
      {result.state === 'done' && <Notice>{result.email ? `Seu email agora é ${result.email}.` : 'O novo email foi confirmado.'} Use-o na próxima vez que entrar.</Notice>}
      {failed && <Notice bad>{result.message}</Notice>}
      {result.state !== 'working' && <Link className="btn primary" href={signedIn ? '/profile' : '/login'}>{signedIn ? 'Ir para o perfil' : 'Ir para o login'} <Icon name="arrow"/></Link>}
    </div>
  </>
}
