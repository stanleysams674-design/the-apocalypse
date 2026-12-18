import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register offline service worker so the full single-player game runs without internet
if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Fail gracefully if service worker registration is blocked by browser privacy settings
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
