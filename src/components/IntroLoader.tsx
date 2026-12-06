import { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';

interface IntroLoaderProps {
  onComplete: () => void;
}

export function IntroLoader({ onComplete }: IntroLoaderProps) {
  const prefersReducedMotion = useReducedMotion();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const duration = prefersReducedMotion ? 260 : 1450;
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [prefersReducedMotion]);

  return (
    <AnimatePresence onExitComplete={onComplete}>
      {visible && (
        <motion.div
          key="intro-loader"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.2 : 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[10000] flex flex-col items-center justify-center bg-[#f4f7fb] px-6 text-slate-900 dark:bg-[#04070a] dark:text-slate-100"
          aria-label="Loading 3D Experience"
        >
          <div className="flex flex-col items-center gap-6">
            {/* Minimalist Isometric Luminous Cube Materialization */}
            <div className="relative flex h-24 w-24 items-center justify-center">
              <svg
                viewBox="0 0 100 100"
                className="h-24 w-24 overflow-visible"
                fill="none"
                aria-hidden="true"
              >
                {/* Outer Cube Hexagon */}
                <motion.path
                  d="M50 8 L86 29 L86 71 L50 92 L14 71 L14 29 Z"
                  className="stroke-teal-700 dark:stroke-teal-300"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: prefersReducedMotion ? 1 : 0, opacity: 0.2 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: prefersReducedMotion ? 0.15 : 0.95, ease: [0.16, 1, 0.3, 1] }}
                />
                {/* Inner Structural Fissure Y-Axes */}
                <motion.path
                  d="M50 50 L50 92 M50 50 L14 29 M50 50 L86 29"
                  className="stroke-cyan-600 dark:stroke-sky-300"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  initial={{ pathLength: prefersReducedMotion ? 1 : 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 0.9 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.15 : 0.75,
                    delay: prefersReducedMotion ? 0 : 0.25,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                />
                {/* Core Vertex Monogram Dot */}
                <motion.circle
                  cx="50"
                  cy="50"
                  r="4.5"
                  className="fill-teal-700 dark:fill-teal-300"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.1 : 0.45,
                    delay: prefersReducedMotion ? 0 : 0.45,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                />
              </svg>
            </div>

            <div className="space-y-3 text-center">
              <motion.p
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.12 }}
                className="font-display text-sm font-bold tracking-[0.22em] text-slate-900 uppercase dark:text-slate-100 sm:text-base"
              >
                Valerio Serino
              </motion.p>

              {/* Precision Assembly Line */}
              <div className="mx-auto h-[2px] w-36 overflow-hidden rounded-full bg-slate-900/12 dark:bg-white/10">
                <motion.div
                  initial={{ scaleX: prefersReducedMotion ? 1 : 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.15 : 1.25,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="h-full origin-left bg-teal-700 dark:bg-teal-300"
                />
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
