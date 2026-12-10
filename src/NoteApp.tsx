import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { listen, emit } from '@tauri-apps/api/event'
import { LogicalSize } from '@tauri-apps/api/dpi'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { getStroke } from 'perfect-freehand'
import { Pin, X, Check, Square, Paperclip, Plus, Trash2, FileText, FileImage, FileArchive, File as FileIcon, Bold, Italic, Underline, ImagePlus, Pencil, Highlighter, Eraser, Undo2 } from 'lucide-react'
import type { Note, TodoItem, Attachment, WindowStyle } from './types'
import { loadTheme } from './theme'
import { ToastHost, showToast } from './components/Toast'
import { ConfirmDialogHost, confirmDialog } from './components/ConfirmDialog'
import './note.css'
import './priority.css'
import { errorText, relativeTime, t, useLocale } from './i18n'
import { listenForFileDrop } from './fileDrop'
import { normalizeNoteLink, splitNoteLinks } from './noteLinks'

loadTheme()

const SAVE_DEBOUNCE_MS = 300
const EXPANDED_MIN_WIDTH = 320 // 窗口宽度 ≥320 视为展开态
const id = Number(new URL(window.location.href).searchParams.get('id'))
const win = getCurrentWindow()

// 拖窗排除区:这些区域的 mousedown 不应触发 startDragging(交互元素 / 正文区)
const DRAG_EXCLUDE = '.note-body, .note-context-menu, .note-resize-handle, .note-attachments, .priority-control, button, input, textarea'

// —— 主题颜色工具:把 CSS 变量颜色字符串按透明度重建 ——
function parseColor(c: string): [number, number, number, number] | null {
  const s = c.trim()
  let m = s.match(/^#([0-9a-f]{3})$/i)
  if (m) return [parseInt(m[1][0], 16) * 17, parseInt(m[1][1], 16) * 17, parseInt(m[1][2], 16) * 17, 1]
  m = s.match(/^#([0-9a-f]{6})$/i)
  if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), 1]
  m = s.match(/^rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\)$/i)
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])]
  return null
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/** 按便签窗口样式 + 主题 + 透明度计算卡片背景(实色不透明,渐变使用便签颜色,毛玻璃半透明) */
function noteBackground(style: WindowStyle, color: string, opacity: number, paperColor: string): string {
  const paper = parseColor(paperColor)
  if (paper) return `rgba(${paper[0]},${paper[1]},${paper[2]},${opacity.toFixed(3)})`
  const solid = cssVar('--bg-solid') || '#141419'
  if (style === 'solid') return solid
  const glass = parseColor(cssVar('--bg-glass')) ?? [20, 20, 25, 0.55]
  if (style === 'gradient') {
    const c = parseColor(color) ?? [255, 224, 102, 1]
    return `linear-gradient(135deg, rgba(${c[0]},${c[1]},${c[2]},${(0.92 * opacity).toFixed(3)}), rgba(${glass[0]},${glass[1]},${glass[2]},${(glass[3] * opacity).toFixed(3)}))`
  }
  // glass:继承主题玻璃底色,再乘便签透明度
  return `rgba(${glass[0]},${glass[1]},${glass[2]},${(glass[3] * opacity).toFixed(3)})`
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function fileIcon(ext: string) {
  const e = ext.toLowerCase()
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico'].includes(e)) return <FileImage size={13} />
  if (['pdf', 'doc', 'docx', 'txt', 'md'].includes(e)) return <FileText size={13} />
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(e)) return <FileArchive size={13} />
  return <FileIcon size={13} />
}

// spec 7.12 内容感知:邮箱地址 → 发送邮件
const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/
const EMAIL_IN_TEXT_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
const FONT_FAMILIES = ['Segoe UI', 'Microsoft JhengHei', 'Noto Sans TC', 'Consolas']
const PAPER_COLORS = ['#FFF2B2', '#F8D7DA', '#D6EAF8', '#D5F5E3', '#E8DAEF', '#FDEBD0']
const PEN_COLORS = [
  { color: '#D93025', label: 'red' },
  { color: '#1A73E8', label: 'blue' },
  { color: '#202124', label: 'black' },
]
const HIGHLIGHTER_COLORS = [
  { color: '#F4D03F', label: 'yellow' },
  { color: '#58D68D', label: 'green' },
  { color: '#F1948A', label: 'pink' },
]
type InkTool = 'pen' | 'highlighter' | 'eraser'
interface InkStroke {
  id: string
  points: [number, number][]
  color: string
  size: number
  tool: Exclude<InkTool, 'eraser'>
}

function strokePath(stroke: InkStroke, width: number, height: number): string {
  if (!width || !height || stroke.points.length === 0) return ''
  const points = stroke.points.map(([x, y]) => [x * width, y * height])
  const outline = getStroke(points, {
    size: stroke.size * width,
    thinning: stroke.tool === 'highlighter' ? 0 : 0.55,
    smoothing: 0.5,
    streamline: 0.45,
  })
  if (!outline.length) return ''
  return `M ${outline.map(([x, y]) => `${x},${y}`).join(' L ')} Z`
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char] ?? char)
}

function sanitizeRichContent(html: string): string {
  const template = document.createElement('template')
  template.innerHTML = html
  const allowed = new Set(['A', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'BR', 'DIV', 'P', 'SPAN', 'FONT'])
  const cleanNode = (node: Node): Node => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent ?? '')
    if (!(node instanceof HTMLElement)) return document.createTextNode('')
    if (!allowed.has(node.tagName)) return document.createTextNode(node.textContent ?? '')
    const clean = document.createElement(node.tagName === 'FONT' ? 'span' : node.tagName.toLowerCase())
    if (node.tagName === 'A') {
      const href = normalizeNoteLink(node.getAttribute('href') ?? '')
      if (!href) return document.createTextNode(node.textContent ?? '')
      clean.setAttribute('href', href)
      clean.className = 'note-link'
      if (node.getAttribute('data-note-auto-link') === 'true') {
        clean.setAttribute('data-note-auto-link', 'true')
      }
    } else if (node.tagName === 'SPAN' || node.tagName === 'FONT') {
      const color = node.tagName === 'FONT' ? node.getAttribute('color') ?? '' : node.style.color
      if (/^(#[0-9a-f]{3,8}|rgba?\([\d.,% ]+\))$/i.test(color)) clean.style.color = color
    }
    for (const child of Array.from(node.childNodes)) clean.appendChild(cleanNode(child))
    return clean
  }
  const result = document.createElement('div')
  for (const child of Array.from(template.content.childNodes)) result.appendChild(cleanNode(child))
  return result.innerHTML
}

