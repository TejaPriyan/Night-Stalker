import React from 'react';
import { Home, Play, RotateCcw, Sliders } from 'lucide-react';
import { AIRCRAFT_LIST, CONTROL_PRESETS, DIFFICULTIES, LIVERIES } from '../../config/gameConfig';

export default function PauseModal({
  settings,
  onUpdateSettings,
  onResume,
  onRestart,
  onExitToWebsite,
}) {
  return (
    <div className="game-modal-backdrop" role="dialog" aria-modal="true" aria-label="Game Paused">
      <div className="game-modal-card">
        <div className="modal-header">
          <h2 className="modal-title">
            <Sliders size={20} style={{ marginRight: 10, verticalAlign: 'middle' }} />
            SORTIE PAUSED
          </h2>
          <span style={{ fontSize: 12, color: 'var(--text-dim)', letterSpacing: 1.5 }}>
            PRESS ESC TO RESUME
          </span>
        </div>

        <div className="settings-group">
          <div className="setting-row">
            <label htmlFor="pause-aircraft">Modified Aircraft</label>
            <select
              id="pause-aircraft"
              className="setting-select"
              value={settings.aircraft}
              onChange={(e) => onUpdateSettings({ aircraft: e.target.value })}
            >
              {AIRCRAFT_LIST.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.badge})
                </option>
              ))}
            </select>
          </div>

          <div className="setting-row">
            <label htmlFor="pause-skin">Aircraft Livery</label>
            <select
              id="pause-skin"
              className="setting-select"
              value={settings.skin}
              onChange={(e) => onUpdateSettings({ skin: e.target.value })}
            >
              {LIVERIES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <div className="setting-row">
            <label htmlFor="pause-diff">Combat Difficulty</label>
            <select
              id="pause-diff"
              className="setting-select"
              value={settings.difficulty}
              onChange={(e) => onUpdateSettings({ difficulty: e.target.value })}
            >
              {DIFFICULTIES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.scoreMult}x Score)
                </option>
              ))}
            </select>
          </div>

          <div className="setting-row">
            <label htmlFor="pause-ctrl">Control Preset</label>
            <select
              id="pause-ctrl"
              className="setting-select"
              value={settings.controlPreset}
              onChange={(e) => onUpdateSettings({ controlPreset: e.target.value })}
            >
              {CONTROL_PRESETS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="setting-row">
            <label>AI Auto-Play Pilot [T]</label>
            <button
              type="button"
              className={`switch-btn ${settings.autoPlay ? 'on' : ''}`}
              onClick={() => onUpdateSettings({ autoPlay: !settings.autoPlay })}
              aria-label="Toggle AI Auto-Play"
            />
          </div>

          <div className="setting-row">
            <label>Smart Aim-Assist</label>
            <button
              type="button"
              className={`switch-btn ${settings.aimAssist ? 'on' : ''}`}
              onClick={() => onUpdateSettings({ aimAssist: !settings.aimAssist })}
              aria-label="Toggle Aim Assist"
            />
          </div>

          <div className="setting-row">
            <label>Auto-Hover Stabilization</label>
            <button
              type="button"
              className={`switch-btn ${settings.autoHover ? 'on' : ''}`}
              onClick={() => onUpdateSettings({ autoHover: !settings.autoHover })}
              aria-label="Toggle Auto-Hover"
            />
          </div>

          <div className="setting-row">
            <label htmlFor="pause-sens">
              Mouse Sensitivity ({settings.mouseSensitivity.toFixed(1)}x)
            </label>
            <input
              id="pause-sens"
              type="range"
              min="0.4"
              max="2.2"
              step="0.1"
              className="setting-range"
              value={settings.mouseSensitivity}
              onChange={(e) => onUpdateSettings({ mouseSensitivity: parseFloat(e.target.value) })}
            />
          </div>

          <div className="setting-row">
            <label htmlFor="pause-vol">
              Audio Volume ({Math.round(settings.masterVolume * 100)}%)
            </label>
            <input
              id="pause-vol"
              type="range"
              min="0"
              max="1"
              step="0.05"
              className="setting-range"
              value={settings.masterVolume}
              onChange={(e) => onUpdateSettings({ masterVolume: parseFloat(e.target.value) })}
            />
          </div>

          <div className="setting-row">
            <label>Combat Synth Soundtrack</label>
            <button
              type="button"
              className={`switch-btn ${settings.musicEnabled ? 'on' : ''}`}
              onClick={() => onUpdateSettings({ musicEnabled: !settings.musicEnabled })}
              aria-label="Toggle Music"
            />
          </div>

          <div className="setting-row">
            <label>Bloom Glow FX</label>
            <button
              type="button"
              className={`switch-btn ${settings.bloomEnabled ? 'on' : ''}`}
              onClick={() => onUpdateSettings({ bloomEnabled: !settings.bloomEnabled })}
              aria-label="Toggle Bloom"
            />
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-danger" onClick={onExitToWebsite}>
            <Home size={14} />
            WEBSITE HANGAR
          </button>
          <button type="button" className="btn-secondary" onClick={onRestart}>
            <RotateCcw size={14} />
            RESTART
          </button>
          <button type="button" className="btn-primary" onClick={onResume}>
            <Play size={14} fill="currentColor" />
            RESUME
          </button>
        </div>
      </div>
    </div>
  );
}
