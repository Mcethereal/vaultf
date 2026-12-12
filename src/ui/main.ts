import './styles/app.css';
import { renderApp } from './app.js';

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('app')!;
  renderApp(root);
});
