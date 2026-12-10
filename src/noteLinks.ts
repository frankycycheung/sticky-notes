export interface NoteTextPart {
  text: string
  href?: string
}

const BARE_DOMAIN_RE = /^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i

export function normalizeNoteLink(value: string): string | null {
  const trimmed = value.trim()
  const candidate = BARE_DOMAIN_RE.test(trimmed) ? `https://${trimmed}` : trimmed
  try {
    const url = new URL(candidate)
    if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return null
    if (url.protocol === 'mailto:' && !url.pathname) return null
    return url.href
  } catch {
    return null
  }
}

export function splitNoteLinks(text: string): NoteTextPart[] {
  const parts: NoteTextPart[] = []
  const links = /(?:https?:\/\/|mailto:)[^\s<>"']+|(?<![\w@.-])(?:www\.)?(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#][^\s<>"']*)?/gi
  let cursor = 0
  const addText = (value: string) => {
    if (!value) return
    const previous = parts[parts.length - 1]
    if (previous && !previous.href) previous.text += value
    else parts.push({ text: value })
  }

  for (const match of text.matchAll(links)) {
    const start = match.index
    const raw = match[0]
    let display = raw.replace(/[.,!?;:]+$/, '')
    while (
      display.endsWith(')') &&
      (display.match(/\)/g)?.length ?? 0) > (display.match(/\(/g)?.length ?? 0)
    ) {
      display = display.slice(0, -1)
    }

    const href = normalizeNoteLink(display)
    if (start > cursor) addText(text.slice(cursor, start))
    if (href) {
      parts.push({ text: display, href })
      if (display.length < raw.length) addText(raw.slice(display.length))
    } else {
      addText(raw)
    }
    cursor = start + raw.length
  }

  if (cursor < text.length) addText(text.slice(cursor))
  return parts.length > 0 ? parts : [{ text }]
}
