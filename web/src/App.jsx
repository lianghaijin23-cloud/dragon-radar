import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRadarData } from './hooks/useRadarData';
import { useWatchlist } from './hooks/useWatchlist';
import { PasscodeGate } from './components/PasscodeGate';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { SettingsModal } from './components/SettingsModal';
import { SectorModal } from './components/SectorModal';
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
  const [selectedSector, setSelectedSector] = useState(null);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);

  const klineOpenRef = useRef(false);
  const sectorOpenRef = useRef(false);
  const settingsOpenRef = useRef(false);
  klineOpenRef.current = Boolean(selectedStock);
  sectorOpenRef.current = Boolean(selectedSector);
  settingsOpenRef.current = settingsOpen;

  const openKline = useCallback((stock) => {
    if (!stock) return;
    if (typeof window !== 'undefined' && window.history) {
      if (!klineOpenRef.current) {
        window.history.pushState(
          { dragonModal: 'kline', code: stock.code || '' },
          ''
        );
      } else {
        window.history.replaceState(
          { dragonModal: 'kline', code: stock.code || '' },
          ''
        );
      }
    }
    setSelectedStock(stock);
  }, []);

  const closeKline = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      window.history?.state?.dragonModal === 'kline'
    ) {
      window.history.back();
      return;
    }
    setSelectedStock(null);
  }, []);

  const openSector = useCallback((sector) => {
    if (!sector) return;
    if (typeof window !== 'undefined' && window.history) {
      if (!sectorOpenRef.current) {
        window.history.pushState(
          { dragonModal: 'sector', code: sector.code || '' },
          ''
        );
      } else {
        window.history.replaceState(
          { dragonModal: 'sector', code: sector.code || '' },
          ''
        );
      }
    }
    setSelectedSector(sector);
  }, []);

  const closeSector = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      window.history?.state?.dragonModal === 'sector'
    ) {
      window.history.back();
      return;
    }
    setSelectedSector(null);
  }, []);

  const openSettings = useCallback(() => {
    if (typeof window !== 'undefined' && window.history) {
      if (!settingsOpenRef.current) {
        window.history.pushState({ dragonModal: 'settings' }, '');
      }
    }
    setSettingsOpen(true);
  }, []);

  const closeSettings = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      window.history?.state?.dragonModal === 'settings'
    ) {
      window.history.back();
      return;
    }
    setSettingsOpen(false);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      if (klineOpenRef.current) {
        setSelectedStock(null);
      } else if (sectorOpenRef.current) {
        setSelectedSector(null);
      } else if (settingsOpenRef.current) {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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

  const {
    data,
    liveQuotes,
    isLiveOverlay,
    liveUpdatedAt,
    liveTradeDate,
    refreshNotice,
    loading,
    refreshing,
    refresh,
  } = useRadarData();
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
          isLiveOverlay={isLiveOverlay}
          liveUpdatedAt={liveUpdatedAt}
          liveTradeDate={liveTradeDate}
          refreshNotice={refreshNotice}
          refreshing={refreshing}
          onRefresh={refresh}
          onOpenSettings={openSettings}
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
                  onOpenKline={openKline}
                  onSelectSector={openSector}
                  onGoNews={() => goTab('news')}
                />
              )}
              {activeTab === 'ladders' && (
                <LaddersTab
                  ladders={data.ladders}
                  stockProfiles={data.stockProfiles}
                  themeEtfs={data.themeEtfs}
                  liveQuotes={liveQuotes}
                  onRetry={refresh}
                  isWatchlisted={isWatchlisted}
                  onToggleWatchlist={toggleWatchlist}
                  onOpenKline={openKline}
                />
              )}
              {activeTab === 'lhb' && (
                <LhbTab
                  lhb={data.lhb}
                  liveQuotes={liveQuotes}
                  stockProfiles={data.stockProfiles}
                  onRetry={refresh}
                  isWatchlisted={isWatchlisted}
                  onToggleWatchlist={toggleWatchlist}
                  onOpenKline={openKline}
                />
              )}
              {activeTab === 'news' && (
                <NewsTab news={data.news} onRetry={refresh} />
              )}
              {activeTab === 'watchlist' && (
                <WatchlistTab
                  watchlist={watchlist}
                  data={data}
                  liveQuotes={liveQuotes}
                  onAdd={addWatchlist}
                  onAddMany={addManyWatchlist}
                  onRemove={removeWatchlist}
                  onOpenKline={openKline}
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

        <SectorModal
          sector={selectedSector}
          stockProfiles={data.stockProfiles}
          isWatchlisted={isWatchlisted}
          onToggleWatchlist={toggleWatchlist}
          onOpenKline={openKline}
          onClose={closeSector}
        />

        <KlineModal
          stock={selectedStock}
          klinesData={data.klines}
          isWatchlisted={isWatchlisted}
          onToggleWatchlist={toggleWatchlist}
          onClose={closeKline}
        />

        <SettingsModal
          open={settingsOpen}
          onClose={closeSettings}
          meta={data.meta}
          onLockChanged={() => setLockTrigger((n) => n + 1)}
          canInstallPwa={Boolean(installPromptEvent)}
          onInstallPwa={handleInstallPwa}
        />
      </div>
    </PasscodeGate>
  );
}
