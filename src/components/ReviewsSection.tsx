import React, { useRef, useState, useEffect } from 'react';
import { Star, ChevronLeft, ChevronRight, Pause, Play, Quote, X } from 'lucide-react';
import { ReviewItem } from '../types';
import { decodeDisplayText } from '../utils/checkout';

interface ReviewsSectionProps {
  reviews?: ReviewItem[];
}

interface ActiveLightbox {
  photos: string[];
  index: number;
  author: string;
  caption: string;
}

export const ReviewsSection: React.FC<ReviewsSectionProps> = ({ reviews }) => {
  const reviewsData = Array.isArray(reviews) ? reviews : [];
  const sectionRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isInView, setIsInView] = useState(false);
  const [lightbox, setLightbox] = useState<ActiveLightbox | null>(null);

  const scrollLeft = () => {
    scrollRef.current?.scrollBy({ left: -340, behavior: 'smooth' });
  };

  const scrollRight = () => {
    scrollRef.current?.scrollBy({ left: 340, behavior: 'smooth' });
  };

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setIsInView(entry.isIntersecting),
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [reviewsData.length]);

  useEffect(() => {
    if (!isPlaying || !isInView || lightbox !== null || reviewsData.length <= 1) return;
    const interval = setInterval(() => {
      if (document.hidden || !scrollRef.current) return;
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      if (scrollLeft + clientWidth >= scrollWidth - 10) {
        scrollRef.current.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        scrollRef.current.scrollBy({ left: 320, behavior: 'smooth' });
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [isPlaying, isInView, lightbox, reviewsData.length]);

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightbox(null);
      } else if (e.key === 'ArrowRight' && lightbox.photos.length > 1) {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.photos.length } : null
        );
      } else if (e.key === 'ArrowLeft' && lightbox.photos.length > 1) {
        setLightbox((prev) =>
          prev
            ? { ...prev, index: (prev.index - 1 + prev.photos.length) % prev.photos.length }
            : null
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  if (reviewsData.length === 0) {
    return null;
  }

  return (
    <section
      ref={sectionRef}
      id="reviews"
      className="perf-section w-full bg-[#08090B] text-[#F4F2EE] py-16 sm:py-24 border-b border-white/10"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Column */}
          <div className="lg:col-span-4 space-y-5 pr-4">
            <span className="font-mono text-[11px] tracking-[0.22em] text-[#E10600] uppercase font-semibold block">
              Verified Feedback
            </span>

            <h2 className="font-display font-black text-4xl sm:text-5xl text-white uppercase tracking-tight leading-[0.95]">
              Unboxed. Raced. Displayed.
            </h2>

            <p className="text-xs sm:text-sm text-[#9CA3AF] leading-relaxed max-w-sm">
              Real customer reviews and photos uploaded from collectors and buyers.
            </p>

            {reviewsData.length > 1 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => scrollRef.current?.scrollTo({ left: 0, behavior: 'smooth' })}
                  className="btn-f1 bg-[#E10600] hover:bg-[#ff1e18] text-white font-display text-base font-bold tracking-[0.08em] uppercase px-7 py-3 transition-colors cursor-pointer"
                >
                  <span className="btn-f1-inner">Reset Carousel</span>
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Horizontal Cards */}
          <div className="lg:col-span-8 flex flex-col justify-between">
            <div
              ref={scrollRef}
              className="flex gap-4 overflow-x-auto no-scrollbar scroll-smooth pb-4 -mx-4 px-4 sm:mx-0 sm:px-0"
            >
              {reviewsData.map((rev) => {
                const quoteText = decodeDisplayText(rev.quote);
                const contentText = decodeDisplayText(rev.content);
                const authorText = decodeDisplayText(rev.author);
                const ratingCount = Math.max(1, Math.min(5, Number(rev.rating) || 5));
                const photos = Array.isArray(rev.photos)
                  ? rev.photos.map((p) => decodeDisplayText(p)).filter(Boolean)
                  : [];

                return (
                  <div
                    key={rev.id}
                    className="flex-shrink-0 w-[290px] sm:w-[340px] bg-[#111317] border border-white/10 hover:border-white/25 p-6 flex flex-col justify-between min-h-[240px] transition-colors"
                  >
                    <div className="space-y-3">
                      <Quote className="w-4 h-4 text-[#E10600]" />

                      {quoteText && (
                        <p className="font-display text-base font-bold text-white leading-snug">
                          {quoteText}
                        </p>
                      )}

                      {contentText && (
                        <p className="text-xs sm:text-sm text-[#E5E7EB] leading-relaxed">
                          &ldquo;{contentText}&rdquo;
                        </p>
                      )}

                      {photos.length > 0 && (
                        <div
                          className={`pt-2 grid gap-2 ${
                            photos.length === 1
                              ? 'grid-cols-1'
                              : photos.length === 2
                              ? 'grid-cols-2'
                              : 'grid-cols-3'
                          }`}
                        >
                          {photos.slice(0, 3).map((imgUrl, idx) => {
                            const extraCount = idx === 2 && photos.length > 3 ? photos.length - 3 : 0;
                            return (
                              <button
                                key={`${imgUrl}-${idx}`}
                                type="button"
                                onClick={() =>
                                  setLightbox({
                                    photos,
                                    index: idx,
                                    author: authorText,
                                    caption: contentText || quoteText,
                                  })
                                }
                                className={`group relative overflow-hidden border border-white/15 hover:border-[#E10600] bg-[#181B20] transition-colors cursor-pointer ${
                                  photos.length === 1 ? 'aspect-[16/10]' : 'aspect-square'
                                }`}
                                aria-label={`View review photo ${idx + 1} from ${authorText}`}
                              >
                                <img
                                  src={imgUrl}
                                  alt={`Review by ${authorText} photo ${idx + 1}`}
                                  loading="lazy"
                                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                                {extraCount > 0 && (
                                  <span className="absolute inset-0 bg-black/60 flex items-center justify-center font-mono text-xs font-bold text-white">
                                    +{extraCount}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="pt-4 border-t border-white/10 mt-5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-base font-bold uppercase tracking-wide text-white truncate">
                          {authorText}
                        </p>
                        {rev.verified !== false && (
                          <span className="font-mono text-[10px] text-[#9CA3AF] uppercase">
                            Verified Collector
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {[...Array(ratingCount)].map((_, i) => (
                          <Star key={i} className="w-3.5 h-3.5 fill-[#E10600] text-[#E10600]" />
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Controls */}
            {reviewsData.length > 1 && (
              <div className="flex items-center justify-between pt-4 mt-2 border-t border-white/10">
                <span className="font-mono text-[10px] tracking-[0.2em] uppercase text-[#9CA3AF]">
                  Swipe or Navigate →
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPlaying(!isPlaying)}
                    aria-label={isPlaying ? 'Pause review autoplay' : 'Play review autoplay'}
                    className="w-9 h-9 border border-white/15 bg-[#111317] hover:border-white text-[#C4C9D4] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={scrollLeft}
                    aria-label="Previous review"
                    className="w-9 h-9 border border-white/15 bg-[#111317] hover:bg-[#E10600] hover:border-[#E10600] text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={scrollRight}
                    aria-label="Next review"
                    className="w-9 h-9 border border-white/15 bg-[#111317] hover:bg-[#E10600] hover:border-[#E10600] text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Photo Lightbox Modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-[#111317] border border-white/15 p-3 sm:p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-base font-bold uppercase tracking-wide text-white truncate">
                  {lightbox.author}
                </p>
                {lightbox.photos.length > 1 && (
                  <p className="font-mono text-[10px] text-[#9CA3AF]">
                    Photo {lightbox.index + 1} / {lightbox.photos.length}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close photo preview"
                className="p-2 border border-white/15 text-[#C4C9D4] hover:text-white hover:border-[#E10600] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative bg-black flex items-center justify-center max-h-[70vh] overflow-hidden">
              <img
                src={lightbox.photos[lightbox.index]}
                alt={`Review by ${lightbox.author} enlarged`}
                className="max-h-[70vh] w-auto max-w-full object-contain"
              />
              {lightbox.photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: (prev.index - 1 + prev.photos.length) % prev.photos.length,
                            }
                          : null
                      )
                    }
                    aria-label="Previous photo"
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 bg-black/75 hover:bg-[#E10600] border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox((prev) =>
                        prev ? { ...prev, index: (prev.index + 1) % prev.photos.length } : null
                      )
                    }
                    aria-label="Next photo"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 bg-black/75 hover:bg-[#E10600] border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>

            {lightbox.caption && (
              <p className="text-xs text-[#C4C9D4] leading-relaxed line-clamp-3">
                &ldquo;{lightbox.caption}&rdquo;
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
