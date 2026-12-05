import { SegmentedControl, type SegmentedOption } from '../../../packages/components/primitives/SegmentedControl';
import type { GlassEdge, QuarterTurn } from '../../../tableStream/streamLayout';
import React from 'react';
import { MonitorUp } from 'lucide-react';
import { Button } from '../../../packages/components/primitives/button';
import { useAtlasUI } from '../../root/AtlasUIContext';
import { openPlayerWindow } from '../../../services/PlayerWindowPresenter';
import type { AtlasSettings, SettingsService } from '../../../services/SettingsService';
import { DEFAULT_SETTINGS } from '../../../services/atlasSettings';
import { initiativeMaxCardsOf, initiativeScaleOf, MAX_INITIATIVE_CARDS, MAX_INITIATIVE_SCALE } from '../../../services/playerInitiativeView';
import { SettingChoiceRow, SettingRow, SettingSliderRow, SettingToggleRow } from './SettingRows';
import { usePlayerViewSwitches, type PlayerViewSwitch, type ResourceAudienceChoice } from './playerViewSwitches';
import { PlayerAudienceControl } from './PlayerAudienceControl';
import { t } from '../../../i18n';
import { isDesktopApp } from '../../../platform/desktopOnly';

const renderSwitch = ({ id, label, hint, value, onToggle, disabledReason }: PlayerViewSwitch): React.ReactElement => (
  <SettingToggleRow key={id} label={label} hint={disabledReason ?? hint} value={value} onToggle={onToggle} disabled={disabledReason !== undefined} />
);

/** Whose tokens players see one resource on, its name beside the choice. */
const renderAudience = ({ id, label, audience, onChange }: ResourceAudienceChoice): React.ReactElement => (
  <SettingRow key={id} label={label}>
    <PlayerAudienceControl name={label} audience={audience} onChange={onChange} />
  </SettingRow>
);

/** The sliders: how large the players' initiative list is, and how many cards it shows. */
function InitiativeLookSliders({ settings }: { settings: SettingsService | undefined }): React.ReactElement {
  const values: AtlasSettings['localPlayerView'] = settings?.get('localPlayerView') ?? DEFAULT_SETTINGS.localPlayerView;
  const update = (changes: Partial<AtlasSettings['localPlayerView']>): void => settings?.set('localPlayerView', changes);
  const initiativeScale = initiativeScaleOf(values.initiativeScale);
  const maxCards = initiativeMaxCardsOf(values.initiativeMaxCards);
  return (
    <>
      <SettingSliderRow
        label={t('lpv.initiativeScale')}
        value={initiativeScale}
        min={1}
        max={MAX_INITIATIVE_SCALE}
        step={0.25}
        displayValue={t('lpv.initiativeScaleValue', { percent: Math.round(initiativeScale * 100) })}
        onChange={(value) => update({ initiativeScale: value })}
      />
      <SettingSliderRow
        label={t('lpv.initiativeMaxCards')}
        value={maxCards}
        min={0}
        max={MAX_INITIATIVE_CARDS}
        step={1}
        displayValue={maxCards === 0 ? t('lpv.initiativeMaxCardsAll') : String(maxCards)}
        onChange={(value) => update({ initiativeMaxCards: value })}
      />
    </>
  );
}

/** The edge a reader sits at, for a turn: turned 0 they sit at the board's bottom edge, 90 at its left, 180 at its top, 270 at its right. */
const READER_EDGE: Record<QuarterTurn, GlassEdge> = { 0: 'bottom', 90: 'left', 180: 'top', 270: 'right' };
const TURN_OF_READER: Record<GlassEdge, QuarterTurn> = { bottom: 0, left: 90, top: 180, right: 270 };

const edgeOptions = (): SegmentedOption<GlassEdge>[] => [
  { value: 'top', label: t('tableStream.edgeTop') },
  { value: 'right', label: t('tableStream.edgeRight') },
  { value: 'bottom', label: t('tableStream.edgeBottom') },
  { value: 'left', label: t('tableStream.edgeLeft') },
];

