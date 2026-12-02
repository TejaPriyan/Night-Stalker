import React from 'react';
import { Play } from 'lucide-react';

export default function Footer({ onPlay }) {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div>
          <strong style={{ color: '#fff', fontFamily: 'var(--font-display)', letterSpacing: '1.5px' }}>
            VX-99 NIGHTSTALKER
          </strong>{' '}
          — Built with React, modular JavaScript, WebGL Three.js &amp; Web Audio synthesis.
        </div>

        <button type="button" className="btn-primary nav-play-btn" onClick={() => onPlay()}>
          <Play size={14} fill="currentColor" />
          LAUNCH SORTIE
        </button>
      </div>
    </footer>
  );
}