function linkifyRichContent(html: string): string {
  const template = document.createElement('template')
  template.innerHTML = sanitizeRichContent(html)
  for (const anchor of Array.from(template.content.querySelectorAll('a[data-note-auto-link="true"]'))) {
    anchor.replaceWith(document.createTextNode(anchor.textContent ?? ''))
  }
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT)
  const textNodes: Text[] = []
  while (walker.nextNode()) {
    const textNode = walker.currentNode as Text
    if (!textNode.parentElement?.closest('a')) textNodes.push(textNode)
  }

  for (const textNode of textNodes) {
    const parts = splitNoteLinks(textNode.data)
    if (!parts.some((part) => part.href)) continue
    const fragment = document.createDocumentFragment()
    for (const part of parts) {
      if (part.href) {
        const anchor = document.createElement('a')
        anchor.href = part.href
        anchor.className = 'note-link'
        anchor.setAttribute('data-note-auto-link', 'true')
        anchor.title = t('clickToOpenLink')
        anchor.textContent = part.text
        fragment.appendChild(anchor)
      } else {
        fragment.appendChild(document.createTextNode(part.text))
      }
    }
    textNode.replaceWith(fragment)
  }
  return sanitizeRichContent(template.innerHTML)
}

function getCaretTextOffset(element: HTMLElement): number | null {
  const selection = window.getSelection()
  const node = selection?.anchorNode
  if (!selection || !node || !element.contains(node)) return null
  const range = document.createRange()
  range.selectNodeContents(element)
  range.setEnd(node, selection.anchorOffset)
  return range.toString().length
}

function restoreCaretTextOffset(element: HTMLElement, offset: number): void {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let remaining = offset
  const range = document.createRange()
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    if (remaining <= text.length) {
      range.setStart(text, remaining)
      range.collapse(true)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      return
    }
    remaining -= text.length
  }
  range.selectNodeContents(element)
  range.collapse(false)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

