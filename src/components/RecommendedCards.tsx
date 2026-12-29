import { Check, FileText, Layers, Shield, Workflow } from 'lucide-react';
import { RECOMMENDED_AUTOMATIONS } from '../data/defaults';
import type { RecommendedAutomation } from '../types/forge';

interface RecommendedCardsProps {
  onSelectPrompt: (prompt: string) => void;
}

function renderCardIcon(icon: RecommendedAutomation['icon']) {
  switch (icon) {
    case 'feature':
      return <Layers size={15} aria-hidden="true" />;
    case 'bug':
      return <Check size={15} aria-hidden="true" />;
    case 'security':
      return <Shield size={15} aria-hidden="true" />;
    case 'docs':
      return <FileText size={15} aria-hidden="true" />;
    case 'workflow':
      return <Workflow size={15} aria-hidden="true" />;
  }
}

export function RecommendedCards({ onSelectPrompt }: RecommendedCardsProps) {
  return (
    <section className="recommended-section" aria-labelledby="recommended-heading">
      <div className="section-header">
        <h2 id="recommended-heading" className="section-title">
          Recommended automations
        </h2>
      </div>
      <div className="recommended-scroll" role="list">
        {RECOMMENDED_AUTOMATIONS.map((card) => (
          <button
            key={card.id}
            type="button"
            role="listitem"
            className="recommended-card glass-surface glass-interactive"
            onClick={() => onSelectPrompt(card.starterPrompt)}
          >
            <span className="card-icon-tile glass-pill">{renderCardIcon(card.icon)}</span>
            <span className="recommended-card-title">{card.title}</span>
            <span className="recommended-card-desc">{card.description}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
