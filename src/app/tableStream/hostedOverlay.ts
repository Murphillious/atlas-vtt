import type { PlayerOverlay } from '../services/PlayerSceneOverlay';

/**
 * A player overlay drawn into a host of its own, off the player window: it is presented, held and
 * let go with the window's overlays, and its elements are read by whoever shows them elsewhere
 * (the table stream's page). The host outlives the overlay: the next scene's overlay draws into
 * the same one, so whoever watches it never watches an element nobody draws into any more.
 */
export class HostedOverlay implements PlayerOverlay {
  constructor(private readonly overlay: PlayerOverlay, readonly host: HTMLElement) {}

  mount(): void {
    this.host.empty();
    this.overlay.mount(this.host);
  }

  present(...scene: Parameters<PlayerOverlay['present']>): void {
    this.overlay.present(...scene);
  }

  releaseSource(): void {
    this.overlay.releaseSource?.();
  }

  hold(): void {
    this.overlay.hold();
  }

  refresh(): void {
    this.overlay.refresh?.();
  }

  destroy(): void {
    this.overlay.destroy();
    this.host.empty();
  }
}
