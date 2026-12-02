import React, { useState, useEffect } from 'react';
import { useRadarData } from './hooks/useRadarData';
import { useWatchlist } from './hooks/useWatchlist';
import { PasscodeGate } from './components/PasscodeGate';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { SettingsModal } from './components/SettingsModal';
import { KlineModal } from './components/KlineModal';
import { MarketTab } from './components/MarketTab';
import { LaddersTab } from './components/LaddersTab';
import { LhbTab } from './components/LhbTab';
import { NewsTab } from './components/NewsTab';
import { WatchlistTab } from './components/WatchlistTab';
import { LoadingSkeleton } from './components/EmptyState';

export default function App() {
  const [activeTab, setActiveTab] = useState('market');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lockTrigger, setLockTrigger] = useState(0);
  const [selectedStock, setSelectedStock] = useState(null);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPromptEvent) return;
    try {
      await installPromptEvent.prompt();
      await installPromptEvent.userChoice;
    } catch {
      // Ignore prompt errors
    } finally {
      setInstallPromptEvent(null);
    }
  };

  const { data, loading, refreshing, refresh } = useRadarData();
  const {
    watchlist,
    isWatchlisted,
    addWatchlist,
    addManyWatchlist,
    removeWatchlist,
    toggleWatchlist,
  } = useWatchlist();

  const tradeDateFallback =
    data.market?.trade_date ||
    data.ladders?.trade_date ||
    data.lhb?.trade_date ||
    null;

  const sCount =
    data.lhb?.summary?.s_count ??
    (Array.isArray(data.lhb?.items)
      ? data.lhb.items.filter(
          (i) => String(i.grade || '').toUpperCase() === 'S'
        ).length
      : 0);

  const goTab = (tab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <PasscodeGate lockTrigger={lockTrigger}>
      <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col">
        <Header
          meta={data.meta}
          tradeDateFallback={tradeDateFallback}
          refreshing={refreshing}
          onRefresh={refresh}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="flex-1 w-full max-w-lg mx-auto px-3.5 pt-3 pb-24">
          {loading ? (
            <LoadingSkeleton />
          ) : (
            <>
              {activeTab === 'market' && (
                <MarketTab
                  market={data.market}
                  news={data.news}
                  onRetry={refresh}
                  isWatchlisted={isWatchlisted}
                  onToggleWatchlist={toggleWatchlist}
                  onOpenKline={setSelectedStock}
                  onGoNews={() => goTab('news')}
                />
              )}
              {activeTab === 'ladders' && (
                <LaddersTab
                  ladders={data.ladders}
                  onRetry={refresh}
                  isWatchlisted={isWatchlisted}
                  onToggleWatchlist={toggleWatchlist}
                  onOpenKline={setSelectedStock}
                />
              )}
              {activeTab === 'lhb' && (
                <LhbTab
                  lhb={data.lhb}
                  onRetry={refresh}
                  isWatchlisted={isWatchlisted}
                  onToggleWatchlist={toggleWatchlist}
                  onOpenKline={setSelectedStock}
                />
              )}
              {activeTab === 'news' && (
                <NewsTab news={data.news} onRetry={refresh} />
              )}
              {activeTab === 'watchlist' && (
                <WatchlistTab
                  watchlist={watchlist}
                  data={data}
                  onAdd={addWatchlist}
                  onAddMany={addManyWatchlist}
                  onRemove={removeWatchlist}
                  onOpenKline={setSelectedStock}
                />
              )}
            </>
          )}
        </main>

        <BottomNav
          activeTab={activeTab}
          onChange={goTab}
          badges={{ lhb: sCount, watchlist: watchlist.length }}
        />

        <KlineModal
          stock={selectedStock}
          klinesData={data.klines}
          isWatchlisted={isWatchlisted}
          onToggleWatchlist={toggleWatchlist}
          onClose={() => setSelectedStock(null)}
        />

        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          meta={data.meta}
          onLockChanged={() => setLockTrigger((n) => n + 1)}
          canInstallPwa={Boolean(installPromptEvent)}
          onInstallPwa={handleInstallPwa}
        />
      </div>
    </PasscodeGate>
  );
}
