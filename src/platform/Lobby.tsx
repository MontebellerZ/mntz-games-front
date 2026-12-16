import { useEffect, useRef, useState } from 'react'
import { api, errorText, type InviteDetails, type Lobby as LobbyData, type Rhythm } from './api'
import type { useLobby } from './useLobby'
import { useResource } from './live'
import { forgetInvite, navigate } from './navigation'
import { notifications } from './notifications'
import { PlayerAvatar } from './PlayerAvatar'
import { Eyebrow, Icon, Link, Loading, Notice, PageTitle } from './ui'
import { rhythmLabel, rhythms } from '../games/checkers/game'

type LobbyResource = ReturnType<typeof useLobby>

const until = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const pace = ({ minutes, increment }: Rhythm) => minutes === 0 ? 'Sem relógio' :
  `${minutes} min por jogador · ${increment ? `+${increment} s por lance` : 'sem incremento'}`

function useLobbyActions({ data, commit, reload }: LobbyResource) {
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    // The shared lobby snapshot may still refer to a match that just ended.
    if (data?.matchId) reload()
  }, [data?.matchId, reload])
  async function act(endpoint: string, method: 'DELETE' | 'POST', body?: unknown) {
    if (lock.current) return false
    lock.current = true; setBusy(true)
    try {
      const state = await api<LobbyData>(endpoint, method, body)
      commit(state); reload()
      if (mounted.current && state.matchId) {
        forgetInvite()
        navigate(`/match/${encodeURIComponent(state.matchId)}`, true)
      }
      return true
    } catch (e) { if (mounted.current) notifications.error(errorText(e)); reload(); return false }
    finally { lock.current = false; setBusy(false) }
  }
  return { busy, act }
}

export function Lobby({ resource, code }: { resource: LobbyResource; code?: string }) {
  return code ? <Invite resource={resource} code={code}/> : <Tables resource={resource}/>
}

function Invite({ resource, code }: { resource: LobbyResource; code: string }) {
  const path = `/lobby/invites/${encodeURIComponent(code)}`
  const invite = useResource<InviteDetails>(path, 0)
  const { busy, act } = useLobbyActions(resource)
  const { data } = resource, details = invite.data
  const problem = invite.error || resource.error
  async function accept() {
    if (!await act(`${path}/accept`, 'POST')) invite.reload()
  }
  return <><PageTitle tag="Mesa privada" title="Convite para jogar">Confira os detalhes da mesa antes de aceitar.</PageTitle>
    <section className="panel invite-detail"><div className="icon-tile"><Icon name="link" size={24}/></div><Eyebrow>Convite recebido</Eyebrow><h2>Detalhes da mesa</h2>
      {details && <><dl className="invite-facts">
        <div><dt>Quem convida</dt><dd className="invite-host"><PlayerAvatar name={details.host} src={details.hostAvatarUrl}/>{details.host}</dd></div>
        <div><dt>Jogo</dt><dd>Damas</dd></div>
        <div><dt>Categoria</dt><dd>{details.rhythm.category}</dd></div>
        <div><dt>Ritmo</dt><dd>{rhythmLabel(details.rhythm.id)}<small>{pace(details.rhythm)}</small></dd></div>
      </dl>
      <p>Ao aceitar, a partida começa na hora. O link é de uso único e vale até {until(details.expiresAt)}.</p></>}
      {!details && !invite.error && <Loading text="Abrindo convite…"/>}
      {problem && <Notice bad>{problem} <button type="button" className="inline" onClick={() => { resource.reload(); invite.reload() }}>Atualizar</button></Notice>}
      {details?.own && <Notice>Este é seu próprio convite. Compartilhe o link com outra pessoa.</Notice>}
      {data?.matchId && <Notice>Você já tem uma partida em andamento. <Link href={`/match/${encodeURIComponent(data.matchId)}`}>Voltar à mesa</Link></Notice>}
      <div className="buttons">{details && <button className="btn primary" disabled={!data || busy || details.own || Boolean(data.matchId || invite.error)} onClick={() => void accept()}>{busy ? 'Aguarde…' : 'Aceitar convite'}<Icon name="arrow"/></button>}
        <Link className="btn quiet" href="/lobby" onClick={forgetInvite}>Voltar ao lobby</Link></div></section></>
}

