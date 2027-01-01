// Client-local types: the route, and small grid/navigation helper signatures.
import type React from 'react';

/** The in-app route (no router; App holds this in state). `review` is admin-only (SB-025). */
export type Route =
  | { view: 'today' | 'week' | 'reports' | 'invoice' | 'review' | 'settings'; id?: undefined }
  | { view: 'project'; id: string };

export type SetRoute = React.Dispatch<React.SetStateAction<Route>>;

// ---- time grid cell wiring ----
/** A focusable grid cell is an input (time/task/note) or the bill toggle button. */
export type GridCell = HTMLInputElement | HTMLButtonElement;
/** reg(id, col) -> a React ref callback that registers the cell element for keyboard nav. */
export type RegisterCell = (id: string, col: number) => (el: GridCell | null) => void;
/** nav(rowId, col, dir) -> move focus to an adjacent cell. */
export type NavigateCell = (rowId: string, col: number, dir: 'up' | 'down' | 'left' | 'right') => void;
