import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Eye, Heart, ImagePlus, LockKeyhole, LockKeyholeOpen, Plus, ShieldAlert, Trophy, UploadCloud, X } from 'lucide-react'
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_SUBMISSIONS, STYLE_TAGS, type LikeResult, type Submission, type SubmissionList, type User } from '../shared'
import { errorText, number, post, usePage, type Notice } from '../lib'
import { Avatar, Modal, Pages, Pending, SectionTitle } from './UI'
import { RemoveButton } from './RemoveButton'

function UploadModal({ mine, close, done, unlocked }: {
  mine: number; close: () => void; done: () => void; unlocked: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File>()
  const [image, setImage] = useState('')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tag, setTag] = useState<string>(STYLE_TAGS[0])
  const [caption, setCaption] = useState('')
  const full = mine >= MAX_SUBMISSIONS
  useEffect(() => {
    if (!file) { setImage(''); return }
    const url = URL.createObjectURL(file)
    setImage(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  function choose(next?: File) {
    setError('')
    setFile(undefined)
    if (input.current) input.current.value = ''
    if (!next) return
    if (!IMAGE_TYPES.some(type => type === next.type)) return setError('只支持 JPG、PNG、GIF 或 WebP')
    if (next.size > MAX_IMAGE_BYTES) return setError('图片不能超过 8 MB')
    if (!next.size) return setError('图片文件为空')
    setFile(next)
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!file || busy || full) return
    const form = new FormData(e.currentTarget)
    form.set('image', file)
    form.set('style_tag', tag)
    setBusy(true)
    setError('')
    try {
      await post('/submissions', form)
      done()
    } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  return <Modal title="塞一张小c女装照" label="SUBMISSIONS / UPLOAD" close={close} busy={busy} variant="upload-modal">
    <form onSubmit={submit}>
      <div className="upload-hint"><span>{unlocked ? '提交后直接公开进榜' : '照片锁在服务器，100K 前仅管理员可审核'}</span>
        <b>已塞 {mine} / {MAX_SUBMISSIONS} 张</b>
      </div>
      {full ? <p className="note">你已经塞满 {MAX_SUBMISSIONS} 张啦！{!unlocked && '可以先删掉自己的一张再重新传。'}</p> : <>
        <div className={`dropzone ${dragging ? 'dragging' : ''}`} onDragOver={e => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files[0]) }}>
          <input type="file" ref={input} aria-label="选择图片" accept={IMAGE_TYPES.join(',')} className="sr-only"
            tabIndex={-1} onChange={e => choose(e.target.files?.[0])} />
          <button className="drop-choose" type="button" onClick={() => input.current?.click()}>
            {image ? <img src={image} alt="本机预览" onError={() => { choose(); setError('图片无法预览，请检查文件') }} /> : <>
              <ImagePlus size={30}/><b>拖入图片，或点击选择</b><span>JPG · PNG · GIF · WebP / 最大 8 MB</span>
            </>}
          </button>
          {file && <button type="button" className="icon-btn clear-file" aria-label="移除预览" onClick={() => choose()}><X size={16} /></button>}
        </div>
        <label className="field">起个名<input name="codename" placeholder="例如：水手服战神、双马尾小c" required minLength={2} maxLength={32} /></label>
        <label className="field"><span>整句活 <small>{caption.length} / 120</small></span>
          <textarea name="caption" placeholder="给未来 100K 开奖的围观群众留句整活文案…" required minLength={2} maxLength={120}
            value={caption} onChange={e => setCaption(e.currentTarget.value)} />
        </label>
        <fieldset className="style-tags"><legend>啥风格</legend>
          <div>{STYLE_TAGS.map(style => <button type="button" aria-pressed={tag === style}
            key={style} onClick={() => setTag(style)}>{tag === style && <Check size={12} />}{style}</button>)}</div>
        </fieldset>
        <p className="fine-print">名字、整活文案和你的头像会立刻公开，照片在 100K 前严格保密。请只传有权分享的图片，并先清掉定位等隐私信息。</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary w-full" disabled={!file || busy}><UploadCloud size={18} />{busy ? '正在塞进去…' : '确认塞进去'}</button>
      </>}
    </form>
  </Modal>
}

function SealedArt() {
  return <div className="sealed-art" aria-hidden="true">
    <svg viewBox="0 0 120 120" fill="none">
      <circle cx="60" cy="60" r="54" stroke="currentColor" strokeDasharray="2 6" />
      <circle cx="60" cy="60" r="48" stroke="currentColor" opacity=".4" />
      <path d="M49 24c0 9 22 9 22 0l17 10-6 18-10-4c-3 16 9 28 17 40q-29 13-58 0c8-12 20-24 17-40l-10 4-6-18z" fill="currentColor"/>
    </svg>
    <span className="mono"><LockKeyhole size={14} /> SEALED · 100K</span>
  </div>
}

interface VaultProps {
  user: User | null
  preview: boolean
  unlocked: boolean
  remaining: number
  login: () => void
  notify: Notice
  changed: () => void
  version: number
}

export function BlindBoxVault({ user, preview, unlocked, remaining, login, notify, changed, version }: VaultProps) {
  const identity = [user?.github_id, user?.isAdmin, unlocked, version].join(':')
  const size = 8
  const { data, failed, refresh, page, pages, setPage } = usePage<SubmissionList>(
    `/submissions${preview ? '?preview=1' : ''}`, size, identity,
  )
  const [upload, setUpload] = useState(false)
  const [zoom, setZoom] = useState<Submission>()
  const [liking, setLiking] = useState('')
  const open = data?.unlocked ?? unlocked
  const previewing = !!(preview && user?.isAdmin && !open)
  const visibleImage = data?.submissions.find(item => item.id === zoom?.id && !item.locked)
  const mine = data?.mine ?? 0
  const full = mine >= MAX_SUBMISSIONS
  const items = data?.submissions ?? []
  function startUpload() {
    if (!user) return login()
    setUpload(true)
  }
  async function like(item: Submission) {
    if (!open || liking) return
    if (!user) return login()
    setLiking(item.id)
    try {
      await post<LikeResult>(`/submissions/${item.id}/like`)
      await refresh()
    } catch (err) { notify(errorText(err), true) } finally { setLiking('') }
  }
  function inspect(item: Submission) {
    if (item.locked) notify(`想偷看？还差 ${number(remaining)} 颗 Star，先去给小c加把火！`)
    else setZoom(item)
  }
  return <section id="vault" className="block-section">
    <SectionTitle title={open || previewing ? '小c 女装排行榜' : '小c 女装征集处（100K 开奖）'} label={open || previewing ? 'LEADERBOARD' : 'DRESS SUBMISSIONS'}>
      <button className="primary submit-launch" onClick={startUpload}><Plus size={18} /> 塞一张小c女装照</button>
    </SectionTitle>
    {previewing && <div className="admin-warning"><ShieldAlert size={18} /> ADMIN PREVIEW: UNLOCKED <span>仅管理员可见 · 点赞未开启</span></div>}
    <div className="vault-summary">
      <span className="state-chip">{open ? <LockKeyholeOpen size={14} /> : <LockKeyhole size={14} />}{open ? '100K 已开奖' : '100K 开奖'}</span>
      <span>{open ? '全站点赞实时排榜' : <>还差 <b>{number(remaining)}</b> 颗 Star 开奖</>}</span>
      <span>已征集 {data?.total ?? '—'} 张</span>
      {user && <span>你已塞了 {mine} / {MAX_SUBMISSIONS} 张</span>}
    </div>
    {!data ? <Pending failed={failed} retry={refresh} /> : !items.length ?
      <div className="panel vacant">
        <div className="file-icon" aria-hidden="true"><div /><div /><div>{open ? <Trophy /> : <LockKeyhole />}</div></div>
        <div><h3>还没有人投稿，第一张你来塞？</h3>
          <p>{open ? '上传一张小c女装照，直接冲上排行榜！' : '标题、风格和投稿人会立刻展示；照片锁在服务器里，破 100K 全站开奖、一起点赞排榜！'}</p>
        </div>
        <span className="vacant-stamp mono">{open ? 'UNLOCKED' : '100K LOCKED'}</span>
      </div> : <>
        <div className="dossiers">
          {items.map((item, index) =>
            <article key={item.id} className={`dossier panel ${item.locked ? 'sealed' : 'revealed'}`}>
              <button className="dossier-cover" onClick={() => inspect(item)} aria-label={`查看${item.codename}`}>
                {item.locked || !item.image_url ? <SealedArt /> : <>
                  <img src={item.image_url} alt={item.codename} loading="lazy" />
                  <span className={`rank mono rank-${page * size + index + 1}`}>{page === 0 && index < 3 && <Trophy size={15} />}#{page * size + index + 1}</span>
                  <Eye className="inspect" size={23}/>
                </>}
              </button>
              <div className="dossier-body">
                <div><h3>{item.codename}</h3><span className="style-tag">{item.style_tag}</span></div>
                <p>{item.caption}</p>
                <div className="post-meta">
                  <Avatar name={item.user_login} src={item.user_avatar} size={25} />
                  <span>{'@' + item.user_login}</span>
                  {!item.locked && <button className="like" disabled={!open || !!liking}
                    title={open ? '点赞或取消点赞' : '预览不开放点赞'} onClick={() => like(item)} aria-pressed={item.liked_by_me}>
                    <Heart size={16} fill={item.liked_by_me ? 'currentColor' : 'none'} /> {number(item.likes_count)}
                  </button>}
                  {item.can_delete && <RemoveButton label={item.codename} path={`/submissions/${item.id}`} notify={notify} done={changed} />}
                </div>
              </div>
            </article>)}
        </div>
        <Pages page={page} pages={pages} label="女装投稿分页" setPage={next => {
          setPage(next)
          document.getElementById('vault')?.scrollIntoView({ block: 'start' })
        }} />
      </>}
    {upload && user && <UploadModal mine={full ? MAX_SUBMISSIONS : mine} unlocked={open} close={() => setUpload(false)}
      done={() => { setUpload(false); setPage(0); changed(); notify(open ? '投稿成功，已进排行榜！' : '塞进去了！照片已锁好，100K 见分晓！') }} />}
    {visibleImage?.image_url && <Modal title={visibleImage.codename} variant="lightbox" close={() => setZoom(undefined)}>
      <img src={visibleImage.image_url} alt={visibleImage.codename} /><p>{visibleImage.caption}</p>
    </Modal>}
  </section>
}
