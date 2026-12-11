import '@cn/design/tokens.css'
import '@cn/design/themes.css'
import '@cn/design/wall.css'
import '@cn/design/toast.css'
import './feeds.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { boot } from './store'

void boot().then(() => createRoot(document.getElementById('root')!).render(<App />))
