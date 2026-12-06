import { Fragment, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { askCvAssistant } from '../utils/cvChatApi';
import { soundEngine } from '../utils/soundEngine';
import { ChatbotOrbTrigger, OrbScrollPulse } from './ChatbotOrbTrigger';

interface FloatingCvChatbotProps {
  scrollPulse?: OrbScrollPulse;
  isDocked: boolean;
  introReady?: boolean;
  onRequestDock?: () => void;
}

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  isError?: boolean;
  retryPrompt?: string;
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content: "Hi! 😊 I'm Valerio's assistant, how can I help you?",
};

const QUICK_PROMPTS = [
  'Core skills',
  'Work experience',
  'Education & certifications',
  'AI projects & research',
];

const ERROR_FALLBACK_MESSAGE =
  'Sorry, Valerio has temporarily disabled me, you can still browse the site!';

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={`i-${keyIdx++}`} className="italic text-teal-100/95">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={`c-${keyIdx++}`}
          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[12px] text-teal-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

function FormattedMarkdown({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let listItems: string[] = [];
  let blockKey = 0;

  const flushList = () => {
    if (!listType || listItems.length === 0) return;
    if (listType === 'ul') {
      blocks.push(
        <ul
          key={`ul-${blockKey++}`}
          className="my-1.5 space-y-1.5 pl-4 text-[13.5px] leading-relaxed text-slate-200 list-disc marker:text-teal-400"
        >
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
    } else {
      blocks.push(
        <ol
          key={`ol-${blockKey++}`}
          className="my-1.5 space-y-1.5 pl-4 text-[13.5px] leading-relaxed text-slate-200 list-decimal marker:text-teal-400"
        >
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>
      );
    }
    listType = null;
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      if (listType === 'ol') flushList();
      listType = 'ul';
      listItems.push(bulletMatch[1]);
      continue;
    }

    const orderedMatch = line.match(/^\d+[.)]\s+(.*)$/);
    if (orderedMatch) {
      if (listType === 'ul') flushList();
      listType = 'ol';
      listItems.push(orderedMatch[1]);
      continue;
    }

    flushList();
    blocks.push(
      <p key={`p-${blockKey++}`} className="text-[13.5px] leading-relaxed text-slate-200">
        {renderInlineMarkdown(line)}
      </p>
    );
  }

  flushList();

  return (
    <div className="space-y-1.5">
      {blocks.map((block, idx) => (
        <Fragment key={idx}>{block}</Fragment>
      ))}
    </div>
  );
}

