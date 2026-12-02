import React from 'react';
import { Bot, Camera, Crosshair, Eye, Flame, Music, Pause, ShieldAlert, Wrench, Zap } from 'lucide-react';

function hpGradient(pct) {
  if (pct > 55) return 'linear-gradient(90deg, #00cc66, #00ff88)';
  if (pct > 28) return 'linear-gradient(90deg, #cc9900, #ffcc22)';
  return 'linear-gradient(90deg, #cc2233, #ff445d)';
}

export default function CombatHUD({
  hud,
  settings,
  banner,
  killFeed,
  achievements,
  radarCanvasRef,
  onToggleFlir,
  onCycleCamera,
  onToggleMusic,
  onToggleAutoPlay,
  onTogglePause,
  onSelectWeapon,
  onDeployFlares,
  onTriggerEmp,
  onTriggerBarrelRoll,
}) {
  const playerPct = Math.max(0, Math.min(100, (hud.playerHP / Math.max(1, hud.maxPlayerHP)) * 100));
  const shieldPct = Math.max(
    0,
    Math.min(100, ((hud.playerShield ?? 0) / Math.max(1, hud.maxPlayerShield || 120)) * 100)
  );
  const carrierPct = Math.max(0, Math.min(100, (hud.carrierHP / Math.max(1, hud.maxCarrierHP)) * 100));
  const isArcade = settings.controlPreset !== 'classic';

  return (
    <div className="hud-layer">
      {/* Top Telemetry + Quick Controls */}
      <div className="hud-top-bar">
        <div className="hud-telemetry-group">
          <div className="hud-box">
            <div className="hud-label">SCORE</div>
            <div className="hud-val">{hud.score.toLocaleString()}</div>
          </div>
          <div className="hud-box">
            <div className="hud-label">{hud.mode === 'pursuit' ? 'STAGE' : 'WAVE'}</div>
            <div className="hud-val yellow">{hud.mode === 'freeroam' ? 'SKY' : hud.wave}</div>
          </div>
          <div className="hud-box">
            <div className="hud-label">HOSTILES</div>
            <div className="hud-val red">{hud.enemiesLeft}</div>
          </div>
          <div className="hud-box">
            <div className="hud-label">KILLS</div>
            <div className="hud-val green">{hud.kills}</div>
          </div>
          <div className="hud-box">
            <div className="hud-label">STREAK</div>
            <div className="hud-val">{hud.streak}X</div>
          </div>
          <div className="hud-box">
            <div className="hud-label">ALTITUDE</div>
            <div className="hud-val">{hud.alt}M</div>
          </div>
          <div className="hud-box">
            <div className="hud-label">AIRSPEED</div>
            <div className={`hud-val ${hud.speed > 260 ? 'yellow' : ''}`}>{hud.speed} KM/H</div>
          </div>
          <div className="hud-box">
            <div className="hud-label">WEATHER</div>
            <div className="hud-val">{hud.weather}</div>
          </div>
        </div>

        <div className="hud-quick-actions">
          <button
            type="button"
            className={`hud-action-btn ${hud.autoPlay ? 'ai-on' : ''}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAutoPlay();
            }}
            title="Toggle AI Auto-Play Pilot [T]"
          >
            <Bot size={13} />
            {hud.autoPlay ? 'AI ON' : 'AI AUTO'}
          </button>
          <button
            type="button"
            className={`hud-action-btn ${hud.flir ? 'active' : ''}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFlir();
            }}
            title="Toggle FLIR Night Vision [N]"
          >
            <Eye size={13} />
            FLIR
          </button>
          <button
            type="button"
            className="hud-action-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            title="Switch Camera View [C]"
          >
            <Camera size={13} />
            {hud.camMode.toUpperCase()}
          </button>
          <button
            type="button"
            className={`hud-action-btn ${hud.music ? 'active' : ''}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMusic();
            }}
            title="Toggle Battle Music [M]"
          >
            <Music size={13} />
            {hud.music ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className="hud-action-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            title="Pause & Live Hangar Settings [ESC]"
          >
            <Pause size={13} />
            PAUSE
          </button>
        </div>
      </div>

      {/* Sky Pursuit Chase Timer Banner */}
      {hud.mode === 'pursuit' && hud.pursuitTargetsLeft > 0 && (
        <div className={`pursuit-banner ${hud.pursuitTimer <= 15 ? 'urgent' : ''}`}>
          <Crosshair size={16} color="#ff6b2b" />
          <span className="pursuit-label">
            FLEEING ACE BANDITS: <strong style={{ color: '#fff' }}>{hud.pursuitTargetsLeft}</strong>
          </span>
          <span className="pursuit-time">ESCAPE IN {hud.pursuitTimer}S</span>
        </div>
      )}

      {/* AI Autopilot Live Status Pill */}
      {hud.autoPlay && !hud.over && (
        <div className="ai-autopilot-pill">
          <Bot size={14} color="#c084fc" />
          <span>
            AI AUTO-PLAY: <strong>{hud.aiStatus || 'ACTIVE'}</strong> • PRESS [T] FOR MANUAL
          </span>
        </div>
      )}

      {/* Boss Health Bar */}
      {hud.boss && (
        <div className="boss-hp-banner">
          <div className="boss-hp-head">
            <span>
              BOSS // {hud.boss.name} {hud.boss.phase2 ? '[PHASE 2 OVERDRIVE]' : ''}
            </span>
            <span>
              {hud.boss.hp} / {hud.boss.mhp}
            </span>
          </div>
          <div className="boss-hp-track">
            <div
              className="boss-hp-fill"
              style={{ width: `${Math.max(0, (hud.boss.hp / hud.boss.mhp) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Incoming Missile RWR Warning */}
      {hud.samWarning && (
        <div className="sam-warning">
          <ShieldAlert size={14} style={{ marginRight: 8, verticalAlign: 'middle' }} />
          RWR MISSILE LOCK // FLARES [F] • BARREL ROLL [X] • EMP [Z]
        </div>
      )}

      {/* Active Repair Zone */}
      {hud.repairing && (
        <div className="repair-indicator">
          <Wrench size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
          BASE PAD // REPAIRING HULL &amp; REARMING ORDNANCE
        </div>
      )}

      {/* Event Banner */}
      {banner && <div className={`hud-banner ${banner.tone || 'info'}`}>{banner.text}</div>}

      {/* Achievements Toasts */}
      {achievements.length > 0 && (
        <div className="hud-achievements">
          {achievements.map((ach) => (
            <div key={ach.id} className="hud-ach-toast">
              <small>ACHIEVEMENT UNLOCKED</small>
              <strong>{ach.title}</strong>
              <div style={{ fontSize: 12, color: '#cfe4f5' }}>{ach.desc}</div>
            </div>
          ))}
        </div>
      )}

      {/* Kill Feed */}
      {killFeed.length > 0 && (
        <div className="hud-killfeed">
          {killFeed.map((item) => (
            <div key={item.id} className="killfeed-item">
              TAKEDOWN: {item.name} +{item.pts} PTS
            </div>
          ))}
        </div>
      )}

      {/* Radio Comms */}
      {hud.commsText && <div className="hud-comms">TAC-COM // {hud.commsText}</div>}

      {/* Heading-Rotated Long-Range Pursuit Radar */}
      <div className="hud-radar">
        <span className="radar-north">FWD</span>
        <div className="radar-sweep" />
        <div className="radar-ring" />
        <div className="radar-center" />
        <canvas ref={radarCanvasRef} className="radar-canvas" width={152} height={152} />
      </div>

      {/* Solo Aircraft Hull + Nitro Afterburner + Gun Heat Gauges */}
      <div className="hud-health-stack" style={{ width: 340 }}>
        <div className="hud-meters-inline">
          <div className="hp-row">
            <div className="hp-track">
              <div
                className="hp-fill"
                style={{
                  width: `${hud.nitroPct}%`,
                  background: 'linear-gradient(90deg, #0099ff, #00f0ff)',
                }}
              />
            </div>
            <div className="hp-meta">
              <span>
                <Flame size={9} style={{ marginRight: 3, verticalAlign: 'middle' }} />
                NITRO [SHIFT]
              </span>
              <span>{hud.nitroPct}%</span>
            </div>
          </div>

          <div className="hp-row">
            <div className="hp-track">
              <div
                className="hp-fill"
                style={{
                  width: `${hud.gunHeat}%`,
                  background: hud.gunOverheated
                    ? '#ff3b4e'
                    : hud.gunHeat > 72
                      ? 'linear-gradient(90deg, #ff8800, #ff3b4e)'
                      : 'linear-gradient(90deg, #00cc88, #ffcc22)',
                }}
              />
            </div>
            <div className="hp-meta">
              <span>{hud.gunOverheated ? 'OVERHEATED!' : 'GUN HEAT'}</span>
              <span>{hud.gunHeat}%</span>
            </div>
          </div>
        </div>

        <div className="hp-row">
          <div className="hp-track">
            <div
              className="hp-fill"
              style={{
                width: `${shieldPct}%`,
                background: 'linear-gradient(90deg, #0088ff, #00f0ff)',
                boxShadow: shieldPct > 0 ? '0 0 10px rgba(0, 240, 255, 0.55)' : 'none',
              }}
            />
          </div>
          <div className="hp-meta">
            <span>ENERGY SHIELD (AUTO-RECHARGE)</span>
            <span>
              {hud.playerShield ?? 0} / {hud.maxPlayerShield ?? 120}
            </span>
          </div>
        </div>

        <div className="hp-row">
          <div className="hp-track">
            <div
              className="hp-fill"
              style={{ width: `${playerPct}%`, background: hpGradient(playerPct) }}
            />
          </div>
          <div className="hp-meta">
            <span>{hud.aircraftName?.toUpperCase() || 'AIRFRAME'} HULL</span>
            <span>
              {hud.playerHP} / {hud.maxPlayerHP}
            </span>
          </div>
        </div>

        {hud.mode === 'carrier' && (
          <div className="hp-row compact">
            <div className="hp-track">
              <div
                className="hp-fill"
                style={{
                  width: `${carrierPct}%`,
                  background: 'linear-gradient(90deg, #ff7700, #ffcc22)',
                }}
              />
            </div>
            <div className="hp-meta">
              <span>CVN-78 CARRIER</span>
              <span>{Math.round(carrierPct)}%</span>
            </div>
          </div>
        )}
      </div>

      {/* Weapons & Tactical Abilities Loadout */}
      <div className="hud-weapons">
        <button
          type="button"
          className={`hud-wpn ${hud.activeWeapon === 'gun' ? 'active' : ''}`}
          onClick={(e) => {
            e.currentTarget.blur();
            onSelectWeapon('gun');
          }}
        >
          <span>
            <span className="hud-wpn-key">[1/LMB]</span>
            {hud.weaponLabel ? hud.weaponLabel.slice(0, 16).toUpperCase() : 'PRIMARY CANNON'}
          </span>
          <span className={`hud-wpn-ammo ${hud.gunOverheated ? 'low' : ''}`}>
            {hud.gunOverheated ? 'COOL' : 'RDY'}
          </span>
        </button>

        <button
          type="button"
          className={`hud-wpn ${hud.activeWeapon === 'rkt' ? 'active' : ''}`}
          onClick={(e) => {
            e.currentTarget.blur();
            onSelectWeapon('rkt');
          }}
        >
          <span>
            <span className="hud-wpn-key">[2/RMB]</span>
            HYDRA ROCKETS
          </span>
          <span className={`hud-wpn-ammo ${hud.ammoRkt < 10 ? 'low' : ''}`}>{hud.ammoRkt}</span>
        </button>

        <button
          type="button"
          className={`hud-wpn ${hud.activeWeapon === 'msl' ? 'active' : ''}`}
          onClick={(e) => {
            e.currentTarget.blur();
            onSelectWeapon('msl');
          }}
        >
          <span>
            <span className="hud-wpn-key">[3/SPC]</span>
            SEEKER MISSILE
          </span>
          <span className={`hud-wpn-ammo ${hud.ammoMsl < 3 ? 'low' : ''}`}>{hud.ammoMsl}</span>
        </button>

        <button
          type="button"
          className="hud-wpn"
          onClick={(e) => {
            e.currentTarget.blur();
            onDeployFlares();
          }}
        >
          <span>
            <span className="hud-wpn-key">[F]</span>
            THERMAL FLARES
          </span>
          <span className={`hud-wpn-ammo ${hud.ammoFlr < 4 ? 'low' : ''}`}>{hud.ammoFlr}</span>
        </button>

        <button
          type="button"
          className={`hud-wpn ${hud.evadeCD <= 0 ? 'ready' : 'cooling'}`}
          onClick={(e) => {
            e.currentTarget.blur();
            onTriggerBarrelRoll();
          }}
        >
          <span>
            <span className="hud-wpn-key">[X]</span>
            BARREL ROLL
          </span>
          <span className="hud-wpn-ammo">{hud.evadeCD <= 0 ? 'READY' : `${hud.evadeCD}S`}</span>
        </button>

        <button
          type="button"
          className={`hud-wpn ${hud.empCD <= 0 ? 'ready' : 'cooling'}`}
          onClick={(e) => {
            e.currentTarget.blur();
            onTriggerEmp();
          }}
        >
          <span>
            <Zap size={11} style={{ marginRight: 4, verticalAlign: 'middle', color: '#00f0ff' }} />
            <span className="hud-wpn-key">[Z]</span>
            EMP BLAST
          </span>
          <span className="hud-wpn-ammo">{hud.empCD <= 0 ? 'READY' : `${hud.empCD}S`}</span>
        </button>
      </div>

      {/* Bottom Controls Strip */}
      <div className="hud-controls-hint">
        {isArcade
          ? '[WASD] Fly • [E/Q] Climb/Dive • [SHIFT] Nitro • [X] Roll • [Z] EMP • [T] AI Auto-Play • [LMB/RMB/SPACE] Weapons • [F] Flares • [ESC] Pause'
          : '[W/S] Climb/Dive • [A/D] Yaw • [ARROWS] Thrust • [SHIFT] Nitro • [X] Roll • [Z] EMP • [T] AI Auto-Play • [F] Flares • [ESC] Pause'}
      </div>
    </div>
  );
}
