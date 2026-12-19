import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import {
  BarChart3,
  CalendarCheck2,
  CheckSquare,
  GraduationCap,
  Home,
  NotebookPen,
  Repeat,
  Settings as SettingsIcon,
  Target,
  Zap,
} from 'lucide-react'
import AppShell from './components/layout/AppShell.jsx'
import PageErrorBoundary from './components/common/PageErrorBoundary.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Tasks from './pages/Tasks.jsx'
import { attachCapacitorBackHandler, pushBackEntry } from './utils/backStack.js'

// Recharts (Analytics) ve ikincil modüller ayrı lazy chunk olarak yüklenir;
// ilk açılış paketi küçük kalır ve Workbox tüm parçaları çevrimdışı önbelleğe alır.
const DailyLife = lazy(() => import('./pages/DailyLife.jsx'))
const Goals = lazy(() => import('./pages/Goals.jsx'))
const Habits = lazy(() => import('./pages/Habits.jsx'))
const TakingAction = lazy(() => import('./pages/TakingAction.jsx'))
const Notes = lazy(() => import('./pages/Notes.jsx'))
const University = lazy(() => import('./pages/University.jsx'))
const Analytics = lazy(() => import('./pages/Analytics.jsx'))
const Settings = lazy(() => import('./pages/Settings.jsx'))

const HOME_KEY = 'dashboard'

const NAV_ITEMS = [
  { key: 'dashboard', label: 'Ana Panel', shortLabel: 'Panel', group: 'core', Icon: Home, Page: Dashboard },
  { key: 'daily', label: 'Günlük Yaşam', shortLabel: 'Günlük', group: 'core', Icon: CalendarCheck2, Page: DailyLife },
  { key: 'tasks', label: 'Görevler', shortLabel: 'Görevler', group: 'core', Icon: CheckSquare, Page: Tasks },
  { key: 'goals', label: 'Hedefler', shortLabel: 'Hedefler', group: 'growth', Icon: Target, Page: Goals },
  { key: 'habits', label: 'Alışkanlıklar', shortLabel: 'Alışkanlık', group: 'growth', Icon: Repeat, Page: Habits },
  { key: 'actions', label: 'Harekete Geç', shortLabel: 'Adımlar', group: 'growth', Icon: Zap, Page: TakingAction },
  { key: 'notes', label: 'Notlar ve Fikirler', shortLabel: 'Notlar', group: 'knowledge', Icon: NotebookPen, Page: Notes },
  { key: 'university', label: 'Üniversite', shortLabel: 'Üniversite', group: 'knowledge', Icon: GraduationCap, Page: University },
  { key: 'analytics', label: 'İstatistik', shortLabel: 'İstatistik', group: 'knowledge', Icon: BarChart3, Page: Analytics },
  { key: 'settings', label: 'Ayarlar ve Yedekleme', shortLabel: 'Ayarlar', group: 'system', Icon: SettingsIcon, Page: Settings },
]

function PageFallback() {
  return (
    <p role="status" className="text-sm text-ink-soft">
      Yükleniyor…
    </p>
  )
}

export default function App() {
  const [route, setRoute] = useState({ key: HOME_KEY, params: {}, seq: 0 })
  // Geri yükleme sonrası artırılır: sayfa ağacı yeniden kurulur, eski yerel filtre/taslak kalmaz.
  const [dataVersion, setDataVersion] = useState(0)
  const releaseTabEntryRef = useRef(null)
  const routeKeyRef = useRef(HOME_KEY)

  useEffect(() => {
    attachCapacitorBackHandler()
  }, [])

  useEffect(() => {
    routeKeyRef.current = route.key
  }, [route.key])

  const navigate = useCallback((key, params = {}) => {
    const valid = NAV_ITEMS.some((i) => i.key === key)
    if (!valid) return

    const prevKey = routeKeyRef.current
    routeKeyRef.current = key

    if (key === HOME_KEY) {
      const release = releaseTabEntryRef.current
      releaseTabEntryRef.current = null
      release?.()
    } else if (!releaseTabEntryRef.current) {
      releaseTabEntryRef.current = pushBackEntry(() => {
        releaseTabEntryRef.current = null
        routeKeyRef.current = HOME_KEY
        setRoute((r) => ({ key: HOME_KEY, params: {}, seq: r.seq + 1 }))
      })
    }

    if (key !== prevKey || Object.keys(params).length > 0) {
      setRoute((r) => ({ key, params, seq: r.seq + 1 }))
    }
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route.key])

  const handleDataRestored = useCallback(() => setDataVersion((v) => v + 1), [])

  const { Page } = NAV_ITEMS.find((i) => i.key === route.key) ?? NAV_ITEMS[0]
  // Ayarlar sayfası içinden geri yükleme yapıldığında başarı bildirimi kaybolmasın diye
  // yalnızca diğer veri görünümleri dataVersion ile yeniden kurulur.
  const pageKey =
    route.key === 'settings'
      ? `${route.key}-${route.seq}`
      : `${route.key}-${route.seq}-${dataVersion}`

  return (
    <AppShell
      items={NAV_ITEMS}
      current={route.key}
      onNavigate={navigate}
      onDataRestored={handleDataRestored}
    >
      <PageErrorBoundary resetKey={pageKey}>
        <Suspense fallback={<PageFallback />}>
          <Page
            key={pageKey}
            onNavigate={navigate}
            onDataRestored={handleDataRestored}
            initialDate={route.params?.date ?? null}
            initialGoalId={route.params?.goalId ?? null}
          />
        </Suspense>
      </PageErrorBoundary>
    </AppShell>
  )
}
