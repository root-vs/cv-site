import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CHAPTER_PALETTES,
  EXPERIENCE_PHASES,
  WORK_EXPERIENCE_COMPANY,
} from '../data/cvVault';
import type { CubeThemeMode } from './ObsidianBrainCanvas';
import { staggerItemVariants } from './StorySection';
import { useHorizontalSwipe } from '../utils/useHorizontalSwipe';

interface WorkExperienceSectionProps {
  onFocusNode: (nodeId: string) => void;
  theme?: CubeThemeMode;
  isActiveSection?: boolean;
}

export function WorkExperienceSection({
  onFocusNode,
  theme = 'obsidian',
  isActiveSection = false,
}: WorkExperienceSectionProps) {
  const [activePhaseId, setActivePhaseId] = useState<string>(EXPERIENCE_PHASES[0].id);
  const wasActiveRef = useRef(isActiveSection);

  useEffect(() => {
    if (wasActiveRef.current && !isActiveSection) {
      setActivePhaseId(EXPERIENCE_PHASES[0].id);
    }
    wasActiveRef.current = isActiveSection;
  }, [isActiveSection]);
  const isLight = theme === 'light';
  const accentHex = isLight
    ? CHAPTER_PALETTES.experience.lightInk
    : CHAPTER_PALETTES.experience.obsidian;

  const activePhase =
    EXPERIENCE_PHASES.find((p) => p.id === activePhaseId) || EXPERIENCE_PHASES[0];

  const handleSelectPhase = (phaseId: string, nodeId: string) => {
    setActivePhaseId(phaseId);
    onFocusNode(nodeId);
  };

  const stepPhase = (delta: 1 | -1) => {
    const curIdx = Math.max(
      0,
      EXPERIENCE_PHASES.findIndex((p) => p.id === activePhaseId)
    );
    const nextIdx = Math.min(EXPERIENCE_PHASES.length - 1, Math.max(0, curIdx + delta));
    if (nextIdx !== curIdx) {
      const nextPhase = EXPERIENCE_PHASES[nextIdx];
      setActivePhaseId(nextPhase.id);
      onFocusNode(nextPhase.nodeId);
    }
  };

  const swipeHandlers = useHorizontalSwipe({
    onNext: () => stepPhase(1),
    onPrev: () => stepPhase(-1),
  });

  useEffect(() => {
    if (!isActiveSection) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;

      e.preventDefault();
      stepPhase(e.key === 'ArrowRight' ? 1 : -1);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActiveSection, activePhaseId, onFocusNode]);

  return (
    <motion.div
      variants={staggerItemVariants}
      {...swipeHandlers}
      className="touch-pan-y space-y-5"
    >
      <p className="text-sm font-medium text-teal-700 dark:text-teal-200/85">
        {WORK_EXPERIENCE_COMPANY}
      </p>

      {/* Architectural Sliding Timeline Selector */}
      <div
        role="tablist"
        aria-label="Sytel Reply career milestones"
        className="no-scrollbar flex flex-nowrap gap-3.5 overflow-x-auto border-b border-slate-900/12 pb-1 dark:border-white/12 sm:gap-7"
      >
        {EXPERIENCE_PHASES.map((phase) => {
          const isSelected = phase.id === activePhase.id;
          return (
            <button
              key={phase.id}
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleSelectPhase(phase.id, phase.nodeId)}
              className={`relative cursor-pointer whitespace-nowrap shrink-0 pb-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-300 sm:pb-3 ${
                isSelected
                  ? 'text-teal-800 dark:text-teal-200'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <div className="text-[11px] font-semibold sm:text-sm">{phase.shortLabel}</div>
              <div className="font-mono-tabular mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 sm:text-[11px]">
                {phase.period}
              </div>
              {isSelected && (
                <motion.div
                  layoutId="exp-phase-underline"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  className="absolute bottom-0 left-0 right-0 h-[2px]"
                  style={{
                    backgroundColor: accentHex,
                    boxShadow: isLight ? 'none' : `0 0 12px ${accentHex}d9`,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Fixed-Min-Height Wrapper: tab switches never resize or shift the menu/header above */}
      <div className="min-h-[540px] sm:min-h-[455px] lg:min-h-[430px]">
        <AnimatePresence mode="wait">
          <motion.div
            key={activePhase.id}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4 pt-1"
          >
            <ul className="divide-y divide-slate-900/10 dark:divide-white/10">
              {activePhase.activities.map((activity, idx) => (
                <motion.li
                  key={idx}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.035, duration: 0.28 }}
                  className="py-2.5 first:pt-1 last:pb-0 sm:py-3.5"
                >
                  <p className="text-[13px] leading-relaxed text-slate-900 dark:text-slate-100 sm:text-sm">
                    {activity.description}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-teal-700 dark:text-teal-300/90">
                      Stack:{' '}
                    </span>
                    {activity.skills.join(' · ')}
                  </p>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