/** How the table stream's picture lies on the board: which way the map faces, and where the initiative list stands and faces. */
function TableStreamLayoutRows({ settings }: { settings: SettingsService }): React.ReactElement {
  const layout = settings.get('tableStreamLayout');
  return (
    <>
      <h3 className="atlas-command-palette-panel-heading">{t('tableStream.heading')}</h3>
      <SettingChoiceRow label={t('tableStream.mapReadsFrom')} hint={t('tableStream.mapReadsFromHint')}>
        <SegmentedControl<GlassEdge> value={READER_EDGE[layout.rotation]} options={edgeOptions()} ariaLabel={t('tableStream.mapReadsFrom')} onChange={(edge) => settings.set('tableStreamLayout', { rotation: TURN_OF_READER[edge] })} />
      </SettingChoiceRow>
      <SettingChoiceRow label={t('tableStream.trackerEdge')} hint={t('tableStream.trackerEdgeHint')}>
        <SegmentedControl<GlassEdge> value={layout.trackerEdge} options={edgeOptions()} ariaLabel={t('tableStream.trackerEdge')} onChange={(edge) => settings.set('tableStreamLayout', { trackerEdge: edge })} />
      </SettingChoiceRow>
      <SettingChoiceRow label={t('tableStream.trackerReadsFrom')} hint={t('tableStream.trackerReadsFromHint')}>
        <SegmentedControl<GlassEdge> value={READER_EDGE[layout.trackerFacing]} options={edgeOptions()} ariaLabel={t('tableStream.trackerReadsFrom')} onChange={(edge) => settings.set('tableStreamLayout', { trackerFacing: TURN_OF_READER[edge] })} />
      </SettingChoiceRow>
    </>
  );
}

export function PlayerViewSettingsPanel(): React.ReactElement {
  const { app, view } = useAtlasUI();
  const settingsService: SettingsService | undefined = view?.serviceManager?.getSettingsService();
  const switches = usePlayerViewSwitches(settingsService);
  // The player window is the desktop's: mobile has no second window to open
  const hasPlayerWindow = isDesktopApp();

  return (
    <div className="atlas-command-palette-panel">
      <div className="atlas-command-palette-panel-column">
        <h3 className="atlas-command-palette-panel-heading">{t('lpv.shared')}</h3>
        {switches.shared.map(renderSwitch)}
        {switches.tokens.map(renderSwitch)}
        {switches.resources.map(renderAudience)}
      </div>

      {(hasPlayerWindow || switches.online.length > 0) && (
        <div className="atlas-command-palette-panel-column">
          {hasPlayerWindow && (
            <>
              <h3 className="atlas-command-palette-panel-heading">{t('lpv.playerWindow')}</h3>
              <SettingToggleRow
                label={switches.view4k.label}
                hint={t('lpv.view4kHint')}
                value={switches.view4k.value}
                onToggle={switches.view4k.onToggle}
              />
              {renderSwitch(switches.touchMovesTokens)}
              {/* How the initiative list looks on the TV: online players' pages lay it out themselves */}
              {switches.initiativeLayout.map(renderSwitch)}
              {switches.initiative.map(renderSwitch)}
              <InitiativeLookSliders settings={settingsService} />
              <SettingRow label={t('lpv.notePreviews')} hint={t('lpv.notePreviewsHint')}>{null}</SettingRow>
              <Button variant="default" size="sm" className="atlas-command-palette-cta" onClick={() => void openPlayerWindow(app)}>
                <MonitorUp />
                {t('lpv.openWindow')}
              </Button>
              {settingsService && settingsService.get('experimental').tableStream === true && <TableStreamLayoutRows settings={settingsService} />}
            </>
          )}

          {switches.online.length > 0 && (
            <>
              <h3 className="atlas-command-palette-panel-heading">{t('lpv.online')}</h3>
              {switches.online.map(renderSwitch)}
            </>
          )}
        </div>
      )}
    </div>
  );
}
