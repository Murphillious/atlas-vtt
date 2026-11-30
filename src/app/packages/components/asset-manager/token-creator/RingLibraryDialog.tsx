import React, { useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Info, Trash2, Upload } from 'lucide-react';
import type { App } from 'obsidian';
import { t } from '../../../../i18n';
import { RingStyleService } from '../../../../services/tokenRings/RingStyleService';
import { convertRingImage, ringImageWarnings, type RingImageWarning } from '../../../../tokenRings/ringImage';
import { MAX_RING_OPENING, MIN_RING_OPENING, type RingKind } from '../../../../tokenRings/ringStyles';
import { DEFAULT_RING_OPENING } from '../../../../tokenRings/storedRing';
import { useRingStyles } from '../../../../tokenRings/useRingStyles';
import { confirmAction } from '../../../../ui/confirmDialog';
import { assetNameFromFileName } from '../../../../services/assetImageFiles';
import { CloseButton } from '../../primitives/CloseButton';
import { Button } from '../../primitives/button';
import { dialogOverlayMotion, useDialogWindowVariants } from '../../primitives/dialogMotion';
import { SegmentedControl } from '../../primitives/SegmentedControl';
import { Slider } from '../../primitives/slider';
import { LabelTooltip } from '../../primitives/tooltip';
import { useFocusTrap } from '../../primitives/useFocusTrap';
import { revokeIfBlob } from './previewItems';
import { RingStyleSelect } from './RingStyleSelect';

const WARNING_TEXT: Record<RingImageWarning, () => string> = {
  'not-square': () => t('token.ringWarnNotSquare'),
  small: () => t('token.ringWarnSmall'),
  'centre-filled': () => t('token.ringWarnCentre'),
};

interface Draft {
  file: File;
  url: string;
  name: string;
  kind: RingKind;
  opening: number;
  warnings: RingImageWarning[];
}

/** The vault's own token rings: what the user added, and the form that adds one. */
interface RingLibraryDialogProps {
  app: App;
  isOpen: boolean;
  onClose: () => void;
  /** The collection the creator saves into, whose new tokens start with `collectionRing`. */
  collectionName: string;
  collectionRing: string | undefined;
  onCollectionRingChange: (ringStyleId: string | undefined) => void;
}

