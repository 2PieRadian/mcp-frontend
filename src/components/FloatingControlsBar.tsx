import { ChevronsRightLeft, GripVertical, MoreHorizontal } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface FloatingControlsBarProps {
  children: ReactNode;
}

const VIEWPORT_PADDING = 8;
const DRAG_THRESHOLD_PX = 5;

function clampPosition(
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const maxX = Math.max(
    VIEWPORT_PADDING,
    window.innerWidth - width - VIEWPORT_PADDING,
  );
  const maxY = Math.max(
    VIEWPORT_PADDING,
    window.innerHeight - height - VIEWPORT_PADDING,
  );
  return {
    x: Math.min(Math.max(VIEWPORT_PADDING, x), maxX),
    y: Math.min(Math.max(VIEWPORT_PADDING, y), maxY),
  };
}

/**
 * Floating call-controls bar that can be dragged anywhere on the screen
 * and compacted into a single floating action button.
 */
export function FloatingControlsBar({ children }: FloatingControlsBarProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [isCompact, setIsCompact] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    didMove: boolean;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    width: number;
    height: number;
  }>({
    active: false,
    didMove: false,
    startClientX: 0,
    startClientY: 0,
    originX: 0,
    originY: 0,
    width: 0,
    height: 0,
  });
  const suppressClickRef = useRef(false);

  // Re-clamp fixed position when toggling compact/expanded or resizing window
  const clampCurrentPosition = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPosition((prev) => {
      if (!prev) return prev;
      const clamped = clampPosition(prev.x, prev.y, rect.width, rect.height);
      if (clamped.x === prev.x && clamped.y === prev.y) return prev;
      return clamped;
    });
  }, []);

  useLayoutEffect(() => {
    if (position !== null) {
      clampCurrentPosition();
    }
  }, [isCompact, position, clampCurrentPosition]);

  useEffect(() => {
    if (position === null) return;
    window.addEventListener("resize", clampCurrentPosition);
    return () => window.removeEventListener("resize", clampCurrentPosition);
  }, [position, clampCurrentPosition]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();

    dragStateRef.current = {
      active: true,
      didMove: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      width: rect.width,
      height: rect.height,
    };
    suppressClickRef.current = false;
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag.active) return;

      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;

      if (
        !drag.didMove &&
        Math.hypot(dx, dy) < DRAG_THRESHOLD_PX
      ) {
        return;
      }

      if (!drag.didMove) {
        drag.didMove = true;
        suppressClickRef.current = true;
        setIsDragging(true);
      }

      const next = clampPosition(
        drag.originX + dx,
        drag.originY + dy,
        drag.width,
        drag.height,
      );
      setPosition(next);
    };

    const handlePointerUp = () => {
      if (!dragStateRef.current.active) return;
      dragStateRef.current.active = false;
      setIsDragging(false);
      if (suppressClickRef.current) {
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, []);

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      e.stopPropagation();
      e.preventDefault();
      suppressClickRef.current = false;
    }
  };

  const positionClass =
    position === null
      ? "absolute bottom-3.5 sm:bottom-5 left-1/2 -translate-x-1/2 z-30"
      : "fixed z-[110]";

  const positionStyle =
    position === null
      ? undefined
      : { left: `${position.x}px`, top: `${position.y}px` };

  if (isCompact) {
    return (
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onClickCapture={handleClickCapture}
        style={positionStyle}
        className={`${positionClass} select-none touch-none ${
          isDragging ? "cursor-grabbing scale-105" : "cursor-grab"
        } transition-transform duration-150`}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => setIsCompact(false)}
              aria-label="Expand call controls"
              className="h-12 w-12 rounded-full bg-[#141820]/75 text-white hover:bg-[#1b222d]/90 hover:text-white border border-white/20 shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-2xl"
            >
              <MoreHorizontal className="h-5 w-5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent className="dark z-[300]">
            Expand controls (drag to move)
          </TooltipContent>
        </Tooltip>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onClickCapture={handleClickCapture}
      style={positionStyle}
      className={`${positionClass} flex items-center gap-1.5 sm:gap-2 rounded-full bg-[#141820]/65 p-1.5 sm:p-2 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-2xl border border-white/15 max-w-[calc(100vw-1rem)] justify-center overflow-x-auto whitespace-nowrap select-none touch-none ${
        isDragging ? "cursor-grabbing ring-1 ring-white/25" : ""
      }`}
    >
      {/* Drag Handle */}
      <div
        title="Drag to move controls (double-click to reset position)"
        onDoubleClick={(e) => {
          e.stopPropagation();
          setPosition(null);
        }}
        className="flex h-9 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 hover:text-white cursor-grab active:cursor-grabbing"
      >
        <GripVertical className="h-4 w-4" />
      </div>

      {children}

      {/* Compact to Single Button */}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={() => setIsCompact(true)}
            aria-label="Compact controls to single button"
            className="h-10 w-10 sm:h-11 sm:w-11 rounded-full bg-white/10 text-slate-200 hover:bg-white/20 hover:text-white shrink-0 transition-all duration-150"
          >
            <ChevronsRightLeft className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent className="dark z-[300]">
          Compact controls
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
