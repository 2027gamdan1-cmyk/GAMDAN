import React, { useEffect, useRef, useState } from 'react';

interface DeferredSectionProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  className?: string;
  rootMargin?: string;
}

/**
 * Delays mounting heavy below-the-fold widgets (charts, tables, extra queries)
 * until the placeholder approaches the viewport.
 */
export const DeferredSection: React.FC<DeferredSectionProps> = ({
  children,
  fallback = null,
  className,
  rootMargin = '200px',
}) => {
  const [isVisible, setIsVisible] = useState(
    () => typeof IntersectionObserver === 'undefined'
  );
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isVisible) return;
    const node = hostRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin }
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [isVisible, rootMargin]);

  if (isVisible) {
    return <>{children}</>;
  }

  return (
    <div ref={hostRef} className={className}>
      {fallback}
    </div>
  );
};
