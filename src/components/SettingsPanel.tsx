import { useState, useEffect, useCallback } from 'react'
import type { ReactNode } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { getVersion } from '@tauri-apps/api/app'
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart'
import { Wrench, ShieldCheck, Palette, Keyboard, Info, ChevronLeft, Check, RefreshCw, Download, ExternalLink } from 'lucide-react'
import { check } from '@tauri-apps/plugin-updater'
import type { PrivacyStatus, ShortcutInfo } from '../types'
import { THEME_PRESETS, saveTheme, type ThemeName } from '../theme'
import { ShortcutInput } from './ShortcutInput'
import PrivacyLock, { type PrivacyMode } from './PrivacyLock'
import { showToast } from './Toast'
import { errorText, setLocale, t, useLocale } from '../i18n'

const EDGE_DOCK_KEY = 'edgeDock'
const AUTO_PIN_HIGH_PRIORITY_KEY = 'autoPinHighPriority'

export function isEdgeDockEnabled(): boolean {
  const val = localStorage.getItem(EDGE_DOCK_KEY)
  return val === null ? true : val === 'true'
}

export function setEdgeDockEnabled(value: boolean) {
  localStorage.setItem(EDGE_DOCK_KEY, String(value))
}

interface Props {
  onClose: () => void
}

type Section = 'basic' | 'security' | 'appearance' | 'shortcut' | 'about'

const SECTIONS: { key: Section; label: string; icon: ReactNode }[] = [
  { key: 'basic', label: "general", icon: <Wrench size={13} /> },
  { key: 'security', label: "security", icon: <ShieldCheck size={13} /> },
  { key: 'appearance', label: "appearance", icon: <Palette size={13} /> },
  { key: 'shortcut', label: "shortcuts", icon: <Keyboard size={13} /> },
  { key: 'about', label: "about", icon: <Info size={13} /> },
]

const SHORTCUT_LABELS: Record<string, string> = {
  new_note: "newNote",
  clipboard_note: "createNoteFromClipboard",
  capture: "quickCapture",
  pomodoro: "pomodoro",
}

