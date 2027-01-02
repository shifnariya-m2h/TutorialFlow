import { useEffect, useRef } from "react";
import type { AnimationItem } from "lottie-web";

/**
 * Landing-page illustration: a Lottie animation (SVG renderer, light player) of a page being
 * recorded, the click and the tutorial timeline it turns into. The JSON is built by
 * `scripts/build-hero-animation.mjs`; the player is loaded on demand so it stays out of the
 * first bundle.
 */
export function HeroIllustration() {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let cancelled = false;
    let item: AnimationItem | null = null;

    void Promise.all([
      import("lottie-web/build/player/lottie_light"),
      import("../assets/hero-animation.json"),
    ]).then(([{ default: lottie }, { default: animationData }]) => {
      if (cancelled) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      item = lottie.loadAnimation({
        container: element,
        renderer: "svg",
        loop: true,
        autoplay: !still,
        animationData,
        rendererSettings: { preserveAspectRatio: "xMidYMid meet" },
      });
      // Reduced motion: hold the frame where the click lands instead of playing the loop.
      if (still) item.goToAndStop(62, true);
    });

    return () => {
      cancelled = true;
      item?.destroy();
    };
  }, []);

  return (
    <div
      className="hero-art"
      ref={container}
      role="img"
      aria-label="A web page being recorded, the cursor clicking a button, and the tutorial timeline it produces"
    />
  );
}
