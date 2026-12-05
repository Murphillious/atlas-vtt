export interface ApiVersion {
  readonly major: number;
  readonly minor: number;
}

/** Takes back what a call added: the setting, the overlay. Calling it again, or after Atlas unloaded, does nothing. */
export type Remove = () => void;

/** Fills `el`, a row of Appearance settings, while the panel shows it; what it returns runs when the panel goes. */
export type SettingMount = (el: HTMLElement) => (() => void) | void;

/** A picture Atlas draws over every token's ring, sized by the ring and turned with the token's art. */
export interface TokenOverlay {
  /** The picture's URL; a data URL keeps it offline. */
  readonly image: string;
  /** The picture's width in ring diameters: 1 fits the ring, more reaches past it. */
  readonly span: number;
}

/** One picture of a token's look. */
export interface TokenLayer {
  /** The picture's URL; a data URL keeps it offline. */
  readonly image: string;
  /** The picture's width in diameters of `of`. */
  readonly span: number;
  /** What `span` counts in: the ring's outer diameter (the default) or the art's disc. */
  readonly of?: 'ring' | 'art';
  /** Whether the picture takes the token's ring colour. */
  readonly tint?: boolean;
  /** Whether the picture lies under the token's art instead of over it. */
  readonly under?: boolean;
}

/** What a plugin draws on one token, where its ring lies or under its art, turned with the art. */
export interface TokenLook {
  readonly layers: readonly TokenLayer[];
  /** Whether Atlas leaves its own ring out. */
  readonly hideRing?: boolean;
  /** The art's diameter as a share of the ring's outer diameter, for a ring of the plugin's own; unset keeps Atlas' geometry. */
  readonly artShare?: number;
  /** Prototype only: the layers stand in for the pop-out this branch draws itself. */
  readonly replacesPopOut?: boolean;
  /** Prototype only: the layers stand in for the backdrop this branch draws itself. */
  readonly replacesBackdrop?: boolean;
}

/** Asked for every token as it is drawn, with a copy of the token as its map holds it; must answer at once. */
export type TokenLookSource = (token: Readonly<Record<string, unknown>>) => TokenLook | null | undefined;

/** A source of looks a plugin added. */
export interface TokenLooks {
  readonly remove: Remove;
  /** Draws every token anew: the source's answers changed (a picture is ready, a setting changed). */
  readonly refresh: () => void;
}

/** What Atlas VTT offers other plugins: `app.plugins.plugins['atlas-vtt'].api`. */
export interface AtlasApi {
  readonly apiVersion: ApiVersion;
  readonly atlasVersion: string;
  readonly appearance: {
    /** Adds a row to Appearance settings, beside the accent colour. */
    readonly addSetting: (mount: SettingMount) => Remove;
  };
  readonly tokens: {
    /** Draws `overlay` over every token on the map, in the player window too. */
    readonly addOverlay: (overlay: TokenOverlay) => Remove;
    /** Asks `source` what to draw on each token, in the player window too. */
    readonly addLook: (source: TokenLookSource) => TokenLooks;
  };
}