function Tables({ resource }: { resource: LobbyResource }) {
  const { data, error: loadError, reload } = resource
  const { busy, act } = useLobbyActions(resource)
  const [selectedRhythm, setRhythm] = useState<string | null>(null)
  const lastRhythm = data?.lastRhythm
  const rhythm = data?.queue ?? data?.invite?.rhythm ?? selectedRhythm ??
    (lastRhythm && data?.rhythms.some(r => r.id === lastRhythm) ? lastRhythm : '5+0')
  const input = useRef<HTMLInputElement>(null)
  function run(endpoint: string, method: 'DELETE' | 'POST', body?: unknown) {
    void act(endpoint, method, body)
  }
  const inviteUrl = data?.invite ? `${location.origin}/invite/${encodeURIComponent(data.invite.code)}` : ''
  async function copy() {
    try { await navigator.clipboard.writeText(inviteUrl); notifications.success('Link copiado.') }
    catch { input.current?.select(); notifications.error('Não foi possível copiar. Selecione e copie o link do convite.') }
  }
  const status = loadError && <Notice bad>{loadError} <button type="button" className="inline" onClick={reload}>Atualizar</button></Notice>
  const active = Boolean(data?.invite || data?.queue || data?.matchId)
  const available = data?.rhythms.some(r => r.id === rhythm) ?? false
  return <><PageTitle tag="Damas / Online" title="Lobby de jogos">Escolha o ritmo e encontre alguém para jogar.</PageTitle>{status}
    {!data && !loadError && <Loading text="Consultando suas mesas…"/>}
    {data && <>
      {data.matchId && <Notice>Você tem uma partida em andamento. <Link href={`/match/${encodeURIComponent(data.matchId)}`}>Voltar à mesa</Link></Notice>}
      {data.queue && <section className="waiting-panel"><span className="spinner"/><div><h3>Procurando adversário…</h3><p>Fila {data.queue}. Mantenha esta página aberta; a mesa abrirá automaticamente.</p></div>
        <button className="btn quiet" disabled={busy} onClick={() => run('/lobby/queue','DELETE')}>Sair da fila</button></section>}
      {data.invite && <section className="panel active-invite"><Eyebrow>Convite ativo · {data.invite.rhythm}</Eyebrow><h2>Compartilhe sua mesa</h2>
        <p>Válido até {until(data.invite.expiresAt)}. A mesa abre quando alguém aceitar.</p>
        <label>Link privado<span className="copy-row"><input ref={input} value={inviteUrl} readOnly onFocus={e => e.currentTarget.select()}/><button className="btn quiet" onClick={() => void copy()}><Icon name="copy"/>Copiar</button></span></label>
        <button disabled={busy} className="inline" onClick={() => run('/lobby/invites','DELETE')}>Cancelar convite</button></section>}
      <div className="lobby-layout"><div className="panel rhythm-panel"><div className="panel-heading"><span className="icon-tile"><Icon name="clock" size={22}/></span><div><Eyebrow>Passo 01</Eyebrow><h2>Ritmo da partida</h2></div></div>
        <p>Categoria: <strong>{data.rhythms.find(r => r.id === rhythm)?.category}</strong>. Cada categoria tem sua própria classificação.</p>
        <fieldset className="rhythms" disabled={busy || active}><legend className="sr-only">Ritmo da partida</legend>{rhythms.map(id => {
          const option = data.rhythms.find(r => r.id === id)
          return <label className={`rhythm ${rhythm === id ? 'selected' : ''}`} key={id}><input type="radio" name="rhythm" value={id} checked={rhythm === id} disabled={!option} onChange={() => setRhythm(id)}/>
            <strong>{option ? rhythmLabel(option.id) : id.replace('+', ' + ')}</strong>
            <small>{option?.minutes === 0 ? 'Sem relógio' : `${option?.minutes ?? id.split('+')[0]} min · +${option?.increment ?? id.split('+')[1]} s`}</small></label>
        })}</fieldset>
      </div>
      <section className="panel send-panel"><Eyebrow>Passo 02</Eyebrow><h2>Encontre sua mesa</h2><p>Entre na fila para jogar contra outra pessoa no mesmo ritmo.</p>
        <button className="btn primary wide" disabled={!available || busy || active} onClick={() => run('/lobby/queue','POST',{ rhythm })}><Icon name="users"/>Buscar partida</button><div className="or"><span/>ou<span/></div>
        <button className="btn quiet wide" disabled={!available || busy || active} onClick={() => run('/lobby/invites','POST',{ rhythm })}><Icon name="link"/>Criar convite privado</button>
      </section></div></>}
  </>
}