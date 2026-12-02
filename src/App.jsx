import React, { useCallback, useState } from 'react';
import {
  loadPilotRecord,
  loadSettings,
  recordSortieResult,
  saveSettings,
} from './utils/storage';
import ErrorBoundary from './components/ErrorBoundary';
import Navbar from './components/website/Navbar';
import HeroSection from './components/website/HeroSection';
import MissionsSection from './components/website/MissionsSection';
import HangarSection from './components/website/HangarSection';
import ArsenalSection from './components/website/ArsenalSection';
import PilotRecordSection from './components/website/PilotRecordSection';
import FaqSection from './components/website/FaqSection';
import Footer from './components/website/Footer';
import GameView from './components/game/GameView';

export default function App() {
  const [view, setView] = useState('website'); // 'website' | 'playing'
  const [settings, setSettings] = useState(() => loadSettings());
  const [record, setRecord] = useState(() => loadPilotRecord());
  const [highScoreBeforeSortie, setHighScoreBeforeSortie] = useState(() => loadPilotRecord().highScore);

  const handleUpdateSettings = useCallback((partial) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      saveSettings(next);
      return next;
    });
  }, []);

  const handlePlay = useCallback(
    (modeOverride, autoPlayOverride) => {
      setHighScoreBeforeSortie(record.highScore);
      setSettings((prev) => {
        const next = {
          ...prev,
          ...(modeOverride ? { mode: modeOverride } : {}),
          ...(typeof autoPlayOverride === 'boolean' ? { autoPlay: autoPlayOverride } : {}),
        };
        saveSettings(next);
        return next;
      });
      setView('playing');
    },
    [record.highScore]
  );

  const handleBeforeRestart = useCallback(() => {
    setHighScoreBeforeSortie(record.highScore);
  }, [record.highScore]);

  const handleSortieComplete = useCallback((summary) => {
    const updated = recordSortieResult(summary);
    setRecord(updated);
  }, []);

  const handleExitToWebsite = useCallback(() => {
    setView('website');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <ErrorBoundary onReset={handleExitToWebsite}>
      {view === 'playing' ? (
        <GameView
          settings={settings}
          previousHighScore={highScoreBeforeSortie}
          onUpdateSettings={handleUpdateSettings}
          onBeforeRestart={handleBeforeRestart}
          onSortieComplete={handleSortieComplete}
          onExitToWebsite={handleExitToWebsite}
        />
      ) : (
        <div className="website-root">
          <Navbar onPlay={() => handlePlay()} />

          <main id="main-content">
            <HeroSection
              settings={settings}
              record={record}
              onUpdateSettings={handleUpdateSettings}
              onPlay={() => handlePlay(undefined, false)}
              onWatchAI={() => handlePlay(undefined, true)}
            />

            <MissionsSection
              selectedMode={settings.mode}
              onSelectMode={(mode) => handleUpdateSettings({ mode })}
              onLaunchMode={(mode) => handlePlay(mode)}
            />

            <HangarSection settings={settings} onUpdateSettings={handleUpdateSettings} />

            <ArsenalSection controlPreset={settings.controlPreset} />

            <PilotRecordSection record={record} />

            <FaqSection />
          </main>

          <Footer onPlay={() => handlePlay()} />
        </div>
      )}
    </ErrorBoundary>
  );
}
