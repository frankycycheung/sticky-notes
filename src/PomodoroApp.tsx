import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { getCurrentWindow, LogicalSize, UserAttentionType } from '@tauri-apps/api/window'
import type { Window } from '@tauri-apps/api/window'
import {
  Flag, History, Maximize2, Minimize2, Minus, Pause, Pin, Play, RotateCcw, Square, X,
} from 'lucide-react'
import type { PomodoroLap, PomodoroMode, PomodoroSession, PomodoroStats } from './types'
import { loadTheme } from './theme'
import { isTauriRuntime, pomo } from './pomodoro/api'
import { loadPrefs, savePrefs } from './pomodoro/prefs'
import { chime } from './pomodoro/sound'
import { fmtClock, fmtDateLine, fmtHuman, fmtSpan } from './pomodoro/format'
import { usePomodoro } from './hooks/usePomodoro'
import { useNow } from './hooks/useNow'
import TimerRing from './components/pomodoro/TimerRing'
import LapList from './components/pomodoro/LapList'
import HistoryPanel from './components/pomodoro/HistoryPanel'
import TomatoMark from './components/pomodoro/TomatoMark'
import './PomodoroApp.css'
import { t, useLocale } from './i18n'

loadTheme()

// 浏览器里直接打开时没有 Tauri 宿主,窗口操作全部跳过(界面照常可用,便于调样式)
const win: Window | null = isTauriRuntime ? getCurrentWindow() : null

const MINI_WIDTH = 300
const MINI_HEIGHT = 132
const MINUTE = 60_000
const PRESETS = [5, 15, 25, 45, 60]

/** 窗口操作失败不能静默吞掉:ACL 缺权限时(如把新窗口漏在 capabilities 之外)会走到这里 */
const logWindowError = (action: string) => (e: unknown) => {
  console.error(`Could not perform Pomodoro window action (${action}):`, e)
}

type View = 'timer' | 'history'

