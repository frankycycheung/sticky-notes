import { errorText, relativeTime, t } from '../i18n'
import { useMemo, useCallback, useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Trash2, RotateCcw, XCircle, Sparkles, Info, ChevronLeft } from 'lucide-react'
import type { Note } from '../types'
import { showToast } from './Toast'
import { confirmDialog } from './ConfirmDialog'

interface Props {
  notes: Note[]
  onError: (msg: string) => void
  onRefresh: () => void
  /** 返回便签列表视图 */
  onBack: () => void
}

/** 回收站(spec 7.10):软删除的便签保留 30 天,可恢复/彻底删除 */
export default function TrashView({ notes, onError, onRefresh, onBack }: Props) {
  const trashed = useMemo(
    () => notes.filter((n) => n.status === 'trashed').sort((a, b) => (b.trashed_at ?? '').localeCompare(a.trashed_at ?? '')),
    [notes],
  )

  // spec 7.11:首次进入回收站弹出提示,带「不再提示」复选框(记录在本地设置)
  const [showFirstHint, setShowFirstHint] = useState(false)
  const [neverAgain, setNeverAgain] = useState(false)
  useEffect(() => {
    if (localStorage.getItem('trashHintDismissed') !== 'true') {
      setShowFirstHint(true)
    }
  }, [])
  const dismissHint = useCallback(() => {
    if (neverAgain) localStorage.setItem('trashHintDismissed', 'true')
    setShowFirstHint(false)
  }, [neverAgain])

  const restore = useCallback(async (id: number) => {
    try {
      await invoke('restore_note', { id })
      showToast(t("noteRestored"), 'success')
    } catch (e) {
      onError(t("couldNotRestoreNote0", errorText(e)))
    }
  }, [onError])

  const purge = useCallback(async (note: Note) => {
    if (!(await confirmDialog({
      title: t("permanentlyDelete"),
      message: t("permanentlyDeleteNamedNote", note.title || t("untitled")),
      danger: true,
      confirmText: t("permanentlyDelete"),
    }))) return
    try {
      await invoke('delete_note_forever', { id: note.id })
      showToast(t("notePermanentlyDeleted"), 'success')
    } catch (e) {
      onError(t("couldNotDeleteNote0", errorText(e)))
    }
  }, [onError])

  const cleanExpired = useCallback(async () => {
    try {
      const n = await invoke<number>('auto_clean_trash')
      if (n > 0) {
        showToast(t("cleaned0ExpiredNotes", String(n)), 'success')
        onRefresh()
      } else {
        showToast(t("noExpiredNotes"), 'info')
      }
    } catch (e) {
      onError(t("couldNotCleanExpiredNotes0", errorText(e)))
    }
  }, [onError, onRefresh])

  return (
    <div className="trash-view">
      <div className="view-toolbar">
        <div className="view-toolbar-left">
          <button className="back-btn" onClick={onBack} title={t("backToNotes")}>
            <ChevronLeft size={12} /> {t("back")}</button>
          <span className="view-title">{t("trash")}</span>
        </div>
        <span className="view-meta">{trashed.length} {t("items")}</span>
      </div>
      <div className="trash-hint">
        <Info size={12} />
        {t("deletedNotesStayHereFor30DaysThenAreCleanedUp")}<button className="btn btn-ghost btn-sm" onClick={cleanExpired} title={t("cleanNotesOlderThan30DaysNow")}>
          {t("cleanExpiredNow")}</button>
      </div>
      {trashed.length === 0 ? (
        <div className="view-empty">
          <Sparkles size={24} />
          <div>{t("trashIsEmpty")}</div>
          <div className="view-empty-sub">{t("deletedNotesRemainHereFor30DaysAndCanBeRestored")}</div>
        </div>
      ) : (
        <div className="trash-list">

          {trashed.map((note) => (
            <div key={note.id} className="trash-card">
              <div className="trash-card-main">
                <div className="trash-card-title">{note.title || t("untitled")}</div>
                <div className="trash-card-summary">
                  {note.content.split('\n').find((l) => l.trim()) || t("blankNote")}
                </div>
                <div className="trash-card-meta">
                  <Trash2 size={10} /> {relativeTime(note.trashed_at ?? '', 30)} {t("delete")}{note.deleted_by === 'auto_clean' && <span className="trash-auto">{t("automaticallyCleaned")}</span>}
                </div>
              </div>
              <div className="trash-card-actions">
                <button className="icon-btn" title={t("restore")} onClick={() => restore(note.id)}>
                  <RotateCcw size={13} />
                </button>
                <button className="icon-btn danger" title={t("deletePermanently")} onClick={() => purge(note)}>
                  <XCircle size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showFirstHint && (
        <div className="confirm-overlay" onClick={dismissHint}>
          <div className="confirm-box" onClick={(e) => e.stopPropagation()}>
            <div className="confirm-title">{t("trashNotice")}</div>
            <div className="confirm-message">{t("notesInTrashArePermanentlyDeletedAfter30DaysAndCannotBeRestored")}</div>
            <label className="hint-checkbox">
              <input
                type="checkbox"
                checked={neverAgain}
                onChange={(e) => setNeverAgain(e.target.checked)}
              />
              {t("doNotShowAgain")}</label>
            <div className="confirm-actions">
              <button className="btn btn-primary" onClick={dismissHint}>{t("gotIt")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
