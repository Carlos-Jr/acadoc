import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'mathlive';
import 'mathlive/static.css';
import 'katex/dist/katex.min.css';
import './styles/tokens.css';
import './styles/global.css';
import './styles/editor.css';
import './styles/code-theme.css';
import './styles/sidebar.css';
import './styles/dialogs.css';
import './styles/pages.css';
import './styles/presence.css';
import { App } from './App';

const container = document.getElementById('root');
if (!container) throw new Error('Elemento #root não encontrado.');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
