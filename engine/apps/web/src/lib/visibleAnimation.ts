interface ObservedAnimation {
  element: HTMLElement | SVGElement;
  intersecting: boolean;
}

const animations = new Map<Element, ObservedAnimation>();
let observer: IntersectionObserver | null = null;

function isLikelyInViewport(element: Element): boolean {
  if (typeof window === "undefined" || typeof element.getBoundingClientRect !== "function") {
    return true;
  }
  const rect = element.getBoundingClientRect();
  // Newly mounted elements in a flex/sheet transition can report 0×0 for one frame: keep running until IO reports offscreen.
  if (rect.width === 0 && rect.height === 0) return true;
  const vw = window.innerWidth || 1;
  const vh = window.innerHeight || 1;
  return rect.bottom >= -64 && rect.top <= vh + 64 && rect.right >= -64 && rect.left <= vw + 64;
}

function updateAnimation(animation: ObservedAnimation) {
  const running = animation.intersecting && document.visibilityState !== "hidden";
  animation.element.style.setProperty("--visible-animation-state", running ? "running" : "paused");
  animation.element.style.setProperty(
    "--visible-animation-will-change",
    running ? "transform" : "auto",
  );
}

function updateAnimations() {
  for (const animation of animations.values()) updateAnimation(animation);
}

export function observeVisibleAnimation(element: HTMLElement | SVGElement | null) {
  if (element === null) return;
  const initiallyVisible = isLikelyInViewport(element);
  element.style.setProperty(
    "--visible-animation-state",
    initiallyVisible && document.visibilityState !== "hidden" ? "running" : "paused",
  );
  element.style.setProperty("--visible-animation-will-change", initiallyVisible ? "transform" : "auto");
  if (typeof IntersectionObserver === "undefined") return;

  if (observer === null) {
    document.addEventListener("visibilitychange", updateAnimations);
    window.addEventListener("pageshow", updateAnimations);
    window.addEventListener("focus", updateAnimations);
    observer = new IntersectionObserver(
      (entries, source) => {
        if (source !== observer) return;
        for (const entry of entries) {
          const animation = animations.get(entry.target);
          if (!animation) continue;
          animation.intersecting = entry.isIntersecting;
          updateAnimation(animation);
        }
      },
      { rootMargin: "64px 0px" },
    );
  }

  const animation = { element, intersecting: initiallyVisible };
  animations.set(element, animation);
  observer.observe(element);

  return () => {
    if (animations.get(element) !== animation) return;
    animations.delete(element);
    observer?.unobserve(element);
    element.style.setProperty("--visible-animation-state", "paused");
    element.style.setProperty("--visible-animation-will-change", "auto");
    if (animations.size === 0) {
      observer?.disconnect();
      observer = null;
      document.removeEventListener("visibilitychange", updateAnimations);
      window.removeEventListener("pageshow", updateAnimations);
      window.removeEventListener("focus", updateAnimations);
    }
  };
}
