import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src')
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : [])
const area = (file: string) => relative(src, file).split(sep)

/** Every relative import of a file, resolved to a path inside `src`. */
function imports(file: string) {
  const text = readFileSync(file, 'utf8')
  return [...text.matchAll(/(?:import|export)[^'"]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g)]
    .map(m => resolve(dirname(file), m[1] ?? m[2]))
}

describe('fronteiras entre plataforma e jogos', () => {
  it('a plataforma conhece os jogos apenas pelo contrato GameClient', () => {
    const leaks = files(join(src, 'platform')).flatMap(file => imports(file)
      .filter(target => area(target)[0] === 'games').map(target => `${relative(src, file)} → ${relative(src, target)}`))
    expect(leaks).toEqual([])
  })

  it('um jogo não importa código de outro jogo', () => {
    const leaks = files(join(src, 'games')).flatMap(file => {
      const [, own] = area(file)
      if (area(file).length < 3) return []
      return imports(file).filter(target => area(target)[0] === 'games' && area(target).length > 2 && area(target)[1] !== own)
        .map(target => `${relative(src, file)} → ${relative(src, target)}`)
    })
    expect(leaks).toEqual([])
  })

  it('todo jogo da pasta games está registrado', () => {
    const folders = readdirSync(join(src, 'games'), { withFileTypes: true })
      .filter(entry => entry.isDirectory() && readdirSync(join(src, 'games', entry.name)).length).map(entry => entry.name)
    const index = readFileSync(join(src, 'games', 'index.ts'), 'utf8')
    expect(folders.filter(folder => !index.includes(`./${folder}/client`))).toEqual([])
  })
})