/** 独立窗口的番茄钟:正计时 / 倒计时 + 打点记录节点 + 历史归档 */
function PomodoroApp() {
  useLocale()
  const prefsRef = useRef(loadPrefs())
  const initialPrefs = prefsRef.current

  const {
    phase, mode, targetMs, laps, elapsedMs, remainingMs, progress, ready, sessionId,
    startedAtMs, toggle, addLap, finish, reset, setMode, setTargetMs, renameLap, deleteLap,
  } = usePomodoro({ mode: initialPrefs.mode, targetMs: initialPrefs.targetMs })

  const [view, setView] = useState<View>('timer')
  const [history, setHistory] = useState<PomodoroSession[]>([])
  const [stats, setStats] = useState<PomodoroStats | null>(null)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [toast, setToast] = useState<string | null>(null)
  const [pinned, setPinned] = useState(initialPrefs.pinned)
  // ?mini=1 直接以迷你模式启动(设计预览与快捷启动用)
  const [mini, setMini] = useState(() => new URLSearchParams(window.location.search).get('mini') === '1')
  const [confirmReset, setConfirmReset] = useState(false)

  const now = useNow(1000)
  const toastTimer = useRef<number | undefined>(undefined)
  const miniRef = useRef(mini)
  const completedGuard = useRef(false)

  const showToast = useCallback((message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2600)
  }, [])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  // ---------- 数据 ----------

  const refreshHistory = useCallback(async () => {
    try {
      const [list, summary] = await Promise.all([pomo.history(200), pomo.stats()])
      setHistory(list)
      setStats(summary)
    } catch (e) {
      console.error('Could not load Pomodoro history:', e)
    } finally {
      setHistoryLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshHistory()
  }, [refreshHistory])

  const loadSessionLaps = useCallback((id: number): Promise<PomodoroLap[]> => pomo.laps(id), [])

  const deleteSession = useCallback(
    async (id: number) => {
      try {
        await pomo.deleteSession(id)
        setHistory((prev) => prev.filter((s) => s.id !== id))
        setStats(await pomo.stats())
      } catch (e) {
        console.error('Could not delete session:', e)
        showToast(t("deleteFailed"))
      }
    },
    [showToast],
  )

  // ---------- 窗口 ----------

  // 恢复上次尺寸与置顶(迷你模式启动时直接用迷你尺寸)
  useEffect(() => {
    if (!win) return
    const p = prefsRef.current
    const miniStart = miniRef.current
    const width = miniStart ? MINI_WIDTH : p.width
    const height = miniStart ? MINI_HEIGHT : p.height
    void win.setSize(new LogicalSize(width, height)).catch(logWindowError('setSize'))
    void win.setAlwaysOnTop(p.pinned).catch(logWindowError('setAlwaysOnTop'))
  }, [])

  // 记住尺寸(迷你模式下的尺寸不覆盖正常尺寸;挂载时的程序化 setSize 也不写回)
  // 关键:set_size 设的是「内尺寸」,所以这里必须用 innerSize() 取同名量;
  // 若拿 onResized 的外尺寸回写,每次启动都会被外框再撑大一圈,窗口会逐次变大。
  useEffect(() => {
    if (!win) return
    const mountedAt = Date.now()
    let timer: number | undefined
    let unlisten: (() => void) | undefined
    let disposed = false
    void win
      .onResized(() => {
        if (miniRef.current || Date.now() - mountedAt < 1200) return
        window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          void (async () => {
            try {
              const scale = await win.scaleFactor()
              const size = (await win.innerSize()).toLogical(scale)
              const width = Math.round(size.width)
              const height = Math.round(size.height)
              // 兜底夹紧:避免异常尺寸把下次窗口撑到屏幕外
              if (width >= 260 && width <= 1600 && height >= 300 && height <= 1600) {
                savePrefs({ width, height })
              }
            } catch (e) {
              logWindowError('innerSize')(e)
            }
          })()
        }, 400)
      })
      .then((fn) => {
        if (disposed) fn()
        else unlisten = fn
      })
      .catch(logWindowError('onResized'))
    return () => {
      disposed = true
      window.clearTimeout(timer)
      unlisten?.()
    }
  }, [])

  const togglePin = useCallback(() => {
    const next = !pinned
    setPinned(next)
    savePrefs({ pinned: next })
    void win?.setAlwaysOnTop(next).catch(logWindowError('setAlwaysOnTop'))
  }, [pinned])

  const applyMini = useCallback((next: boolean) => {
    miniRef.current = next
    setMini(next)
    setView('timer')
    if (!win) return
    const p = prefsRef.current
    const width = next ? MINI_WIDTH : p.width
    const height = next ? MINI_HEIGHT : p.height
    void win.setSize(new LogicalSize(width, height)).catch(logWindowError('setSize'))
  }, [])

  /** 关闭窗口:走自定义命令(不受窗口 ACL 限制),关窗前 Rust 侧会把计时暂停存档。
   *  命令万一失败,再退回窗口 API(close → hide),保证「×」在任何配置下都能收场。 */
  const closeSelf = useCallback(() => {
    void pomo.close().catch(async (err) => {
      console.error('Could not close Pomodoro; using window API:', err)
      try {
        await win?.close()
      } catch {
        try {
          await win?.hide()
        } catch (e) {
          logWindowError('close-fallback')(e)
        }
      }
    })
  }, [])

  const focusWindow = useCallback(async () => {
    if (!win) return
    try {
      await win.show()
      await win.setFocus()
      await win.requestUserAttention(UserAttentionType.Critical)
      window.setTimeout(() => {
        void win.requestUserAttention(null).catch(logWindowError('requestUserAttention'))
      }, 6000)
    } catch (e) {
      logWindowError('show/setFocus')(e)
    }
  }, [])

  // ---------- 计时动作 ----------

  const handleFinish = useCallback(
    async (completed: boolean) => {
      const info = await finish({ completed })
      if (!info) {
        showToast(t("resetTimer"))
        return
      }
      if (!info.saved) {
        showToast(t("sessionTooShortAndHasNoLapsNotSaved"))
        return
      }
      showToast(
        completed
          ? t("countdownFinished01Laps2", String(fmtSpan(info.elapsedMs)), String(info.laps))
          : t("sessionSaved01Laps2", String(fmtSpan(info.elapsedMs)), String(info.laps)),
      )
      void refreshHistory()
    },
    [finish, refreshHistory, showToast],
  )

  // 倒计时归零:自动收尾并存档,提示音 + 任务栏闪烁
  useEffect(() => {
    if (phase !== 'running' || mode !== 'down') {
      completedGuard.current = false
      return
    }
    if (remainingMs > 0 || completedGuard.current) return
    completedGuard.current = true
    chime()
    void focusWindow()
    void handleFinish(true)
  }, [phase, mode, remainingMs, handleFinish, focusWindow])

  const handleReset = useCallback(async () => {
    if (!confirmReset) {
      setConfirmReset(true)
      return
    }
    setConfirmReset(false)
    await reset()
    showToast(t("resetTimer"))
  }, [confirmReset, reset, showToast])

  useEffect(() => {
    if (!confirmReset) return
    const id = window.setTimeout(() => setConfirmReset(false), 3000)
    return () => window.clearTimeout(id)
  }, [confirmReset])

  // 空闲时把当前模式与目标时长写回偏好(恢复会话时也会跟随该会话的设置)
  useEffect(() => {
    if (phase !== 'idle') return
    savePrefs({ mode, targetMs })
    prefsRef.current = { ...prefsRef.current, mode, targetMs }
  }, [phase, mode, targetMs])

  // 键盘:空格 开始/暂停 · L 打点 · H 历史 · Esc 收起迷你/隐藏窗口
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (e.code === 'Space') {
        e.preventDefault()
        toggle()
        return
      }
      const key = e.key.toLowerCase()
      if (key === 'l') {
        e.preventDefault()
        if (phase !== 'idle') void addLap()
        return
      }
      if (key === 'h') {
        e.preventDefault()
        if (miniRef.current) applyMini(false)
        else setView((prev) => (prev === 'history' ? 'timer' : 'history'))
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        if (miniRef.current) applyMini(false)
        else if (view === 'history') setView('timer')
        else closeSelf()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle, phase, addLap, applyMini, view, closeSelf])

  // 主题实时跟随(与其他窗口共享 localStorage)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'sticky-theme') loadTheme()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // ---------- 派生展示值 ----------

  const running = phase === 'running'
  const displayMs = mode === 'down' ? remainingMs : elapsedMs
  // 倒计时向上取整(开始那一刻显示 25:00 而不是 24:59),正计时向下取整(满 1 秒才跳)
  const digits = useMemo(
    () => fmtSpan((mode === 'down' ? Math.ceil(displayMs / 1000) : Math.floor(displayMs / 1000)) * 1000),
    [mode, displayMs],
  )

  const phaseText = phase === 'running' ? t("running") : phase === 'paused' ? t("paused") : t("notStarted")
  const primaryLabel = phase === 'running' ? t("pause") : phase === 'paused' ? t("resume") : t("start")
  const modeText = mode === 'down' ? t("countdown0Min2", String(Math.round(targetMs / MINUTE))) : t("stopwatch")
  const hasSession = sessionId !== null || elapsedMs > 0 || laps.length > 0

  const rootClass = `pomo-root${mini ? ' mini' : ''}${running ? ' running' : ''}${phase === 'paused' ? ' paused' : ''}`

  if (!ready) {
    return (
      <div className="pomo-root">
        <div className="pomo-boot">{t("loading")}</div>
      </div>
    )
  }

  return (
    <div className={rootClass}>
      <header
        className="pomo-bar"
        data-tauri-drag-region
        onDoubleClick={() => applyMini(!miniRef.current)}
      >
        <span className="pomo-brand" data-tauri-drag-region>
          <TomatoMark size={13} />
          <span data-tauri-drag-region>{t("pomodoro")}</span>
        </span>
        <span className="pomo-now" title={t("currentTime")}>{fmtClock(now)}</span>
        <div className="pomo-win">
          <button
            type="button"
            className={`pomo-win-btn ${pinned ? 'on' : ''}`}
            onClick={togglePin}
            title={pinned ? t("unpin") : t("keepOnTop")}
          >
            <Pin size={12} />
          </button>
          <button
            type="button"
            className="pomo-win-btn"
            onClick={() => applyMini(!mini)}
            title={mini ? t("expand") : t("miniMode")}
          >
            {mini ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
          </button>
          <button
            type="button"
            className="pomo-win-btn"
            onClick={() => void win?.minimize().catch(logWindowError('minimize'))}
            title={t("minimizeTimerContinues")}
          >
            <Minus size={12} />
          </button>
          <button
            type="button"
            className="pomo-win-btn close"
            onClick={closeSelf}
            title={t("closeWindowRunningTimerIsSavedAsPaused")}
          >
            <X size={12} />
          </button>
        </div>
      </header>

      {view === 'history' && !mini ? (
        <HistoryPanel
          history={history}
          stats={stats}
          loading={historyLoading}
          onBack={() => setView('timer')}
          onDelete={(id) => void deleteSession(id)}
          loadLaps={loadSessionLaps}
        />
      ) : (
        <>
          <div className="pomo-stage">
            <TimerRing progress={progress} phase={phase} size={mini ? 74 : 196}>
              <span className={`pomo-digits${mini ? ' compact' : ''}`}>{digits}</span>
              {!mini && <span className="pomo-phase">{phaseText}</span>}
              {mini && <span className="pomo-phase">{mode === 'down' ? t("countdown") : t("stopwatch")}</span>}
            </TimerRing>

            {mini ? (
              <div className="pomo-mini-actions">
                <button
                  type="button"
                  className="pomo-mini-btn primary"
                  onClick={toggle}
                  title={primaryLabel}
                >
                  {running ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <button
                  type="button"
                  className="pomo-mini-btn"
                  onClick={() => void addLap()}
                  disabled={phase === 'idle'}
                  title={t("lap")}
                >
                  <Flag size={14} />
                </button>
                <button
                  type="button"
                  className="pomo-mini-btn"
                  onClick={() => void handleFinish(false)}
                  disabled={phase === 'idle'}
                  title={t("finishAndSave")}
                >
                  <Square size={13} />
                </button>
              </div>
            ) : null}
          </div>

          {!mini && (
            <>
              <div className="pomo-date">
                <span>{fmtDateLine(now)}</span>
                <span className="pomo-date-sep">·</span>
                <span className="pomo-date-mode">{modeText}</span>
                {startedAtMs !== null && (
                  <>
                    <span className="pomo-date-sep">·</span>
                    <span>{t("started")}{fmtClock(startedAtMs).slice(0, 5)}</span>
                  </>
                )}
              </div>

              <div className="pomo-modes">
                {(['up', 'down'] as PomodoroMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`pomo-mode ${mode === m ? 'active' : ''}`}
                    onClick={() => setMode(m)}
                    disabled={phase !== 'idle'}
                    title={phase === 'idle' ? undefined : t("timerModeCannotBeChangedWhileRunningFinishOrResetFirst")}
                  >
                    {m === 'up' ? t("stopwatch") : t("countdown")}
                  </button>
                ))}
              </div>

              {mode === 'down' ? (
                <div className="pomo-presets">
                  {PRESETS.map((minutes) => (
                    <button
                      key={minutes}
                      type="button"
                      className={`pomo-preset ${Math.round(targetMs / MINUTE) === minutes ? 'active' : ''}`}
                      onClick={() => setTargetMs(minutes * MINUTE)}
                      disabled={phase !== 'idle'}
                    >
                      {minutes}
                      <span>{t("min")}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="pomo-presets placeholder" aria-hidden="true" />
              )}

              <div className="pomo-actions">
                <button type="button" className="pomo-btn primary" onClick={toggle}>
                  {running ? <Pause size={13} /> : <Play size={13} />}
                  <span>{primaryLabel}</span>
                </button>
                <button
                  type="button"
                  className="pomo-btn"
                  onClick={() => void addLap()}
                  disabled={phase === 'idle'}
                  title={t("recordTheSegmentDurationShortcutL")}
                >
                  <Flag size={12} />
                  <span>{t("lap")}</span>
                </button>
                <button
                  type="button"
                  className="pomo-btn"
                  onClick={() => void handleFinish(false)}
                  disabled={phase === 'idle'}
                  title={t("finishAndArchiveThisSession")}
                >
                  <Square size={11} />
                  <span>{t("finish")}</span>
                </button>
                <button
                  type="button"
                  className={`pomo-icon-btn ${confirmReset ? 'confirm' : ''}`}
                  onClick={() => void handleReset()}
                  disabled={!hasSession}
                  title={confirmReset ? t("clickAgainToConfirmReset") : t("resetDiscardThisSession")}
                >
                  <RotateCcw size={12} />
                </button>
              </div>

              <div className="pomo-laps">
                <div className="pomo-laps-head">
                  <span>
                    {t("laps2")}<b>{laps.length}</b>
                    {phase !== 'idle' && (
                      <span className="pomo-laps-pending"> +1 {phase === 'running' ? t("running") : t("paused")}</span>
                    )}
                  </span>
                  <span className="pomo-laps-sum">{t("total2")}{fmtSpan(elapsedMs)}</span>
                </div>
                {phase === 'idle' && laps.length === 0 ? (
                  <div className="pomo-laps-empty">
                    {t("startTheTimerThenUseLapToDivideTheSessionIntoSegments")}<span>{t("eachLapRecordsItsDurationAndTime")}</span>
                  </div>
                ) : (
                  <LapList
                    laps={laps}
                    elapsedMs={elapsedMs}
                    phase={phase}
                    onRename={(id, label) => void renameLap(id, label)}
                    onDelete={(id) => void deleteLap(id)}
                  />
                )}
              </div>

              <footer className="pomo-foot">
                <span className="pomo-foot-stats">
                  {t("today")}{fmtHuman(stats?.today_ms ?? 0)} {t("sessions")}{stats?.today_completed ?? 0} {t("laps")}{' '}
                  {stats?.today_laps ?? 0}
                </span>
                <button
                  type="button"
                  className="pomo-foot-link"
                  onClick={() => {
                    setView('history')
                    void refreshHistory()
                  }}
                >
                  <History size={11} />
                  {t("history")}</button>
              </footer>
            </>
          )}
        </>
      )}

      {toast && <div className="pomo-toast">{toast}</div>}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PomodoroApp />
  </StrictMode>,
)

export default PomodoroApp
