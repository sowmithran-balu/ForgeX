import { useForgeStore } from '../store/useForgeStore';
import type { PermissionGateState } from '../types/forge';

interface PermissionGateProps {
  gate: PermissionGateState;
}

export function PermissionGate({ gate }: PermissionGateProps) {
  const resolveGate = useForgeStore((s) => s.resolveGate);

  return (
    <div className="permission-gate-card" role="region" aria-label="Write permission request">
      <div>
        <div className="permission-gate-text">
          {gate.prompt}{' '}
          {gate.risk && <span className="step-status mono">RISK: {gate.risk}</span>}
        </div>
        {gate.commandPreview && (
          <div className="field-hint mono">{gate.commandPreview}</div>
        )}
      </div>
      <div className="permission-gate-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => resolveGate('deny')}
        >
          Deny
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() => resolveGate('allow')}
        >
          Allow once
        </button>
      </div>
    </div>
  );
}
