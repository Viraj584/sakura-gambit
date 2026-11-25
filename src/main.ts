import '@fontsource/zen-dots/latin-400.css';
import '@fontsource/m-plus-rounded-1c/latin-400.css';
import '@fontsource/m-plus-rounded-1c/latin-700.css';
import './styles/game.css';
import { mountApp } from './app';

mountApp();
if (import.meta.env.PROD && import.meta.env.MODE !== 'single' && location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Offline cache unavailable', error));
  });
}
