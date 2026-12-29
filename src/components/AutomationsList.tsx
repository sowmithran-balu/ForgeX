import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForgeStore } from '../store/useForgeStore';

export function AutomationsList() {
  const automations = useForgeStore((s) => s.automations);
  const addAutomation = useForgeStore((s) => s.addAutomation);
  const toggleAutomation = useForgeStore((s) => s.toggleAutomation);
  const runAutomationNow = useForgeStore((s) => s.runAutomationNow);
  const showToast = useForgeStore((s) => s.showToast);

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [schedule, setSchedule] = useState('Daily · 09:00');
  const [prompt, setPrompt] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedPrompt = prompt.trim();
    if (!trimmedName || !trimmedPrompt) {
      showToast('Enter a name and prompt for the automation');
      return;
    }
    addAutomation({
      name: trimmedName,
      schedule: schedule.trim() || 'Manual',
      prompt: trimmedPrompt,
      enabled: true,
    });
    setName('');
    setSchedule('Daily · 09:00');
    setPrompt('');
    setAdding(false);
    showToast(`Automation "${trimmedName}" added`);
  };

  return (
    <section
      id="automations-section"
      className="automations-section"
      aria-labelledby="automations-heading"
    >
      <div className="section-header">
        <h2 id="automations-heading" className="section-title">
          Automations
        </h2>
        <button
          type="button"
          className="add-link-btn"
          aria-expanded={adding}
          onClick={() => setAdding((v) => !v)}
        >
          <Plus size={14} aria-hidden="true" />
          <span>Add</span>
        </button>
      </div>

      <div className="automations-box">
        {adding && (
          <form className="automation-form" onSubmit={handleSave}>
            <div className="automation-form-row">
              <input
                type="text"
                className="field-input"
                placeholder="Automation name"
                aria-label="Automation name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
              <input
                type="text"
                className="field-input"
                placeholder="Schedule (e.g. Daily · 09:00)"
                aria-label="Automation schedule"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
              />
            </div>
            <input
              type="text"
              className="field-input"
              placeholder="Prompt to execute (e.g. Scan src/ against security rules)"
              aria-label="Automation prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <div className="form-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setAdding(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save automation
              </button>
            </div>
          </form>
        )}

        {automations.length === 0 ? (
          <div className="automations-empty">
            No automations yet. Add one to automate repetitive work.
          </div>
        ) : (
          automations.map((item) => (
            <div key={item.id} className="automation-row">
              <div className="automation-info">
                <div className="automation-name">{item.name}</div>
                <div className="automation-schedule">{item.schedule}</div>
              </div>
              <div className="automation-controls">
                <button
                  type="button"
                  className="run-now-link"
                  onClick={() => void runAutomationNow(item.id)}
                >
                  Run now
                </button>
                <button
                  type="button"
                  className="toggle-switch"
                  aria-label={`Toggle ${item.name}`}
                  aria-pressed={item.enabled}
                  onClick={() => toggleAutomation(item.id)}
                >
                  <span className="toggle-thumb" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
