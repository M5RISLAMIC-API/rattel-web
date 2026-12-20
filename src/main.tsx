import { createRoot } from 'react-dom/client'
import { App } from './App'
import { PlayerProvider } from './state/player'
import { ThemeProvider } from './state/theme'
import { chooseOrigin } from './lib/api'
import { loadCorpus } from './lib/corpus'
import { loadThumbs } from './lib/images'
import './styles/app.css'

// One origin per launch, then failover per call — the app's own behaviour.
chooseOrigin()
void loadThumbs()
void loadCorpus().catch(() => undefined)

const root = document.getElementById('root')
if (!root) throw new Error('no root')
createRoot(root).render(
  <ThemeProvider>
    <PlayerProvider>
      <App />
    </PlayerProvider>
  </ThemeProvider>,
)