function NoteApp() {
  useLocale()
  const [note, setNote] = useState<Note | null>(null)
  const [todos, setTodos] = useState<TodoItem[]>([])
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [expanded, setExpanded] = useState(true)
  const [error, setError] = useState(false)
  const [highlight, setHighlight] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [priorityMenuOpen, setPriorityMenuOpen] = useState(false)
  const priorityControlRef = useRef<HTMLDivElement>(null)
  const priorityButtonRef = useRef<HTMLButtonElement>(null)
  const linkifyTimerRef = useRef<number | null>(null)
  const isComposingRef = useRef(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [selectedText, setSelectedText] = useState('')
  const [attachmentsOpen, setAttachmentsOpen] = useState(true)
  const [previewImage, setPreviewImage] = useState<string | null>(null)
  const imagePickerRef = useRef<HTMLInputElement>(null)
  const editorAreaRef = useRef<HTMLDivElement>(null)
  const drawingPointsRef = useRef<[number, number][]>([])
  const [inkStrokes, setInkStrokes] = useState<InkStroke[]>([])
  const [inkTool, setInkTool] = useState<InkTool>('pen')
  const [inkColor, setInkColor] = useState('#D93025')
  const [drawMode, setDrawMode] = useState(false)
  const [editorSize, setEditorSize] = useState({ width: 1, height: 1 })
  const [showCharCount, setShowCharCount] = useState(() => {
    // spec 7.11:默认关闭
    return localStorage.getItem('showCharCount') === 'true'
  })

  // 最新 note 快照,供回调读取(避免依赖 state 导致回调身份频繁变化)
  const noteRef = useRef<Note | null>(null)
  const pendingRef = useRef<{ note?: Note; todos: Map<number, TodoItem> }>({ note: undefined, todos: new Map() })
  const timerRef = useRef<number | null>(null)
  // 高亮闪烁去重:Rust 侧为兜底慢加载会重试多次 emit,一次打开只闪一轮
  const lastHlRef = useRef(0)

  // —— 防抖落库:编辑静默保存,不触发任何事件 ——
  const flush = useCallback(async () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const pending = pendingRef.current
    pendingRef.current = { note: undefined, todos: new Map() }
    let saved = false
    try {
      if (pending.note) {
        await invoke('update_note', { note: pending.note })
        saved = true
      }
      const items = Array.from(pending.todos.values())
      if (items.length) {
        await Promise.all(items.map((it) => invoke('update_todo', { item: it })))
        saved = true
      }
      // 保存后从数据库重新拉取,确保 updated_at 等字段与数据库一致
      if (saved) {
        const n = await invoke<Note>('get_note', { id })
        noteRef.current = n
        setNote(n)
        setSaveState('saved')
        // spec 7.11:绿色圆点 1 秒后消失
        window.setTimeout(() => {
          setSaveState((prev) => (prev === 'saved' ? 'idle' : prev))
        }, 1000)
      }
    } catch (e) {
      console.error('Could not save note:', e)
      setSaveState('error')
    }
  }, [])

  const schedule = useCallback((updater: () => void) => {
    updater()
    setSaveState('saving')
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(flush, SAVE_DEBOUNCE_MS)
  }, [flush])

  // 失焦 / 页面卸载前强制落库,兜住防抖窗口内的改动
  useEffect(() => {
    const flushAll = () => { flush() }
    window.addEventListener('blur', flushAll)
    window.addEventListener('beforeunload', flushAll)
    return () => {
      window.removeEventListener('blur', flushAll)
      window.removeEventListener('beforeunload', flushAll)
      flush()
    }
  }, [flush])

  // 主题/字数开关实时跟随:管理器修改 → localStorage 跨窗口 storage 事件
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'sticky-theme') loadTheme()
      if (e.key === 'showCharCount') setShowCharCount(e.newValue !== 'false')
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    if (!note) return
    try {
      const saved = JSON.parse(note.ink_strokes) as InkStroke[]
      setInkStrokes(Array.isArray(saved) ? saved : [])
    } catch (e) {
      console.error('Could not parse saved drawing:', e)
      setInkStrokes([])
    }
  // Ink is loaded once per note; command updates do not reset in-progress strokes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?.id])

  useEffect(() => {
    const element = editorAreaRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      setEditorSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [note?.id, expanded, note?.note_type])

  // 字段级编辑(标题/正文/透明度)
  const updateNote = useCallback((changes: Partial<Note>) => {
    schedule(() => {
      setNote((prev) => {
        if (!prev) return prev
        const next = { ...prev, ...changes }
        noteRef.current = next
        pendingRef.current.note = next
        return next
      })
    })
  }, [schedule])

  const applyLinkification = useCallback((editor: HTMLDivElement) => {
    const caretOffset = getCaretTextOffset(editor)
    const richContent = linkifyRichContent(editor.innerHTML)
    if (richContent === editor.innerHTML) return
    editor.innerHTML = richContent
    if (caretOffset !== null) restoreCaretTextOffset(editor, caretOffset)
    updateNote({ content: editor.innerText.replace(/\r/g, ''), rich_content: richContent })
  }, [updateNote])

  const queueLinkification = useCallback((editor: HTMLDivElement) => {
    if (linkifyTimerRef.current !== null) window.clearTimeout(linkifyTimerRef.current)
    linkifyTimerRef.current = window.setTimeout(() => {
      linkifyTimerRef.current = null
      if (editor.isConnected) applyLinkification(editor)
    }, 500)
  }, [applyLinkification])

  useEffect(() => () => {
    if (linkifyTimerRef.current !== null) window.clearTimeout(linkifyTimerRef.current)
  }, [])

  // 待办:勾选 / 编辑内容(防抖落库)
  const toggleTodo = useCallback((item: TodoItem) => {
    const next = { ...item, is_done: !item.is_done }
    schedule(() => {
      setTodos((prev) => prev.map((t) => (t.id === item.id ? next : t)))
      pendingRef.current.todos.set(item.id, next)
    })
  }, [schedule])

  const updateTodoContent = useCallback((item: TodoItem, content: string) => {
    const next = { ...item, content }
    schedule(() => {
      setTodos((prev) => prev.map((t) => (t.id === item.id ? next : t)))
      pendingRef.current.todos.set(item.id, next)
    })
  }, [schedule])

  const addTodo = useCallback(async (content: string) => {
    try {
      const item = await invoke<TodoItem>('add_todo', { noteId: id, content })
      setTodos((prev) => [...prev, item])
    } catch (e) {
      console.error('Could not add task:', e)
    }
  }, [])

  const deleteTodo = useCallback((item: TodoItem) => {
    pendingRef.current.todos.delete(item.id)
    setTodos((prev) => prev.filter((t) => t.id !== item.id))
    invoke('delete_todo', { id: item.id }).catch((e) => console.error('Could not delete task:', e))
  }, [])

  // —— 附件(spec 7.13) ——
  const loadAttachments = useCallback(async () => {
    try {
      setAttachments(await invoke<Attachment[]>('get_attachments', { noteId: id }))
    } catch (e) {
      console.error('Could not load attachments:', e)
    }
  }, [])

  const addAttachmentPath = useCallback(async (path: string) => {
    try {
      await invoke('add_attachment_path', { noteId: id, path })
      loadAttachments()
    } catch (e) {
      showToast(t("couldNotAddAttachment0", errorText(e)), 'error')
    }
  }, [loadAttachments])

  const processImageFile = useCallback(async (file: File) => {
    try {
      if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp'].includes(file.type)) {
        throw new Error(t("fileIsNotAnImage"))
      }
      if (file.size > 32 * 1024 * 1024) throw new Error(t("imageMustBeSmallerThan32MiB"))
      const bitmap = await createImageBitmap(file)
      const ratio = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
      const context = canvas.getContext('2d')
      if (!context) {
        bitmap.close()
        throw new Error(t("couldNotProcessImage"))
      }
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      const optimized = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error(t("couldNotProcessImage"))), 'image/webp', 0.82)
      })
      if (optimized.size > 8 * 1024 * 1024) throw new Error(t("optimizedImageMustBeSmallerThan8MiB"))
      const bytes = Array.from(new Uint8Array(await optimized.arrayBuffer()))
      await invoke('save_image_attachment', {
        noteId: id,
        fileName: file.name || 'image.webp',
        mimeType: optimized.type,
        bytes,
      })
      await loadAttachments()
    } catch (e) {
      showToast(t("couldNotAddAttachment0", errorText(e)), 'error')
    }
  }, [loadAttachments])

  const handleImagePicker = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files ?? [])
    for (const file of files) void processImageFile(file)
    event.currentTarget.value = ''
  }, [processImageFile])

  const pickAttachment = useCallback(async () => {
    try {
      await invoke('pick_attachment', { noteId: id })
      loadAttachments()
    } catch (e) {
      showToast(t("couldNotAddAttachment0", errorText(e)), 'error')
    }
  }, [loadAttachments])

  const openAttachment = useCallback(async (att: Attachment) => {
    try {
      await invoke('open_attachment', { path: att.file_path })
    } catch (e) {
      showToast(t("couldNotOpen0", errorText(e)), 'error')
    }
  }, [])

  const deleteAttachment = useCallback(async (att: Attachment) => {
    if (!(await confirmDialog({
      title: t("removeAttachment"),
      message: att.managed
        ? t("removeManagedImage0FromThisNote", String(att.file_name))
        : t("remove0FromThisNoteTheOriginalFileWillNotBeDeleted2", String(att.file_name)),
      danger: true,
      confirmText: t("remove"),
    }))) return
    try {
      await invoke('delete_attachment', { id: att.id })
      loadAttachments()
    } catch (e) {
      showToast(t("couldNotRemoveAttachment0", errorText(e)), 'error')
      await loadAttachments()
    }
  }, [loadAttachments])

  // 最新附件列表快照,供事件回调读取
  const attachmentsRef = useRef<Attachment[]>([])
  useEffect(() => {
    attachmentsRef.current = attachments
  }, [attachments])

  // 文件拖入便签窗口 → 添加附件(Rust 侧自动转发 tauri://drag-drop)
  useEffect(() => {
    let disposed = false
    let unlistenDnd: (() => void) | undefined
    listenForFileDrop((paths) => {
      const existing = new Set(attachmentsRef.current.map((a) => a.file_path))
      for (const p of paths) {
        if (existing.has(p)) continue
        if (/\.(png|jpe?g|gif|webp|bmp)$/i.test(p)) {
          void invoke<{ file_name: string; mime_type: string; bytes: number[] }>('read_image_file', { path: p })
            .then((image) => {
              const blob = new Blob([new Uint8Array(image.bytes)], { type: image.mime_type })
              void processImageFile(new File([blob], image.file_name, { type: image.mime_type }))
            })
            .catch((e) => showToast(t("couldNotAddAttachment0", errorText(e)), 'error'))
        } else {
          addAttachmentPath(p)
        }
      }
    }).then((fn) => {
      if (disposed) fn()
      else unlistenDnd = fn
    }).catch((e) => console.error('Could not listen for file drops:', e))
    return () => {
      disposed = true
      unlistenDnd?.()
    }
  }, [addAttachmentPath, processImageFile])

  // 紧凑 ↔ 展开:固定尺寸 240×200 / 360×420,以左上角为锚点,尺寸随防抖写库
  const setWindowState = useCallback(async (expanded: boolean) => {
    const w = expanded ? 360 : 240
    const h = expanded ? 420 : 200
    await win.setSize(new LogicalSize(w, h))
    // 新尺寸必须同步进 noteRef / state,否则 300ms 防抖窗口内的字段编辑会以旧尺寸重建整条 note 覆盖(pending 整体替换)
    schedule(() => {
      setNote((prev) => {
        if (!prev) return prev
        const next = { ...prev, width: w, height: h }
        noteRef.current = next
        pendingRef.current.note = next
        return next
      })
    })
    setExpanded(expanded)
  }, [schedule])

  // 右下角缩放:拖动过程中只改窗口尺寸,松手时把最终尺寸写进 pending 落库
  const startResize = useCallback((e: ReactMouseEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const startY = e.clientY
    const startW = window.innerWidth
    const startH = window.innerHeight
    let lastW = startW
    let lastH = startH
    const onMove = (me: MouseEvent) => {
      lastW = Math.max(180, startW + (me.clientX - startX))
      lastH = Math.max(120, startH + (me.clientY - startY))
      win.setSize(new LogicalSize(lastW, lastH)).catch(() => {})
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      // 同上:最终尺寸同步进 noteRef / state,防止防抖窗口内的编辑以旧尺寸重建
      schedule(() => {
        setNote((prev) => {
          if (!prev) return prev
          const next = { ...prev, width: lastW, height: lastH }
          noteRef.current = next
          pendingRef.current.note = next
          return next
        })
      })
      setExpanded(lastW >= EXPANDED_MIN_WIDTH)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [schedule])

  // 置顶:先落库未防抖改动,再经专用 set_note_pinned 原子命令(单字段 UPDATE,
  // 不整行回写 —— update_note 已不写置顶,陈旧 is_pinned 快照不可能再覆盖管理器置顶)。
  // Rust 侧置顶变化即广播 notes-updated → 本窗口 refresh 重拉确认 + setAlwaysOnTop 同步。
  const togglePin = useCallback(async () => {
    await flush()
    const current = noteRef.current
    if (!current) return
    const next = { ...current, is_pinned: !current.is_pinned }
    noteRef.current = next
    setNote(next)
    try {
      await invoke('set_note_pinned', { id, pinned: next.is_pinned })
      await win.setAlwaysOnTop(next.is_pinned)
    } catch (e) {
      console.error('Could not toggle pin:', e)
    }
  }, [flush])

  // 窗口样式切换(毛玻璃/实色/渐变):专用原子命令,不经 update_note
  const changeStyle = useCallback((style: WindowStyle) => {
    invoke('set_note_style', { id, style }).catch((e) => console.error('Could not change style:', e))
    setNote((prev) => {
      if (!prev) return prev
      const next = { ...prev, window_style: style }
      noteRef.current = next
      return next
    })
  }, [])

  const deleteNote = useCallback(() => {
    // Rust 侧会销毁本窗口并软删除
    invoke('delete_note', { id }).catch((e) => console.error('删除便签失败:', e))
  }, [])

  const closeNote = useCallback(async () => {
    await flush()
    // 新建后未填写任何内容(标题/内容/待办/附件全空)则彻底删除,不留空便签
    const n = noteRef.current
    const isEmpty = !!n && !n.title.trim() && !n.content.trim() && todos.length === 0 && attachments.length === 0
    if (isEmpty) {
      try { await invoke('discard_empty_note', { id }) } catch (e) { console.error('Could not discard empty note:', e) }
    }
    // 先隐藏再通知,避免管理器在窗口仍可见时刷新导致列表不更新
    const ok = await win.hide().then(() => true).catch((e) => { console.error('Could not hide note:', e); return false })
    if (ok) emit('note-window-hidden', { id }).catch(() => {})
  }, [flush, id, todos, attachments])

  // 另一窗口改了置顶/删除时同步:先 flush 再重拉
  const refresh = useCallback(async () => {
    await flush()
    try {
      const [n, allTodos] = await Promise.all([
        invoke<Note>('get_note', { id }),
        invoke<TodoItem[]>('get_all_todos'),
      ])
      noteRef.current = n
      setNote(n)
      setTodos(allTodos.filter((t) => t.note_id === id))
      win.setAlwaysOnTop(n.is_pinned).catch(() => {})
      loadAttachments()
    } catch (e) {
      console.error('Could not sync note:', e)
    }
  }, [flush, loadAttachments])

  const setPriority = useCallback(async (priority: 1 | 2 | 3) => {
    await flush()
    const current = noteRef.current
    if (!current || current.priority === priority) return
    const next = { ...current, priority }
    noteRef.current = next
    setNote(next)
    try {
      await invoke('set_note_priority', { id, priority })
      if (priority === 1 && localStorage.getItem('autoPinHighPriority') === 'true' && !current.is_pinned) {
        await invoke('set_note_pinned', { id, pinned: true })
        const pinned = { ...next, is_pinned: true }
        noteRef.current = pinned
        setNote(pinned)
        await win.setAlwaysOnTop(true)
      }
    } catch (e) {
      showToast(t("couldNotChangePriority0", errorText(e)), 'error')
      await refresh()
    }
  }, [flush, refresh])

  useEffect(() => {
    if (!priorityMenuOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !priorityControlRef.current?.contains(event.target)) {
        setPriorityMenuOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPriorityMenuOpen(false)
        priorityButtonRef.current?.focus()
      }
    }
    window.addEventListener('pointerdown', closeOutside)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', closeOutside)
      window.removeEventListener('keydown', onKey)
    }
  }, [priorityMenuOpen])

  const updateTypography = useCallback((changes: Partial<Pick<Note, 'font_family' | 'font_size' | 'text_color'>>) => {
    const current = noteRef.current
    if (!current) return
    const next = { ...current, ...changes }
    noteRef.current = next
    setNote(next)
    invoke('set_note_typography', {
      id,
      fontFamily: next.font_family,
      fontSize: next.font_size,
      textColor: next.text_color,
    }).catch(async (e) => {
      showToast(t("couldNotSaveTypography0", errorText(e)), 'error')
      await refresh()
    })
  }, [refresh])

  const updatePaperColor = useCallback((paperColor: string) => {
    const current = noteRef.current
    if (!current) return
    const next = { ...current, paper_color: paperColor }
    noteRef.current = next
    setNote(next)
    invoke('set_note_paper_color', { id, paperColor }).catch(async (e) => {
      showToast(t("couldNotSavePaperColor0", errorText(e)), 'error')
      await refresh()
    })
  }, [refresh])

  const applyInlineFormat = (command: 'bold' | 'italic' | 'underline' | 'foreColor', value?: string) => {
    document.execCommand(command, false, value)
    const editor = document.querySelector<HTMLElement>('.note-rich-content')
    editor?.dispatchEvent(new Event('input', { bubbles: true }))
    editor?.focus()
  }

  const saveInkStrokes = useCallback(async (strokes: InkStroke[]) => {
    setInkStrokes(strokes)
    const serialized = JSON.stringify(strokes)
    if (noteRef.current) {
      const next = { ...noteRef.current, ink_strokes: serialized }
      noteRef.current = next
      setNote(next)
    }
    try {
      await invoke('set_note_ink_strokes', { id, strokes: serialized })
    } catch (e) {
      showToast(t("couldNotSaveDrawing0", errorText(e)), 'error')
      await refresh()
    }
  }, [refresh])

  const undoInkStroke = useCallback(() => {
    if (inkStrokes.length > 0) void saveInkStrokes(inkStrokes.slice(0, -1))
  }, [inkStrokes, saveInkStrokes])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'd') {
        event.preventDefault()
        setDrawMode((value) => !value)
        return
      }
      if (drawMode && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        undoInkStroke()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawMode, undoInkStroke])

  const pointerToInkPoint = (event: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const bounds = event.currentTarget.getBoundingClientRect()
    return [
      Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    ]
  }

  const startInkStroke = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!drawMode || inkTool === 'eraser') return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drawingPointsRef.current = [pointerToInkPoint(event)]
    setInkStrokes((strokes) => strokes)
  }

  const continueInkStroke = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!drawMode || !drawingPointsRef.current.length) return
    drawingPointsRef.current = [...drawingPointsRef.current, pointerToInkPoint(event)]
    setInkStrokes((strokes) => [...strokes])
  }

  const finishInkStroke = () => {
    const points = drawingPointsRef.current
    drawingPointsRef.current = []
    if (!points.length) return
    const tool = inkTool === 'highlighter' ? 'highlighter' : 'pen'
    const size = tool === 'pen' ? 2 : 16
    void saveInkStrokes([...inkStrokes, {
      id: crypto.randomUUID(),
      points,
      color: inkColor,
      size: size / Math.max(1, editorSize.width),
      tool,
    }])
  }

  // 初始加载 + 事件监听(highlight 闪烁 / notes-updated 同步)
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [n, allTodos] = await Promise.all([
          invoke<Note>('get_note', { id }),
          invoke<TodoItem[]>('get_all_todos'),
        ])
        if (cancelled) return
        noteRef.current = n
        setNote(n)
        setTodos(allTodos.filter((t) => t.note_id === id))
        loadAttachments()
        // 按窗口逻辑宽度判定初始态(≥320 展开)
        const [size, scale] = await Promise.all([win.innerSize(), win.scaleFactor()])
        if (!cancelled) setExpanded(size.toLogical(scale).width >= EXPANDED_MIN_WIDTH)
      } catch (e) {
        if (!cancelled) {
          setError(true)
          console.error('Could not load note:', e)
        }
      }
    })()

    let hlTimer: number | undefined
    const unHighlight = listen('highlight', () => {
      const now = Date.now()
      if (now - lastHlRef.current < 1200) return
      lastHlRef.current = now
      setHighlight(false)
      requestAnimationFrame(() => setHighlight(true))
      if (hlTimer) window.clearTimeout(hlTimer)
      hlTimer = window.setTimeout(() => setHighlight(false), 1500)
    })
    const unUpdated = listen('notes-updated', () => {
      refresh().catch((e) => console.error('Could not refresh note:', e))
    })
    return () => {
      cancelled = true
      if (hlTimer) window.clearTimeout(hlTimer)
      unHighlight.then((fn) => fn())
      unUpdated.then((fn) => fn())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh])

  // 右键菜单:点击空白处 / Esc 关闭
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null) }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  const openMenu = useCallback((e: ReactMouseEvent) => {
    e.preventDefault()
    setSelectedText(window.getSelection()?.toString() ?? '')
    setMenu({
      x: Math.max(0, Math.min(e.clientX, window.innerWidth - 170)),
      y: Math.max(0, Math.min(e.clientY, window.innerHeight - 300)),
    })
  }, [])

  const copySelection = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      showToast(t("copied"), 'success')
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
      showToast(t("copied"), 'success')
    }
  }, [])

  // 双击卡片切换紧凑/展开;在输入控件上的双击保留文本选择
  const handleDoubleClick = useCallback((e: ReactMouseEvent) => {
    const t = e.target as HTMLElement
    if (t.closest('textarea, input, a.note-link, .todo-checkbox, .todo-delete, .note-attachments')) return
    setWindowState(!expanded)
  }, [expanded, setWindowState])

  const openNoteLink = useCallback((href: string) => {
    const normalized = normalizeNoteLink(href)
    if (!normalized) return
    invoke('open_url', { url: normalized }).catch((e) => {
      showToast(t("couldNotOpen0", errorText(e)), 'error')
    })
  }, [])

  const renderNoteText = (text: string) => splitNoteLinks(text).map((part, index) => {
    const { href } = part
    if (!href) return <span key={index}>{part.text}</span>
    return (
      <a
        key={index}
        className="note-link"
        href={href}
        title={t("clickToOpenLink")}
        onClick={(event) => {
          event.preventDefault()
          openNoteLink(href)
        }}
      >{part.text}</a>
    )
  })

  // Ctrl+滚轮调节透明度(用原生监听以支持 preventDefault,拦下浏览器缩放)
  // 普通滚轮不拦截:收起态滚动查看全文,展开态正文/待办列表保留原生滚动
  useEffect(() => {
    const el = document.querySelector('.note-root')
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      const delta = e.deltaY > 0 ? -0.05 : 0.05
      const newOpacity = Math.min(1, Math.max(0.15, noteRef.current!.opacity + delta))
      updateNote({ opacity: newOpacity })
    }
    const elHtml = el as HTMLElement
    elHtml.addEventListener('wheel', onWheel, { passive: false })
    return () => elHtml.removeEventListener('wheel', onWheel)
  }, [updateNote])

  const retry = useCallback(() => window.location.reload(), [])

  if (error) {
    return (
      <div className="note-root">
        <div className="note-card note-center-card">
          <p>{t("couldNotLoadNote")}</p>
          <button onClick={retry}>{t("retry")}</button>
        </div>
      </div>
    )
  }

  if (!note) {
    return (
      <div className="note-root">
        <div className="note-card note-center-card">{t("loading")}</div>
      </div>
    )
  }

  // 优先选中文本,无链接时回退全文提取(spec 7.12 全内容检测)
  const selText = selectedText.trim()
  const selectedLink = normalizeNoteLink(selText)
  const selectedEmail = selText.match(EMAIL_RE)
  const fallbackLink = selectedLink ? null : splitNoteLinks(note.content).find((part) => part.href)?.href ?? null
  const fallbackEmail = selectedEmail ? null : note.content.match(EMAIL_IN_TEXT_RE)
  const mailMatch = selectedEmail ?? fallbackEmail
  const normalizedLink = selectedLink ?? fallbackLink
  const normalizedMail = mailMatch ? `mailto:${mailMatch[0]}` : null
  const doneCount = todos.filter((t) => t.is_done).length
  const isGlass = note.window_style === 'glass'
  const renderInkStrokes = (erasable: boolean) => inkStrokes.map((stroke) => (
    <path
      key={stroke.id}
      d={strokePath(stroke, editorSize.width, editorSize.height)}
      fill={stroke.color}
      opacity={stroke.tool === 'highlighter' ? 0.38 : 1}
      className={stroke.tool === 'highlighter' ? 'ink-highlighter' : 'ink-pen'}
      onPointerDown={erasable && inkTool === 'eraser' ? (event) => {
        event.stopPropagation()
        void saveInkStrokes(inkStrokes.filter((item) => item.id !== stroke.id))
      } : undefined}
    />
  ))

  return (
    <div
      className={`note-root ${expanded ? 'expanded' : 'compact'} ${highlight ? 'note-highlight' : ''}`}
      onMouseDown={(e) => {
        // 标题区拖窗;正文与按钮等交互元素不触发拖拽(否则真实鼠标按下会被 drag 吞掉)
        if (e.button === 0 && !(e.target as HTMLElement).closest(DRAG_EXCLUDE)) {
          win.startDragging().catch(() => {})
        }
      }}
      onContextMenu={openMenu}
    >
      <div
        className={`note-card style-${note.window_style} ${isGlass ? 'glass' : ''}`}
        style={{ background: noteBackground(note.window_style, note.color, note.opacity, note.paper_color) }}
      >
        <div className="note-header" data-tauri-drag-region>
          <span className="note-title-text">{note.title || t("untitled")}</span>
          {saveState !== 'idle' && (
            <span
              className={`save-dot ${saveState}`}
              title={saveState === 'saving' ? t("saving") : saveState === 'error' ? t("saveFailed") : t("saved")}
            />
          )}
          {expanded && <span className="note-time-text">{relativeTime(note.updated_at)}</span>}
          <div className="note-actions">
            <button
              className={`draw-mode-btn ${drawMode ? 'active' : ''}`}
              title={t("drawMode")}
              aria-label={t("drawMode")}
              aria-pressed={drawMode}
              onClick={() => setDrawMode((value) => !value)}
            >
              <Pencil size={13} />
            </button>
            <div
              className="priority-control"
              ref={priorityControlRef}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setPriorityMenuOpen(false)
              }}
            >
              <button
                ref={priorityButtonRef}
                className={`priority-btn priority-${note.priority}`}
                title={`${t("priority")}: ${t(note.priority === 1 ? "high" : note.priority === 3 ? "low" : "medium")} — ${t("clickToChangePriority")}`}
                aria-label={`${t("priority")}: ${t(note.priority === 1 ? "high" : note.priority === 3 ? "low" : "medium")}`}
                aria-expanded={priorityMenuOpen}
                aria-controls="priority-options"
                onClick={() => setPriorityMenuOpen((open) => !open)}
              >
                <span className="priority-dot" />
              </button>
              {priorityMenuOpen && (
                <div id="priority-options" className="priority-options" role="group" aria-label={t("priority")}>
                  {([
                    { value: 1, label: 'high' },
                    { value: 2, label: 'medium' },
                    { value: 3, label: 'low' },
                  ] as const).map(({ value, label }) => (
                    <button
                      key={value}
                      className={`priority-option priority-${value}`}
                      aria-pressed={note.priority === value}
                      onClick={() => {
                        setPriorityMenuOpen(false)
                        priorityButtonRef.current?.focus()
                        void setPriority(value)
                      }}
                    >
                      <span className="priority-dot" aria-hidden="true" />
                      {t(label)}
                      {note.priority === value && <Check size={12} aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              className={`pin-btn ${note.is_pinned ? 'pinned' : ''}`}
              title={note.is_pinned ? t("unpin") : t("keepOnTop")}
              onClick={togglePin}
            >
              <Pin size={13} />
            </button>
            <button title={expanded ? t("collapse") : t("expand")} onClick={() => setWindowState(!expanded)}>
              {expanded ? t("collapse") : t("expand")}
            </button>
            <button title={t("minimize")} onClick={() => win.minimize().catch(() => {})}>
              ─
            </button>
            <button className="close-btn" title={t("hide")} onClick={closeNote}>
              <X size={14} />
            </button>
          </div>
        </div>

        {expanded ? (
          <div className="note-body expanded" onDoubleClick={handleDoubleClick}>
            <input
              className="note-title-input"
              value={note.title}
              placeholder={note.note_type === 'todo' ? t("newChecklist") : t("newNote")}
              onChange={(e) => updateNote({ title: e.target.value })}
            />
            {note.note_type === 'todo' ? (
              <div className="todo-list">
                {todos.map((todo) => (
                  <div key={todo.id} className={`todo-item ${todo.is_done ? 'done' : ''}`}>
                    <span className="todo-checkbox" onClick={() => toggleTodo(todo)} title={t("markComplete")}>
                      {todo.is_done ? <Check size={14} /> : <Square size={13} />}
                    </span>
                    <input
                      className="todo-text"
                      value={todo.content}
                      onChange={(e) => updateTodoContent(todo, e.target.value)}
                    />
                    <button className="todo-delete" onClick={() => deleteTodo(todo)} title={t("delete")}>
                      <X size={13} />
                    </button>
                  </div>
                ))}
                <div className="todo-add">
                  <input
                    placeholder={t("addATask")}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                        addTodo(e.currentTarget.value.trim())
                        e.currentTarget.value = ''
                      }
                    }}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="note-style-controls">
                  <select
                    value={note.font_family}
                    title={t("fontFamily")}
                    aria-label={t("fontFamily")}
                    onChange={(e) => updateTypography({ font_family: e.target.value })}
                  >
                    {FONT_FAMILIES.map((font) => <option key={font} value={font}>{font}</option>)}
                  </select>
                  <input
                    type="range"
                    min={12}
                    max={32}
                    value={note.font_size}
                    title={`${t("fontSize")}: ${note.font_size}px`}
                    aria-label={t("fontSize")}
                    onChange={(e) => updateTypography({ font_size: Number(e.target.value) })}
                  />
                  <input
                    type="color"
                    value={note.text_color}
                    title={t("textColor")}
                    aria-label={t("textColor")}
                    onChange={(e) => updateTypography({ text_color: e.target.value })}
                  />
                  <div className="paper-palette" role="group" aria-label={t("paperColor")}>
                    {PAPER_COLORS.map((color) => (
                      <button
                        key={color}
                        className={`paper-swatch ${note.paper_color.toLowerCase() === color.toLowerCase() ? 'selected' : ''}`}
                        style={{ backgroundColor: color }}
                        title={t("paperColor")}
                        aria-label={`${t("paperColor")} ${color}`}
                        onClick={() => updatePaperColor(color)}
                      />
                    ))}
                  </div>
                </div>
                <div className="note-inline-toolbar" role="toolbar" aria-label={t("inlineFormatting")}>
                  <button title={t("bold")} aria-label={t("bold")} onMouseDown={(e) => e.preventDefault()} onClick={() => applyInlineFormat('bold')}><Bold size={12} /></button>
                  <button title={t("italic")} aria-label={t("italic")} onMouseDown={(e) => e.preventDefault()} onClick={() => applyInlineFormat('italic')}><Italic size={12} /></button>
                  <button title={t("underline")} aria-label={t("underline")} onMouseDown={(e) => e.preventDefault()} onClick={() => applyInlineFormat('underline')}><Underline size={12} /></button>
                  <input
                    type="color"
                    title={t("selectedTextColor")}
                    aria-label={t("selectedTextColor")}
                    defaultValue="#D93025"
                    onMouseDown={(e) => e.preventDefault()}
                    onChange={(e) => applyInlineFormat('foreColor', e.target.value)}
                  />
                  <button
                    className={drawMode ? 'active' : ''}
                    title={t("drawMode")}
                    aria-label={t("drawMode")}
                    aria-pressed={drawMode}
                    onClick={() => setDrawMode((value) => !value)}
                  ><Pencil size={12} /></button>
                  {drawMode && (
                    <>
                      <button className={inkTool === 'pen' ? 'active' : ''} title={t("pen")} aria-label={t("pen")} onClick={() => { setInkTool('pen'); setInkColor(PEN_COLORS[0].color) }}><Pencil size={12} /></button>
                      <button className={inkTool === 'highlighter' ? 'active' : ''} title={t("highlighter")} aria-label={t("highlighter")} onClick={() => { setInkTool('highlighter'); setInkColor(HIGHLIGHTER_COLORS[0].color) }}><Highlighter size={12} /></button>
                      <button className={inkTool === 'eraser' ? 'active' : ''} title={t("eraser")} aria-label={t("eraser")} onClick={() => setInkTool('eraser')}><Eraser size={12} /></button>
                      <button title={t("undo")} aria-label={t("undo")} onClick={undoInkStroke}><Undo2 size={12} /></button>
                      {inkTool !== 'eraser' && (inkTool === 'pen' ? PEN_COLORS : HIGHLIGHTER_COLORS).map((option) => (
                        <button
                          key={option.color}
                          className={`ink-color-swatch ${inkColor === option.color ? 'selected' : ''}`}
                          style={{ backgroundColor: option.color }}
                          title={t(option.label)}
                          aria-label={t(option.label)}
                          onClick={() => setInkColor(option.color)}
                        />
                      ))}
                    </>
                  )}
                </div>
                <div className="note-editor-area" ref={editorAreaRef}>
                  <div
                    className="note-content note-rich-content"
                    contentEditable={!drawMode}
                    suppressContentEditableWarning
                    role="textbox"
                    aria-multiline="true"
                    data-placeholder={t("writeSomething2")}
                    style={{ fontFamily: note.font_family, fontSize: `${note.font_size}px`, color: note.text_color }}
                    ref={(element) => {
                      if (!element || element.dataset.initialized === 'true') return
                      element.innerHTML = linkifyRichContent(note.rich_content || escapeHtml(note.content).replace(/\n/g, '<br>'))
                      element.dataset.initialized = 'true'
                    }}
                    onInput={(e) => {
                      const editor = e.currentTarget
                      const richContent = sanitizeRichContent(editor.innerHTML)
                      if (richContent !== editor.innerHTML) editor.innerHTML = richContent
                      updateNote({ content: editor.innerText.replace(/\r/g, ''), rich_content: richContent })
                      if (!isComposingRef.current) queueLinkification(editor)
                    }}
                    onCompositionStart={() => {
                      isComposingRef.current = true
                      if (linkifyTimerRef.current !== null) {
                        window.clearTimeout(linkifyTimerRef.current)
                        linkifyTimerRef.current = null
                      }
                    }}
                    onCompositionEnd={(e) => {
                      isComposingRef.current = false
                      queueLinkification(e.currentTarget)
                    }}
                    onBlur={(e) => {
                      if (linkifyTimerRef.current !== null) {
                        window.clearTimeout(linkifyTimerRef.current)
                        linkifyTimerRef.current = null
                      }
                      const editor = e.currentTarget
                      applyLinkification(editor)
                    }}
                    onClick={(event) => {
                      const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a.note-link')
                      if (!anchor) return
                      event.preventDefault()
                      openNoteLink(anchor.getAttribute('href') ?? '')
                    }}
                    onPaste={(e) => {
                      const imageItem = Array.from(e.clipboardData.items).find((item) => item.type.startsWith('image/'))
                      if (!imageItem) return
                      e.preventDefault()
                      const file = imageItem.getAsFile()
                      if (file) void processImageFile(file)
                    }}
                  />
                  <svg
                    className={`ink-overlay ${drawMode ? 'active' : ''}`}
                    viewBox={`0 0 ${editorSize.width} ${editorSize.height}`}
                    preserveAspectRatio="none"
                    style={{ pointerEvents: drawMode ? 'auto' : 'none' }}
                    onPointerDown={startInkStroke}
                    onPointerMove={continueInkStroke}
                    onPointerUp={finishInkStroke}
                    onPointerCancel={finishInkStroke}
                  >
                    {renderInkStrokes(true)}
                    {drawingPointsRef.current.length > 0 && (
                      <path
                        d={strokePath({
                          id: 'preview',
                          points: drawingPointsRef.current,
                          color: inkColor,
                          size: (inkTool === 'pen' ? 2 : 16) / Math.max(1, editorSize.width),
                          tool: inkTool === 'highlighter' ? 'highlighter' : 'pen',
                        }, editorSize.width, editorSize.height)}
                        fill={inkColor}
                        opacity={inkTool === 'highlighter' ? 0.38 : 1}
                      />
                    )}
                  </svg>
                </div>
              </>
            )}

            {/* 附件区 */}
            <div className="note-attachments">
              <div className="attachments-header" onClick={() => setAttachmentsOpen(!attachmentsOpen)}>
                <Paperclip size={11} />
                <span>{t("attachments2")}{attachments.length > 0 && `(${attachments.length})`}</span>
                <button
                  className="attach-add"
                  title={t("addAttachment")}
                  onClick={(e) => {
                    e.stopPropagation()
                    pickAttachment()
                  }}
                >
                  <Plus size={11} />
                </button>
                <button
                  className="attach-add"
                  title={t("addImage")}
                  aria-label={t("addImage")}
                  onClick={(e) => {
                    e.stopPropagation()
                    imagePickerRef.current?.click()
                  }}
                >
                  <ImagePlus size={11} />
                </button>
                <input
                  ref={imagePickerRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp,image/bmp"
                  multiple
                  hidden
                  onChange={handleImagePicker}
                />
                <span className="attach-chevron">{attachmentsOpen ? '▾' : '▸'}</span>
              </div>
              {attachmentsOpen && attachments.length > 0 && (
                <div className="attachment-list">
                  {attachments.map((a) => (
                    <div key={a.id} className={a.managed && a.file_type === 'webp' ? 'image-attachment' : undefined}>
                      {a.managed && a.file_type === 'webp' && (
                        <div className="attachment-image-resize" title={t("resizeImage")}>
                          <img
                            src={convertFileSrc(a.file_path)}
                            alt={a.file_name}
                            onClick={() => setPreviewImage(convertFileSrc(a.file_path))}
                          />
                        </div>
                      )}
                      <div
                        className="attachment-row"
                        title={t("doubleClickToOpen0", String(a.file_name))}
                        onDoubleClick={() => openAttachment(a)}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          deleteAttachment(a)
                        }}
                      >
                        {fileIcon(a.file_type)}
                        <span className="attachment-name">{a.file_name}</span>
                        <span className="attachment-size">{fmtSize(a.file_size)}</span>
                        <button className="attachment-del" title={t("remove")} onClick={() => deleteAttachment(a)}>
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {attachmentsOpen && attachments.length === 0 && (
                <div className="attachment-empty">{t("dropFilesHereOrClickToAttach")}</div>
              )}
            </div>

            {/* 底部状态栏:字数/待办进度 + 保存状态(spec 7.11 字数统计默认关闭) */}
            <div className="note-statusbar">
              <span>
                {note.note_type === 'todo'
                  ? t("completedCount", String(doneCount), String(todos.length))
                  : showCharCount ? t("charactersCount", String(note.content.replace(/\s/g, '').length), String(note.content.length)) : ''}
              </span>
              <span className={`statusbar-save ${saveState}`}>
                {saveState === 'saving' ? t("saving") : saveState === 'error' ? t("saveFailed") : saveState === 'saved' ? t("saved") : ''}
              </span>
            </div>
          </div>
        ) : (
          <div className="note-body compact" onDoubleClick={handleDoubleClick} title={t("doubleClickToToggle")}>
            {note.note_type === 'todo' ? (
              <>
                <div className="compact-todos">
                  {todos.map((t) => (
                    <div key={t.id} className={`compact-todo ${t.is_done ? 'done' : ''}`}>
                      <span>{t.is_done ? <Check size={11} /> : <Square size={10} />}</span>
                      <span className="compact-todo-text">{t.content}</span>
                    </div>
                  ))}
                </div>
                {todos.length === 0 && <div className="compact-empty">{t("noTasksDoubleClickToExpandAndEdit")}</div>}
              </>
            ) : (
              <div className="note-editor-area" ref={editorAreaRef}>
                <div className="compact-summary">
                  {renderNoteText(note.content || note.title || t("doubleClickToExpand"))}
                </div>
                <svg
                  className="ink-overlay"
                  viewBox={`0 0 ${editorSize.width} ${editorSize.height}`}
                  preserveAspectRatio="none"
                  style={{ pointerEvents: 'none' }}
                  aria-hidden="true"
                >
                  {renderInkStrokes(false)}
                </svg>
              </div>
            )}
            {attachments.length > 0 && (
              <div className="compact-attachments">
                <Paperclip size={10} /> {attachments.length} {t("attachments")}</div>
            )}
          </div>
        )}

        <div className="note-resize-handle" onMouseDown={startResize} title={t("resize")} />
      </div>

      {previewImage && (
        <div className="image-preview-backdrop" onClick={() => setPreviewImage(null)}>
          <button className="image-preview-close" title={t("close")} onClick={() => setPreviewImage(null)}><X size={16} /></button>
          <img src={previewImage} alt={t("imagePreview")} onClick={(e) => e.stopPropagation()} />
        </div>
      )}

      {menu && (
        <div
          className="note-context-menu"
          style={{ left: menu.x, top: menu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {normalizedLink && (
            <>
              <div
                className="menu-item"
                onClick={() => {
                  invoke('open_url', { url: normalizedLink }).catch((e) => showToast(t("couldNotOpen0", errorText(e)), 'error'))
                  setMenu(null)
                }}
              >
                {t("openInBrowser")}</div>
              <div className="menu-separator" />
            </>
          )}
          {normalizedMail && (
            <>
              <div
                className="menu-item"
                onClick={() => {
                  invoke('open_url', { url: normalizedMail }).catch((e) => showToast(t("couldNotOpen0", errorText(e)), 'error'))
                  setMenu(null)
                }}
              >
                {t("sendEmail")}</div>
              <div className="menu-separator" />
            </>
          )}
          {selectedText.trim() && (
            <>
              <div className="menu-item" onClick={() => { copySelection(selectedText); setMenu(null) }}>
                {t("copySelectedText")}</div>
              <div className="menu-separator" />
            </>
          )}
          <div className="menu-item" onClick={() => { togglePin(); setMenu(null) }}>
            {note.is_pinned ? t("unpin") : t("keepOnTop")}
          </div>
          <div className="menu-item" onClick={() => { changeStyle('glass'); setMenu(null) }}>
            {t("glass")}{note.window_style === 'glass' ? '✓' : ''}
          </div>
          <div className="menu-item" onClick={() => { changeStyle('solid'); setMenu(null) }}>
            {t("solid")}{note.window_style === 'solid' ? '✓' : ''}
          </div>
          <div className="menu-item" onClick={() => { changeStyle('gradient'); setMenu(null) }}>
            {t("gradient")}{note.window_style === 'gradient' ? '✓' : ''}
          </div>
          <div className="menu-item danger" onClick={() => { deleteNote(); setMenu(null) }}>{t("delete")}</div>
          <div className="menu-separator" />
          <div className="menu-label">{t("opacity")}</div>
          <input
            type="range"
            className="menu-opacity"
            min="15"
            max="100"
            value={Math.round(note.opacity * 100)}
            onChange={(e) => updateNote({ opacity: Number(e.target.value) / 100 })}
          />
          <div className="menu-separator" />
          <div className="menu-item" onClick={() => { setWindowState(!expanded); setMenu(null) }}>
            {expanded ? t("collapse") : t("expand")}
          </div>
        </div>
      )}

      <ToastHost />
      <ConfirmDialogHost />
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NoteApp />
  </StrictMode>,
)

export default NoteApp
