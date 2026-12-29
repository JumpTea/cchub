import { IMAGE_TYPES, MAX_IMAGE_BYTES, STYLE_TAGS, type ImageType, type StyleTag } from '../shared'
import { HTTPException } from 'hono/http-exception'

export const EXTENSIONS: Record<ImageType, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
}

export function detectImageType(bytes: Uint8Array): ImageType | null {
  const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value)
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (starts(0x47, 0x49, 0x46, 0x38, 0x37, 0x61) || starts(0x47, 0x49, 0x46, 0x38, 0x39, 0x61)) return 'image/gif'
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  return null
}

export function validateImage(bytes: Uint8Array, mime: string): ImageType {
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new HTTPException(413, { message: '图片不能超过 8 MB' })
  const type = detectImageType(bytes)
  if (!type || type !== mime || !IMAGE_TYPES.includes(type)) {
    throw new HTTPException(415, { message: '仅接受文件内容与类型一致的 JPEG、PNG、GIF 或 WebP 图片' })
  }
  return type
}

export function validateStyleTag(value: unknown): StyleTag {
  const tag = STYLE_TAGS.find(tag => tag === value)
  if (!tag) throw new HTTPException(400, { message: '请选择有效的风格标签' })
  return tag
}

const fields = {
  codename: { label: '代号', max: 32 },
  caption: { label: '档案说明', max: 120 },
  content: { label: 'Flag', max: 140 },
}

export function cleanText(field: keyof typeof fields, input: unknown) {
  const { label, max } = fields[field]
  const text = typeof input === 'string' ? input.normalize('NFC')
    .replace(/<[^<>]*>/gu, '')
    .replace(/[<>\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu, ' ')
    .replace(/\s+/gu, ' ').trim() : ''
  const clipped = Array.from(text).slice(0, max).join('').trim()
  if (Array.from(clipped).length < 2) throw new HTTPException(400, { message: `${label}至少需要 2 个字符` })
  return clipped
}

export async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const input: unknown = await request.json()
    if (input && typeof input === 'object' && !Array.isArray(input)) return input as Record<string, unknown>
  } catch { /* Return a stable error, never include input in the response. */ }
  throw new HTTPException(400, { message: '需要有效的 JSON 对象' })
}

export function clampDelta(delta: unknown, max: number) {
  return typeof delta === 'number' && Number.isFinite(delta)
    ? Math.max(1, Math.min(max, Math.trunc(delta))) : 1
}

// Keep the unparameterized API's full-list contract. Browsers request pages.
export function pageBounds(limit?: string, offset?: string) {
  if (limit === undefined && offset === undefined) return { limit: -1, offset: 0 }
  if ((limit !== undefined && !/^\d{1,3}$/.test(limit)) || (offset !== undefined && !/^\d{1,9}$/.test(offset))) {
    throw new HTTPException(400, { message: '无效的分页参数' })
  }
  return { limit: Math.min(100, Math.max(1, Number(limit ?? 20))), offset: Number(offset ?? 0) }
}
