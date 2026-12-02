import React, { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { FAQ_ITEMS } from '../../config/faqData';

export default function FaqSection() {
  const [openIdx, setOpenIdx] = useState(0);

  return (
    <section id="faq" className="site-section" aria-labelledby="faq-heading">
      <div className="container">
        <div className="section-header">
          <div className="section-kicker">
            <HelpCircle size={14} aria-hidden="true" />
            INTEL &amp; QUICK ANSWERS
          </div>
          <h2 id="faq-heading" className="section-title">
            MISSION BRIEFING FAQ
          </h2>
          <p className="section-subtitle">
            Everything you need to know about flying the 4 modified aircraft, mastering Sky Pursuit
            chases, controls, and browser requirements.
          </p>
        </div>

        <div className="faq-list">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <article key={item.question} className={`faq-item ${isOpen ? 'open' : ''}`}>
                <h3>
                  <button
                    type="button"
                    className="faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                  >
                    <span>{item.question}</span>
                    <ChevronDown size={18} className="faq-chevron" aria-hidden="true" />
                  </button>
                </h3>
                {isOpen && <p className="faq-answer">{item.answer}</p>}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