export function RingLibraryDialog({ app, isOpen, onClose, collectionName, collectionRing, onCollectionRingChange }: RingLibraryDialogProps): React.JSX.Element {
  const service = RingStyleService.forApp(app);
  // The registry's rings are the ones that can be drawn: a ring appears here once its image is read
  const shown = useRingStyles();
  const rings = (service?.list() ?? []).filter((ring) => shown.some((style) => style.id === ring.id));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const windowRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const nameId = useId();
  const openingId = useId();
  useFocusTrap(windowRef, isOpen);
  const windowVariants = useDialogWindowVariants();

  const drop = (): void => {
    if (draft) revokeIfBlob(draft.url);
    setDraft(null);
    setError('');
  };
  const close = (): void => { drop(); onClose(); };

  const pick = (file: File | undefined): void => {
    if (!file) return;
    if (draft) revokeIfBlob(draft.url);
    setError('');
    setDraft({ file, url: URL.createObjectURL(file), name: assetNameFromFileName(file.name), kind: 'tint', opening: DEFAULT_RING_OPENING, warnings: [] });
  };

  const add = async (): Promise<void> => {
    if (!draft || !service) return;
    const problem = service.nameError(draft.name);
    if (problem) { setError(problem); return; }
    setSaving(true);
    try {
      await service.add({ name: draft.name, kind: draft.kind, opening: draft.opening, image: await convertRingImage(draft.file) });
      drop();
    } catch (cause) {
      console.error('[Atlas] Adding the token ring failed:', cause);
      setError(t('token.ringAddFailed'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string, name: string): Promise<void> => {
    const confirmed = await confirmAction({ title: t('token.ringDelete', { name }), message: [t('token.ringDeleteHint')], confirmLabel: t('common.delete'), destructive: true });
    if (confirmed) await service?.remove(id);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div {...dialogOverlayMotion} className="atlas-vtt-plugin atlas-vtt-root atlas-ring-library-modal" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) close(); }}>
          <motion.div ref={windowRef} className="atlas-ring-library" variants={windowVariants} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
            <div className="atlas-ring-library__header">
              <h2 id={titleId}>{t('token.ringLibrary')}</h2>
              <CloseButton onClick={close} />
            </div>
            <div className="atlas-ring-library__body">
              <div className="atlas-ring-library__default">
                <span>{t('token.ringCollectionDefault', { collection: collectionName })}</span>
                <RingStyleSelect className="atlas-setting-dropdown" value={collectionRing} onChange={onCollectionRingChange} />
              </div>
              <ul className="atlas-ring-library__list" aria-label={t('token.ringYours')}>
                {rings.length === 0 && <li className="atlas-ring-library__empty">{t('token.ringNone')}</li>}
                {rings.map((ring) => (
                  <li key={ring.id} className="atlas-ring-library__row">
                    <img className="atlas-ring-library__thumb" src={shown.find((style) => style.id === ring.id)?.image} alt="" />
                    <span className="atlas-ring-library__name">{ring.name}</span>
                    <span className="atlas-ring-library__kind">{ring.kind === 'tint' ? t('token.ringKindTint') : t('token.ringKindFixed')}</span>
                    <LabelTooltip label={t('common.delete')}>
                      <Button variant="ghost" size="icon" aria-label={t('token.ringDelete', { name: ring.name })} onClick={() => { void remove(ring.id, ring.name); }}><Trash2 /></Button>
                    </LabelTooltip>
                  </li>
                ))}
              </ul>

              <div className="atlas-ring-library__upload">
                <Button variant="secondary" onClick={() => fileRef.current?.click()}><Upload /><span>{t('token.ringChoose')}</span></Button>
                <LabelTooltip label={t('token.ringSpecs')} multiline>
                  <span className="atlas-ring-library__info" role="img" tabIndex={0} aria-label={t('token.ringSpecsLabel')}><Info size={14} aria-hidden="true" /></span>
                </LabelTooltip>
                <input ref={fileRef} type="file" accept="image/png,image/webp" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
              </div>

              {draft && (
                <div className="atlas-ring-library__form">
                  <div className="atlas-ring-library__preview" aria-hidden="true">
                    <span className="atlas-ring-library__disc" style={{ width: `${draft.opening * 100}%`, height: `${draft.opening * 100}%` }} />
                    <img src={draft.url} alt="" onLoad={(e) => { const warnings = ringImageWarnings(e.currentTarget); setDraft((current) => (current ? { ...current, warnings } : current)); }} />
                  </div>
                  <div className="atlas-ring-library__fields">
                    <label htmlFor={nameId}>{t('token.ringName')}</label>
                    <input id={nameId} type="text" value={draft.name} spellCheck={false} onChange={(e) => { setError(''); setDraft({ ...draft, name: e.target.value }); }} />
                    <SegmentedControl<RingKind>
                      ariaLabel={t('token.ringKind')}
                      value={draft.kind}
                      onChange={(kind) => setDraft({ ...draft, kind })}
                      options={[
                        { value: 'tint', label: t('token.ringKindTint'), hint: t('token.ringKindTintHint') },
                        { value: 'fixed', label: t('token.ringKindFixed'), hint: t('token.ringKindFixedHint') },
                      ]}
                    />
                    <span id={openingId}>{t('token.ringOpening', { percent: Math.round(draft.opening * 100) })}</span>
                    <Slider aria-labelledby={openingId} value={[draft.opening]} min={MIN_RING_OPENING} max={MAX_RING_OPENING} step={0.01} onValueChange={(value) => setDraft({ ...draft, opening: value[0] ?? draft.opening })} />
                    {draft.warnings.map((warning) => <p key={warning} className="atlas-ring-library__warning">{WARNING_TEXT[warning]()}</p>)}
                    {error && <p className="atlas-ring-library__error" role="alert">{error}</p>}
                  </div>
                </div>
              )}
            </div>
            <div className="atlas-ring-library__footer">
              <Button variant="outline" onClick={close}>{t('common.close')}</Button>
              <Button variant="default" disabled={!draft || saving || !service} onClick={() => { void add(); }}>{t('token.ringAdd')}</Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
