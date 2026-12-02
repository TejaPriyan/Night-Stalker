import React from 'react';
import { Award, Trophy } from 'lucide-react';
import { ACHIEVEMENTS_LIST } from '../../config/gameConfig';

export default function PilotRecordSection({ record }) {
  const unlockedSet = new Set(record.unlockedAchievements || []);

  return (
    <section id="record" className="site-section">
      <div className="container">
        <div className="section-header">
          <div className="section-kicker">
            <Trophy size={14} />
            SERVICE RECORD
          </div>
          <h2 className="section-title">PILOT CAREER &amp; MEDALS</h2>
          <p className="section-subtitle">
            Your sortie records, high scores, and combat achievements are automatically saved in
            your browser.
          </p>
        </div>

        <div className="record-stats-grid">
          <div className="record-stat-box">
            <div className="num">{record.highScore.toLocaleString()}</div>
            <div className="lbl">All-Time High Score</div>
          </div>
          <div className="record-stat-box">
            <div className="num">{record.totalKills}</div>
            <div className="lbl">Confirmed Kills</div>
          </div>
          <div className="record-stat-box">
            <div className="num">{record.bestWave}</div>
            <div className="lbl">Highest Wave</div>
          </div>
          <div className="record-stat-box">
            <div className="num">{record.sortiesPlayed}</div>
            <div className="lbl">Sorties Flown</div>
          </div>
        </div>

        <div className="achievements-grid">
          {ACHIEVEMENTS_LIST.map((ach) => {
            const isUnlocked = unlockedSet.has(ach.id);
            return (
              <div key={ach.id} className={`ach-card ${isUnlocked ? 'unlocked' : ''}`}>
                <div className="ach-card-title">
                  <Award size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                  {ach.title} {isUnlocked ? '— UNLOCKED' : ''}
                </div>
                <div className="ach-card-desc">{ach.desc}</div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
