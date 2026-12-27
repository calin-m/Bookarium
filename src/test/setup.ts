import '@testing-library/jest-dom/vitest';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import React from 'react';
import { beforeAll, afterEach, afterAll, vi } from 'vitest';
import { server } from '../mocks/server';
import { handleUnhandledMswFrame } from '../mocks/handlers';

// Unify JSDOM's synthetic window.Blob / window.File with Node's native undici/buffer
// implementations so `new Blob()`, `new Response(blob)`, `response.blob()`, and
// `expect.any(Blob)` share a single canonical constructor across Node 22 CI & Node 24.
const JsdomBlob = globalThis.Blob;
Object.defineProperty(NodeBlob, Symbol.hasInstance, {
  configurable: true,
  value: (instance: unknown): boolean => {
    if (!instance || typeof instance !== 'object') return false;
    return (
      Function.prototype[Symbol.hasInstance].call(NodeBlob, instance) ||
      (typeof JsdomBlob === 'function' &&
        Function.prototype[Symbol.hasInstance].call(JsdomBlob, instance)) ||
      Object.prototype.toString.call(instance) === '[object Blob]'
    );
  },
});
globalThis.Blob = NodeBlob as unknown as typeof Blob;
if (typeof NodeFile !== 'undefined') {
  globalThis.File = NodeFile as unknown as typeof File;
}
if (typeof window !== 'undefined') {
  window.Blob = NodeBlob as unknown as typeof Blob;
  if (typeof NodeFile !== 'undefined') {
    window.File = NodeFile as unknown as typeof File;
  }
}

// Track top-level next/dynamic loader promises and framer-motion animate() timers so they drain cleanly
const pendingDynamicImports: Promise<unknown>[] = [];
const activeAnimateTimers = new Set<ReturnType<typeof setTimeout>>();

// Start MSW server and resolve dynamic imports before tests
beforeAll(async () => {
  server.listen({ onUnhandledFrame: handleUnhandledMswFrame });
  while (pendingDynamicImports.length > 0) {
    await Promise.allSettled(pendingDynamicImports.splice(0, pendingDynamicImports.length));
  }
});

// Reset handlers, timers, global/env stubs, mocks, and storage after each test
afterEach(async () => {
  server.resetHandlers();
  for (const timer of activeAnimateTimers) {
    clearTimeout(timer);
  }
  activeAnimateTimers.clear();
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  if (typeof localStorage !== 'undefined') {
    localStorage.clear();
  }
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.clear();
  }
  while (pendingDynamicImports.length > 0) {
    await Promise.allSettled(pendingDynamicImports.splice(0, pendingDynamicImports.length));
  }
});

// Close MSW server after all tests and flush any lazy dynamic chunks
afterAll(async () => {
  while (pendingDynamicImports.length > 0) {
    await Promise.allSettled(pendingDynamicImports.splice(0, pendingDynamicImports.length));
  }
  server.close();
});

// Browser-specific mocks for JSDOM environments
if (typeof window !== 'undefined') {
  // Mock window.matchMedia
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  // Mock ResizeObserver
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  // Mock IntersectionObserver
  global.IntersectionObserver = class IntersectionObserver {
    constructor() {}
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;

  // Mock window.scrollTo & Element.prototype.scrollIntoView
  window.scrollTo = vi.fn();
  if (typeof Element !== 'undefined') {
    Element.prototype.scrollTo = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
  }

  // Polyfill AnimationEvent in JSDOM 31 so React 19 registers unprefixed 'animationend'
  if (typeof window.AnimationEvent === 'undefined') {
    window.AnimationEvent = Event as unknown as typeof AnimationEvent;
  }

  // Mock window.location for JSDOM
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: {
      ...window.location,
      reload: vi.fn(),
      assign: vi.fn(),
      replace: vi.fn(),
      href: 'http://localhost:3000/',
      pathname: '/',
      search: '',
    },
  });

  // Intercept unhandled link navigation in JSDOM
  window.addEventListener(
    'click',
    (e) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a');
      if (anchor && anchor.getAttribute('href')) {
        e.preventDefault();
      }
    },
    true
  );
}

// Mock next/font/google
vi.mock('next/font/google', () => ({
  Playfair_Display: () => ({ variable: '--font-serif', className: 'font-serif' }),
  Inter: () => ({ variable: '--font-sans', className: 'font-sans' }),
  JetBrains_Mono: () => ({ variable: '--font-mono', className: 'font-mono' }),
}));

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  useParams: () => ({ id: '1342' }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
}));

