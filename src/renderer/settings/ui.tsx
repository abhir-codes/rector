// Settings building blocks. Styling for Windows vs macOS lives in styles.css.
import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { Icon } from './icons'

export function Group({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  return (
    <section className="group">
      {(title || note) && (
        <div className="group-head">
          {title && <h2 className="group-title">{title}</h2>}
          {note && <span className="group-note">{note}</span>}
        </div>
      )}
      <div className="group-box">{children}</div>
    </section>
  )
}

interface RowProps {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  control?: ReactNode
  disabled?: boolean
  /** Makes the row open another page and shows a chevron. */
  onOpen?: () => void
  /** Rows without an icon still line up with rows that have one. */
  indent?: boolean
  /** Keeps an empty chevron-sized space so controls line up with linked rows. */
  linkSlot?: boolean
  /** Search target: the row gets id `s-<anchor>`. */
  anchor?: string
  children?: ReactNode
}

export function Row({ icon, title, description, control, disabled, onOpen, indent = true, linkSlot, anchor, children }: RowProps) {
  const id = useId()
  return (
    <div className={`row${disabled ? ' is-disabled' : ''}${onOpen ? ' is-link' : ''}`} id={anchor ? `s-${anchor}` : undefined}>
      <div className="row-main">
        {icon ? <div className="row-icon">{icon}</div> : indent ? <div className="row-icon" /> : null}
        <div className="row-text" id={id}>
          <div className="row-title">{title}</div>
          {description && <div className="row-desc">{description}</div>}
        </div>
        {control && <div className="row-control">{control}</div>}
        {onOpen ? (
          <button type="button" className="row-chevron" onClick={onOpen} aria-label={`Open ${typeof title === 'string' ? title : 'settings'}`}>
            <Icon.Chevron />
          </button>
        ) : (
          linkSlot && <span className="row-chevron" aria-hidden="true" />
        )}
      </div>
      {children}
    </div>
  )
}

export function TextField({
  value,
  onCommit,
  label,
  maxLength,
  placeholder
}: {
  value: string
  /** Called on Enter or when the field loses focus, so half-typed text is never saved. */
  onCommit: (v: string) => void
  label: string
  maxLength?: number
  placeholder?: string
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = (): void => {
    if (draft.trim() === value) return setDraft(value)
    onCommit(draft)
  }
  return (
    <input
      className="textfield"
      type="text"
      aria-label={label}
      value={draft}
      maxLength={maxLength}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(value)
          e.currentTarget.blur()
        }
      }}
    />
  )
}

/** A small modal question. Escape or the backdrop cancels. */
export function Dialog({
  title,
  children,
  actions,
  onCancel
}: {
  title: string
  children: ReactNode
  actions: ReactNode
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div className="dialog-body">
        <h2 className="dialog-title">{title}</h2>
        <div className="dialog-text">{children}</div>
      </div>
      <div className="dialog-actions">{actions}</div>
    </dialog>
  )
}

export function Toggle({
  checked,
  onChange,
  disabled,
  label,
  offText = 'Off',
  onText = 'On'
}: {
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  label: string
  offText?: string
  onText?: string
}) {
  return (
    <span className="toggle-wrap">
      <span className="toggle-text" aria-hidden="true">
        {checked ? onText : offText}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className="toggle"
        onClick={() => onChange(!checked)}
      >
        <span className="toggle-knob" />
      </button>
    </span>
  )
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled
}: {
  value: T
  options: ReadonlyArray<{ value: T; label: string }>
  onChange: (v: T) => void
  label: string
  disabled?: boolean
}) {
  return (
    <select
      className="select"
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Slider({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  label
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  label: string
}) {
  const fill = ((value - min) / (max - min)) * 100
  return (
    <input
      type="range"
      className="slider"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ '--fill': `${fill}%` } as CSSProperties}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  )
}

export function Button({
  children,
  onClick,
  accent,
  disabled
}: {
  children: ReactNode
  onClick: () => void
  accent?: boolean
  disabled?: boolean
}) {
  return (
    <button type="button" className={`button${accent ? ' is-accent' : ''}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}

export function InfoBar({
  kind = 'info',
  children,
  action
}: {
  kind?: 'info' | 'warning' | 'error'
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className={`infobar is-${kind}`} role={kind === 'info' ? 'status' : 'alert'}>
      <span className="infobar-icon">
        {kind === 'info' ? <Icon.Info /> : kind === 'warning' ? <Icon.Warning /> : <Icon.Error />}
      </span>
      <div className="infobar-text">{children}</div>
      {action}
    </div>
  )
}

export function Radio<T extends string>({
  name,
  value,
  checked,
  onChange,
  title,
  description,
  disabled
}: {
  name: string
  value: T
  checked: boolean
  onChange: (v: T) => void
  title: string
  description: string
  disabled?: boolean
}) {
  return (
    <label className={`radio${disabled ? ' is-disabled' : ''}`}>
      <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={() => onChange(value)} />
      <span className="radio-dot" aria-hidden="true" />
      <span className="radio-text">
        <span className="row-title">{title}</span>
        <span className="row-desc">{description}</span>
      </span>
    </label>
  )
}

export function PageHeader({ title, description, parent }: { title: string; description?: string; parent?: { title: string; onOpen: () => void } }) {
  return (
    <header className="page-header">
      <h1 className="page-title">
        {parent && (
          <>
            <button type="button" className="crumb" onClick={parent.onOpen}>
              {parent.title}
            </button>
            <span className="crumb-sep" aria-hidden="true">
              <Icon.Chevron />
            </span>
          </>
        )}
        {title}
      </h1>
      {description && <p className="page-desc">{description}</p>}
    </header>
  )
}

/** Rector's ring, as in the tray and menu bar. */
export function AppMark({ small, tiny }: { small?: boolean; tiny?: boolean }) {
  return (
    <span className={`app-mark${small ? ' is-small' : ''}${tiny ? ' is-tiny' : ''}`} aria-hidden="true">
      <span className="app-mark-ring" />
    </span>
  )
}
