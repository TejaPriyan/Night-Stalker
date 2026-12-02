import React from 'react';
import { CheckCircle2, Play, Target } from 'lucide-react';
import { GAME_MODES } from '../../config/gameConfig';

export default function MissionsSection({ selectedMode, onSelectMode, onLaunchMode }) {
  return (
    <section id="missions" className="site-section">
      <div className="container">
        <div className="section-header">
          <div className="section-kicker">
            <Target size={14} />
            COMBAT THEATERS
          </div>
          <h2 className="section-title">SELECT YOUR MISSION</h2>
          <p className="section-subtitle">
            Jump straight into any combat theater below. Every mode features live terrain,
            destructible skyscrapers, dynamic storm cycles, and supply drop pickups.
          </p>
        </div>

        <div className="missions-grid">
          {GAME_MODES.map((mode) => {
            const isSelected = selectedMode === mode.id;
            return (
              <article
                key={mode.id}
                className={`mission-card ${isSelected ? 'selected' : ''}`}
              >
                <div>
                  <div className="mission-top">
                    <span className="mission-tag" style={{ color: mode.accent }}>
                      {mode.tag}
                    </span>
                    <span className="mission-diff">{mode.difficulty}</span>
                  </div>

                  <h3 className="mission-name">{mode.name}</h3>
                  <p className="mission-desc">{mode.description}</p>

                  <ul className="mission-objectives">
                    {mode.objectives.map((obj) => (
                      <li key={obj}>
                        <CheckCircle2 size={15} color={mode.accent} />
                        <span>{obj}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mission-footer">
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ flex: 1 }}
                    onClick={() => onLaunchMode(mode.id)}
                  >
                    <Play size={14} fill="currentColor" />
                    LAUNCH MISSION
                  </button>
                  {!isSelected && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => onSelectMode(mode.id)}
                    >
                      SELECT
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
