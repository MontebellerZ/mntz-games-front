import { useEffect, useRef, useState } from 'react'
import type { TableProps } from '../../platform/games'
import { useElapsed } from '../../platform/match/useElapsed'
import { Notice } from '../../platform/ui'

export type DepartureState = {
  late: { target: number; retryAt: string | null; confirmAt: string | null }[]
  ballot: { target: number | null; endsAt: string; required: number; voted: boolean; count: number } | null
}

function Warning({ name, seconds, busy, confirm, cancel }: {
  name: string; seconds: number; busy: boolean; confirm: () => void; cancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className="leave-dialog" aria-labelledby="kick-title" onClose={cancel}>
    <h2 id="kick-title">Propor eliminação de {name}?</h2>
    <p>Se a votação passar, {name} sairá por abandono. Na ranqueada, a partida termina com penalidade para quem abandonou. Na casual, depois do primeiro abandono, as saídas não têm penalidade.</p>
    <p>Ao confirmar, você vota a favor. Os demais terão 15 segundos para votar. Se a proposta falhar, será preciso esperar um minuto e o mínimo de votos cairá em um.</p>
    <div className="buttons">
      <button className="btn quiet" onClick={cancel}>Cancelar</button>
      <button className="btn dark" disabled={busy || seconds > 0} onClick={confirm}>Abrir votação{seconds > 0 && ` (${seconds} s)`}</button>
    </div>
  </dialog>
}

export default function Departure({ match, received, act, busy, reload, ballot, late }: TableProps & DepartureState) {
  const [target, setTarget] = useState<number | null>(null)
  const warning = late.find(item => item.target === target)
  const delta = (at?: string | null) => at ? Date.parse(at) - Date.parse(match.serverNow) : 0
  const remaining = delta(ballot?.endsAt)
  const elapsed = useElapsed(Math.max(remaining, delta(warning?.confirmAt), ...late.map(item => delta(item.retryAt))), received, 250)
  const seconds = (at: string | null) => Math.max(0, Math.ceil((delta(at) - elapsed) / 1000))
  const expired = Boolean(ballot) && remaining <= elapsed
  useEffect(() => { if (expired) reload() }, [expired, reload])
  const name = (i: number) => match.seats[i].name
  if (ballot) {
    const continuing = ballot.target === null
    const vote = (yes: boolean) => void act({ kind: 'ballot', target: ballot.target, yes })
    return <section className="panel dx-ballot" aria-live="polite">
      <h3>{continuing ? 'Continuar com os jogadores restantes?' : `Eliminar ${name(ballot.target!)} por abandono?`}</h3>
      <p>{continuing ? 'Sem maioria, todos que ficaram vencem.' : 'Se o jogador agir a tempo, a votação será cancelada.'}</p>
      <p>{ballot.required} voto(s) a favor para aprovar · {ballot.count} voto(s) recebido(s) · {seconds(ballot.endsAt)} s</p>
      {ballot.target === match.seat ? <strong>Conclua sua jogada para cancelar a votação.</strong> :
        ballot.voted ? <strong>Voto registrado.</strong> : <div className="buttons">
          <button className="btn primary" disabled={busy || expired} onClick={() => vote(true)}>{continuing ? 'Continuar' : 'Eliminar'}</button>
          <button className="btn quiet" disabled={busy || expired} onClick={() => vote(false)}>{continuing ? 'Encerrar' : 'Manter'}</button>
        </div>}
    </section>
  }
  return <>{late.map(item => {
    const wait = seconds(item.retryAt)
    return <Notice key={item.target} bad>{item.target === match.seat ? 'Seu prazo acabou. Jogue agora para evitar a eliminação.' :
      <button className="btn quiet small" disabled={busy || wait > 0} onClick={async () => {
        if (await act({ kind: 'warn', target: item.target })) setTarget(item.target)
      }}>Propor eliminação de {name(item.target)}{wait > 0 && ` (${wait} s)`}</button>}</Notice>
  })}
    {warning?.confirmAt && <Warning name={name(warning.target)} seconds={seconds(warning.confirmAt)} busy={busy}
      cancel={() => setTarget(null)} confirm={async () => { if (await act({ kind: 'open', target })) setTarget(null) }}/>}
  </>
}
