import { useEffect, useRef, useState } from 'react';
import { Maximize2, Play, Pause, Volume2, VolumeX, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CINEMA_FILMS, CinemaFilm } from '../data/cvVault';
import { staggerItemVariants } from './StorySection';
import { useHorizontalSwipe } from '../utils/useHorizontalSwipe';

interface CinemaSectionProps {
  onFocusNode: (nodeId: string) => void;
  isActiveSection?: boolean;
}

export function CinemaSection({
  onFocusNode,
  isActiveSection = true,
}: CinemaSectionProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [hasStartedPreview, setHasStartedPreview] = useState(false);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [modalFilm, setModalFilm] = useState<CinemaFilm | null>(null);
  const [failedLocalIds, setFailedLocalIds] = useState<Record<string, boolean>>({});
  const [unavailableIds, setUnavailableIds] = useState<Record<string, boolean>>({});
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wasActiveRef = useRef(isActiveSection);

  const activeFilm = CINEMA_FILMS[activeIndex];
  const getFilmSrc = (film: CinemaFilm) =>
    failedLocalIds[film.id] && film.fallbackVideoUrl ? film.fallbackVideoUrl : film.videoUrl;
  const activeVideoSrc = getFilmSrc(activeFilm);
  const isActiveUnavailable = Boolean(unavailableIds[activeFilm.id]);

  const handleVideoError = (film: CinemaFilm) => {
    if (film.fallbackVideoUrl && !failedLocalIds[film.id]) {
      setFailedLocalIds((prev) => ({ ...prev, [film.id]: true }));
      return;
    }
    setUnavailableIds((prev) => ({ ...prev, [film.id]: true }));
    setIsPlayingPreview(false);
    setHasStartedPreview(false);
  };

  const stopAndResetPreview = () => {
    const video = previewVideoRef.current;
    if (video) {
      video.pause();
      try {
        video.currentTime = 0;
      } catch {
        // Ignore seek reset errors if metadata not loaded yet
      }
    }
    setIsPlayingPreview(false);
    setHasStartedPreview(false);
  };

  const selectFilm = (idx: number) => {
    const normalized = (idx + CINEMA_FILMS.length) % CINEMA_FILMS.length;
    stopAndResetPreview();
    setActiveIndex(normalized);
    onFocusNode(CINEMA_FILMS[normalized].nodeId);
  };

  const handleStartOrTogglePlay = () => {
    if (!isActiveSection) return;
    if (unavailableIds[activeFilm.id]) {
      setUnavailableIds((prev) => ({ ...prev, [activeFilm.id]: false }));
      setFailedLocalIds((prev) => ({ ...prev, [activeFilm.id]: false }));
    }
    const video = previewVideoRef.current;
    if (!hasStartedPreview) {
      setHasStartedPreview(true);
      setIsPlayingPreview(true);
      if (video) {
        video.muted = isMuted;
        video.play().catch(() => {
          // If unmuted autoplay is blocked, retry muted and sync button
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {});
        });
      }
      return;
    }

    if (isPlayingPreview) {
      setIsPlayingPreview(false);
      video?.pause();
    } else {
      setIsPlayingPreview(true);
      if (video) {
        video.muted = isMuted;
        video.play().catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {});
        });
      }
    }
  };

  const handleToggleAudio = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (previewVideoRef.current) {
      previewVideoRef.current.muted = nextMuted;
    }
  };

  const handleOpenFullscreen = () => {
    if (previewVideoRef.current) {
      previewVideoRef.current.pause();
    }
    setIsPlayingPreview(false);
    setModalFilm(activeFilm);
  };

  useEffect(() => {
    const video = previewVideoRef.current;
    if (!video) return;
    video.muted = isMuted;
    if (hasStartedPreview && isPlayingPreview && video.paused) {
      video.play().catch(() => {
        video.muted = true;
        setIsMuted(true);
        video.play().catch(() => {});
      });
    }
  }, [isMuted, activeVideoSrc, hasStartedPreview, isPlayingPreview]);

  useEffect(() => {
    if (modalFilm && previewVideoRef.current) {
      previewVideoRef.current.pause();
    }
  }, [modalFilm]);

  useEffect(() => {
    if (!isActiveSection) {
      stopAndResetPreview();
      setModalFilm(null);
      if (wasActiveRef.current) {
        setActiveIndex(0);
      }
    }
    wasActiveRef.current = isActiveSection;
  }, [isActiveSection]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          stopAndResetPreview();
          setModalFilm(null);
        }
      },
      { threshold: 0.3 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const stepFilm = (delta: 1 | -1) => {
    const nextIdx = Math.min(CINEMA_FILMS.length - 1, Math.max(0, activeIndex + delta));
    if (nextIdx !== activeIndex) {
      stopAndResetPreview();
      setActiveIndex(nextIdx);
      onFocusNode(CINEMA_FILMS[nextIdx].nodeId);
    }
  };

  const swipeHandlers = useHorizontalSwipe({
    onNext: () => stepFilm(1),
    onPrev: () => stepFilm(-1),
    enabled: !modalFilm,
  });

  useEffect(() => {
    if (!isActiveSection || modalFilm) return;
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
      stepFilm(e.key === 'ArrowRight' ? 1 : -1);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActiveSection, modalFilm, activeIndex, onFocusNode]);

  useEffect(() => {
    if (!modalFilm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalFilm(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalFilm]);

  return (
    <motion.div
      ref={containerRef}
      variants={staggerItemVariants}
      {...swipeHandlers}
      className="touch-pan-y space-y-4"
    >
      {/* Film Selector Toggle */}
      <div className="flex items-center justify-start">
        <div className="no-scrollbar inline-flex max-w-full items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-900/12 bg-white/95 p-1 shadow-xs dark:border-white/10 dark:bg-[#080d12]/92">
          {CINEMA_FILMS.map((film, idx) => {
            const selected = idx === activeIndex;
            return (
              <button
                key={film.id}
                type="button"
                onClick={() => selectFilm(idx)}
                className={`cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors duration-200 sm:px-3.5 sm:text-xs ${
                  selected
                    ? 'bg-pink-700 text-white shadow-xs dark:bg-pink-400/18 dark:text-pink-200 dark:ring-1 dark:ring-pink-300/45'
                    : 'text-slate-600 hover:bg-pink-50 hover:text-pink-800 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-100'
                }`}
              >
                {film.title} · {film.year}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Compact Interactive Carousel Card with locked minimum height */}
      <div className="min-h-[430px] sm:min-h-[450px] md:min-h-[305px]">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeFilm.id}
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden rounded-2xl border border-slate-900/12 bg-white shadow-xl dark:border-white/10 dark:bg-[#090f15]/92 dark:shadow-2xl"
          >
            <div className="grid grid-cols-1 items-stretch md:grid-cols-12">
              {/* Video Cover & Inline Player Surface */}
              <div className="relative bg-black md:col-span-7">
                <video
                  ref={previewVideoRef}
                  key={activeVideoSrc}
                  src={activeVideoSrc}
                  poster={activeFilm.posterUrl}
                  muted={isMuted}
                  loop
                  playsInline
                  preload="metadata"
                  onClick={handleStartOrTogglePlay}
                  onPlaying={() => setIsPlayingPreview(true)}
                  onPause={() => setIsPlayingPreview(false)}
                  onError={() => handleVideoError(activeFilm)}
                  className="aspect-video h-full w-full cursor-pointer object-cover"
                />

                {/* Crisp Film Cover Image before playback starts or if source is unavailable */}
                {(!hasStartedPreview || isActiveUnavailable) && (
                  <img
                    src={activeFilm.posterUrl}
                    alt={`${activeFilm.title} film cover`}
                    onClick={handleStartOrTogglePlay}
                    className="absolute inset-0 h-full w-full cursor-pointer object-cover"
                  />
                )}

                {isActiveUnavailable && (
                  <div className="pointer-events-none absolute left-3 right-3 top-3 z-10 rounded-lg border border-pink-300/35 bg-black/85 px-3 py-1.5 text-center text-[11px] font-medium text-pink-100">
                    Video file missing ({activeFilm.id}.mp4 unavailable locally and remote URL offline)
                  </div>
                )}

                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/25" />

                {/* Centered Play Button (visible on cover and whenever paused) */}
                {(!hasStartedPreview || !isPlayingPreview) && (
                  <button
                    type="button"
                    onClick={handleStartOrTogglePlay}
                    aria-label={`Play ${activeFilm.title}`}
                    className="group absolute left-1/2 top-1/2 z-10 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/35 bg-black/70 text-white shadow-2xl transition-transform duration-200 hover:scale-105 hover:border-pink-300/80 hover:bg-black/85 dark:text-pink-200 sm:h-16 sm:w-16"
                  >
                    <Play className="ml-0.5 h-6 w-6 fill-current transition-transform duration-200 group-hover:scale-105 sm:h-7 sm:w-7" />
                  </button>
                )}

                {/* Bottom Controls: Icon-only Play/Pause (when active) + Audio + Fullscreen */}
                <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 sm:bottom-3 sm:left-3 sm:right-3">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    {hasStartedPreview && (
                      <button
                        type="button"
                        onClick={handleStartOrTogglePlay}
                        aria-label={isPlayingPreview ? 'Pause film' : 'Resume film'}
                        title={isPlayingPreview ? 'Pause' : 'Play'}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/20 bg-black/80 text-white transition-colors hover:border-pink-300/60 hover:text-pink-200 sm:h-9 sm:w-9"
                      >
                        {isPlayingPreview ? (
                          <Pause className="h-4 w-4" />
                        ) : (
                          <Play className="h-4 w-4" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleToggleAudio}
                      aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                      aria-pressed={!isMuted}
                      title={isMuted ? 'Audio Off' : 'Audio On'}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/20 bg-black/80 text-white transition-colors hover:border-pink-300/60 hover:text-pink-200 sm:h-9 sm:w-9"
                    >
                      {isMuted ? (
                        <VolumeX className="h-4 w-4 text-slate-300" />
                      ) : (
                        <Volume2 className="h-4 w-4 text-pink-300" />
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenFullscreen}
                    aria-label="Open fullscreen player"
                    title="Fullscreen"
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-pink-700 text-white transition-colors hover:bg-pink-800 dark:bg-pink-400 dark:text-slate-950 dark:hover:bg-pink-300 sm:h-9 sm:w-9"
                  >
                    <Maximize2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Film Details & Tech Note */}
              <div className="flex flex-col justify-between p-4 sm:p-6 md:col-span-5">
                <div>
                  <div className="text-xs font-semibold text-pink-700 dark:text-pink-300">
                    {activeFilm.contest}
                  </div>
                  <h3 className="font-display mt-1 text-lg font-bold tracking-wide text-slate-950 dark:text-slate-50 sm:text-xl">
                    {activeFilm.title}
                  </h3>
                  <p className="mt-2.5 text-[13px] leading-relaxed text-slate-800 dark:text-slate-200 sm:mt-3 sm:text-sm">
                    {activeFilm.synopsis}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-900/10 pt-3 dark:border-white/10 sm:mt-5 sm:pt-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Production Pipeline
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {activeFilm.techNote}
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Fullscreen Modal Video Player */}
      {modalFilm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${modalFilm.title} fullscreen player`}
          onClick={() => setModalFilm(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 dark:bg-black/85 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-900/15 bg-white shadow-2xl dark:border-white/15 dark:bg-[#060a0e]"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-900/10 px-4 py-3 dark:border-white/10 sm:px-5 sm:py-3.5">
              <div className="min-w-0">
                <h4 className="font-display truncate text-sm font-semibold text-pink-700 dark:text-pink-300 sm:text-base">
                  {modalFilm.title}
                </h4>
                <p className="truncate text-xs text-slate-600 dark:text-slate-400">
                  {modalFilm.contest}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalFilm(null)}
                aria-label="Close video player"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-900/12 bg-slate-100 text-slate-800 transition-colors hover:bg-slate-200 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {unavailableIds[modalFilm.id] ? (
              <div className="relative aspect-video max-h-[66dvh] w-full bg-black">
                <img
                  src={modalFilm.posterUrl}
                  alt={`${modalFilm.title} cover`}
                  className="h-full w-full object-contain opacity-65"
                />
                <div className="absolute inset-0 flex items-center justify-center p-4">
                  <div className="rounded-xl border border-pink-300/40 bg-black/85 px-4 py-3 text-center text-xs text-pink-100">
                    Video file missing: upload a compressed MP4 (&lt;50 MB) or provide an active video URL.
                  </div>
                </div>
              </div>
            ) : (
              <video
                key={getFilmSrc(modalFilm)}
                src={getFilmSrc(modalFilm)}
                poster={modalFilm.posterUrl}
                controls
                autoPlay
                playsInline
                onError={() => handleVideoError(modalFilm)}
                className="aspect-video max-h-[66dvh] w-full bg-black object-contain"
              />
            )}
            <div className="shrink-0 px-4 py-2.5 text-xs text-zinc-700 dark:text-slate-300 sm:px-5 sm:py-3">
              {modalFilm.techNote}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
