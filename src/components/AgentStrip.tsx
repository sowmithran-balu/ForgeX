import { AGENTS } from '../data/defaults';
import { useForgeStore } from '../store/useForgeStore';

export function AgentStrip() {
  const workingAgents = useForgeStore((s) => s.workingAgents);

  return (
    <div className="agent-strip" role="list" aria-label="Active team agents">
      {AGENTS.map((agent) => {
        const isWorking = workingAgents.has(agent.name);
        return (
          <div
            key={agent.name}
            role="listitem"
            className={`agent-pill glass-pill glass-interactive ${isWorking ? 'working' : ''}`}
            aria-label={`${agent.name}${isWorking ? ' (working)' : ''}`}
          >
            <span
              className="agent-dot"
              style={{ backgroundColor: agent.shade }}
              aria-hidden="true"
            />
            <span>{agent.name}</span>
          </div>
        );
      })}
    </div>
  );
}
