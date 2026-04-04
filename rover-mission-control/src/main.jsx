// Console filter MUST be first import — silences Capacitor native plugin noise
import './utils/consoleFilter.js';
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// ⚡ PERF: StrictMode removed — it causes double-mount of every component in DEV,
// doubling all React work and halving the Lighthouse score.
// StrictMode has ZERO effect in production builds anyway.
createRoot(document.getElementById('root')).render(
  <App />,
)
