// SPDX-License-Identifier: EUPL-1.2
/**
 * Intersection Observer Hook
 * Detects when an element enters or exits the viewport
 * Useful for lazy loading, infinite scroll, and animations
 *
 * @example
 * const LazyImage = ({ src, alt }: { src: string; alt: string }) => {
 *   const imageRef = useRef<HTMLImageElement>(null)
 *   const isVisible = useIntersectionObserver(imageRef, { threshold: 0.1 })
 *
 *   return (
 *     <img
 *       ref={imageRef}
 *       src={isVisible ? src : ''}
 *       alt={alt}
 *       className={isVisible ? 'loaded' : 'loading'}
 *     />
 *   )
 * }
 *
 * @example
 * const InfiniteScroll = () => {
 *   const loadMoreRef = useRef<HTMLDivElement>(null)
 *   const isVisible = useIntersectionObserver(loadMoreRef)
 *
 *   useEffect(() => {
 *     if (isVisible) {
 *       loadMoreItems()
 *     }
 *   }, [isVisible])
 *
 *   return (
 *     <div>
 *       {items.map(item => <Item key={item.id} {...item} />)}
 *       <div ref={loadMoreRef}>Loading more...</div>
 *     </div>
 *   )
 * }
 */

import { useState, useEffect, RefObject } from 'react';

export interface UseIntersectionObserverOptions
  extends IntersectionObserverInit {
  freezeOnceVisible?: boolean;
}

export function useIntersectionObserver(
  elementRef: RefObject<Element>,
  options: UseIntersectionObserverOptions = {}
): boolean {
  const {
    threshold = 0,
    root = null,
    rootMargin = '0px',
    freezeOnceVisible = false,
  } = options;

  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;

    if (freezeOnceVisible && isVisible) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      { threshold, root, rootMargin }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [elementRef, threshold, root, rootMargin, freezeOnceVisible, isVisible]);

  return isVisible;
}

export default useIntersectionObserver;