// Mock next/dynamic for deterministic synchronous resolution in Vitest JSDOM
vi.mock('next/dynamic', () => ({
  default: (loader: () => Promise<unknown>) => {
    let ResolvedComponent: React.ComponentType<Record<string, unknown>> | null = null;
    const promise = loader().then((mod: unknown) => {
      if (typeof mod === 'function') {
        ResolvedComponent = mod as React.ComponentType<Record<string, unknown>>;
      } else if (
        mod &&
        typeof mod === 'object' &&
        'default' in mod &&
        typeof (mod as { default: unknown }).default === 'function'
      ) {
        ResolvedComponent = (mod as { default: React.ComponentType<Record<string, unknown>> }).default;
      }
    });
    pendingDynamicImports.push(promise);

    const DynamicWrapper: React.FC<Record<string, unknown>> = (props) => {
      const [, setLoaded] = React.useState(Boolean(ResolvedComponent));
      React.useEffect(() => {
        let active = true;
        if (!ResolvedComponent) {
          promise.then(() => {
            if (active) setLoaded(true);
          });
        }
        return () => {
          active = false;
        };
      }, []);
      return ResolvedComponent ? React.createElement(ResolvedComponent, props) : null;
    };
    DynamicWrapper.displayName = 'NextDynamicWrapper';
    return DynamicWrapper;
  },
}));

interface StubMotionValue<T> {
  get: () => T;
  set: (next: T) => void;
  on: (event: 'change', callback: (latest: T) => void) => () => void;
  onChange: (callback: (latest: T) => void) => () => void;
  isAnimating: () => boolean;
}

function createStubMotionValue<T>(initial: T): StubMotionValue<T> {
  let current = initial;
  const listeners = new Set<(latest: T) => void>();

  const subscribe = (callback: (latest: T) => void): (() => void) => {
    listeners.add(callback);
    return () => {
      listeners.delete(callback);
    };
  };

  return {
    get: () => current,
    set: (next: T) => {
      current = next;
      listeners.forEach((cb) => cb(next));
    },
    on: (_event: 'change', callback: (latest: T) => void) => subscribe(callback),
    onChange: (callback: (latest: T) => void) => subscribe(callback),
    isAnimating: () => false,
  };
}

function isMotionValueLike(value: unknown): value is StubMotionValue<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'get' in value &&
    typeof (value as { get?: unknown }).get === 'function' &&
    'on' in value &&
    typeof (value as { on?: unknown }).on === 'function'
  );
}

function interpolateRangeValue(
  inputValue: number,
  inputRange: number[],
  outputRange: Array<number | string>
): number | string {
  if (inputRange.length === 0 || outputRange.length === 0) {
    return outputRange[0] ?? 0;
  }
  if (inputRange.length === 1 || inputValue <= inputRange[0]) {
    return outputRange[0];
  }
  const lastIdx = Math.min(inputRange.length, outputRange.length) - 1;
  if (inputValue >= inputRange[lastIdx]) {
    return outputRange[lastIdx];
  }
  for (let i = 0; i < lastIdx; i++) {
    const startIn = inputRange[i];
    const endIn = inputRange[i + 1];
    if (inputValue >= startIn && inputValue <= endIn) {
      const startOut = outputRange[i];
      const endOut = outputRange[i + 1];
      if (typeof startOut === 'number' && typeof endOut === 'number') {
        const span = endIn - startIn;
        const t = span === 0 ? 0 : (inputValue - startIn) / span;
        return startOut + (endOut - startOut) * t;
      }
      return inputValue - startIn <= (endIn - startIn) / 2 ? startOut : endOut;
    }
  }
  return outputRange[lastIdx];
}

