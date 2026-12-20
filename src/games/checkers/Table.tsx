import { useEffect, useRef, useState } from 'react'
import type { TableProps } from '../../platform/games'
import { SeatCard } from '../../platform/match/SeatCard'
import { playSound } from '../../platform/sound'
import { Icon } from '../../platform/ui'
import { advance, choices, moveRows, moveText, squareName, type CheckersState, type MatchMove } from './rules'

const pieceName: Record<string, string> = { w: 'pedra branca', W: 'dama branca', b: 'pedra preta', B: 'dama preta', '.': 'vazia' }

function Board({ state, reverse, turn, prefix, onSquare }: {
  state: CheckersState; reverse: boolean; turn: boolean; prefix: number[]; onSquare: (sq: number) => void
}) {
  const targets = turn ? choices(state.legalMoves, prefix) : []
  const starts = turn ? choices(state.legalMoves, []) : []
  const last = prefix.at(-1), origin = prefix[0]
  const recent = state.moves.at(-1)?.path ?? []
  return <div className="board-frame">
    <div className="ranks" aria-hidden="true">{Array.from(reverse ? '12345678' : '87654321', s => <span key={s}>{s}</span>)}</div>
    <div className="board-grid" role="group" aria-label="Tabuleiro de damas, 64 casas">{Array.from({ length: 64 }, (_,i) => {
      const sq = reverse ? 63 - i : i
      const dark = (sq % 8 + Math.floor(sq / 8)) % 2 === 1
      const piece = prefix.length > 1 && sq === last ? state.board[origin] : prefix.length > 1 && sq === origin ? '.' : state.board[sq]
      const option = targets.includes(sq), initial = starts.includes(sq)
      const landing = prefix.length > 0 && option
      const played = recent.includes(sq)
      return <button type="button" className={`cell ${dark ? 'dark' : 'light'} ${played ? 'recent' : ''} ${last === sq ? 'picked' : ''} ${prefix.includes(sq) ? 'trail' : ''} ${landing ? 'landing' : ''} ${option && !prefix.length ? 'movable' : ''}`} key={sq}
        aria-label={`${squareName(sq)}, ${pieceName[piece]}${played ? ', último lance' : ''}${landing ? ', destino disponível' : ''}${option && !prefix.length ? ', pode mover' : ''}`}
        aria-pressed={last === sq} disabled={!turn || (!option && !initial && sq !== last)} onClick={() => onSquare(sq)}>
        {piece && piece !== '.' && <span className={`stone ${piece.toLowerCase() === 'w' ? 'white' : 'black'}`}>{piece === piece.toUpperCase() && <Icon name="crown" size={20}/>}</span>}
        {landing && <span className="target"/>}
      </button>
    })}</div>
    <div className="files" aria-hidden="true">{Array.from(reverse ? 'hgfedcba' : 'abcdefgh', s => <span key={s}>{s}</span>)}</div>
  </div>
}

function MoveList({ moves }: { moves: MatchMove[] }) {
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = scroller.current
    if (element) element.scrollTop = element.scrollHeight
  }, [moves.length])
  const latest = moves.length - 1
  const cell = (move: MatchMove | undefined, index: number) =>
    <td className={index === latest ? 'latest' : undefined}>{move && <span>{moveText(move)}</span>}</td>
  return <section className="panel move-list" aria-labelledby="move-list-title">
    <div className="move-list-head"><h2 id="move-list-title">Lances</h2><span className="pill">{moves.length}</span></div>
    {moves.length ? <div className="move-scroll" ref={scroller}><table>
      <colgroup><col className="move-number"/><col/><col/></colgroup>
      <thead className="sr-only"><tr><th scope="col">Rodada</th><th scope="col">Brancas</th><th scope="col">Pretas</th></tr></thead>
      <tbody>{moveRows(moves).map(([white, black], i) => <tr key={i}><th scope="row">{i + 1}.</th>{cell(white, 2 * i)}{cell(black, 2 * i + 1)}</tr>)}</tbody>
    </table></div> : <p>Os lances aparecem aqui assim que a partida começar.</p>}
  </section>
}

/** Damas table: the viewer's side stays at the bottom and a move is built square by square from the legal paths. */
export default function CheckersTable({ match, busy, act, received, reload, connected, status }: TableProps) {
  const state = match.state as CheckersState
  const [selection, setSelection] = useState<{ version: number; path: number[] } | null>(null)
  const heard = useRef<number | null>(null)
  const count = state.moves.length
  const lastCapture = state.moves.at(-1)?.capture
  useEffect(() => {
    const before = heard.current
    heard.current = count
    if (before !== null && count > before) playSound(lastCapture ? 'capture' : 'move')
  }, [count, lastCapture])
  const finished = Boolean(match.finishedAt)
  const seat = (n: number) => match.seats.find(s => s.seat === n)!
  const turn = !busy && !finished && match.seat !== null && seat(match.seat).awaited
  // The chosen path stays drawn while it is being sent; a new version of the match discards it.
  const prefix = !finished && selection?.version === match.version ? selection.path : []
  async function choose(sq: number) {
    if (!turn) return
    const next = advance(state.legalMoves, prefix, sq)
    if (next) {
      setSelection({ version: match.version, path: next.path })
      if (next.complete) {
        await act({ path: next.path })
        setSelection(null)
      }
    } else if (prefix.at(-1) === sq) setSelection(null)
    else if (choices(state.legalMoves, []).includes(sq)) setSelection({ version: match.version, path: [sq] })
  }
  const bottom = match.seat ?? 0, top = 1 - bottom
  const plate = (n: number) => <SeatCard match={match} seat={seat(n)} received={received} reload={reload} connected={connected}/>
  return <div className="match-layout"><section className="table-surface" aria-label="Mesa">
    {plate(top)}
    <Board state={state} reverse={bottom === 1} turn={turn} prefix={prefix} onSquare={sq => void choose(sq)}/>
    {plate(bottom)}
  </section><aside className="match-sidebar">{status}
    <MoveList moves={state.moves}/>
    <details className="panel board-help"><summary>Como usar o tabuleiro</summary><p>As peças destacadas têm lances disponíveis. Toque na peça escolhida para desfazer a seleção. Nas capturas múltiplas, escolha cada salto na ordem. O último lance fica destacado no tabuleiro. Damas são identificadas por uma coroa. Seu lado fica sempre embaixo.</p></details>
  </aside></div>
}
