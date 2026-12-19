import './ui/ui.css';
import { App } from './app/App';
import { initPwa } from './platform/pwa';

const canvas = document.getElementById('game') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui') as HTMLElement | null;
if (!canvas || !uiRoot) {
  throw new Error('Missing #game canvas or #ui container');
}

initPwa(uiRoot);
const app = new App(canvas, uiRoot);
app.start();
