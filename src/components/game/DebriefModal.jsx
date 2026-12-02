import React from 'react';
import { Home, RotateCcw, Trophy } from 'lucide-react';

export default function DebriefModal({
  summary,
  isNewHighScore,
  onRestart,
  onExitToWebsite,
}) {
  if (!summary) return null;

  return (
    <div className="game-modal-backdrop" role="dialog" aria-modal="true" aria-label="Mission Debrief">
      <div className="game-modal-card">
        <div className="modal-header">
          <div>
            <h2 className={`modal-title ${summary.victory ? 'victory' : 'danger'}`}>
              {summary.victory ? 'MISSION ACCOMPLISHED' : 'MISSION FAILED'}
            </h2>
            <p style={{ color: 'var(--text-muted)', marginTop: 4 }}>{summary.reason}</p>
          </div>
          {isNewHighScore && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 6,
                background: 'rgba(255, 200, 0, 0.16)',
                border: '1px solid #ffcc33',
                color: '#ffcc33',
                fontFamily: 'var(--font-display)',
                fontSize: 10,
                letterSpacing: 1.5,
              }}
            >
              <Trophy size={13} />
              NEW HIGH SCORE
            </span>
          )}
        </div>

        <div className="modal-grid">
          <div className="modal-stat">
            <small>FINAL SCORE</small>
            <strong style={{ color: 'var(--cyan)' }}>{summary.score.toLocaleString()}</strong>
          </div>
          <div className="modal-stat">
            <small>HOSTILES DESTROYED</small>
            <strong style={{ color: 'var(--emerald)' }}>{summary.kills}</strong>
          </div>
          <div className="modal-stat">
            <small>WAVE REACHED</small>
            <strong>{summary.mode === 'freeroam' ? 'SANDBOX' : `WAVE ${summary.wave}`}</strong>
          </div>
          <div className="modal-stat">
            <small>WEAPON ACCURACY</small>
            <strong>{summary.accuracy}%</strong>
          </div>
        </div>

        {summary.achievements && summary.achievements.length > 0 && (
          <div style={{ marginBottom: 20 }}>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 10,
                letterSpacing: 2,
                color: '#ffcc44',
                marginBottom: 8,
              }}
            >
              MEDALS EARNED THIS SORTIE
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {summary.achievements.map((a) => (
                <span
                  key={a}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 4,
                    background: 'rgba(255, 200, 50, 0.15)',
                    border: '1px solid rgba(255, 200, 50, 0.45)',
                    color: '#ffe082',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  {a}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onExitToWebsite}>
            <Home size={14} />
            RETURN TO WEBSITE
          </button>
          <button type="button" className="btn-primary" onClick={onRestart}>
            <RotateCcw size={14} />
            PLAY AGAIN
          </button>
        </div>
      </div>
    </div>
  );
}
