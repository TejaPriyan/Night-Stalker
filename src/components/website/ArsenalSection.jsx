import React from 'react';
import { Crosshair, Flame } from 'lucide-react';
import { WEAPONS_SPEC } from '../../config/gameConfig';

export default function ArsenalSection({ controlPreset }) {
  const isArcade = controlPreset !== 'classic';

  const controlsList = isArcade
    ? [
        { key: 'W / S', desc: 'High-Speed Thrust / Airbrake' },
        { key: 'A / D', desc: 'Bank & Strafe Left / Right' },
        { key: 'E / Q', desc: 'Climb High (240m) / Dive' },
        { key: 'SHIFT', desc: 'Nitro Afterburner + Sonic Boom' },
        { key: 'X', desc: 'Barrel-Roll Evade Dash' },
        { key: 'Z', desc: '360° EMP Shockwave Blast' },
        { key: 'HOLD LMB', desc: 'Auto-Fire Cannon / Railgun' },
        { key: 'RMB / 2', desc: 'Hydra 70 AoE Rocket Salvo' },
        { key: 'SPACE / 3', desc: 'High-G Seeker Homing Missile' },
        { key: 'F', desc: 'Deploy IR Thermal Flares' },
        { key: 'T', desc: 'Toggle AI Auto-Play Pilot' },
        { key: 'ESC / P', desc: 'Pause & Swap Aircraft Live' },
      ]
    : [
        { key: 'W / S', desc: 'Collective Climb / Dive' },
        { key: 'A / D', desc: 'Rudder Yaw Left / Right' },
        { key: 'ARROWS', desc: 'Cyclic Forward & Bank' },
        { key: 'SHIFT', desc: 'Nitro Afterburner + Sonic Boom' },
        { key: 'X', desc: 'Barrel-Roll Evade Dash' },
        { key: 'Z', desc: '360° EMP Shockwave Blast' },
        { key: 'HOLD LMB', desc: 'Auto-Fire Cannon / Railgun' },
        { key: 'RMB / 2', desc: 'Hydra 70 AoE Rocket Salvo' },
        { key: 'SPACE / 3', desc: 'High-G Seeker Homing Missile' },
        { key: 'F', desc: 'Deploy IR Thermal Flares' },
        { key: 'T', desc: 'Toggle AI Auto-Play Pilot' },
        { key: 'ESC / P', desc: 'Pause & Swap Aircraft Live' },
      ];

  return (
    <section id="arsenal" className="site-section">
      <div className="container">
        <div className="section-header">
          <div className="section-kicker">
            <Flame size={14} />
            WEAPONS &amp; PURSUIT BRIEFING
          </div>
          <h2 className="section-title">ARSENAL &amp; CONTROLS</h2>
          <p className="section-subtitle">
            Fly through blue Sky Boost Rings for instant Nitro surges, watch the cyan Lead Diamond
            to shred 300+ KM/H Phantom Jets, and pop EMP [Z] whenever Wasp Drones swarm your tail.
          </p>
        </div>

        <div className="arsenal-grid">
          {WEAPONS_SPEC.map((wpn) => (
            <div key={wpn.id} className="weapon-card">
              <div className="weapon-head">
                <h3 className="weapon-title">{wpn.name}</h3>
                <span className="weapon-key-badge">{wpn.key}</span>
              </div>
              <div className="weapon-meta">
                <span>LOADOUT: {wpn.ammo}</span>
                <span>OUTPUT: {wpn.damage}</span>
              </div>
              <p className="weapon-role">{wpn.role}</p>

              <div className="stat-bars">
                <div className="stat-bar-row">
                  <span>Firepower</span>
                  <div className="stat-track">
                    <div className="stat-fill" style={{ width: `${wpn.stats.firepower}%` }} />
                  </div>
                </div>
                <div className="stat-bar-row">
                  <span>Blast AoE</span>
                  <div className="stat-track">
                    <div className="stat-fill" style={{ width: `${wpn.stats.blast}%` }} />
                  </div>
                </div>
                <div className="stat-bar-row">
                  <span>Guidance</span>
                  <div className="stat-track">
                    <div className="stat-fill" style={{ width: `${wpn.stats.guidance}%` }} />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="controls-board">
          <div className="controls-board-head">
            <h3>
              <Crosshair size={15} style={{ marginRight: 8, verticalAlign: 'middle' }} />
              ACTIVE FLIGHT CONTROLS ({isArcade ? 'PURSUIT ARCADE' : 'CLASSIC PILOT'})
            </h3>
            <span style={{ color: 'var(--emerald)', fontSize: 13, fontWeight: 600 }}>
              PRO TIP: Fly through glowing cyan Sky Rings for +48% Nitro &amp; Mach Surge!
            </span>
          </div>

          <div className="controls-grid">
            {controlsList.map((item) => (
              <div key={item.key} className="ctrl-item">
                <span className="kbd-key">{item.key}</span>
                <span className="ctrl-desc">{item.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
