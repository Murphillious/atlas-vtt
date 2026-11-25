import type { InitiativeLayout } from '../initiative/initiativeLayout';
import type { Screen } from '../types/playerFrame';
import { STREAM_SCREEN } from './streamProtocol';

/** A turn in quarters, degrees clockwise. */
export type QuarterTurn = 0 | 90 | 180 | 270;
/** An edge of the board's glass, as the board itself stands: its own top, right, bottom and left. */
export type GlassEdge = 'top' | 'right' | 'bottom' | 'left';

const TURNS: readonly QuarterTurn[] = [0, 90, 180, 270];
const EDGES: readonly GlassEdge[] = ['top', 'right', 'bottom', 'left'];

/**
 * How the streamed picture lies on a board flat on a table, where nobody sits at "the bottom" by
 * default. Each turn names the edge its reader sits at, by how far the content is turned for
 * them: 0 reads from the glass' bottom edge, 90 from its left, 180 from its top, 270 from its right.
 */
export interface TableStreamLayout {
  /** How far the map is turned. */
  readonly rotation: QuarterTurn;
  /** The edge of the glass the initiative list stands at. */
  readonly trackerEdge: GlassEdge;
  /** How far the initiative list's portraits and text are turned. */
  readonly trackerFacing: QuarterTurn;
}

export const DEFAULT_TABLE_STREAM_LAYOUT: TableStreamLayout = { rotation: 0, trackerEdge: 'right', trackerFacing: 0 };

/** A stored layout, each part the default's where it is none of its choices. */
export function readTableStreamLayout(value: unknown): TableStreamLayout {
  const stored: Partial<Record<keyof TableStreamLayout, unknown>> = typeof value === 'object' && value !== null ? value : {};
  return {
    rotation: TURNS.find((turn) => turn === stored.rotation) ?? DEFAULT_TABLE_STREAM_LAYOUT.rotation,
    trackerEdge: EDGES.find((edge) => edge === stored.trackerEdge) ?? DEFAULT_TABLE_STREAM_LAYOUT.trackerEdge,
    trackerFacing: TURNS.find((turn) => turn === stored.trackerFacing) ?? DEFAULT_TABLE_STREAM_LAYOUT.trackerFacing,
  };
}

/**
 * The edge an element at `edge` of the glass stands at in a layer turned by `facing`: the edge its
 * own reader calls it. A list at the glass' left edge, read from the glass' top (turned 180), is
 * at its reader's right.
 */
export function layerEdge(edge: GlassEdge, facing: QuarterTurn): GlassEdge {
  return EDGES[(EDGES.indexOf(edge) - facing / 90 + 4) % 4] ?? edge;
}

/** The screen the players' frame is rendered for: the stream's, its sides swapped where the map lies a quarter turned. */
export function streamScreenFor(rotation: QuarterTurn): Screen {
  const { width, height, resolution } = STREAM_SCREEN;
  return rotation === 90 || rotation === 270 ? { width: height, height: width, resolution } : { width, height, resolution };
}

/** The initiative list as the stream's page shows it: one list, at the edge its own readers call it, drawn in their layer. */
export function streamInitiativeLayout(layout: TableStreamLayout): InitiativeLayout {
  const dock = layerEdge(layout.trackerEdge, layout.trackerFacing);
  return { fromTurn: true, dock, edges: [dock], facesPlayers: false };
}