/** 设置面板(spec 7.14):基本/安全/外观/快捷键/关于 分组 */
export default function SettingsPanel({ onClose }: Props) {
  const locale = useLocale()
  const [section, setSection] = useState<Section>('basic')
  const [edgeDock, setEdgeDock] = useState(isEdgeDockEnabled())
  const [startWithWindows, setStartWithWindows] = useState(false)
  const [startupLoading, setStartupLoading] = useState(true)
  const [autoPinHighPriority, setAutoPinHighPriority] = useState(
    () => localStorage.getItem(AUTO_PIN_HIGH_PRIORITY_KEY) === 'true',
  )
  const [theme, setTheme] = useState<ThemeName>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('sticky-theme') ?? '{}')
      return (parsed.name as ThemeName) ?? 'light'
    } catch {
      return 'light'
    }
  })
  const [customColor, setCustomColor] = useState<string>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('sticky-theme') ?? '{}')
      return (parsed.customColor as string) ?? '#4C9EEB'
    } catch {
      return '#4C9EEB'
    }
  })
  const [shortcuts, setShortcuts] = useState<ShortcutInfo[]>([])
  const [privacyStatus, setPrivacyStatus] = useState<PrivacyStatus>({ has_password: false, questions: [] })
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode | null>(null)
  const [showCharCount, setShowCharCount] = useState(() => {
    // spec 7.11:默认关闭
    return localStorage.getItem('showCharCount') === 'true'
  })
  const [appVersion, setAppVersion] = useState('')
  const [updateStatus, setUpdateStatus] = useState<'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'none' | 'error'>('idle')
  const [updateVersion, setUpdateVersion] = useState('')
  const [updateError, setUpdateError] = useState('')
  const [downloadProgress, setDownloadProgress] = useState(0)

  useEffect(() => {
    setEdgeDockEnabled(edgeDock)
    window.dispatchEvent(new CustomEvent('edge-dock-changed', { detail: edgeDock }))
  }, [edgeDock])

  useEffect(() => {
    // 便签窗口经 storage 事件实时跟随
    localStorage.setItem('showCharCount', String(showCharCount))
    window.dispatchEvent(new CustomEvent('show-char-count-changed', { detail: showCharCount }))
  }, [showCharCount])

  useEffect(() => {
    invoke<ShortcutInfo[]>('get_shortcuts').then(setShortcuts).catch((e) => console.error(e))
    invoke<PrivacyStatus>('get_privacy_status').then(setPrivacyStatus).catch((e) => console.error(e))
    isEnabled()
      .then(setStartWithWindows)
      .catch((e) => showToast(errorText(e), 'error'))
      .finally(() => setStartupLoading(false))
    // 版本号读取编译进二进制的 tauri.conf.json,升级后自动一致,无需手工同步
    getVersion().then(setAppVersion).catch((e) => console.error(e))
  }, [])

  const toggleStartWithWindows = useCallback(async () => {
    setStartupLoading(true)
    try {
      if (startWithWindows) {
        await disable()
      } else {
        await enable()
      }
      setStartWithWindows(!startWithWindows)
    } catch (e) {
      showToast(errorText(e), 'error')
    } finally {
      setStartupLoading(false)
    }
  }, [startWithWindows])

  const checkUpdate = useCallback(async () => {
    setUpdateStatus('checking')
    setUpdateError('')
    try {
      const update = await check()
      if (update) {
        setUpdateVersion(update.version)
        setUpdateStatus('available')
      } else {
        setUpdateStatus('none')
      }
    } catch (e) {
      setUpdateStatus('error')
      setUpdateError(errorText(e))
    }
  }, [])

  const doUpdate = useCallback(async () => {
    setUpdateStatus('downloading')
    setDownloadProgress(0)
    try {
      const update = await check()
      if (!update) {
        setUpdateStatus('none')
        return
      }
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started' && event.data.contentLength) {
          setDownloadProgress(0)
        } else if (event.event === 'Progress') {
          setDownloadProgress((prev) => prev + event.data.chunkLength)
        }
      })
      setUpdateStatus('ready')
    } catch (e) {
      setUpdateStatus('error')
      setUpdateError(errorText(e))
    }
  }, [])

  const pickTheme = useCallback((name: ThemeName) => {
    setTheme(name)
    saveTheme(name, customColor)
  }, [customColor])

  const applyCustomColor = useCallback(() => {
    if (/^#[0-9a-fA-F]{6}$/.test(customColor)) {
      saveTheme('custom', customColor)
      setTheme('custom')
    }
  }, [customColor])

  const changeShortcut = useCallback(async (kind: string, keys: string) => {
    const prev = shortcuts.find((s) => s.kind === kind)
    try {
      await invoke('set_shortcut', { kind, keys })
      showToast(`${t(SHORTCUT_LABELS[kind] ?? kind)}: ${keys}`, 'success')
      setShortcuts(await invoke<ShortcutInfo[]>('get_shortcuts'))
    } catch (e) {
      showToast(errorText(e), 'error')
      // 恢复显示原快捷键
      setShortcuts(await invoke<ShortcutInfo[]>('get_shortcuts').catch(() => shortcuts))
      if (prev) showToast(t("keptExistingShortcut0", String(prev.keys)), 'info')
    }
  }, [shortcuts])

  const onPrivacyUnlocked = useCallback(() => {
    setPrivacyMode(null)
    invoke<PrivacyStatus>('get_privacy_status').then(setPrivacyStatus)
    window.dispatchEvent(new CustomEvent('privacy-changed'))
  }, [])

  return (
    <div className="settings-panel">
      <div className="settings-header">
        <div className="view-toolbar-left">
          <button className="back-btn" onClick={onClose} title={t("backToNotes")}>
            <ChevronLeft size={12} /> {t("back")}
          </button>
          <span className="settings-title">{t("settings")}</span>
        </div>
      </div>

      <div className="settings-tabs">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            className={`settings-tab ${section === s.key ? 'active' : ''}`}
            onClick={() => setSection(s.key)}
            title={t(s.label)}
          >
            {s.icon}
          </button>
        ))}
      </div>

      <div className="settings-body">
        {section === 'basic' && (
          <div className="settings-section">
            <div className="settings-group-title">{t("generalSettings")}</div>
            <div className="settings-item">
              <div className="settings-item-info">
                <span className="settings-item-label">{t("language")}</span>
                <span className="settings-item-desc">{t("chooseALanguageForTheApp")}</span>
              </div>
              <select
                value={locale}
                onChange={(event) => {
                  const value = event.currentTarget.value
                  if (value === 'en' || value === 'zh-HK') setLocale(value)
                }}
                aria-label={t("language")}
              >
                <option value="en">English</option>
                <option value="zh-HK">{t("chineseHongKong")}</option>
              </select>
            </div>
            <div className="settings-item">
              <div className="settings-item-info">
                <span className="settings-item-label">{t("launchAtWindowsStartup")}</span>
                <span className="settings-item-desc">{t("automaticallyOpenWhenYouSignInToWindows")}</span>
              </div>
              <button
                className={`toggle-btn ${startWithWindows ? 'on' : 'off'}`}
                aria-label={t("launchAtWindowsStartup")}
                aria-pressed={startWithWindows}
                disabled={startupLoading}
                onClick={toggleStartWithWindows}
              >
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="settings-item">
              <div className="settings-item-info">
                <span className="settings-item-label">{t("edgeDocking")}</span>
                <span className="settings-item-desc">{t("automaticallyHideWhenMovedToAScreenEdge")}</span>
              </div>
              <button
                className={`toggle-btn ${edgeDock ? 'on' : 'off'}`}
                onClick={() => setEdgeDock(!edgeDock)}
              >
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="settings-item">
              <div className="settings-item-info">
                <span className="settings-item-label">{t("characterCount")}</span>
                <span className="settings-item-desc">{t("showTheCountInTheMemoStatusBar")}</span>
              </div>
              <button
                className={`toggle-btn ${showCharCount ? 'on' : 'off'}`}
                onClick={() => setShowCharCount(!showCharCount)}
              >
                <span className="toggle-thumb" />
              </button>
            </div>
            <div className="settings-item">
              <div className="settings-item-info">
                <span className="settings-item-label">{t("autoPinHighPriority")}</span>
                <span className="settings-item-desc">{t("automaticallyPinHighPriorityNotes")}</span>
              </div>
              <button
                className={`toggle-btn ${autoPinHighPriority ? 'on' : 'off'}`}
                aria-pressed={autoPinHighPriority}
                onClick={() => {
                  const next = !autoPinHighPriority
                  setAutoPinHighPriority(next)
                  localStorage.setItem(AUTO_PIN_HIGH_PRIORITY_KEY, String(next))
                }}
              >
                <span className="toggle-thumb" />
              </button>
            </div>
          </div>
        )}

        {section === 'security' && (
          <div className="settings-section">
            <div className="settings-group-title">{t("privateCategory")}</div>
            <div className="settings-item">
              <div className="settings-item-info">
                <span className="settings-item-label">{t("categoryPassword")}</span>
                <span className="settings-item-desc">
                  {privacyStatus.has_password
                    ? t("passwordSetSwitchingViewsOrMinimizingLocksTheCategoryAgain")
                    : t("noPasswordIsSetSetOneToProtectThisCategory")}
                </span>
              </div>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setPrivacyMode(privacyStatus.has_password ? 'change' : 'setup')}
              >
                {privacyStatus.has_password ? t("changePassword") : t("setPassword")}
              </button>
            </div>
            {privacyStatus.has_password && privacyStatus.questions.length > 0 && (
              <div className="settings-item">
                <div className="settings-item-info">
                  <span className="settings-item-label">{t("forgotPassword")}</span>
                  <span className="settings-item-desc">{t("answerTwoSecurityQuestionsToResetThePassword")}</span>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => setPrivacyMode('forgot')}>
                  {t("recoverPassword")}</button>
              </div>
            )}
            <div className="settings-note">
              {t("thePrivateCategoryOnlyLocksAccessInTheUINotesAreStoredUnencryptedInTheLocalDatabaseOpenPrivateNoteWindowsCloseWhenLocked")}</div>
          </div>
        )}

        {section === 'appearance' && (
          <div className="settings-section">
            <div className="settings-group-title">{t("theme")}</div>
            <div className="theme-grid">
              {THEME_PRESETS.map((p) => (
                <button
                  key={p.name}
                  className={`theme-swatch ${theme === p.name ? 'active' : ''}`}
                  style={{ background: p.color }}
                  title={t(p.label)}
                  onClick={() => pickTheme(p.name)}
                >
                  {theme === p.name && <Check size={13} />}
                </button>
              ))}
            </div>
            <div className="settings-item">
              <div className="settings-item-info">
                <span className="settings-item-label">{t("customColor")}</span>
                <span className="settings-item-desc">{t("applyTheSelectedColorAsACustomTheme")}</span>
              </div>
              <div className="custom-color-row">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(customColor) ? customColor : '#4C9EEB'}
                  onChange={(e) => {
                    setCustomColor(e.target.value)
                    saveTheme('custom', e.target.value)
                    setTheme('custom')
                  }}
                />
                <input
                  className="color-hex"
                  type="text"
                  value={customColor}
                  onChange={(e) => setCustomColor(e.target.value)}
                  onBlur={applyCustomColor}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyCustomColor()
                  }}
                />
              </div>
            </div>
            <div className="settings-note">{t("theThemeIsSynchronizedAcrossWindows")}</div>
          </div>
        )}

        {section === 'shortcut' && (
          <div className="settings-section">
            <div className="settings-group-title">{t("globalShortcuts")}</div>
            {shortcuts.map((s) => (
              <div key={s.kind} className="settings-item">
                <div className="settings-item-info">
                  <span className="settings-item-label">{t(SHORTCUT_LABELS[s.kind] ?? s.kind)}</span>
                  <span className="settings-item-desc">
                    {s.registered ? t("availableFromAnyApplication") : t("registrationFailedShortcutConflictsWithAnotherApp")}
                  </span>
                </div>
                <ShortcutInput
                  value={s.keys}
                  onChange={(keys) => changeShortcut(s.kind, keys)}
                />
              </div>
            ))}
            <div className="settings-note">
              {t("theNewShortcutReplacesTheOldOneOnlyAfterSuccessfulRegistrationConflictsKeepTheOldShortcut")}</div>
          </div>
        )}

        {section === 'about' && (
          <div className="settings-section">
            <div className="settings-group-title">{t("about")}</div>
            <div className="about-row"><span>{t("version")}</span><span>v{appVersion || '…'}</span></div>
            <div className="about-row"><span>{t("dataStorage")}</span><span>{t("localApplicationDataDirectoryStickyNotesDb")}</span></div>

            <div className="settings-group-title" style={{ marginTop: 12 }}>{t("checkForUpdates")}</div>
            <div className="settings-item">
              <div className="settings-item-info">
                <span className="settings-item-label">
                  {updateStatus === 'idle' && t("clickBelowToCheckForUpdates")}
                  {updateStatus === 'checking' && t("checkingForUpdates2")}
                  {updateStatus === 'available' && t("newVersion0", String(updateVersion))}
                  {updateStatus === 'downloading' && t("downloadingVersion012", String(updateVersion), String(downloadProgress > 0 ? ` (${(downloadProgress / 1024 / 1024).toFixed(1)} MB)` : ''))}
                  {updateStatus === 'ready' && t("updateReadyRestartTheAppToFinish")}
                  {updateStatus === 'none' && t("youHaveTheLatestVersion")}
                  {updateStatus === 'error' && t("updateCheckFailed")}
                </span>
                {updateStatus === 'error' && (
                  <span className="settings-item-desc" style={{ color: 'var(--text-muted)' }}>{updateError}</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {updateStatus === 'idle' || updateStatus === 'none' || updateStatus === 'error' ? (
                  <button className="btn btn-ghost btn-sm" onClick={checkUpdate}>
                    <RefreshCw size={12} /> {t("check")}</button>
                ) : null}
                {updateStatus === 'available' ? (
                  <button className="btn btn-primary btn-sm" onClick={doUpdate}>
                    <Download size={12} /> {t("downloadUpdate")}</button>
                ) : null}
                {updateStatus === 'ready' ? (
                  <button className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>
                    {t("restartApp")}</button>
                ) : null}
              </div>
            </div>

            <div className="about-row">
              <span>GitHub</span>
              <a href="#" onClick={(e) => { e.preventDefault(); invoke('open_url', { url: 'https://github.com/AntonStar1A1/sticky-notes' }) }}>
                <ExternalLink size={12} /> {t("projectPage")}</a>
            </div>
            <div className="settings-note">
              {t("dataStaysOnThisDeviceExportABackupBeforeUpgradingTrashIsAutomaticallyCleanedAfter30Days")}</div>
          </div>
        )}
      </div>

      {privacyMode && (
        <PrivacyLock
          mode={privacyMode}
          status={privacyStatus}
          onCancel={() => setPrivacyMode(null)}
          onUnlocked={onPrivacyUnlocked}
          onSwitchMode={(m) => setPrivacyMode(m)}
        />
      )}
    </div>
  )
}
