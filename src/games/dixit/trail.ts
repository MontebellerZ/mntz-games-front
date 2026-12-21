import type { State } from './timeline'

export const palette = [
  ['Coral', '#ff6864'], ['Mel', '#ffc042'], ['Menta', '#4de7ae'], ['Azul', '#52adff'], ['Violeta', '#b397ff'],
  ['Rosa', '#ff87ce'], ['Lima', '#b9e441'], ['Turquesa', '#38e3f5'], ['Laranja', '#ff9346'], ['Pérola', '#fff6de'],
]

export function ink(state: State, seat: number) {
  const color = state.colors[seat]
  return color === null ? '#9096b1' : palette[color][1]
}

/** An orthogonal score trail. Folding the free end onto a neighbor reverses a prefix without crossing the path. */
export function trail(target: number, seed: number) {
  let value = seed
  function random() {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return value / 4294967296
  }
  const columns = Math.ceil(Math.sqrt((target + 1) * 1.5))
  const rows = Math.ceil((target + 1) / columns)
  let cells = Array.from({ length: rows * columns }, (_, n) => {
    const row = Math.floor(n / columns)
    return { row, column: row % 2 ? columns - 1 - n % columns : n % columns }
  })
  for (let k = 0; k < cells.length * 3; k++) {
    if (random() < .5) cells.reverse()
    const head = cells[0]
    const turns = cells.flatMap(({ column, row }, i) =>
      i > 1 && Math.abs(column - head.column) + Math.abs(row - head.row) === 1 ? [i] : [])
    const pivot = turns[Math.floor(random() * turns.length)]
    cells = [...cells.slice(0, pivot).reverse(), ...cells.slice(pivot)]
  }
  return { columns, rows, cells: cells.slice(0, target + 1) }
}
