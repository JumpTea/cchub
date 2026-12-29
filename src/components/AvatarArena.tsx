import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Crosshair, MousePointerClick } from 'lucide-react'
import { number, reduced, shockwave } from '../lib'
import { TARGET_AVATAR } from '../shared'
import { Avatar } from './UI'

const phrases = ['你又来戳我？', '我在写了！', '别戳啦，痒！', '裙子？没听说过。', '是兄弟就点 Star']
const memes = ['女装+1', '别摸鱼', '危', '快更 dsh-Go!', '再点就穿了']

export function AvatarArena({ count, poke }: { count: number; poke: () => void }) {
  const [combo, setCombo] = useState(0)
  const [phrase, setPhrase] = useState(0)
  const [pops, setPops] = useState<{ id: number; text: string }[]>([])
  const id = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const face = useRef<HTMLSpanElement>(null)
  const squash = useRef<Animation | null>(null)

  useEffect(() => {
    const announce = window.setInterval(() => {
      if (!document.hidden && !reduced()) setPhrase(value => (value + 1) % phrases.length)
    }, 6400)
    return () => {
      window.clearTimeout(timer.current)
      window.clearInterval(announce)
    }
  }, [])

  function tilt(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'touch' || reduced()) return
    const button = event.currentTarget
    const rect = button.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width - .5
    const y = (event.clientY - rect.top) / rect.height - .5
    button.style.transform = `perspective(440px) translate(${x * 16}px, ${y * 16}px) rotateX(${-y * 38}deg) rotateY(${x * 38}deg)`
  }

  function hit() {
    poke()
    setCombo(value => value + 1)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCombo(0), 1650)
    const key = id.current++
    if (key % 3 === 0) setPhrase(v => (v + 1) % phrases.length)
    shockwave(face.current!)
    if (reduced()) return
    setPops(value => [...value.slice(-9), { id: key, text: memes[key % memes.length]! }])
    squash.current?.cancel()
    squash.current = face.current!.animate([
      { transform: 'scale(1)' }, { transform: 'scale(1.17,.76) translateY(6%)', offset: .17 },
      { transform: 'scale(.9,1.16) translateY(-7%)', offset: .39 },
      { transform: 'scale(1.06,.94)', offset: .61 }, { transform: 'scale(.98,1.03)', offset: .81 },
      { transform: 'scale(1)' },
    ], { duration: 455, easing: 'ease-out' })
  }

  return <article className="panel lab-card arena">
    <h3><Crosshair />小c 头像靶场</h3>
    <span className={`combo mono ${combo ? 'hot' : ''}`} key={combo}>×{combo} COMBO</span>
    <div className="arena-scene">
      <div className="arena-target">
        <i className="scope-ring" aria-hidden="true" />
        <button onPointerMove={tilt} onPointerLeave={e => { e.currentTarget.style.transform = '' }}
          onClick={hit} aria-label="戳一下小c" className="poke-target">
          <span ref={face}><Avatar eager name="小c" src={TARGET_AVATAR} size={108} /></span>
        </button>
        <div className="speech" key={phrase}>{phrases[phrase]}</div>
        {pops.map(p => <span key={p.id} className="pop" aria-hidden="true"
          style={{ '--shift': `${((p.id * 73) % 163) - 81}px`, '--tilt': `${(p.id * 17) % 30 - 15}deg` } as CSSProperties}
          onAnimationEnd={() => setPops(all => all.filter(item => item.id !== p.id))}>{p.text}</span>)}
      </div>
    </div>
    <div className="card-foot">
      <span>全站已戳 <b>{number(count)}</b> 次</span>
      <button onClick={hit}>
        <MousePointerClick size={15} /> 戳戳看
      </button>
    </div>
  </article>
}
