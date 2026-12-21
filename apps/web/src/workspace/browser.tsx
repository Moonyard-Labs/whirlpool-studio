import { render } from 'solid-js/web';
import { ColorModeProvider } from '@kobalte/core';
import { Toaster } from '@/components/ui/sonner';
import '@/index.css';
import { Workspace } from './workspace';

render(
  () => (
    <ColorModeProvider initialColorMode="dark">
      <Workspace />
      <Toaster />
    </ColorModeProvider>
  ),
  document.getElementById('root')!,
);
