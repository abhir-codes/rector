// The settings window: sidebar with search and pages. Rector itself runs in the background.
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { activeControls, isWaiting, needsCamera, usesCamera, usesVoice } from '@shared/settings'
import { words } from './copy'
import { Icon } from './icons'
import { PAGE_IDS, type PageId, type PageProps, pageTitle, searchSettings } from './nav'
import { ControlsPage } from './pages/ControlsPage'
import { GeneralPage } from './pages/GeneralPage'
import { HelpPage } from './pages/HelpPage'
import { HandMousePage } from './pages/HandMousePage'
import { HeadFacePage } from './pages/HeadFacePage'
import { PrivacyPage } from './pages/PrivacyPage'
import { VoicePage } from './pages/VoicePage'
import { AppMark } from './ui'
import { useRector } from './use-rector'
import { Welcome } from './Welcome'

const NAV_ICONS: Record<PageId, () => ReactNode> = {
  controls: () => <Icon.Sliders size={16} />,
  handMouse: () => <Icon.Hand size={16} />,
  headFace: () => <Icon.Head size={16} />,
  voice: () => <Icon.Mic size={16} />,
  privacy: () => <Icon.Shield size={16} />,
  general: () => <Icon.Gear size={16} />,
  help: () => <Icon.Help size={16} />
}

interface Location {
  page: PageId
  /** Row to scroll to after a search. */
  anchor?: string
  /** Changes on every navigation so the same search result can be picked twice. */
  key: number
}

export function App() {
  const mac = window.rector.platform === 'darwin'
  const w = words(window.rector.platform)
  const { settings, info, status, voice, save } = useRector()

  const [history, setHistory] = useState<{ stack: Location[]; index: number }>({
    stack: [{ page: 'controls', key: 0 }],
    index: 0
  })
  const here = history.stack[history.index]!
  const [query, setQuery] = useState('')
  /** The welcome, opened again from How to use. */
  const [replaying, setReplaying] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLElement>(null)

  const go = useCallback((page: PageId, anchor?: string) => {
    setHistory(({ stack, index }) => {
      const next = { page, anchor, key: Date.now() }
      return { stack: [...stack.slice(0, index + 1), next], index: index + 1 }
    })
  }, [])

  const back = (): void => setHistory((h) => ({ ...h, index: Math.max(0, h.index - 1) }))
  const forward = (): void => setHistory((h) => ({ ...h, index: Math.min(h.stack.length - 1, h.index + 1) }))

  // New page: start at the top, or at the row a search pointed to.
  useLayoutEffect(() => {
    const content = contentRef.current
    if (!content) return
    if (!here.anchor) {
      content.scrollTop = 0
      return
    }
    const row = document.getElementById(`s-${here.anchor}`)
    if (!row) return
    row.scrollIntoView({ block: 'center' })
    row.classList.remove('is-found')
    void row.offsetWidth // restart the highlight animation
    row.classList.add('is-found')
  }, [here.key, here.anchor, settings !== null])

  // Ctrl+F / Cmd+F finds a setting.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((mac ? e.metaKey : e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mac])

  const results = useMemo(() => searchSettings(query, mac), [query, mac])
  const searching = query.trim().length > 0

  const pick = (page: PageId, anchor?: string): void => {
    setQuery('')
    go(page, anchor)
  }

  const showWelcome = useCallback(() => setReplaying(true), [])
  const page = settings && (
    <PageView page={here.page} props={{ settings, save, info, status, voice, words: w, mac, go, showWelcome }} />
  )

  if (settings && (!settings.general.welcomeDone || replaying)) {
    const finish = (): void => {
      if (!settings.general.welcomeDone) save({ ...settings, general: { ...settings.general, welcomeDone: true } })
      setReplaying(false)
      go('help')
    }
    return (
      <Welcome
        settings={settings}
        save={save}
        info={info}
        status={status}
        voice={voice}
        words={w}
        mac={mac}
        firstRun={!settings.general.welcomeDone}
        onDone={finish}
      />
    )
  }

  const search = (
    <div className="search" role="search">
      <input
        ref={searchRef}
        type="search"
        className="search-input"
        placeholder={mac ? 'Search' : 'Find a setting'}
        aria-label="Find a setting"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setQuery('')
          if (e.key === 'Enter' && results[0]) pick(results[0].page, results[0].anchor)
        }}
      />
      <span className="search-icon" aria-hidden="true">
        <Icon.Search size={mac ? 14 : 16} />
      </span>
    </div>
  )

  const identity = (
    <div className="identity">
      <AppMark />
      <div className="identity-text">
        <div className="identity-name">Rector</div>
        <RunState settings={settings} status={status} voice={voice} info={info} trayWord={w.tray} />
      </div>
    </div>
  )

  const nav = searching ? (
    <div className="results" aria-live="polite">
      {results.length === 0 ? (
        <p className="results-empty">No settings match “{query.trim()}”.</p>
      ) : (
        results.map((r) => (
          <button type="button" key={`${r.page}-${r.title}`} className="nav-item result" onClick={() => pick(r.page, r.anchor)}>
            <span className="nav-icon">{NAV_ICONS[r.page]()}</span>
            <span className="result-text">
              <span className="result-title">{r.title}</span>
              <span className="result-page">{pageTitle(r.page, mac)}</span>
            </span>
          </button>
        ))
      )}
    </div>
  ) : (
    <nav className="nav" aria-label="Settings pages">
      {PAGE_IDS.map((id) => (
        <button
          type="button"
          key={id}
          className="nav-item"
          aria-current={here.page === id ? 'page' : undefined}
          onClick={() => here.page !== id && go(id)}
        >
          <span className="nav-icon">{NAV_ICONS[id]()}</span>
          <span>{pageTitle(id, mac)}</span>
        </button>
      ))}
    </nav>
  )

  return (
    <div className="app">
      {!mac && (
        <header className="titlebar">
          <AppMark small />
          <span className="titlebar-text">Rector Settings</span>
        </header>
      )}
      <aside className="sidebar">
        {mac && <div className="sidebar-drag" />}
        {mac ? (
          <>
            {search}
            {identity}
          </>
        ) : (
          <>
            {identity}
            {search}
          </>
        )}
        {nav}
      </aside>
      <main className="content" ref={contentRef}>
        {mac && (
          <div className="toolbar">
            <div className="toolbar-nav">
              <button type="button" className="toolbar-button" aria-label="Back" disabled={history.index === 0} onClick={back}>
                <span className="flip">
                  <Icon.Chevron />
                </span>
              </button>
              <button
                type="button"
                className="toolbar-button"
                aria-label="Forward"
                disabled={history.index >= history.stack.length - 1}
                onClick={forward}
              >
                <Icon.Chevron />
              </button>
            </div>
            <div className="toolbar-title">{pageTitle(here.page, mac)}</div>
          </div>
        )}
        <div className="page">{page}</div>
      </main>
    </div>
  )
}

