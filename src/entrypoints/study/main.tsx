import { createRoot } from 'react-dom/client';
import 'animal-island-ui/style';
import '@/ui/styles/base.css';
import { StudyApp } from '@/ui/study/StudyApp';
import './study.css';

const container = document.getElementById('app');
if (container) {
  createRoot(container).render(<StudyApp />);
}
