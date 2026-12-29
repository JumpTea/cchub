import { describe, expect, it } from 'vitest'
import { MAX_IMAGE_BYTES, STYLE_TAGS } from '../src/shared'
import { cleanText, validateImage, validateStyleTag } from '../src/worker/validation'

describe('upload and input boundaries', () => {
  const encode = (s: string) => new TextEncoder().encode(s)
  it.each([
    ['image/jpeg', Uint8Array.of(0xff, 0xd8, 0xff)],
    ['image/png', Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10)],
    ['image/gif', encode('GIF87a')], ['image/gif', encode('GIF89a')],
    ['image/webp', encode('RIFF....WEBP')],
  ] as const)('accepts %s when magic and MIME match', (mime, bytes) => {
    expect(validateImage(bytes, mime)).toBe(mime)
    expect(() => validateImage(bytes, mime === 'image/gif' ? 'image/png' : 'image/gif')).toThrow()
    expect(() => validateImage(bytes.subarray(0, -1), mime)).toThrow()
  })

  it.each(['<svg/>', '<html>', '<?xml version="1.0"?>', 'alert(1)', 'text', 'GIF88a', 'RIFF....WAV', ''])(
    'rejects disguised text %s', content => expect(() => validateImage(encode(content), 'image/png')).toThrow(),
  )

  it('accepts exactly 8 MiB, rejects anything more', () => {
    const image = new Uint8Array(MAX_IMAGE_BYTES + 1)
    image.set(encode('GIF89a'))
    expect(validateImage(image.subarray(0, MAX_IMAGE_BYTES), 'image/gif')).toBe('image/gif')
    expect(() => validateImage(image, 'image/gif')).toThrow('8 MB')
  })

  it('limits length by code point after normalizing controls, markup and whitespace', () => {
    expect(cleanText('codename', ' <b>风暴</b>\t \u202e测试 ')).toBe('风暴 测试')
    expect(cleanText('codename', '⭐'.repeat(36))).toHaveLength(32)
    expect(Array.from(cleanText('caption', '🔥'.repeat(139)))).toHaveLength(120)
    expect(cleanText('content', 'a'.repeat(141))).toHaveLength(140)
    for (const text of ['', '⚡', '\t  ', '<script>', {}, 0]) expect(() => cleanText('codename', text)).toThrow()
    for (const tag of STYLE_TAGS) expect(validateStyleTag(tag)).toBe(tag)
    expect(() => validateStyleTag('其它')).toThrow()
  })
})
