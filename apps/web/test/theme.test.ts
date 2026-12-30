import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeMenu, ThemeMenuPanel } from "../src/components/ThemeMenu.js";
import {
  applyEffectiveTheme,
  normalizeThemePreference,
  readThemePreference,
  resolveEffectiveTheme,
  THEME_STORAGE_KEY,
  type ThemeStorage,
  writeThemePreference,
} from "../src/lib/theme.js";
import {
  calculateRevealRadius,
  clampRevealOrigin,
  parseCssTimeMs,
  revealOriginFromElement,
  runThemeReveal,
  THEME_REVEAL_CLASS,
} from "../src/lib/theme-transition.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function deferred() {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function memoryStorage(initial: Record<string, string> = {}): ThemeStorage & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe("theme preference resolution", () => {
  it("normalizes only system/light/dark and falls back to system", () => {
    expect(normalizeThemePreference("system")).toBe("system");
    expect(normalizeThemePreference("light")).toBe("light");
    expect(normalizeThemePreference("dark")).toBe("dark");
    expect(normalizeThemePreference("auto")).toBe("system");
    expect(normalizeThemePreference("")).toBe("system");
    expect(normalizeThemePreference(null)).toBe("system");
    expect(normalizeThemePreference(undefined)).toBe("system");
  });

  it("resolves system-follow against the current system appearance", () => {
    expect(resolveEffectiveTheme("system", true)).toBe("dark");
    expect(resolveEffectiveTheme("system", false)).toBe("light");
    expect(resolveEffectiveTheme("light", true)).toBe("light");
    expect(resolveEffectiveTheme("dark", false)).toBe("dark");
  });
});

describe("theme preference storage", () => {
  it("reads valid values and falls back to system for missing or invalid values", () => {
    expect(readThemePreference(memoryStorage({ [THEME_STORAGE_KEY]: "dark" }))).toBe("dark");
    expect(readThemePreference(memoryStorage({ [THEME_STORAGE_KEY]: "light" }))).toBe("light");
    expect(readThemePreference(memoryStorage({ [THEME_STORAGE_KEY]: "system" }))).toBe("system");
    expect(readThemePreference(memoryStorage({ [THEME_STORAGE_KEY]: "sepia" }))).toBe("system");
    expect(readThemePreference(memoryStorage())).toBe("system");
    expect(readThemePreference(null)).toBe("system");
  });

  it("writes the preference and reports storage failures without throwing", () => {
    const storage = memoryStorage();
    expect(writeThemePreference("dark", storage)).toBe(true);
    expect(storage.values.get(THEME_STORAGE_KEY)).toBe("dark");

    const throwing: ThemeStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readThemePreference(throwing)).toBe("system");
    expect(writeThemePreference("light", throwing)).toBe(false);
    expect(writeThemePreference("light", null)).toBe(false);
  });

  it("applies the effective theme attribute and color scheme to the document root", () => {
    const root = {
      dataset: {} as DOMStringMap,
      style: {} as CSSStyleDeclaration,
    } as unknown as HTMLElement;
    applyEffectiveTheme("dark", root);
    expect(root.dataset.theme).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
    applyEffectiveTheme("light", root);
    expect(root.dataset.theme).toBe("light");
    expect(root.style.colorScheme).toBe("light");
  });
});

