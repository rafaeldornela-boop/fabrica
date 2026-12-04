import React from 'react';
import { CanvasHighlightTarget } from '../canvas/factoryRenderer';
import { CheckIcon, CloseIcon, PlayIcon, SlidersIcon } from './Icons';
import { UnlockNoticeItem } from './progressionFlags';
import { TutorialStepContent } from './tutorialState';

interface TutorialBannerProps {
  tutorialStep: TutorialStepContent | null;
  unlockNotice: UnlockNoticeItem | null;
  hiddenByOverlay?: boolean;
  onAdvanceTutorial: () => void;
  onDismissTutorial: () => void;
  onFocusTarget?: (target: CanvasHighlightTarget) => void;
  onDismissUnlockNotice: () => void;
}

export const TutorialBanner: React.FC<TutorialBannerProps> = ({
  tutorialStep,
  unlockNotice,
  hiddenByOverlay = false,
  onAdvanceTutorial,
  onDismissTutorial,
  onFocusTarget,
  onDismissUnlockNotice,
}) => {
  if (hiddenByOverlay) return null;
  if (!tutorialStep && !unlockNotice) return null;

  return (
    <div className="fixed top-[62px] sm:top-[68px] left-2.5 right-2.5 sm:left-4 sm:right-auto sm:w-[376px] z-20 pointer-events-none space-y-2">
      {unlockNotice && (
        <div
          data-testid="unlock-notice-banner"
          data-unlock-key={unlockNotice.key}
          className="pointer-events-auto rounded-xl bg-[#132922]/96 border border-[#42ba84]/55 shadow-[0_10px_28px_rgba(0,0,0,0.42)] px-3.5 py-2.5 flex items-start justify-between gap-2.5"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#1a3a2f] flex items-center justify-center shrink-0 mt-0.5">
              <CheckIcon className="w-4 h-4 text-[#42ba84]" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#70d4a6]">{unlockNotice.title}</div>
              <p className="text-xs text-[#e2e8f0] leading-snug mt-0.5">
                {unlockNotice.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissUnlockNotice}
            aria-label="Fechar aviso de liberação"
            className="min-h-[32px] min-w-[32px] rounded-lg text-[#9aa8bb] hover:text-white hover:bg-[#1e3f33] flex items-center justify-center cursor-pointer shrink-0"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      )}

      {tutorialStep && (
        <aside
          aria-label="Orientação inicial"
          data-testid="tutorial-banner"
          data-tutorial-step={tutorialStep.id}
          className="pointer-events-auto rounded-2xl bg-[#121925]/96 border border-[#eba030]/55 shadow-[0_14px_34px_rgba(0,0,0,0.52)] p-3.5 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded-md bg-[#2a2012] border border-[#eba030]/40 font-mono text-xs font-bold text-[#eba030] shrink-0">
                {tutorialStep.stepNumber}/{tutorialStep.totalSteps}
              </span>
              <h2 className="text-sm font-bold text-[#f3f6fa] truncate">
                {tutorialStep.title}
              </h2>
            </div>
            <button
              type="button"
              data-testid="tutorial-dismiss-btn"
              onClick={onDismissTutorial}
              aria-label="Dispensar tutorial"
              className="min-h-[32px] min-w-[32px] rounded-lg text-[#9aa8bb] hover:text-white hover:bg-[#1f2939] flex items-center justify-center cursor-pointer shrink-0"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-[#e2e8f0] leading-relaxed">{tutorialStep.guidance}</p>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            {tutorialStep.target && onFocusTarget ? (
              <button
                type="button"
                data-testid="tutorial-focus-target-btn"
                onClick={() => onFocusTarget(tutorialStep.target)}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#1a2434] hover:bg-[#233147] border border-[#eba030]/35 text-[#fde68a] text-xs font-semibold flex items-center gap-1.5 cursor-pointer truncate"
              >
                <SlidersIcon className="w-3.5 h-3.5 text-[#eba030] shrink-0" />
                <span className="truncate">{tutorialStep.targetLabel}</span>
              </button>
            ) : (
              <span className="text-xs font-semibold text-[#9aa8bb] truncate">
                {tutorialStep.targetLabel}
              </span>
            )}

            <button
              type="button"
              data-testid="tutorial-next-btn"
              onClick={onAdvanceTutorial}
              className="min-h-[36px] px-3.5 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>{tutorialStep.actionButtonLabel}</span>
              <PlayIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </aside>
      )}
    </div>
  );
};
