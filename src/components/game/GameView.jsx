import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GameEngine } from '../../engine/GameEngine';
import CombatHUD from './CombatHUD';
import PauseModal from './PauseModal';
import DebriefModal from './DebriefModal';

const INITIAL_HUD = {
  mode: 'pursuit',
  aircraftName: 'F-44 Razorwing',
  weaponLabel: 'Twin 25mm Vulcan Cannons',
  score: 0,
  wave: 1,
  kills: 0,
  enemiesLeft: 0,
  streak: 0,
  alt: 66,
  speed: 140,
  weather: 'CLEAR',
  music: true,
  autoPlay: false,
  aiStatus: '',
  flir: false,
  camMode: 'chase',
  activeWeapon: 'gun',
  playerHP: 204,
  maxPlayerHP: 204,
  playerShield: 120,
  maxPlayerShield: 120,
  carrierHP: 560,
  maxCarrierHP: 560,
  ammoRkt: 48,
  ammoMsl: 12,
  ammoFlr: 18,
  nitroPct: 100,
  gunHeat: 0,
  gunOverheated: false,
  empCD: 0,
  evadeCD: 0,
  pursuitTimer: 68,
  pursuitTargetsLeft: 0,
  samWarning: false,
  lowHpWarning: false,
  repairing: false,
  commsText: 'COMMAND: Solo intercept cleared for launch!',
  over: false,
  victory: false,
  boss: null,
};

