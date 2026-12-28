import '@fontsource/chakra-petch/400.css';
import '@fontsource/chakra-petch/600.css';
import './ui/styles.css';
import { createRoot } from 'react-dom/client';
import { AudioDirector } from './audio/AudioDirector';
import { createBuffers } from './audio/mixer';
import { GameClient } from './app/GameClient';
import { CameraDirector } from './app/CameraDirector';
import { InputController } from './input/InputController';
import { GroundRenderer } from './scene/GroundRenderer';
import { App } from './ui/App';

async function boot(): Promise<void> {
  const loading = document.getElementById('loading')!;
  const label = loading.querySelector('span')!;
  const bar = loading.querySelector('i')!;
  try {
    const client = new GameClient();
    const view = new GroundRenderer(client, document.getElementById('game')!);
    await view.load((text, fraction) => {
      label.textContent = text;
      bar.style.transform = `scaleX(${fraction})`;
    });
    label.textContent = 'Tuning radios';
    await new Promise((r) => setTimeout(r));
    const audio = new AudioDirector(client, view.rig.camera, createBuffers());
    const director = new CameraDirector(client, view.rig);
    const input = new InputController(client, view);
    createRoot(document.getElementById('hud')!).render(<App client={client} />);
    let quality = client.quality;
    client.subscribe(() => {
      if (client.quality === quality) return;
      quality = client.quality;
      view.applyQuality();
    });

    let last = performance.now();
    const loop = (now: number): void => {
      requestAnimationFrame(loop);
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      client.update(dt);
      director.update(dt);
      input.update(dt);
      view.frame(dt);
      audio.update(dt, view.rig.distance);
    };
    requestAnimationFrame(loop);
    loading.classList.add('done');
    setTimeout(() => loading.remove(), 1200);
    if (import.meta.env.DEV) Object.assign(window, { dominion: { client, view, audio } });
  } catch (error) {
    console.error(error);
    loading.classList.add('failed');
    label.textContent = 'The 3D view could not start. This game needs a browser with WebGL 2 and hardware acceleration turned on.';
  }
}

void boot();
