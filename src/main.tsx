import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles/wds.css';
import './styles/app.css';
import { Shell } from './components/Shell.tsx';
import Overview from './pages/Overview.tsx';
import Arrivals from './pages/Arrivals.tsx';
import MarketEsim from './pages/MarketEsim.tsx';
import DomesticEsim from './pages/DomesticEsim.tsx';

function Market() {
  const { market } = useParams();
  if (market !== 'jp' && market !== 'us') return <Navigate to="/" replace />;
  return <MarketEsim key={market} market={market} />; // key: fresh state per market
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <Shell>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/arrivals" element={<Arrivals />} />
          <Route path="/market/:market" element={<Market />} />
          <Route path="/domestic" element={<DomesticEsim />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </HashRouter>
  </StrictMode>,
);