export default function GameView({
  settings,
  previousHighScore,
  onUpdateSettings,
  onBeforeRestart,
  onSortieComplete,
  onExitToWebsite,
}) {
  const canvasHostRef = useRef(null);
  const engineRef = useRef(null);
  const radarCanvasRef = useRef(null);
  const reticleRef = useRef(null);
  const lockBoxRef = useRef(null);
  const lockMetaRef = useRef(null);
  const leadPipRef = useRef(null);
  const chaseArrowRef = useRef(null);
  const chaseArrowHeadRef = useRef(null);
  const chaseArrowDistRef = useRef(null);

  const [hud, setHud] = useState(() => ({ ...INITIAL_HUD, mode: settings.mode }));
  const [paused, setPaused] = useState(false);
  const [debrief, setDebrief] = useState(null);
  const [banner, setBanner] = useState(null);
  const [killFeed, setKillFeed] = useState([]);
  const [achievements, setAchievements] = useState([]);
  const [damageFlash, setDamageFlash] = useState(false);
  const [lightningFlash, setLightningFlash] = useState(false);
  const [hitMarker, setHitMarker] = useState({ show: false, isKill: false });
  const [webglError, setWebglError] = useState('');

  const timersRef = useRef([]);
  const schedule = useCallback((fn, ms) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const handleRestart = useCallback(() => {
    if (onBeforeRestart) onBeforeRestart();
    setDebrief(null);
    setPaused(false);
    setKillFeed([]);
    setAchievements([]);
    if (engineRef.current) {
      engineRef.current.setPaused(false);
      engineRef.current.resetGame(settings.mode);
    }
  }, [onBeforeRestart, settings.mode]);

  const restartRef = useRef(handleRestart);
  restartRef.current = handleRestart;

  const togglePause = useCallback(() => {
    setPaused((prev) => {
      if (engineRef.current && engineRef.current.state.over) return false;
      const next = !prev;
      if (engineRef.current) engineRef.current.setPaused(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!canvasHostRef.current) return undefined;

    let engine = null;
    try {
      engine = new GameEngine(canvasHostRef.current, settings, {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onFrameOverlay: ({ reticleX, reticleY, hoveredEnemy, lock, lead, chaseArrow }) => {
          if (reticleRef.current) {
            reticleRef.current.style.left = `${reticleX}px`;
            reticleRef.current.style.top = `${reticleY}px`;
            reticleRef.current.classList.toggle('on-target', Boolean(hoveredEnemy));
          }

          if (lockBoxRef.current) {
            if (lock) {
              lockBoxRef.current.style.display = 'block';
              lockBoxRef.current.style.left = `${lock.x}px`;
              lockBoxRef.current.style.top = `${lock.y}px`;
              lockBoxRef.current.style.borderColor = lock.isPursuit ? '#ff8822' : '#ff445d';
              if (lockMetaRef.current) {
                lockMetaRef.current.textContent = `${lock.name} • ${lock.dist}M • ${lock.hpPct}%`;
              }
            } else {
              lockBoxRef.current.style.display = 'none';
            }
          }

          if (leadPipRef.current) {
            if (lead) {
              leadPipRef.current.style.display = 'block';
              leadPipRef.current.style.left = `${lead.x}px`;
              leadPipRef.current.style.top = `${lead.y}px`;
            } else {
              leadPipRef.current.style.display = 'none';
            }
          }

          if (chaseArrowRef.current) {
            if (chaseArrow) {
              chaseArrowRef.current.style.display = 'flex';
              chaseArrowRef.current.style.left = `${chaseArrow.x}px`;
              chaseArrowRef.current.style.top = `${chaseArrow.y}px`;
              if (chaseArrowHeadRef.current) {
                chaseArrowHeadRef.current.style.transform = `rotate(${chaseArrow.angleDeg}deg)`;
              }
              if (chaseArrowDistRef.current) {
                chaseArrowDistRef.current.textContent = `${chaseArrow.isPursuit ? 'CHASE ' : ''}${chaseArrow.dist}M`;
              }
            } else {
              chaseArrowRef.current.style.display = 'none';
            }
          }
        },
        onBanner: (b) => {
          setBanner(b);
          schedule(() => {
            setBanner((curr) => (curr && curr.id === b.id ? null : curr));
          }, b.duration || 2400);
        },
        onKillFeed: (item) => {
          setKillFeed((prev) => [item, ...prev].slice(0, 5));
          schedule(() => {
            setKillFeed((prev) => prev.filter((x) => x.id !== item.id));
          }, 3600);
        },
        onAchievement: (ach) => {
          setAchievements((prev) => [ach, ...prev].slice(0, 3));
          schedule(() => {
            setAchievements((prev) => prev.filter((x) => x.id !== ach.id));
          }, 4200);
        },
        onDamageFlash: () => {
          setDamageFlash(true);
          schedule(() => setDamageFlash(false), 140);
        },
        onLightning: (active) => {
          setLightningFlash(active);
        },
        onHitMarker: ({ isKill }) => {
          setHitMarker({ show: true, isKill });
          schedule(() => setHitMarker((prev) => ({ ...prev, show: false })), isKill ? 210 : 120);
        },
        onMusicChange: (enabled) => {
          onUpdateSettings({ musicEnabled: enabled });
        },
        onAutoPlayChange: (enabled) => {
          onUpdateSettings({ autoPlay: enabled });
        },
        onTogglePause: () => {
          togglePause();
        },
        onRequestRestart: () => {
          restartRef.current();
        },
        onGameOver: (summary) => {
          setPaused(false);
          setDebrief(summary);
          onSortieComplete(summary);
        },
      });

      engineRef.current = engine;
      if (radarCanvasRef.current) {
        engine.setRadarCanvas(radarCanvasRef.current);
      }
      setWebglError('');
    } catch (err) {
      setWebglError(err?.message || 'Unable to initialize WebGL 3D combat renderer.');
    }

    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
      if (engine) engine.dispose();
      engineRef.current = null;
    };
    // Mount engine once when entering game view; live settings sync via separate effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.updateSettings(settings);
    }
  }, [settings]);

  if (webglError) {
    return (
      <div className="game-modal-backdrop" role="alert">
        <div className="game-modal-card" style={{ textAlign: 'center' }}>
          <h2 className="modal-title danger" style={{ marginBottom: 12 }}>
            WEBGL RENDERER UNAVAILABLE
          </h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: 22, lineHeight: 1.5 }}>
            {webglError} Enable GPU hardware acceleration in your browser settings to launch 3D
            combat.
          </p>
          <div className="modal-actions" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn-primary" onClick={onExitToWebsite}>
              RETURN TO WEBSITE
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`game-viewport ${paused ? 'paused' : ''} ${debrief ? 'over' : ''}`}>
      <div ref={canvasHostRef} className="game-canvas-host" />

      {hud.flir && (
        <>
          <div className="flir-overlay" />
          <div className="flir-scanline" />
          <div className="flir-badge">FLIR THERMAL OPTICS ACTIVE</div>
        </>
      )}

      {hud.lowHpWarning && <div className="low-hp-vignette" />}
      <div className={`dmg-flash ${damageFlash ? 'active' : ''}`} />
      <div className={`lightning-flash ${lightningFlash ? 'active' : ''}`} />

      {/* 60FPS Crosshair, Lock Bracket, Predictive Lead Pip & Off-Screen Chase Arrow */}
      {!paused && !debrief && (
        <>
          <div ref={reticleRef} className="hud-reticle" style={{ left: '50%', top: '50%' }}>
            <div className="reticle-ring" />
            <div className="reticle-dot" />
            <div
              className={`hitmarker ${hitMarker.show ? 'show' : ''} ${
                hitMarker.isKill ? 'kill' : ''
              }`}
            />
          </div>

          <div ref={lockBoxRef} className="lock-bracket">
            <div ref={lockMetaRef} className="lock-meta">
              LOCKED
            </div>
          </div>

          <div ref={leadPipRef} className="lead-pip" title="Aim here to lead moving jet" />

          <div ref={chaseArrowRef} className="chase-arrow">
            <div ref={chaseArrowHeadRef} className="chase-arrow-head" />
            <div ref={chaseArrowDistRef} className="chase-arrow-dist">
              CHASE
            </div>
          </div>
        </>
      )}

      <CombatHUD
        hud={hud}
        settings={settings}
        banner={banner}
        killFeed={killFeed}
        achievements={achievements}
        radarCanvasRef={radarCanvasRef}
        onToggleFlir={() => engineRef.current?.toggleFlir()}
        onCycleCamera={() => engineRef.current?.cycleCamera()}
        onToggleMusic={() => engineRef.current?.toggleMusic()}
        onToggleAutoPlay={() => engineRef.current?.toggleAutoPlay()}
        onTogglePause={togglePause}
        onSelectWeapon={(w) => engineRef.current?.selectWeapon(w)}
        onDeployFlares={() => engineRef.current?.deployFlares()}
        onTriggerEmp={() => engineRef.current?.triggerEmpShockwave()}
        onTriggerBarrelRoll={() => engineRef.current?.triggerBarrelRoll()}
      />

      {paused && !debrief && (
        <PauseModal
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onResume={() => {
            setPaused(false);
            engineRef.current?.setPaused(false);
          }}
          onRestart={handleRestart}
          onExitToWebsite={onExitToWebsite}
        />
      )}

      {debrief && (
        <DebriefModal
          summary={debrief}
          isNewHighScore={debrief.score > previousHighScore && debrief.score > 0}
          onRestart={handleRestart}
          onExitToWebsite={onExitToWebsite}
        />
      )}
    </div>
  );
}
