import React, { useState } from 'react';
import { Crosshair, Menu, Play, X } from 'lucide-react';

export default function Navbar({ onPlay }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="site-nav">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div className="container site-nav-inner">
        <a href="#top" className="brand-mark" aria-label="VX-99 Nightstalker Home">
          <div className="brand-icon" aria-hidden="true">
            <Crosshair size={20} />
          </div>
          <div>
            <span className="brand-title">VX-99 NIGHTSTALKER</span>
            <span className="brand-sub">SOLO AERIAL PURSUIT</span>
          </div>
        </a>

        <nav className="nav-links" aria-label="Primary navigation">
          <a href="#missions">Missions</a>
          <a href="#hangar">Modified Fleet</a>
          <a href="#arsenal">Arsenal &amp; Controls</a>
          <a href="#record">Pilot Record</a>
          <a href="#faq">FAQ</a>
        </nav>

        <div className="nav-cta-group">
          <button type="button" className="btn-primary nav-play-btn" onClick={() => onPlay()}>
            <Play size={14} fill="currentColor" aria-hidden="true" />
            PLAY NOW
          </button>

          <button
            type="button"
            className="mobile-menu-btn"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav className="mobile-nav-drawer" aria-label="Mobile navigation">
          <a href="#missions" onClick={() => setMobileOpen(false)}>Missions</a>
          <a href="#hangar" onClick={() => setMobileOpen(false)}>Modified Fleet</a>
          <a href="#arsenal" onClick={() => setMobileOpen(false)}>Arsenal &amp; Controls</a>
          <a href="#record" onClick={() => setMobileOpen(false)}>Pilot Record</a>
          <a href="#faq" onClick={() => setMobileOpen(false)}>FAQ &amp; Briefing</a>
        </nav>
      )}
    </header>
  );
}
