import { useState } from 'react'
import AppShell from './components/layout/AppShell.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Backlog from './pages/Backlog.jsx'
import University from './pages/University.jsx'
import Analytics from './pages/Analytics.jsx'

// icon: 24x24 SVG çizgi yolu (path). Menü bileşenleri bunu çizer.
const NAV_ITEMS = [
  { key: 'dashboard', label: 'Ana Panel', icon: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', Page: Dashboard },
  { key: 'backlog', label: 'Bekleyenler', icon: 'M4 6h16M4 12h16M4 18h10', Page: Backlog },
  { key: 'university', label: 'Üniversite', icon: 'M12 4L2 9l10 5 10-5-10-5zM6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5', Page: University },
  { key: 'analytics', label: 'İstatistik', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2', Page: Analytics },
]

export default function App() {
  const [current, setCurrent] = useState('dashboard')
  const { Page } = NAV_ITEMS.find((i) => i.key === current)

  // onNavigate: sayfaların başka sekmeye yönlendirme yapabilmesi için (ör. Backlog -> Ana Panel).
  return (
    <AppShell items={NAV_ITEMS} current={current} onNavigate={setCurrent}>
      <Page onNavigate={setCurrent} />
    </AppShell>
  )
}
