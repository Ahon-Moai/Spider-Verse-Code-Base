import React, { useState } from 'react';
import { ShoppingBag, ChevronDown, ArrowRight } from 'lucide-react';
import { FragranceProduct } from '../types';
import {
  BOOKING_ADVANCE_PERCENTAGE,
  computeBookingAdvanceSplit,
  isProductBookable,
} from '../utils/advancePayment';
import { decodeDisplayText } from '../utils/checkout';

interface NewArrivalsProps {
  products: FragranceProduct[];
  homepageData?: any;
  onSelectProduct: (product: FragranceProduct) => void;
  onAddToCart: (product: FragranceProduct, size: string, price: number) => void;
  onNavigateToCollection?: (slug: string) => void;
}

const formatDivisionLabel = (gender?: string) => {
  if (!gender) return '';
  if (gender === 'Him') return '1:18 Pro';
  if (gender === 'Her') return '1:43 Display';
  return decodeDisplayText(gender);
};

const NewArrivalProductCard: React.FC<{
  product: FragranceProduct;
  onSelectProduct: (product: FragranceProduct) => void;
  onAddToCart: (product: FragranceProduct, size: string, price: number) => void;
}> = ({ product, onSelectProduct, onAddToCart }) => {
  const selectedSize = product.sizes?.[0] || { size: 'Standard', price: product.startingPrice };
  const bookable = isProductBookable(product);
  const bookingSplit = bookable
    ? computeBookingAdvanceSplit(selectedSize.price, BOOKING_ADVANCE_PERCENTAGE)
    : null;
  const hasSelectableOptions =
    (product.colorOptions || product.color_options || []).length > 0 ||
    (product.sizeOptions || product.size_options || []).length > 0 ||
    (product.sizes || []).length > 1;

  const displayName = decodeDisplayText(product.name);
  const displayBrand = decodeDisplayText(product.brand);
  const displayCategory = decodeDisplayText(product.category);

  return (
    <div
      className="group flex flex-col justify-between cursor-pointer bg-white border border-zinc-200/90 hover:border-[#08090B] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-10px_rgba(8,9,11,0.12)] h-full"
      onClick={() => onSelectProduct(product)}
    >
      <div className="flex-1 flex flex-col">
        {/* Uniform Square Studio Image Stage */}
        <div className="relative w-full aspect-square bg-[#FAF9F6] overflow-hidden flex items-center justify-center border-b border-zinc-200/70">
          <img
            src={product.image}
            alt={displayName}
            decoding="async"
            className="w-full h-full object-contain object-center group-hover:scale-105 transition-transform duration-500 ease-out"
            referrerPolicy="no-referrer"
            loading="lazy"
          />

          {bookable && (
            <span className="absolute top-2 left-2 z-10 bg-[#E10600] text-white font-mono text-[9px] font-bold uppercase tracking-wider px-2 py-0.5">
              Pre-Order · {BOOKING_ADVANCE_PERCENTAGE}% Adv
            </span>
          )}

          {/* Subtle Red Top Line Indicator on Hover */}
          <div className="hidden sm:block absolute top-0 left-0 w-0 group-hover:w-full h-[2px] bg-[#E10600] transition-all duration-300" />
        </div>

        {/* Clean Unboxed Metadata & Title */}
        <div className="p-3 sm:p-4 pb-2.5 sm:pb-3 space-y-1 flex-1 flex flex-col justify-start">
          <div className="flex items-center justify-between gap-2 text-[10px] font-mono tracking-[0.12em] sm:tracking-[0.14em] text-zinc-500 uppercase">
            <span className="truncate">{displayBrand}</span>
            {(product.gender || displayCategory) && (
              <span className="shrink-0 text-zinc-400 truncate max-w-[48%]">
                {product.gender ? formatDivisionLabel(product.gender) : displayCategory}
              </span>
            )}
          </div>

          <h3 className="font-display text-base sm:text-xl font-bold uppercase tracking-wide text-[#08090B] group-hover:text-[#E10600] transition-colors line-clamp-2 leading-tight">
            {displayName}
          </h3>
        </div>
      </div>

      {/* Price & Primary Action Footer */}
      <div
        className="px-3 pb-3 pt-2.5 sm:px-4 sm:pb-4 sm:pt-3 border-t border-zinc-200/70 space-y-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-baseline justify-between gap-2 tabular-nums">
          <span className="font-mono text-sm sm:text-base font-bold text-[#08090B] shrink-0">
            ৳ {selectedSize.price.toLocaleString()}
          </span>

          {bookable && bookingSplit && (
            <span className="font-mono text-[10px] font-semibold text-[#E10600] truncate">
              {BOOKING_ADVANCE_PERCENTAGE}% Adv · ৳{bookingSplit.advanceAmount.toLocaleString()}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() =>
            hasSelectableOptions
              ? onSelectProduct(product)
              : onAddToCart(product, selectedSize.size, selectedSize.price)
          }
          className={`btn-f1 w-full py-2 sm:py-2.5 px-3 font-display text-xs sm:text-sm font-bold uppercase tracking-[0.08em] flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap ${
            bookable
              ? 'bg-[#E10600] hover:bg-[#ff1e18] text-white'
              : 'bg-[#08090B] hover:bg-[#E10600] text-white'
          }`}
          aria-label={
            hasSelectableOptions
              ? `Select options for ${displayName}`
              : bookable
              ? `Add Pre-Order ${displayName} to bag`
              : `Add ${displayName} to bag`
          }
        >
          <span className="btn-f1-inner">
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>
              {hasSelectableOptions
                ? bookable
                  ? 'Book · Options'
                  : 'Select Options'
                : bookable
                ? 'Book Pre-Order'
                : 'Add to Bag'}
            </span>
          </span>
        </button>
      </div>
    </div>
  );
};

const INITIAL_ROW_COUNT = 5;
const EXPANDED_ROW_COUNT = 15;

export const NewArrivals: React.FC<NewArrivalsProps> = ({
  products,
  homepageData,
  onSelectProduct,
  onAddToCart,
  onNavigateToCollection,
}) => {
  const [hasExpandedOnce, setHasExpandedOnce] = useState(false);

  const sec = homepageData?.sections?.new_arrivals;
  if (sec && (sec.is_enabled === false || sec.content?.is_enabled === false)) {
    return null;
  }

  const content = sec?.content || {};
  const sectionTitle = decodeDisplayText(sec?.title) || 'New Arrivals';
  const sectionSubtitle = sec ? decodeDisplayText(sec.subtitle || '') : 'Latest Grid Drops';
  const ctaText =
    sec && content.cta_text !== undefined
      ? decodeDisplayText(content.cta_text)
      : 'View Full Grid';
  const ctaSlug = decodeDisplayText(content.cta_slug || '') || 'all';
  const initialCount = Math.max(
    1,
    Math.min(30, Number(content.initial_count) || INITIAL_ROW_COUNT)
  );
  const expandedCount = Math.max(initialCount + 10, EXPANDED_ROW_COUNT);
  const moreButtonText =
    decodeDisplayText(content.more_button_text || '') || 'Show More Models';
  const seeAllButtonText =
    decodeDisplayText(content.see_all_button_text || '') || 'See More Products';

  const assignedIds: string[] = Array.isArray(content.product_ids) ? content.product_ids : [];
  const sectionProducts = (() => {
    if (assignedIds.length === 0) return products;
    const productById = new Map(products.map((p) => [p.id, p]));
    return assignedIds
      .map((id) => productById.get(id))
      .filter((p): p is FragranceProduct => Boolean(p));
  })();

  const visibleLimit = hasExpandedOnce
    ? Math.max(expandedCount, sectionProducts.length)
    : initialCount;
  const displayedProducts = sectionProducts.slice(0, visibleLimit);
  const canShowMore = !hasExpandedOnce && sectionProducts.length > initialCount;

  const handleSeeAll = () => {
    if (onNavigateToCollection) {
      onNavigateToCollection(ctaSlug);
    } else {
      window.location.href = `/collections/${ctaSlug}`;
    }
  };

  return (
    <section
      id="new-arrivals"
      className="perf-section w-full bg-[#F4F2EE] text-[#08090B] py-14 sm:py-20 border-b border-zinc-300/70 apex-grid-light"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between border-b-2 border-[#08090B] pb-4 mb-8 sm:mb-10 gap-3">
          <div>
            {sectionSubtitle && (
              <span className="font-mono text-[11px] tracking-[0.22em] text-[#E10600] uppercase font-semibold block">
                {sectionSubtitle}
              </span>
            )}
            <h2 className="font-display font-black text-3xl sm:text-4xl md:text-5xl tracking-tight text-[#08090B] uppercase leading-none mt-1">
              {sectionTitle}
            </h2>
          </div>

          {ctaText && (
            <button
              type="button"
              onClick={handleSeeAll}
              className="inline-flex items-center gap-2 text-xs font-mono font-semibold tracking-[0.16em] uppercase text-[#08090B] hover:text-[#E10600] transition-colors cursor-pointer self-start sm:self-auto"
            >
              <span>{ctaText}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Product Grid */}
        {displayedProducts.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-3.5 gap-y-7 sm:gap-5">
            {displayedProducts.map((product) => (
              <NewArrivalProductCard
                key={product.id}
                product={product}
                onSelectProduct={onSelectProduct}
                onAddToCart={onAddToCart}
              />
            ))}
          </div>
        ) : (
          <div className="bg-white border border-zinc-200 p-10 text-center space-y-2">
            <p className="font-display text-2xl font-bold uppercase text-[#08090B]">
              Paddock Grid Synchronizing
            </p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Live products load directly from the store API. Explore divisions or refresh to check current inventory.
            </p>
          </div>
        )}

        {/* Pagination Action Bar */}
        {displayedProducts.length > 0 && (
          <div className="flex justify-center mt-10 sm:mt-12">
            {canShowMore ? (
              <button
                type="button"
                onClick={() => setHasExpandedOnce(true)}
                className="btn-f1 border-2 border-[#08090B] text-[#08090B] hover:bg-[#E10600] hover:border-[#E10600] hover:text-white px-8 py-3 font-display text-base font-bold tracking-[0.08em] uppercase transition-colors duration-200 cursor-pointer"
              >
                <span className="btn-f1-inner">
                  <span>{moreButtonText}</span>
                  <ChevronDown className="w-4 h-4" />
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSeeAll}
                className="btn-f1 bg-[#E10600] hover:bg-[#ff1e18] text-white px-8 py-3 font-display text-base font-bold tracking-[0.08em] uppercase transition-colors duration-200 cursor-pointer"
              >
                <span className="btn-f1-inner">
                  <span>{seeAllButtonText}</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