describe("theme reveal geometry and motion tokens", () => {
  it("centers the reveal on the trigger button and ignores invalid rectangles", () => {
    const trigger = {
      getBoundingClientRect: () => ({ left: 1200, top: 12, width: 32, height: 32 }),
    } as unknown as Element;
    expect(revealOriginFromElement(trigger)).toEqual({ x: 1216, y: 28 });
    expect(revealOriginFromElement(null)).toBeNull();
    expect(
      revealOriginFromElement({
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 32 }),
      } as unknown as Element),
    ).toBeNull();
    expect(
      revealOriginFromElement({
        getBoundingClientRect: () => ({
          left: Number.NaN,
          top: 0,
          width: 32,
          height: 32,
        }),
      } as unknown as Element),
    ).toBeNull();
  });

  it("clamps the origin to the viewport and covers the farthest corner", () => {
    expect(clampRevealOrigin({ x: -10, y: 950 }, 1280, 900)).toEqual({ x: 0, y: 900 });
    expect(clampRevealOrigin({ x: 1216, y: 28 }, 1280, 900)).toEqual({ x: 1216, y: 28 });
    expect(clampRevealOrigin({ x: Number.NaN, y: 10 }, 1280, 900)).toBeNull();
    expect(clampRevealOrigin({ x: 10, y: 10 }, 0, 900)).toBeNull();
    expect(calculateRevealRadius({ x: 500, y: 400 }, 1000, 800)).toBeCloseTo(Math.hypot(500, 400));
    expect(calculateRevealRadius({ x: 1216, y: 28 }, 1280, 900)).toBeCloseTo(Math.hypot(1216, 872));
  });

  it("parses existing CSS duration tokens and falls back for invalid values", () => {
    expect(parseCssTimeMs("280ms", 200)).toBe(280);
    expect(parseCssTimeMs("0.28s", 200)).toBe(280);
    expect(parseCssTimeMs(" 0.4S ", 200)).toBe(400);
    expect(parseCssTimeMs("0ms", 200)).toBe(200);
    expect(parseCssTimeMs("", 200)).toBe(200);
    expect(parseCssTimeMs("fast", 200)).toBe(200);
  });
});

