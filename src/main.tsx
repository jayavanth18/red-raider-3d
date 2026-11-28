import './polyfills.js'; // must stay first: MapLibre needs these on older Safari
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

(window as unknown as { __rr3dBooted?: boolean }).__rr3dBooted = true;
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