// Pure synchronous framer-motion mock (zero importActual) preserving all MotionValue/animate/style contracts
vi.mock('framer-motion', () => {
  const motionComponentCache = new Map<
    string,
    React.ForwardRefExoticComponent<
      React.PropsWithoutRef<Record<string, unknown>> & React.RefAttributes<HTMLElement>
    >
  >();
  const createMotionComponent = (tag: string) => {
    const cached = motionComponentCache.get(tag);
    if (cached) return cached;
    const Component = React.forwardRef<HTMLElement, Record<string, unknown>>(
      (
        {
          children,
          className,
          style,
          whileHover: _whileHover,
          whileTap: _whileTap,
          whileFocus: _whileFocus,
          whileInView: _whileInView,
          whileDrag: _whileDrag,
          initial: _initial,
          animate: _animate,
          exit: _exit,
          transition: _transition,
          variants: _variants,
          layout: _layout,
          layoutId: _layoutId,
          custom: _custom,
          viewport: _viewport,
          onAnimationStart: _onAnimationStart,
          onAnimationComplete: _onAnimationComplete,
          drag: _drag,
          dragConstraints: _dragConstraints,
          dragElastic: _dragElastic,
          dragMomentum: _dragMomentum,
          onDrag: _onDrag,
          onDragEnd: _onDragEnd,
          ...props
        },
        ref
      ) => {
        let resolvedStyle: React.CSSProperties | undefined;
        if (style && typeof style === 'object') {
          const styleObj = style as Record<string, unknown>;
          const nextStyle: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(styleObj)) {
            nextStyle[key] = isMotionValueLike(value) ? value.get() : value;
          }
          resolvedStyle = nextStyle as React.CSSProperties;
        }
        return React.createElement(
          tag,
          { ...props, ...(resolvedStyle ? { style: resolvedStyle } : {}), ref, className },
          children as React.ReactNode
        );
      }
    );
    Component.displayName = `motion.${tag}`;
    motionComponentCache.set(tag, Component);
    return Component;
  };

  const motionProxy = new Proxy(
    {},
    {
      get: (_target, prop: string) => {
        return createMotionComponent(prop);
      },
    }
  );

  const useMotionValue = <T,>(initial: T): StubMotionValue<T> => {
    const ref = React.useRef<StubMotionValue<T> | null>(null);
    if (ref.current === null) {
      ref.current = createStubMotionValue(initial);
    }
    return ref.current;
  };

  const useTransform = (
    input: StubMotionValue<unknown> | Array<StubMotionValue<unknown>>,
    second:
      | ((value: unknown) => unknown)
      | ((values: unknown[]) => unknown)
      | number[],
    outputRange?: Array<number | string>
  ): StubMotionValue<unknown> => {
    const evaluate = React.useRef<() => unknown>(() => 0);
    evaluate.current = () => {
      if (Array.isArray(input) && typeof second === 'function') {
        const multiFn = second as (values: unknown[]) => unknown;
        return multiFn(input.map((mv) => mv.get()));
      }
      const singleInput = input as StubMotionValue<unknown>;
      if (typeof second === 'function') {
        const singleFn = second as (value: unknown) => unknown;
        return singleFn(singleInput.get());
      }
      const numericInput = Number(singleInput.get() ?? 0);
      return interpolateRangeValue(
        numericInput,
        Array.isArray(second) ? second : [],
        outputRange ?? []
      );
    };

    const derivedRef = React.useRef<StubMotionValue<unknown> | null>(null);
    if (derivedRef.current === null) {
      derivedRef.current = {
        get: () => evaluate.current(),
        set: () => {},
        isAnimating: () => false,
        on: (_event: 'change', callback: (latest: unknown) => void) => {
          const sources = Array.isArray(input) ? input : [input];
          const unsubs = sources.map((src) =>
            src.on('change', () => callback(evaluate.current()))
          );
          return () => {
            unsubs.forEach((unsub) => unsub());
          };
        },
        onChange: (callback: (latest: unknown) => void) => {
          const sources = Array.isArray(input) ? input : [input];
          const unsubs = sources.map((src) =>
            src.on('change', () => callback(evaluate.current()))
          );
          return () => {
            unsubs.forEach((unsub) => unsub());
          };
        },
      };
    }
    return derivedRef.current;
  };

  const animate = <T,>(
    target: StubMotionValue<T>,
    to: T,
    options?: { duration?: number; ease?: unknown; onComplete?: () => void }
  ): { stop: () => void } => {
    let stopped = false;
    const durationMs = Math.max(0, Math.round((options?.duration ?? 0) * 1000));
    const timer = setTimeout(() => {
      activeAnimateTimers.delete(timer);
      if (stopped) return;
      if (isMotionValueLike(target)) {
        target.set(to);
      }
      options?.onComplete?.();
    }, durationMs);
    activeAnimateTimers.add(timer);
    return {
      stop: () => {
        stopped = true;
        activeAnimateTimers.delete(timer);
        clearTimeout(timer);
      },
    };
  };

  return {
    AnimatePresence: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    MotionConfig: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    motion: motionProxy,
    motionValue: createStubMotionValue,
    useMotionValue,
    useTransform,
    animate,
    useReducedMotion: () => true,
    useScroll: () => ({
      scrollY: createStubMotionValue(0),
      scrollYProgress: createStubMotionValue(0),
    }),
  };
});
