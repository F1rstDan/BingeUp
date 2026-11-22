import { createRoot } from 'react-dom/client';
import 'animal-island-ui/style';
import '@/ui/styles/base.css';
import '@/ui/overlay/word-summary.css';
import '@/ui/speech/speech-controls.css';
import { DictionaryApp } from '@/ui/dictionary/DictionaryApp';
import './dictionary-detail.css';
import './dictionary.css';

const container = document.getElementById('app');
if (container) {
  createRoot(container).render(<DictionaryApp />);
}
