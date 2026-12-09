import { useEffect, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import en from './i18n/en'
import zhHK from './i18n/zh-HK'

export type Locale = 'en' | 'zh-HK'
type Dictionary = Record<string, string>

const dictionaries: Record<Locale, Dictionary> = {
  en: en as Dictionary,
  'zh-HK': zhHK as Dictionary,
}

const STORAGE_KEY = 'sticky-language'
const CHANGE_EVENT = 'sticky-language-changed'

function detectLocale(): Locale {
  const language = navigator.language.toLowerCase()
  return language.startsWith('zh-hk') ? 'zh-HK' : 'en'
}

export function getLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY)
  return saved === 'zh-HK' || saved === 'en' ? saved : detectLocale()
}

export function t(message: string, ...args: string[]): string {
  const locale = getLocale()
  const translated = dictionaries[locale][message] ?? message
  return translated.replace(/\{(\d+)\}/g, (match, index: string) => args[Number(index)] ?? match)
}

const categoryKeys: Record<string, string> = {
  '默认': 'defaultCategory',
  '工作': 'workCategory',
  '生活': 'lifeCategory',
  '学习': 'studyCategory',
  '灵感': 'inspirationCategory',
  '隐私': 'privateCategory',
}

export function categoryLabel(name: string, locale = getLocale()): string {
  return Object.prototype.hasOwnProperty.call(categoryKeys, name) ? dictionaries[locale][categoryKeys[name]] : name
}

const nativeErrorKeys: Record<string, string> = {
  '内容为空': 'errorEmptyContent',
  '便签已在回收站': 'errorNoteInTrash',
  '无效的文件路径': 'errorInvalidFilePath',
  '未选择文件': 'errorFileSelection',
  '未选择保存位置': 'errorSaveSelection',
  '隐私密码已设置': 'errorPasswordAlreadySet',
  '密码与安全问题不能为空': 'errorPasswordQuestionsRequired',
  '旧密码错误': 'errorOldPasswordIncorrect',
  '未知的快捷键类型': 'errorUnknownShortcut',
  '无效的快捷键组合': 'errorInvalidShortcut',
  '与本应用其他快捷键冲突': 'errorShortcutConflict',
  '该快捷键已被其他应用占用,请更换': 'errorShortcutInUse',
  'Priority must be between 1 and 3': 'errorInvalidPriority',
  'Unsupported font family': 'errorUnsupportedFont',
  'Font size must be between 12 and 32': 'errorInvalidFontSize',
  'Text color must be a six-digit hex color': 'errorInvalidTextColor',
  'Paper color must be a six-digit hex color': 'errorInvalidPaperColor',
  'Drawing data exceeds the 1 MiB limit': 'errorDrawingTooLarge',
  'Drawing data must be an array': 'errorInvalidDrawing',
  'Drawing contains too many strokes': 'errorTooManyStrokes',
  'Each stroke must contain points': 'errorMissingStrokePoints',
  'A stroke contains too many points': 'errorTooManyStrokePoints',
  'Stroke points must be coordinate pairs': 'errorInvalidStrokePoints',
  'Stroke coordinates must be normalized between 0 and 1': 'errorInvalidStrokeCoordinates',
  'No primary monitor is available': 'errorNoPrimaryMonitor',
  'Invalid managed image path': 'errorInvalidImagePath',
  'Invalid managed image extension': 'errorInvalidImageExtension',
  'Managed image resolves outside the image directory': 'errorImageOutsideDirectory',
  'Image file extension is missing': 'errorMissingImageExtension',
  'Unsupported image file type': 'errorUnsupportedImage',
  'Image file must be smaller than 32 MiB': 'errorImageTooLarge',
  'Image data must be an optimized WebP smaller than 8 MiB': 'errorInvalidOptimizedImage',
  'Invalid image file name': 'errorInvalidImageName',
}

export function errorText(error: unknown): string {
  const message = String(error)
  return Object.prototype.hasOwnProperty.call(nativeErrorKeys, message) ? t(nativeErrorKeys[message]) : message
}

export function formatDate(date: Date, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }, locale = getLocale()): string {
  return new Intl.DateTimeFormat(locale, options).format(date)
}

export function relativeTime(iso: string, dayLimit = 7): string {
  if (!iso) return ''
  const date = new Date(iso.replace(' ', 'T') + 'Z')
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (minutes < 1) return t('justNow')
  if (minutes < 60) return t('minutesAgo', String(minutes))
  if (hours < 24) return t('hoursAgo', String(hours))
  if (days === 1) return t('yesterday')
  if (days < dayLimit) return t('daysAgo', String(days))
  return formatDate(date)
}

export function useLocale(): Locale {
  const [locale, setCurrentLocale] = useState<Locale>(getLocale)

  useEffect(() => {
    const sync = () => setCurrentLocale(getLocale())
    window.addEventListener(CHANGE_EVENT, sync)
    window.addEventListener('storage', sync)
    if (isTauri()) {
      invoke('set_locale', { locale: getLocale() }).catch((error) => {
        console.error('Could not initialize native tray language:', error)
      })
      const unlisten = listen('locale-changed', sync)
      return () => {
        window.removeEventListener(CHANGE_EVENT, sync)
        window.removeEventListener('storage', sync)
        unlisten.then((stop) => stop()).catch((error) => {
          console.error('Could not unsubscribe from locale changes:', error)
        })
      }
    }
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  return locale
}

export function setLocale(locale: Locale): void {
  localStorage.setItem(STORAGE_KEY, locale)
  window.dispatchEvent(new Event(CHANGE_EVENT))
  if (isTauri()) {
    invoke('set_locale', { locale }).catch((error) => {
      console.error('Could not update native tray language:', error)
    })
  }
}