describe("theme reveal orchestration", () => {
  const origin = { x: 1216, y: 28 };

  it("updates immediately when View Transitions are unavailable", () => {
    const update = vi.fn();
    const classList = { add: vi.fn(), remove: vi.fn() };
    vi.stubGlobal("document", { documentElement: { classList } });
    vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 900 });
    runThemeReveal(origin, update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(classList.add).not.toHaveBeenCalled();
  });

  it("skips the reveal when reduced motion is requested", () => {
    const update = vi.fn();
    const startViewTransition = vi.fn();
    const classList = { add: vi.fn(), remove: vi.fn() };
    vi.stubGlobal("document", {
      documentElement: { classList, animate: vi.fn() },
      startViewTransition,
    });
    vi.stubGlobal("window", {
      innerWidth: 1280,
      innerHeight: 900,
      matchMedia: () => ({ matches: true }),
    });
    runThemeReveal(origin, update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(startViewTransition).not.toHaveBeenCalled();
    expect(classList.add).not.toHaveBeenCalled();
  });

  it("reveals the new root around the trigger center using the existing motion tokens", async () => {
    const update = vi.fn();
    const classList = { add: vi.fn(), remove: vi.fn() };
    const animate = vi.fn();
    const ready = deferred();
    const finished = deferred();
    const transition = {
      ready: ready.promise,
      finished: finished.promise,
      skipTransition: vi.fn(),
    };
    const startViewTransition = vi.fn((callback: () => void) => {
      callback();
      return transition;
    });
    const reducedMotion = {
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const getComputedStyle = vi.fn(() => ({
      getPropertyValue: (name: string) =>
        name === "--dur-theme-reveal"
          ? "800ms"
          : name === "--ease-emphasized"
            ? "cubic-bezier(0.22, 1, 0.36, 1)"
            : "",
    }));
    vi.stubGlobal("document", {
      documentElement: { classList, animate },
      startViewTransition,
    });
    vi.stubGlobal("window", {
      innerWidth: 1280,
      innerHeight: 900,
      matchMedia: () => reducedMotion,
      getComputedStyle,
    });

    runThemeReveal(origin, update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(classList.add).toHaveBeenCalledWith(THEME_REVEAL_CLASS);
    expect(reducedMotion.addEventListener).toHaveBeenCalledWith("change", expect.any(Function));

    ready.resolve();
    await Promise.resolve();
    expect(animate).toHaveBeenCalledTimes(1);
    const [keyframes, options] = animate.mock.calls[0] as [
      { clipPath: string[] },
      Record<string, unknown>,
    ];
    expect(keyframes.clipPath).toEqual([
      "circle(0px at 1216px 28px)",
      `circle(${calculateRevealRadius(origin, 1280, 900)}px at 1216px 28px)`,
    ]);
    expect(options).toEqual({
      duration: 800,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      pseudoElement: "::view-transition-new(root)",
    });

    finished.resolve();
    await Promise.resolve();
    expect(classList.remove).toHaveBeenCalledWith(THEME_REVEAL_CLASS);
    expect(reducedMotion.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it("skips an in-flight transition when reduced motion turns on", async () => {
    const update = vi.fn();
    const classList = { add: vi.fn(), remove: vi.fn() };
    const cancelAnimation = vi.fn();
    const ready = deferred();
    const finished = deferred();
    const transition = {
      ready: ready.promise,
      finished: finished.promise,
      skipTransition: vi.fn(),
    };
    const changeListener: { current: ((event: MediaQueryListEvent) => void) | null } = {
      current: null,
    };
    const reducedMotion = {
      matches: false,
      addEventListener: vi.fn((_type: string, listener: (event: MediaQueryListEvent) => void) => {
        changeListener.current = listener;
      }),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal("document", {
      documentElement: {
        classList,
        animate: vi.fn(() => ({ cancel: cancelAnimation })),
      },
      startViewTransition: (callback: () => void) => {
        callback();
        return transition;
      },
    });
    vi.stubGlobal("window", {
      innerWidth: 1280,
      innerHeight: 900,
      matchMedia: () => reducedMotion,
      getComputedStyle: () => ({ getPropertyValue: () => "" }),
    });

    runThemeReveal(origin, update);
    expect(update).toHaveBeenCalledTimes(1);
    ready.resolve();
    await Promise.resolve();
    expect(changeListener.current).not.toBeNull();
    changeListener.current?.({ matches: true } as MediaQueryListEvent);
    expect(cancelAnimation).toHaveBeenCalled();
    expect(transition.skipTransition).toHaveBeenCalledTimes(1);
    finished.resolve();
    await Promise.resolve();
    expect(classList.remove).toHaveBeenCalledWith(THEME_REVEAL_CLASS);
    expect(reducedMotion.removeEventListener).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("applies the theme once and clears the reveal class when starting throws", () => {
    const update = vi.fn();
    const classList = { add: vi.fn(), remove: vi.fn() };
    vi.stubGlobal("document", {
      documentElement: { classList },
      startViewTransition: () => {
        throw new Error("transition busy");
      },
    });
    vi.stubGlobal("window", {
      innerWidth: 1280,
      innerHeight: 900,
      matchMedia: () => ({ matches: false }),
    });
    runThemeReveal(origin, update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(classList.add).toHaveBeenCalledWith(THEME_REVEAL_CLASS);
    expect(classList.remove).toHaveBeenCalledWith(THEME_REVEAL_CLASS);
  });
});

describe("ThemeMenu rendering contract", () => {
  it("renders an accessible topbar trigger in the server default state", () => {
    const html = renderToStaticMarkup(createElement(ThemeMenu));
    expect(html).toContain('class="icon-btn theme-trigger"');
    expect(html).toContain('aria-label="主题设置：跟随系统（当前浅色）"');
    expect(html).toContain('title="主题设置：跟随系统（当前浅色）"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="menu"');
  });

  it("renders the three radio options with the current checked item and effective label", () => {
    const html = renderToStaticMarkup(
      createElement(ThemeMenuPanel, {
        id: "theme-menu-test",
        anchorRef: { current: null },
        preference: "system",
        effectiveTheme: "dark",
        onChoose: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(html).toContain('role="menu"');
    expect(html).toContain('aria-label="主题设置"');
    expect(html).toContain("外观主题");
    expect(html).toContain("当前：深色");
    expect(html).toContain('role="menuitemradio"');
    expect(html).toContain("跟随系统");
    expect(html).toContain("随系统外观自动切换浅色或深色");
    expect(html).toContain("浅色");
    expect(html).toContain("始终使用浅色界面");
    expect(html).toContain("深色");
    expect(html).toContain("始终使用深色界面");
    expect((html.match(/role="menuitemradio"/g) ?? []).length).toBe(3);
    expect((html.match(/aria-checked="true"/g) ?? []).length).toBe(1);
    expect((html.match(/aria-checked="false"/g) ?? []).length).toBe(2);
    expect(html).toContain("theme-menu-item is-selected");
    expect(html).toContain("selection-scope-panel theme-menu-panel");
  });
});
