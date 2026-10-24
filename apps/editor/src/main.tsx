import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-ext-400.css';
import '@fontsource/nunito/vietnamese-400.css';
// Italic face for the few italic UI labels; the app disables synthetic italics.
import '@fontsource/nunito/latin-400-italic.css';
import '@fontsource/nunito/latin-ext-400-italic.css';
import './index.css';
import App from './App.tsx';
import { initializeEditorSession } from './state/editorStartup';
import { initializeStandaloneWorkspacePreferences } from './state/standaloneWorkspacePreferences';
import { initializeDataConnectionRuntime } from './state/dataConnectionRuntime';
import { useProjectStore } from './state/projectStore';
import { registerWebcamPreviewAdapter, stopWebcamPreview } from './state/webcamPreview';
import {
  registerRendererPluginPolicy,
  useRendererPluginSettingsStore,
} from './state/pluginSettingsStore';

registerRendererPluginPolicy();
const pluginsReady = useRendererPluginSettingsStore.getState().initialize();
registerWebcamPreviewAdapter();
useProjectStore.subscribe((next, previous) => {
  if (next.project.id !== previous.project.id) stopWebcamPreview();
});
const root = createRoot(document.getElementById('root')!);
const renderApp = () => {
  initializeDataConnectionRuntime();
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};
void Promise.all([
  initializeEditorSession(),
  initializeStandaloneWorkspacePreferences(),
  pluginsReady,
]).then(renderApp, renderApp);
