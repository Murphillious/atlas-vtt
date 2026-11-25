import { describe, expect, it } from 'vitest';
import { DEFAULT_TABLE_STREAM_LAYOUT, layerEdge, readTableStreamLayout, streamInitiativeLayout, streamScreenFor } from '../../src/app/tableStream/streamLayout';

describe('how the table stream lies on its board', () => {
  it('reads a stored layout, each part the default\'s where it is no choice', () => {
    expect(readTableStreamLayout({ rotation: 180, trackerEdge: 'left', trackerFacing: 270 })).toEqual({ rotation: 180, trackerEdge: 'left', trackerFacing: 270 });
    expect(readTableStreamLayout({ rotation: 45, trackerEdge: 'middle', trackerFacing: '90' })).toEqual(DEFAULT_TABLE_STREAM_LAYOUT);
    for (const stored of [null, undefined, 'right', 7, []]) expect(readTableStreamLayout(stored)).toEqual(DEFAULT_TABLE_STREAM_LAYOUT);
  });

  it('names the edge a list stands at as its own readers call it', () => {
    // Read from the glass' bottom, edges are the glass' own
    for (const edge of ['top', 'right', 'bottom', 'left'] as const) expect(layerEdge(edge, 0)).toBe(edge);
    // Read from the glass' top, everything is the other way round
    expect(layerEdge('left', 180)).toBe('right');
    expect(layerEdge('top', 180)).toBe('bottom');
    // Read from the glass' left edge (turned a quarter clockwise), the glass' left edge is at the readers' feet
    expect(layerEdge('left', 90)).toBe('bottom');
    expect(layerEdge('top', 90)).toBe('left');
    // And from its right edge, at their feet is the glass' right
    expect(layerEdge('right', 270)).toBe('bottom');
    expect(layerEdge('top', 270)).toBe('right');
  });

  it('draws one initiative list, at that edge, in its readers\' layer', () => {
    expect(streamInitiativeLayout({ rotation: 0, trackerEdge: 'left', trackerFacing: 90 })).toEqual({ fromTurn: true, dock: 'bottom', edges: ['bottom'], facesPlayers: false });
  });

  it('renders the frame for the glass, its sides swapped where the map lies a quarter turned', () => {
    expect(streamScreenFor(0)).toEqual({ width: 1920, height: 1080, resolution: 2 });
    expect(streamScreenFor(180)).toEqual({ width: 1920, height: 1080, resolution: 2 });
    expect(streamScreenFor(90)).toEqual({ width: 1080, height: 1920, resolution: 2 });
    expect(streamScreenFor(270)).toEqual({ width: 1080, height: 1920, resolution: 2 });
  });
});
