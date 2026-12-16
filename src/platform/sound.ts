export type SoundName = 'move' | 'capture' | 'start' | 'end'

const storageKey = 'monteverso:sound'
let context: AudioContext | undefined

function audio() {
  if (typeof AudioContext === 'undefined') return undefined
  context ??= new AudioContext()
  return context
}

export function soundOn() {
  try { return localStorage.getItem(storageKey) !== 'off' } catch { return true }
}

export function setSoundOn(on: boolean) {
  try { localStorage.setItem(storageKey, on ? 'on' : 'off') } catch { /* Storage may be disabled. */ }
  if (on) void audio()?.resume().catch(() => {})
}

function tone(ctx: AudioContext, at: number, frequency: number, length: number, volume: number, type: OscillatorType = 'sine', drop = 1) {
  const oscillator = ctx.createOscillator(), gain = ctx.createGain()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, at)
  if (drop !== 1) oscillator.frequency.exponentialRampToValueAtTime(frequency * drop, at + length)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  oscillator.connect(gain).connect(ctx.destination)
  oscillator.start(at)
  oscillator.stop(at + length + 0.02)
}

// Wooden "tock": a filtered noise click over a short falling tone.
function knock(ctx: AudioContext, at: number, volume: number) {
  const size = Math.floor(ctx.sampleRate * 0.035)
  const buffer = ctx.createBuffer(1, size, ctx.sampleRate), data = buffer.getChannelData(0)
  for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 4
  const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
  noise.buffer = buffer
  filter.type = 'bandpass'
  filter.frequency.value = 2200
  filter.Q.value = 0.9
  gain.gain.value = volume
  noise.connect(filter).connect(gain).connect(ctx.destination)
  noise.start(at)
  tone(ctx, at, 300, 0.09, volume * 0.9, 'triangle', 0.45)
}

const recipes: Record<SoundName, (ctx: AudioContext, at: number) => void> = {
  move: (ctx, at) => knock(ctx, at, 0.45),
  capture: (ctx, at) => { knock(ctx, at, 0.5); knock(ctx, at + 0.075, 0.38) },
  start: (ctx, at) => { tone(ctx, at, 523.25, 0.4, 0.15); tone(ctx, at + 0.13, 783.99, 0.6, 0.15) },
  end: (ctx, at) => [783.99, 659.25, 523.25].forEach((frequency, i) => tone(ctx, at + i * 0.15, frequency, 0.7, 0.13)),
}

export function playSound(name: SoundName, delay = 0) {
  if (!soundOn()) return
  const ctx = audio()
  if (!ctx) return
  if (ctx.state === 'running') return recipes[name](ctx, ctx.currentTime + 0.01 + delay)
  // Browsers only start audio after a user gesture; drop sounds that would play late.
  const asked = performance.now()
  ctx.resume().then(() => { if (performance.now() - asked < 500) recipes[name](ctx, ctx.currentTime + 0.01 + delay) }, () => {})
}

export function primeSound() {
  const events = ['pointerdown', 'keydown'] as const
  const unlock = () => {
    if (soundOn()) void audio()?.resume().catch(() => {})
    events.forEach(event => window.removeEventListener(event, unlock))
  }
  events.forEach(event => window.addEventListener(event, unlock))
  return () => events.forEach(event => window.removeEventListener(event, unlock))
}
