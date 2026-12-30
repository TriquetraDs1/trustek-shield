import { useEffect, useRef, useState } from "react";

/** Turns true once most of the element has come into view, and stays true. */
export function useSeen() {
  const ref = useRef<HTMLQuoteElement>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (seen || !ref.current) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { threshold: 0.6 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [seen]);
  return { ref, seen };
}
