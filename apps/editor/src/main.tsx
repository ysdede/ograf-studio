import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-ext-400.css';
import '@fontsource/nunito/vietnamese-400.css';
import './index.css';
import App from './App.tsx';
import { initializeEditorSession } from './state/editorStartup';
import { useProjectStore } from './state/projectStore';
import { registerWebcamPreviewAdapter, stopWebcamPreview } from './state/webcamPreview';
import {
  registerRendererPluginPolicy,
  useRendererPluginSettingsStore,
} from './state/pluginSettingsStore';

registerRendererPluginPolicy();
void useRendererPluginSettingsStore.getState().initialize();
registerWebcamPreviewAdapter();
useProjectStore.subscribe((next, previous) => {
  if (next.project.id !== previous.project.id) stopWebcamPreview();
});
const root = createRoot(document.getElementById('root')!);
const renderApp = () =>
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
void initializeEditorSession().then(renderApp, renderApp);
