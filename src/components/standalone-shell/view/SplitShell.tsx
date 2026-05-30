/**
 * EG-fork P6: Split-pane terminal wrapper.
 *
 * Wraps StandaloneShell so the user can run two independent PTY sessions
 * side-by-side (left/right on desktop, top/bottom on mobile). Each pane is
 * its own Shell instance with its own WS connection — no tmux/server changes
 * needed. State is per-component (split toggle persists in localStorage so
 * reopening the tab preserves layout).
 *
 * Drag the divider to resize. Click the split-toggle button (top-right) to
 * add or remove the second pane.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Columns2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Project, ProjectSession } from '../../../types/app';
import StandaloneShell from './StandaloneShell';

type SplitShellProps = {
  project?: Project | null;
  session?: ProjectSession | null;
  isActive?: boolean;
  showHeader?: boolean;
};

const LS_SPLIT_KEY = 'eg-shell-split';
const LS_RATIO_KEY = 'eg-shell-split-ratio';
const MIN_RATIO = 0.15;
const MAX_RATIO = 0.85;

export default function SplitShell({
  project = null,
  session = null,
  isActive = true,
  showHeader = false,
}: SplitShellProps) {
  const { t } = useTranslation('chat');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [isMobile, setIsMobile] = useState<boolean>(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [split, setSplit] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(LS_SPLIT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [ratio, setRatio] = useState<number>(() => {
    if (typeof window === 'undefined') return 0.5;
    try {
      const v = parseFloat(window.localStorage.getItem(LS_RATIO_KEY) || '0.5');
      if (Number.isFinite(v) && v >= MIN_RATIO && v <= MAX_RATIO) return v;
    } catch {
      /* ignore */
    }
    return 0.5;
  });

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(LS_SPLIT_KEY, split ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [split]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LS_RATIO_KEY, ratio.toFixed(3));
    } catch {
      /* ignore */
    }
  }, [ratio]);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    draggingRef.current = true;
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  }, []);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const next = isMobile
      ? (event.clientY - rect.top) / rect.height
      : (event.clientX - rect.left) / rect.width;
    if (!Number.isFinite(next)) return;
    const clamped = Math.min(MAX_RATIO, Math.max(MIN_RATIO, next));
    setRatio(clamped);
  }, [isMobile]);

  const handlePointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    try {
      (event.target as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      /* ignore — pointer may already be released */
    }
  }, []);

  const toggleSplit = useCallback(() => setSplit((v) => !v), []);

  if (!project) {
    // Defer to StandaloneShell empty-state by rendering one instance unsplit.
    return (
      <div className="relative h-full w-full">
        <StandaloneShell project={project} session={session} isActive={isActive} showHeader={showHeader} />
      </div>
    );
  }

  const stackVertical = isMobile;
  const primaryStyle = split
    ? stackVertical
      ? { height: `${(ratio * 100).toFixed(2)}%` }
      : { width: `${(ratio * 100).toFixed(2)}%` }
    : { width: '100%', height: '100%' };
  const secondaryStyle = stackVertical
    ? { height: `${((1 - ratio) * 100).toFixed(2)}%` }
    : { width: `${((1 - ratio) * 100).toFixed(2)}%` };

  const splitButtonLabel = split
    ? t('shell.unsplit', { defaultValue: 'Close split pane' })
    : t('shell.split', { defaultValue: 'Split terminal' });

  return (
    <div ref={containerRef} className="relative h-full w-full">
      {/* Split toggle — top-right, above the terminal */}
      <button
        type="button"
        onClick={toggleSplit}
        title={splitButtonLabel}
        aria-label={splitButtonLabel}
        className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-border/40 bg-background/70 text-muted-foreground backdrop-blur-sm transition-colors hover:bg-accent/70 hover:text-foreground"
      >
        {split ? <X className="h-3.5 w-3.5" /> : <Columns2 className="h-3.5 w-3.5" />}
      </button>

      <div className={`flex h-full w-full ${stackVertical ? 'flex-col' : 'flex-row'}`}>
        <div style={primaryStyle} className="min-h-0 min-w-0">
          <StandaloneShell
            key="pane-a"
            project={project}
            session={session}
            isActive={isActive}
            showHeader={showHeader}
          />
        </div>

        {split && (
          <>
            <div
              role="separator"
              aria-orientation={stackVertical ? 'horizontal' : 'vertical'}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`group relative shrink-0 bg-border/40 transition-colors hover:bg-primary/50 ${
                stackVertical
                  ? 'h-1 w-full cursor-row-resize'
                  : 'h-full w-1 cursor-col-resize'
              }`}
            >
              <div
                className={`absolute bg-transparent ${
                  stackVertical
                    ? '-top-1.5 -bottom-1.5 left-0 right-0'
                    : '-left-1.5 -right-1.5 top-0 bottom-0'
                }`}
              />
            </div>

            <div style={secondaryStyle} className="min-h-0 min-w-0">
              <StandaloneShell
                key="pane-b"
                project={project}
                session={null}
                isActive={isActive}
                showHeader={showHeader}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
