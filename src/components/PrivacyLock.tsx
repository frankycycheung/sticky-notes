import { errorText, t } from '../i18n'
import { useState, useEffect, useCallback } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Lock, KeyRound, ShieldQuestion, Eye, EyeOff } from 'lucide-react'
import type { PrivacyStatus } from '../types'

export type PrivacyMode = 'unlock' | 'setup' | 'forgot' | 'change'

interface Props {
  mode: PrivacyMode
  status: PrivacyStatus
  onCancel: () => void
  onUnlocked: () => void
  onSwitchMode: (m: PrivacyMode) => void
}

/**
 * 隐私分类密码弹窗(spec 7.11):
 * - unlock: 输入密码解锁(会话内有效,切换视图/最小化后重新锁定)
 * - setup: 首次设置密码 + 两个安全问题(用于找回)
 * - forgot: 回答安全问题后重置密码
 */
export default function PrivacyLock({ mode, status, onCancel, onUnlocked, onSwitchMode }: Props) {
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [oldPassword, setOldPassword] = useState('')
  const [q1, setQ1] = useState('')
  const [a1, setA1] = useState('')
  const [q2, setQ2] = useState('')
  const [a2, setA2] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const submit = useCallback(async () => {
    setError(null)
    setBusy(true)
    try {
      if (mode === 'unlock') {
        const ok = await invoke<boolean>('verify_privacy_password', { password })
        if (ok) {
          onUnlocked()
        } else {
          setError(t("incorrectPassword"))
        }
      } else if (mode === 'setup') {
        await invoke('set_privacy_password', { req: { password, q1, a1, q2, a2 } })
        onUnlocked()
      } else if (mode === 'change') {
        await invoke('change_privacy_password', { oldPassword, newPassword })
        onUnlocked()
      } else {
        const ok = await invoke<boolean>('reset_privacy_password', { a1, a2, newPassword })
        if (ok) {
          onUnlocked()
        } else {
          setError(t("theSecurityQuestionAnswersAreIncorrect"))
        }
      }
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }, [mode, password, newPassword, oldPassword, q1, a1, q2, a2, onUnlocked])

  const input = (value: string, set: (v: string) => void, placeholder: string, isPw = false) => (
    <input
      className="privacy-input"
      type={isPw && !showPw ? 'password' : 'text'}
      value={value}
      placeholder={placeholder}
      autoFocus
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') submit()
      }}
    />
  )

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="privacy-box" onClick={(e) => e.stopPropagation()}>
        <div className="privacy-header">
          {mode === 'unlock' ? <Lock size={20} /> : mode === 'setup' ? <KeyRound size={20} /> : <ShieldQuestion size={20} />}
          <span>
            {mode === 'unlock' ? t("privateCategoryLocked") : mode === 'setup' ? t("setAPrivateCategoryPassword") : mode === 'change' ? t("changePassword") : t("recoverPassword")}
          </span>
        </div>

        {mode === 'unlock' && (
          <>
            <div className="privacy-desc">{t("enterThePasswordToViewNotesInThisPrivateCategory")}</div>
            {input(password, setPassword, t("password"))}
            <div className="privacy-actions">
              <button className="btn btn-ghost" onClick={onCancel}>{t("cancel")}</button>
              <button className="btn btn-primary" disabled={!password || busy} onClick={submit}>{t("unlock")}</button>
            </div>
            {status.questions.length > 0 && (
              <div className="privacy-forgot" onClick={() => onSwitchMode('forgot')}>
                {t("forgotPassword2")}</div>
            )}
          </>
        )}

        {mode === 'setup' && (
          <>
            <div className="privacy-desc">{t("protectThisPrivateCategoryWithAPasswordSecurityQuestionsCanBeUsedToRecoverIt")}</div>
            <div className="privacy-input-row">
              {input(password, setPassword, t("password"))}
              <button className="icon-btn" title={showPw ? t("hide") : t("show")} onClick={() => setShowPw(!showPw)}>
                {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <div className="privacy-desc small">{t("securityQuestionsRememberYourAnswers")}</div>
            {input(q1, setQ1, t("question1EGYourPrimarySchool"))}
            {input(a1, setA1, t("answer1"))}
            {input(q2, setQ2, t("question2EGYourFirstPet"))}
            {input(a2, setA2, t("answer2"))}
            <div className="privacy-actions">
              <button className="btn btn-ghost" onClick={onCancel}>{t("setUpLater")}</button>
              <button
                className="btn btn-primary"
                disabled={!password || !q1.trim() || !a1.trim() || !q2.trim() || !a2.trim() || busy}
                onClick={submit}
              >
                {t("settings")}</button>
            </div>
          </>
        )}

        {mode === 'change' && (
          <>
            <div className="privacy-desc">{t("verifyTheOldPasswordThenSetANewOne")}</div>
            {input(oldPassword, setOldPassword, t("oldPassword"))}
            {input(newPassword, setNewPassword, t("newPassword"))}
            <div className="privacy-actions">
              <button className="btn btn-ghost" onClick={onCancel}>{t("cancel")}</button>
              <button
                className="btn btn-primary"
                disabled={!oldPassword || !newPassword || busy}
                onClick={submit}
              >
                {t("edit")}</button>
            </div>
          </>
        )}

        {mode === 'forgot' && (
          <>
            <div className="privacy-desc">{t("answerBothSecurityQuestionsToResetThePassword")}</div>
            {status.questions[0] && <div className="privacy-question">{status.questions[0]}</div>}
            {input(a1, setA1, t("answer1"))}
            {status.questions[1] && <div className="privacy-question">{status.questions[1]}</div>}
            {input(a2, setA2, t("answer2"))}
            {input(newPassword, setNewPassword, t("newPassword"))}
            <div className="privacy-actions">
              <button className="btn btn-ghost" onClick={onCancel}>{t("cancel")}</button>
              <button
                className="btn btn-primary"
                disabled={!a1.trim() || !a2.trim() || !newPassword || busy}
                onClick={submit}
              >
                {t("resetPassword")}</button>
            </div>
          </>
        )}

        {error && <div className="privacy-error">{error}</div>}
      </div>
    </div>
  )
}
