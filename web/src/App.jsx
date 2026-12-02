import React, { useState } from 'react';
import { useRadarData } from './hooks/useRadarData';
import { PasscodeGate } from './components/PasscodeGate';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { SettingsModal } from './components/SettingsModal';
import { MarketTab } from './components/MarketTab';
import { LaddersTab } from './components/LaddersTab';
import { LhbTab } from './components/LhbTab';
import { SeatsTab } from './components/SeatsTab';
import { LoadingSkeleton } from './components/EmptyState';

export default function App() {
  const [activeTab, setActiveTab] = useState('market');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lockTrigger, setLockTrigger] = useState(0);

  const { data, loading, refreshing, refresh } = useRadarData();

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
                <MarketTab market={data.market} onRetry={refresh} />
              )}
              {activeTab === 'ladders' && (
                <LaddersTab ladders={data.ladders} onRetry={refresh} />
              )}
              {activeTab === 'lhb' && (
                <LhbTab lhb={data.lhb} onRetry={refresh} />
              )}
              {activeTab === 'seats' && (
                <SeatsTab seatsData={data.seats} onRetry={refresh} />
              )}
            </>
          )}
        </main>

        <BottomNav
          activeTab={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          badges={{ lhb: sCount }}
        />

        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          meta={data.meta}
          onLockChanged={() => setLockTrigger((n) => n + 1)}
        />
      </div>
    </PasscodeGate>
  );
}
