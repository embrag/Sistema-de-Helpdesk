import { brandForHostname } from './lib/tenants';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ThemeProvider } from './context/ThemeContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <App />
  </ThemeProvider>
);

const brand = brandForHostname();
document.title = brand.name === 'Helpdesk' ? brand.name : 'Helpdesk • ' + brand.name;
const icon = document.createElement('link');
icon.rel = 'icon';
icon.href = brand.logoUrlLight || brand.logoUrl || 'data:,';
document.head.append(icon);
