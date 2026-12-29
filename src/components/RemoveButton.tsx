import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { api, errorText, type Notice } from '../lib'
import { Modal } from './UI'

export function RemoveButton({ label, path, notify, done }: {
  label: string; path: string; notify: Notice; done: () => void
}) {
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const isFlag = path.startsWith('/flags/')
  async function remove() {
    setBusy(true)
    try {
      await api(path, { method: 'DELETE' })
      setShow(false)
      notify(isFlag ? 'Flag 已拔除' : '档案已移除')
      done()
    } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  return <>
    <button className="icon-btn remove" title="移除" aria-label={`移除${label}`}
      onClick={() => { setShow(true); setError('') }}><Trash2 size={15} /></button>
    {show && <Modal title={isFlag ? '拔掉这面 Flag？' : '移除这份档案？'} close={() => setShow(false)} busy={busy}>
      <p className="note">“{label}” 将从公开列表移除，{!isFlag && '图片也会删除，'}此操作无法撤销。</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex gap-3 justify-end">
        <button className="secondary" disabled={busy} onClick={() => setShow(false)}>取消</button>
        <button className="danger" disabled={busy} onClick={remove}>{busy ? '处理中…' : '确认移除'}</button>
      </div>
    </Modal>}
  </>
}