export function FloatingCvChatbot({
  scrollPulse,
  isDocked,
  introReady = true,
  onRequestDock,
}: FloatingCvChatbotProps) {
  const prefersReducedMotion = useReducedMotion();

  const [isOpen, setIsOpen] = useState(false);
  const [showGreeting, setShowGreeting] = useState(false);
  const [greetingDismissed, setGreetingDismissed] = useState(false);
  const [rollBurstKey, setRollBurstKey] = useState(0);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isStreamingText, setIsStreamingText] = useState(false);
  const [showColdStartNotice, setShowColdStartNotice] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const hasInteractedRef = useRef(false);
  const prevDockedRef = useRef(isDocked);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Detect scroll/dock transition (bottom-center -> bottom-right corner) and smoothly roll over
  useEffect(() => {
    if (!prevDockedRef.current && isDocked) {
      setShowGreeting(false);
      setGreetingDismissed(true);
      setRollBurstKey((k) => k + 1);
    }
    prevDockedRef.current = isDocked;
  }, [isDocked]);

  // Show welcome speech bubble above centered orb shortly after intro completes, then auto-close after 10s
  useEffect(() => {
    if (!introReady) return;
    let hideTimer: number | undefined;
    const showTimer = window.setTimeout(() => {
      if (!hasInteractedRef.current && !greetingDismissed && !isDocked) {
        setShowGreeting(true);
        hideTimer = window.setTimeout(() => {
          setShowGreeting(false);
        }, 10000);
      }
    }, 450);

    return () => {
      window.clearTimeout(showTimer);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
  }, [introReady, greetingDismissed, isDocked]);

  // Focus input when chat opens & allow Escape to close
  useEffect(() => {
    if (!isOpen) return;

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 140);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  // Auto-scroll chat history when messages or loading indicators update
  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages, isLoading, showColdStartNotice, isOpen, prefersReducedMotion]);

  // Abort in-flight SSE fetch on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleToggleOpen = useCallback(() => {
    hasInteractedRef.current = true;
    setShowGreeting(false);
    setGreetingDismissed(true);
    if (!isDocked) {
      onRequestDock?.();
    }
    soundEngine.unlock();
    soundEngine.playCubettoClick('projects');
    setIsOpen((prev) => !prev);
  }, [isDocked, onRequestDock]);

  const handleClose = useCallback(() => {
    setIsOpen(false);
  }, []);

  const handleResetChat = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
    setIsStreamingText(false);
    setShowColdStartNotice(false);
    setMessages([WELCOME_MESSAGE]);
    inputRef.current?.focus();
  }, []);

  const sendPrompt = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || isLoading) return;

      hasInteractedRef.current = true;
      setShowGreeting(false);
      setGreetingDismissed(true);

      soundEngine.unlock();
      soundEngine.playCubettoClick('projects');

      const userMsgId = `user-${Date.now()}`;
      const assistantMsgId = `assistant-${Date.now() + 1}`;

      setInputValue('');
      setIsLoading(true);
      setIsStreamingText(false);
      setShowColdStartNotice(false);

      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', content: trimmed },
      ]);

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      let addedStreamingBubble = false;

      try {
        const finalReply = await askCvAssistant(trimmed, {
          signal: controller.signal,
          onColdStart: () => {
            setShowColdStartNotice(true);
          },
          onToken: (partialText) => {
            setShowColdStartNotice(false);
            setIsStreamingText(true);
            if (!addedStreamingBubble) {
              addedStreamingBubble = true;
              setMessages((prev) => [
                ...prev,
                { id: assistantMsgId, role: 'assistant', content: partialText },
              ]);
            } else {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: partialText } : m
                )
              );
            }
          },
        });

        if (!addedStreamingBubble) {
          setMessages((prev) => [
            ...prev,
            { id: assistantMsgId, role: 'assistant', content: finalReply },
          ]);
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: finalReply } : m
            )
          );
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const errMessage = ERROR_FALLBACK_MESSAGE;

        if (addedStreamingBubble) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: errMessage,
                    isError: true,
                    retryPrompt: trimmed,
                  }
                : m
            )
          );
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: assistantMsgId,
              role: 'assistant',
              content: errMessage,
              isError: true,
              retryPrompt: trimmed,
            },
          ]);
        }
      } finally {
        setIsLoading(false);
        setIsStreamingText(false);
        setShowColdStartNotice(false);
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [isLoading]
  );

  const showQuickPrompts = messages.length <= 1 && !isLoading;

  const isCenterStage = !isDocked && !isOpen;
  const isMobileViewport = viewportWidth < 640;
  const dockMargin = isMobileViewport ? 16 : 24;
  const orbBaseSize = isMobileViewport ? 66 : 76;
  const centerOffsetX = -(viewportWidth / 2 - dockMargin - orbBaseSize / 2);

  return (
    <>
      {/* Persistent 3D Orb Anchor (starts bottom-center, rolls smoothly to bottom-right on scroll) */}
      <motion.div
        style={{ zIndex: 9999 }}
        initial={{
          x: isCenterStage ? centerOffsetX : 0,
          y: isCenterStage ? (isMobileViewport ? -6 : -10) : 0,
          opacity: isCenterStage && !introReady ? 0 : 1,
        }}
        animate={{
          x: isCenterStage ? centerOffsetX : 0,
          y: isCenterStage ? (isMobileViewport ? -6 : -10) : 0,
          opacity: isCenterStage && !introReady ? 0 : 1,
        }}
        transition={
          prefersReducedMotion
            ? { duration: 0.15 }
            : {
                x: { duration: 0.92, ease: [0.22, 1, 0.36, 1] },
                y: { duration: 0.92, ease: [0.22, 1, 0.36, 1] },
                opacity: { duration: 0.38, ease: [0.16, 1, 0.3, 1] },
              }
        }
        className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6"
      >
        {/* Speech Bubble directly ABOVE the bottom-centered AI orb */}
        <AnimatePresence>
          {showGreeting && isCenterStage && introReady && (
            <motion.div
              key="chatbot-greeting-tooltip"
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 10, scale: 0.94 }
              }
              animate={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : { opacity: 1, y: 0, scale: 1 }
              }
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 8, scale: 0.94 }
              }
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              style={{
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
              }}
              className="absolute bottom-[calc(100%+20px)] left-1/2 w-[min(340px,calc(100vw-28px))] -translate-x-1/2 rounded-2xl border border-teal-400/40 bg-[#070e17]/92 px-4 py-3 text-center text-[13.5px] leading-relaxed text-slate-100 shadow-[0_18px_45px_rgba(0,0,0,0.52),0_0_24px_rgba(45,212,191,0.16)] sm:w-[410px] sm:px-5 sm:py-3.5 sm:text-[15px]"
            >
              <button
                type="button"
                onClick={() => {
                  setShowGreeting(false);
                  setGreetingDismissed(true);
                }}
                aria-label="Dismiss greeting message"
                className="absolute right-2 top-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handleToggleOpen}
                className="cursor-pointer pr-5 text-center text-slate-100 transition-colors hover:text-teal-200"
              >
                Hi! 😊 I&apos;m Valerio&apos;s assistant — browse the CV by scrolling, using{' '}
                <span
                  aria-label="up and down arrow keys"
                  className="mx-0.5 inline-flex items-center gap-0.5 rounded-md border border-teal-400/45 bg-teal-400/15 px-1.5 py-0.5 align-middle text-teal-200"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                  <ArrowDown className="h-3.5 w-3.5" />
                </span>{' '}
                arrows, or just ask me!
              </button>

              {/* Speech bubble tail pointing down to the centered 3D orb */}
              <span
                aria-hidden="true"
                className="absolute -bottom-[7px] left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-b border-r border-teal-400/40 bg-[#070e17]"
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Smooth size transition wrapper keeping WebGL canvas mounted continuously */}
        <motion.div
          initial={false}
          animate={{ scale: isCenterStage ? 1.18 : 1 }}
          transition={
            prefersReducedMotion
              ? { duration: 0.1 }
              : { duration: 0.85, ease: [0.22, 1, 0.36, 1] }
          }
          style={{ transformOrigin: 'center center' }}
        >
          <ChatbotOrbTrigger
            isOpen={isOpen}
            isThinking={isLoading}
            scrollPulse={scrollPulse}
            rollKey={rollBurstKey}
            onClick={handleToggleOpen}
          />
        </motion.div>
      </motion.div>

      {/* Glassmorphic Tech Chat Window */}
      <AnimatePresence>
        {isOpen && (
          <motion.section
            key="chatbot-window"
            role="region"
            aria-label="Valerio AI CV Assistant"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.9, y: 14 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, y: 0 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.92, y: 12 }
            }
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            style={{
              position: 'fixed',
              width: '390px',
              maxWidth: 'calc(100vw - 32px)',
              height: 'min(560px, calc(100dvh - 136px))',
              zIndex: 9999,
              transformOrigin: 'bottom right',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
            }}
            className="bottom-[94px] right-4 flex flex-col overflow-hidden rounded-2xl border border-teal-400/28 bg-[#070d16]/88 text-slate-100 shadow-[0_24px_70px_rgba(0,0,0,0.62),0_0_0_1px_rgba(45,212,191,0.12)] sm:bottom-[112px] sm:right-6"
          >
            {/* Top luminous hairline accent */}
            <div
              aria-hidden="true"
              className="pointer-events-none h-[1.5px] w-full bg-gradient-to-r from-transparent via-teal-400/80 to-cyan-400/60"
            />

            {/* Header */}
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-teal-400/35 bg-teal-400/12 text-teal-300 shadow-[0_0_14px_rgba(45,212,191,0.25)]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display truncate text-xs font-bold tracking-wider text-white uppercase">
                    Valerio AI <span className="text-teal-300">•</span>{' '}
                    <span className="font-sans text-[11px] font-medium tracking-normal text-emerald-300 normal-case">
                      Online
                    </span>
                  </h2>
                  <p className="truncate text-[11px] text-slate-400">
                    Interactive CV Assistant
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {messages.length > 1 && (
                  <button
                    type="button"
                    onClick={handleResetChat}
                    title="New conversation"
                    aria-label="New conversation"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-teal-200 focus-visible:outline-2 focus-visible:outline-teal-300"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  title="Close chat"
                  aria-label="Close chat"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-teal-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            {/* Messages Pane */}
            <div
              aria-live="polite"
              className="story-scroll-container overscroll-contain flex-1 space-y-3.5 overflow-y-auto px-4 py-4"
            >
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={
                        isUser
                          ? 'max-w-[85%] rounded-2xl rounded-br-sm border border-teal-300/35 bg-gradient-to-br from-teal-500/85 to-cyan-600/85 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-slate-950 font-medium shadow-[0_6px_18px_rgba(20,184,166,0.22)]'
                          : msg.isError
                          ? 'max-w-[92%] rounded-2xl rounded-bl-sm border border-rose-400/35 bg-rose-950/45 px-3.5 py-2.5 text-[13px] leading-relaxed text-rose-100'
                          : 'max-w-[92%] rounded-2xl rounded-bl-sm border border-white/10 bg-white/[0.055] px-3.5 py-2.5 shadow-inner'
                      }
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      ) : msg.isError ? (
                        <div className="space-y-2">
                          <p>{msg.content}</p>
                          {msg.retryPrompt && (
                            <button
                              type="button"
                              onClick={() => sendPrompt(msg.retryPrompt!)}
                              disabled={isLoading}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-300/35 bg-rose-400/15 px-2.5 py-1 text-xs font-medium text-rose-100 transition-colors hover:bg-rose-400/25 disabled:opacity-50"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Try again</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <FormattedMarkdown text={msg.content} />
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Quick Suggested Chips shown on initial state */}
              {showQuickPrompts && (
                <div className="pt-1">
                  <p className="mb-2 text-[11px] font-medium tracking-wide text-slate-400">
                    Quick questions
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendPrompt(prompt)}
                        className="cursor-pointer rounded-xl border border-teal-400/30 bg-teal-400/10 px-3 py-1.5 text-left text-xs font-medium text-teal-100 transition-colors hover:border-teal-300/60 hover:bg-teal-400/20 hover:text-white focus-visible:outline-2 focus-visible:outline-teal-300"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Loading / Cold-start status */}
              {isLoading && !isStreamingText && (
                <div className="flex items-start">
                  <div className="max-w-[92%] space-y-1.5 rounded-2xl rounded-bl-sm border border-teal-400/25 bg-white/[0.05] px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-medium text-teal-200">
                      <span className="inline-flex items-center gap-1" aria-hidden="true">
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-teal-300 [animation-delay:-0.25s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-cyan-300 [animation-delay:-0.12s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-teal-300" />
                      </span>
                      <span>Checking the CV...</span>
                    </div>
                    {showColdStartNotice && (
                      <p className="text-[11px] leading-relaxed text-slate-400">
                        The free Hugging Face server can take ~20 seconds to wake up on first use. Thanks for waiting!
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Composer Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendPrompt(inputValue);
              }}
              className="shrink-0 border-t border-white/10 bg-[#050a11]/75 p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder="Ask anything about Valerio's CV..."
                  disabled={isLoading}
                  aria-label="Write a message for the CV assistant"
                  className="min-w-0 flex-1 rounded-xl border border-white/14 bg-white/[0.06] px-3.5 py-2.5 text-[13.5px] text-white placeholder:text-slate-400 transition-colors focus:border-teal-400/60 focus:bg-white/[0.09] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={isLoading || inputValue.trim().length === 0}
                  aria-label="Send message"
                  className="flex h-[42px] w-[42px] shrink-0 cursor-pointer items-center justify-center rounded-xl bg-teal-400 text-slate-950 shadow-[0_4px_16px_rgba(45,212,191,0.35)] transition-all hover:bg-teal-300 active:scale-95 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-500 disabled:shadow-none focus-visible:outline-2 focus-visible:outline-teal-300"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
