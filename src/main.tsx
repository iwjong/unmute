import { createRoot } from 'react-dom/client';
import { isTauri } from '@tauri-apps/api/core';

// Separate awaits let Vite attach the correct stylesheet to each dynamic import.
async function mount() {
  const root = createRoot(document.getElementById('root')!);
  if (!isTauri()) {
    document.documentElement.lang = 'ko';
    const { default: Live } = await import('./ui/live/Live');
    root.render(<Live />);
  } else if (new URLSearchParams(location.search).get('view') === 'diagnostics') {
    document.title = 'Unmute · Audio diagnostics';
    const { default: Diagnostics } = await import('./ui/diagnostics/Diagnostics');
    root.render(<Diagnostics />);
  } else {
    const { default: Meeting } = await import('./ui/meeting/Meeting');
    root.render(<Meeting />);
  }
}
void mount();
