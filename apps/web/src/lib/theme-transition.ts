export interface RevealOrigin {
  x: number;
  y: number;
}

export const THEME_REVEAL_CLASS = "theme-reveal-active";

interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition?: () => void;
}

interface RevealDocument {
  documentElement: HTMLElement;
  startViewTransition?: (update: () => void) => ViewTransitionLike;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const DEFAULT_REVEAL_DURATION_MS = 800;
const DEFAULT_REVEAL_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

let activeRevealId = 0;

export function revealOriginFromElement(element: Element | null | undefined): RevealOrigin | null {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  if (
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return null;
  }
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export function clampRevealOrigin(
  origin: RevealOrigin | null | undefined,
  viewportWidth: number,
  viewportHeight: number,
): RevealOrigin | null {
  if (!origin || !Number.isFinite(origin.x) || !Number.isFinite(origin.y)) return null;
  if (
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0
  ) {
    return null;
  }
  return {
    x: Math.min(Math.max(origin.x, 0), viewportWidth),
    y: Math.min(Math.max(origin.y, 0), viewportHeight),
  };
}

export function calculateRevealRadius(
  origin: RevealOrigin,
  viewportWidth: number,
  viewportHeight: number,
): number {
  const horizontal = Math.max(0, origin.x, viewportWidth - origin.x);
  const vertical = Math.max(0, origin.y, viewportHeight - origin.y);
  return Math.hypot(horizontal, vertical);
}

export function parseCssTimeMs(value: string, fallback: number): number {
  const trimmed = value.trim();
  const match = /^(\d+(?:\.\d+)?|\.\d+)(ms|s)$/i.exec(trimmed);
  if (!match) return fallback;
  const amountText = match[1];
  const unit = match[2];
  if (!amountText || !unit) return fallback;
  const amount = Number.parseFloat(amountText);
  const milliseconds = unit.toLowerCase() === "s" ? amount * 1000 : amount;
  return Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : fallback;
}

/**
 * Runs a theme switch behind a circular View Transition reveal centered on the
 * trigger button. Falls back to the synchronous update when unsupported, when
 * reduced motion is requested, or when the transition cannot be created.
 */
export function runThemeReveal(origin: RevealOrigin | null, update: () => void): void {
  if (typeof document === "undefined" || typeof window === "undefined") {
    update();
    return;
  }
  const doc = document as unknown as RevealDocument;
  const win = window;
  const reducedMotion =
    typeof win.matchMedia === "function" ? win.matchMedia(REDUCED_MOTION_QUERY) : null;
  if (!origin || typeof doc.startViewTransition !== "function" || reducedMotion?.matches) {
    update();
    return;
  }
  const clampedOrigin = clampRevealOrigin(origin, win.innerWidth, win.innerHeight);
  if (!clampedOrigin) {
    update();
    return;
  }
  const radius = calculateRevealRadius(clampedOrigin, win.innerWidth, win.innerHeight);
  if (!Number.isFinite(radius) || radius <= 0) {
    update();
    return;
  }

  const root = doc.documentElement;
  const revealId = ++activeRevealId;
  root.classList.add(THEME_REVEAL_CLASS);
  let applied = false;
  let transition: ViewTransitionLike;
  const applyOnce = () => {
    if (applied) return;
    applied = true;
    update();
  };
  try {
    transition = doc.startViewTransition(applyOnce);
  } catch {
    if (activeRevealId === revealId) root.classList.remove(THEME_REVEAL_CLASS);
    applyOnce();
    return;
  }

  let animation: Animation | null = null;
  let removeReducedMotionListener = () => {};
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    removeReducedMotionListener();
    animation?.cancel();
    if (activeRevealId === revealId) root.classList.remove(THEME_REVEAL_CLASS);
  };
  if (reducedMotion && typeof reducedMotion.addEventListener === "function") {
    const handleReducedMotionChange = (event: MediaQueryListEvent) => {
      if (!event.matches) return;
      animation?.cancel();
      transition.skipTransition?.();
    };
    reducedMotion.addEventListener("change", handleReducedMotionChange);
    removeReducedMotionListener = () => {
      reducedMotion.removeEventListener("change", handleReducedMotionChange);
    };
  }

  transition.ready
    .then(() => {
      if (!applied || typeof root.animate !== "function") return;
      const computed =
        typeof win.getComputedStyle === "function" ? win.getComputedStyle(root) : null;
      const duration = parseCssTimeMs(
        computed?.getPropertyValue("--dur-theme-reveal") ?? "",
        DEFAULT_REVEAL_DURATION_MS,
      );
      const easing =
        computed?.getPropertyValue("--ease-emphasized").trim() || DEFAULT_REVEAL_EASING;
      const options: KeyframeAnimationOptions = {
        duration,
        easing,
        pseudoElement: "::view-transition-new(root)",
      };
      animation = root.animate(
        {
          clipPath: [
            `circle(0px at ${clampedOrigin.x}px ${clampedOrigin.y}px)`,
            `circle(${radius}px at ${clampedOrigin.x}px ${clampedOrigin.y}px)`,
          ],
        },
        options,
      );
    })
    .catch(() => {
      cleanup();
    });
  transition.finished.then(cleanup, cleanup);
}
