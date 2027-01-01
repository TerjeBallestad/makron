// Small entry helpers for the views that have not moved to the .NET server yet (SB-200).
import TT from '../../i18n';
import type { Entry } from '../../../../shared/types';

export function sumMin(entries: Entry[]): number {
  return entries.reduce((sum, entry) => sum + TT.entryMinutes(entry), 0);
}
