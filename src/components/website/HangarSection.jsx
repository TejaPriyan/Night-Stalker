import React from 'react';
import { Gamepad2, Palette, Shield, Sliders } from 'lucide-react';
import { AIRCRAFT_LIST, CONTROL_PRESETS, DIFFICULTIES, LIVERIES } from '../../config/gameConfig';

export default function HangarSection({ settings, onUpdateSettings }) {
  return (
    <section id="hangar" className="site-section">
      <div className="container">
        <div className="section-header">
          <div className="section-kicker">
            <Sliders size={14} />
            MODIFIED FLEET &amp; SYSTEMS
          </div>
          <h2 className="section-title">TACTICAL HANGAR</h2>
          <p className="section-subtitle">
            Pick from 4 uniquely modified 3D combat aircraft — each with its own airframe, weapon
            system, speed, armor, and Nitro capacity — plus 6 stealth liveries and hardcore
            difficulty tiers.
          </p>
        </div>

        {/* 4 Playable Modified Aircraft Cards */}
        <div className="fleet-grid">
          {AIRCRAFT_LIST.map((craft) => {
            const active = settings.aircraft === craft.id;
            return (
              <button
                key={craft.id}
                type="button"
                className={`aircraft-card ${active ? 'active' : ''}`}
                onClick={() => onUpdateSettings({ aircraft: craft.id })}
              >
                <div className="aircraft-card-top">
                  <span className="aircraft-card-name">{craft.name}</span>
                  <span className="mission-tag" style={{ color: craft.accent }}>
                    {craft.badge}
                  </span>
                </div>
                <div className="aircraft-card-role">{craft.role}</div>
                <div className="aircraft-weapon-tag">PRIMARY: {craft.weaponName}</div>
                <p className="aircraft-card-desc">{craft.description}</p>

                <div className="stat-bars">
                  <div className="stat-bar-row">
                    <span>Speed</span>
                    <div className="stat-track">
                      <div className="stat-fill" style={{ width: `${craft.stats.speed}%` }} />
                    </div>
                  </div>
                  <div className="stat-bar-row">
                    <span>Armor</span>
                    <div className="stat-track">
                      <div className="stat-fill" style={{ width: `${craft.stats.armor}%` }} />
                    </div>
                  </div>
                  <div className="stat-bar-row">
                    <span>Firepower</span>
                    <div className="stat-track">
                      <div className="stat-fill" style={{ width: `${craft.stats.firepower}%` }} />
                    </div>
                  </div>
                  <div className="stat-bar-row">
                    <span>Agility</span>
                    <div className="stat-track">
                      <div className="stat-fill" style={{ width: `${craft.stats.agility}%` }} />
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="hangar-grid">
          {/* Livery selector */}
          <div className="hangar-panel">
            <h3>
              <Palette size={16} />
              STEALTH LIVERY
            </h3>
            <div className="option-stack">
              {LIVERIES.map((liv) => (
                <button
                  key={liv.id}
                  type="button"
                  className={`option-card ${settings.skin === liv.id ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ skin: liv.id })}
                >
                  <div className="option-card-head">
                    <span className="option-card-title">{liv.name}</span>
                    <span className="option-card-code">{liv.code}</span>
                  </div>
                  <p className="option-card-desc">{liv.description}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty selector */}
          <div className="hangar-panel">
            <h3>
              <Shield size={16} />
              COMBAT DIFFICULTY
            </h3>
            <div className="option-stack">
              {DIFFICULTIES.map((diff) => (
                <button
                  key={diff.id}
                  type="button"
                  className={`option-card ${settings.difficulty === diff.id ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ difficulty: diff.id })}
                >
                  <div className="option-card-head">
                    <span className="option-card-title">{diff.name}</span>
                    <span className="option-card-code">{diff.scoreMult}X SCORE</span>
                  </div>
                  <p className="option-card-desc">{diff.subtitle}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Flight controls & assists */}
          <div className="hangar-panel">
            <h3>
              <Gamepad2 size={16} />
              FLIGHT &amp; ASSISTS
            </h3>
            <div className="option-stack">
              {CONTROL_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`option-card ${settings.controlPreset === preset.id ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ controlPreset: preset.id })}
                >
                  <div className="option-card-head">
                    <span className="option-card-title">{preset.name}</span>
                  </div>
                  <p className="option-card-desc">{preset.summary}</p>
                </button>
              ))}
            </div>

            <div className="toggle-list">
              <div className="toggle-row">
                <div className="toggle-label">
                  <strong>AI Auto-Play Mode [T]</strong>
                  <span>Smart AI flies, chases, evades &amp; fights automatically</span>
                </div>
                <button
                  type="button"
                  aria-label="Toggle AI Auto-Play"
                  className={`switch-btn ${settings.autoPlay ? 'on' : ''}`}
                  onClick={() => onUpdateSettings({ autoPlay: !settings.autoPlay })}
                />
              </div>

              <div className="toggle-row">
                <div className="toggle-label">
                  <strong>Smart Lead Aim-Assist</strong>
                  <span>Predictive tracking on high-speed jets</span>
                </div>
                <button
                  type="button"
                  aria-label="Toggle Smart Aim-Assist"
                  className={`switch-btn ${settings.aimAssist ? 'on' : ''}`}
                  onClick={() => onUpdateSettings({ aimAssist: !settings.aimAssist })}
                />
              </div>

              <div className="toggle-row">
                <div className="toggle-label">
                  <strong>Auto-Hover Stabilization</strong>
                  <span>Smooth altitude hold between climbs</span>
                </div>
                <button
                  type="button"
                  aria-label="Toggle Auto-Hover"
                  className={`switch-btn ${settings.autoHover ? 'on' : ''}`}
                  onClick={() => onUpdateSettings({ autoHover: !settings.autoHover })}
                />
              </div>

              <div className="toggle-row">
                <div className="toggle-label">
                  <strong>Combat Synth Soundtrack</strong>
                  <span>138 BPM high-octane pursuit music</span>
                </div>
                <button
                  type="button"
                  aria-label="Toggle Battle Music"
                  className={`switch-btn ${settings.musicEnabled ? 'on' : ''}`}
                  onClick={() => onUpdateSettings({ musicEnabled: !settings.musicEnabled })}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
