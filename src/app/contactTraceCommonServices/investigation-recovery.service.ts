import { Injectable } from '@angular/core';
type Recovery = { label: string; inputs: boolean; restore: () => void; validate?: () => string | undefined };
/** Temporary, investigation-specific recovery; never serialized into a scientific snapshot. */
@Injectable({ providedIn: 'root' })
export class InvestigationRecoveryService {
  private histories = new WeakMap<object, Recovery[]>();
  label(session: object): string { const history = this.histories.get(session); return history?.[history.length - 1]?.label || ''; }
  remember(session: object, action: Recovery): void {
    const history = this.histories.get(session) || [];
    history.push(action);
    // Bound retained image/evidence references; ordinary edits do not consume entries.
    if (history.length > 10) history.shift();
    this.histories.set(session, history);
  }
  undo(session: object): { label?: string; inputs?: boolean; error?: string } {
    const history = this.histories.get(session), action = history?.[history.length - 1];
    if (!action) return {};
    const error = action.validate?.();
    if (error) return { error };
    action.restore(); history.pop();
    return { label: action.label, inputs: action.inputs };
  }
}
