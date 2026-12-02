import React, { useEffect, useRef, useState } from 'react';
import { Bot, Crosshair, Play, Shield } from 'lucide-react';
import { AIRCRAFT_LIST, GAME_MODES, LIVERIES } from '../../config/gameConfig';
import { HangarPreview } from '../../engine/HangarPreview';

export default function HeroSection({ settings, record, onUpdateSettings, onPlay, onWatchAI }) {
  const showcaseRef = useRef(null);
  const previewRef = useRef(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    if (!showcaseRef.current) return undefined;
    let preview = null;
    try {
      preview = new HangarPreview(showcaseRef.current, settings.aircraft, settings.skin);
      previewRef.current = preview;
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
    }
    return () => {
      if (preview) preview.dispose();
      previewRef.current = null;
    };
    // Mount 3D showcase once; aircraft & livery swaps happen live
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (previewRef.current) {
      previewRef.current.setAircraft(settings.aircraft);
    }
  }, [settings.aircraft]);

  useEffect(() => {
    if (previewRef.current) {
      previewRef.current.setSkin(settings.skin);
    }
  }, [settings.skin]);

  const currentMode = GAME_MODES.find((m) => m.id === settings.mode) || GAME_MODES[0];
  const currentAircraft = AIRCRAFT_LIST.find((a) => a.id === settings.aircraft) || AIRCRAFT_LIST[1];

  return (
    <section id="top" className="hero-section">
      <div className="container hero-grid">
        <div>
          <div className="hero-badge">
            <span className="hero-dot" />
            SOLO HIGH-SPEED AERIAL PURSUIT // 4 MODIFIED AIRCRAFT
          </div>

          <h1 className="hero-title">
            CHASE &amp; DOMINATE
            <span>THE OPEN SKIES</span>
          </h1>

          <p className="hero-desc">
            Fly solo at 400+ KM/H through skyscrapers and volumetric clouds in 4 modified combat
            aircraft — including the swept-wing F-44 Razorwing VTOL Jet and X-09 Plasma Railgun
            Interceptor. Hunt fleeing SU-57 Phantom Jets, dodge Kamikaze Drones with Barrel Rolls,
            and unleash 360° EMP Shockwaves.
          </p>

          <div className="hero-actions">
            <button type="button" className="btn-primary" onClick={() => onPlay()}>
              <Play size={16} fill="currentColor" />
              PLAY {currentMode.shortName}
            </button>

            <button
              type="button"
              className="btn-secondary"
              style={{ borderColor: '#c084fc', color: '#f3e8ff' }}
              onClick={() => onWatchAI()}
            >
              <Bot size={15} />
              AI AUTO-PLAY
            </button>

            <a href="#missions" className="btn-secondary">
              <Crosshair size={15} />
              MISSIONS
            </a>

            <a href="#hangar" className="btn-secondary">
              <Shield size={15} />
              MODIFIED PLANES
            </a>
          </div>

          <div className="hero-quick-stats">
            <div className="quick-stat-card">
              <div className="quick-stat-val">{record.highScore.toLocaleString()}</div>
              <div className="quick-stat-label">Best Score</div>
            </div>
            <div className="quick-stat-card">
              <div className="quick-stat-val">{record.totalKills}</div>
              <div className="quick-stat-label">Solo Kills</div>
            </div>
            <div className="quick-stat-card">
              <div className="quick-stat-val">
                {record.bestWave > 0 ? `STG-${record.bestWave}` : 'READY'}
              </div>
              <div className="quick-stat-label">Best Stage</div>
            </div>
          </div>
        </div>

        <div className="hero-showcase">
          <div className="showcase-overlay-top">
            <span className="showcase-chip">
              {currentAircraft.name.toUpperCase()} // {currentAircraft.badge}
            </span>
            <span className="showcase-chip">{settings.difficulty.toUpperCase()} TIER</span>
          </div>

          <div ref={showcaseRef} className="showcase-canvas-wrap">
            {webglUnavailable && (
              <div className="webgl-fallback-box">
                <Crosshair size={36} color="#00f0ff" />
                <strong>{currentAircraft.name}</strong>
                <span>{currentAircraft.role} — Enable WebGL to view live 3D hangar</span>
              </div>
            )}
          </div>

          <div className="showcase-livery-bar">
            <span className="showcase-livery-label">AIRCRAFT:</span>
            <div className="livery-pills">
              {AIRCRAFT_LIST.map((craft) => (
                <button
                  key={craft.id}
                  type="button"
                  className={`livery-pill ${settings.aircraft === craft.id ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ aircraft: craft.id })}
                >
                  <span className="swatch-dot" style={{ background: craft.accent }} />
                  {craft.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          <div className="showcase-livery-bar">
            <span className="showcase-livery-label">LIVERY:</span>
            <div className="livery-pills">
              {LIVERIES.map((liv) => (
                <button
                  key={liv.id}
                  type="button"
                  className={`livery-pill ${settings.skin === liv.id ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ skin: liv.id })}
                >
                  <span className="swatch-dot" style={{ background: liv.swatch[2] }} />
                  {liv.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