function PageView({ page, props }: { page: PageId; props: PageProps }) {
  switch (page) {
    case 'controls':
      return <ControlsPage {...props} />
    case 'handMouse':
      return <HandMousePage {...props} />
    case 'headFace':
      return <HeadFacePage {...props} />
    case 'voice':
      return <VoicePage {...props} />
    case 'privacy':
      return <PrivacyPage {...props} />
    case 'general':
      return <GeneralPage {...props} />
    case 'help':
      return <HelpPage {...props} />
  }
}

/** One honest line under the app name about what Rector is doing right now. */
function RunState({
  settings,
  status,
  voice,
  info,
  trayWord
}: {
  settings: PageProps['settings'] | null
  status: PageProps['status']
  voice: PageProps['voice']
  info: PageProps['info']
  trayWord: string
}) {
  if (!settings) return <div className="run-state">&nbsp;</div>

  let tone: 'ok' | 'idle' | 'bad' = 'ok'
  let text = trayWord === 'menu bar' ? 'Running in the menu bar' : 'Running in the background'

  const active = activeControls(settings)
  if (active.length === 0) {
    tone = 'idle'
    text = 'No controls turned on'
  } else if (info?.paused) {
    tone = 'idle'
    text = info.pausedUntil
      ? `Paused until ${new Date(info.pausedUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : 'Paused'
  } else if (active.every((id) => isWaiting(settings, id))) {
    tone = 'idle'
    const cam = !settings.general.cameraOn && usesCamera(settings)
    const mic = !settings.general.microphoneOn && usesVoice(settings)
    text = cam && mic ? 'Camera and microphone are off' : cam ? 'Camera is off' : 'Microphone is off'
  } else if (
    info?.driverError ||
    info?.accessibilityGranted === false ||
    (info?.cameraGranted === false && needsCamera(settings)) ||
    status.state === 'error' ||
    voice.state === 'error'
  ) {
    tone = 'bad'
    text = 'Needs attention'
  } else if (status.state === 'paused') {
    tone = 'idle'
    text = 'Paused. Open your hand to continue'
  } else if (status.state === 'starting') {
    tone = 'idle'
    text = 'Starting the camera…'
  } else if (voice.state === 'loading') {
    tone = 'idle'
    text = 'Starting voice…'
  }

  return (
    <div className={`run-state is-${tone}`}>
      <span className="run-dot" aria-hidden="true" />
      <span>{text}</span>
    </div>
  )
}
