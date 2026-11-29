import React, { useState } from 'react';
import { FragranceProduct, DecantSize } from '../types';
import { ShoppingBag, Eye, ChevronDown, ArrowRight } from 'lucide-react';
import {
  BOOKING_ADVANCE_PERCENTAGE,
  computeBookingAdvanceSplit,
  isProductBookable,
} from '../utils/advancePayment';
import { decodeDisplayText } from '../utils/checkout';

interface CustomProductSectionsProps {
  homepageData?: any;
  allProducts: FragranceProduct[];
  onSelectProduct: (product: FragranceProduct) => void;
  onAddToCart: (product: FragranceProduct, size: string, price: number) => void;
  onNavigateToCollection?: (slug: string) => void;
}

const CustomProductCard: React.FC<{
  product: FragranceProduct;
  onSelectProduct: (product: FragranceProduct) => void;
  onAddToCart: (product: FragranceProduct, size: string, price: number) => void;
}> = ({ product, onSelectProduct, onAddToCart }) => {
  const defaultSize = product.sizes?.[0] || { size: 'Standard', price: product.startingPrice };
  const [selectedSize, setSelectedSize] = useState<DecantSize>(defaultSize);
  const bookable = isProductBookable(product);
  const hasMultipleVariants = (product.sizes?.length || 0) > 1;
  const bookingSplit = bookable
    ? computeBookingAdvanceSplit(selectedSize.price, BOOKING_ADVANCE_PERCENTAGE)
    : null;

  const displayName = decodeDisplayText(product.name);
  const displayBrand = decodeDisplayText(product.brand);
  const displayVariant = decodeDisplayText(selectedSize.size);
  const displayCategory = decodeDisplayText(product.category);
  const showDistinctVariantLine =
    !hasMultipleVariants &&
    Boolean(displayVariant) &&
    displayVariant.toLowerCase() !== displayName.toLowerCase();

  return (
    <div className="group bg-white border border-zinc-200/90 hover:border-[#08090B] flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-10px_rgba(8,9,11,0.12)] relative h-full">
      <div className="flex-1 flex flex-col">
        {/* Image Stage */}
        <div
          onClick={() => onSelectProduct(product)}
          className="aspect-square w-full flex items-center justify-center cursor-pointer overflow-hidden relative bg-[#FAF9F6] border-b border-zinc-200/70"
        >
          <img
            src={product.image}
            alt={displayName}
            decoding="async"
            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-500"
            loading="lazy"
            referrerPolicy="no-referrer"
          />

          {bookable && (
            <span className="absolute top-2 left-2 z-10 bg-[#E10600] text-white font-mono text-[9px] font-bold uppercase tracking-wider px-2 py-0.5">
              Pre-Order · {BOOKING_ADVANCE_PERCENTAGE}% Adv
            </span>
          )}

          <div className="hidden sm:flex absolute inset-0 bg-[#08090B]/10 opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center">
            <span className="bg-[#08090B] text-white text-[10px] font-mono tracking-[0.18em] uppercase px-3.5 py-2 flex items-center gap-1.5 shadow-lg">
              <Eye className="w-3.5 h-3.5 text-[#E10600]" />
              <span>Inspect</span>
            </span>
          </div>
        </div>

        {/* Clean Unboxed Details */}
        <div className="p-3 sm:p-4 pb-2 sm:pb-2.5 space-y-1.5 text-left flex-1 flex flex-col justify-between">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-500 uppercase tracking-[0.12em] sm:tracking-[0.14em]">
              <span className="truncate">{displayBrand}</span>
              <span className="truncate text-zinc-400 shrink-0 max-w-[48%]">
                {decodeDisplayText(product.concentration) || displayCategory || 'Collector Edition'}
              </span>
            </div>

            <h3
              onClick={() => onSelectProduct(product)}
              className="font-display text-base sm:text-xl font-bold uppercase tracking-wide text-[#08090B] hover:text-[#E10600] transition-colors cursor-pointer line-clamp-2 leading-tight"
            >
              {displayName}
            </h3>
          </div>

          {hasMultipleVariants ? (
            <div
              className="flex flex-wrap gap-1 pt-1"
              onClick={(e) => e.stopPropagation()}
            >
              {product.sizes.slice(0, 4).map((sz, idx) => {
                const isActive = sz.size === selectedSize.size;
                return (
                  <button
                    key={sz.size || idx}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    className={`px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider border transition-colors cursor-pointer max-w-full truncate ${
                      isActive
                        ? 'bg-[#08090B] text-white border-[#08090B] font-semibold'
                        : 'bg-[#F4F2EE] text-[#08090B] border-zinc-300 hover:border-[#08090B]'
                    }`}
                  >
                    {decodeDisplayText(sz.size)}
                  </button>
                );
              })}
              {product.sizes.length > 4 && (
                <span className="font-mono text-[10px] text-zinc-400 self-center pl-0.5">
                  +{product.sizes.length - 4}
                </span>
              )}
            </div>
          ) : product.notes && product.notes.length > 0 ? (
            <p className="text-[11px] text-zinc-500 line-clamp-1 pt-0.5">
              {product.notes.map((n) => decodeDisplayText(n)).join(' · ')}
            </p>
          ) : (
            <p className="font-mono text-[10px] sm:text-[11px] text-zinc-500 truncate pt-0.5">
              {showDistinctVariantLine ? displayVariant : displayCategory || 'Collector Edition'}
            </p>
          )}
        </div>
      </div>

      {/* Price & Action Footer */}
      <div className="px-3 pb-3 pt-2.5 sm:px-4 sm:pb-4 sm:pt-3 border-t border-zinc-200/70 space-y-2.5">
        <div className="flex items-baseline justify-between gap-2 tabular-nums">
          <span className="font-mono text-sm sm:text-base font-bold text-[#08090B] shrink-0">
            ৳ {selectedSize.price.toLocaleString()}
          </span>
          {bookable && bookingSplit ? (
            <span className="font-mono text-[10px] font-semibold text-[#E10600] truncate">
              {BOOKING_ADVANCE_PERCENTAGE}% Adv · ৳{bookingSplit.advanceAmount.toLocaleString()}
            </span>
          ) : (
            <span className="font-mono text-[10px] text-zinc-500 uppercase tracking-wider truncate">
              {hasMultipleVariants ? displayVariant : 'Ready to Ship'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectProduct(product)}
            className="btn-f1 flex-1 bg-[#F4F2EE] hover:bg-zinc-200 text-[#08090B] py-2 sm:py-2.5 font-display text-xs sm:text-sm font-bold tracking-[0.08em] uppercase transition-colors text-center cursor-pointer whitespace-nowrap"
          >
            <span className="btn-f1-inner">Details</span>
          </button>

          <button
            type="button"
            onClick={() => onAddToCart(product, selectedSize.size, selectedSize.price)}
            className="btn-f1 bg-[#E10600] hover:bg-[#ff1e18] text-white px-3.5 sm:px-4 py-2 sm:py-2.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            title={bookable ? `Add Pre-Order (${displayVariant}) to Bag` : `Add ${displayVariant} to Bag`}
            aria-label={`Add ${displayVariant} ${displayName} to bag`}
          >
            <span className="btn-f1-inner flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4" />
              <span className="font-display text-xs sm:text-sm font-bold tracking-[0.06em] uppercase">
                {bookable ? 'Book' : 'Add'}
              </span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

const INITIAL_ROW_COUNT = 4;
const EXPANDED_ROW_COUNT = 12;

export const CustomProductSections: React.FC<CustomProductSectionsProps> = ({
  homepageData,
  allProducts,
  onSelectProduct,
  onAddToCart,
  onNavigateToCollection,
}) => {
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const sectionKeys = ['custom_section_1', 'custom_section_2', 'custom_section_3', 'custom_section_4'];

  const activeSections = sectionKeys
    .map((key) => {
      const sec = homepageData?.sections?.[key];
      if (!sec) return null;

      const isEnabled = sec.content?.is_enabled ?? true;
      if (!isEnabled) return null;

      const productIds: string[] = sec.content?.product_ids || [];
      const sectionProducts = allProducts.filter((p) => productIds.includes(p.id));
      if (sectionProducts.length === 0) return null;

      return {
        key,
        title: sec.title || 'Featured Grid',
        subtitle: sec.subtitle || 'Precision Scale Allocations',
        products: sectionProducts,
      };
    })
    .filter(Boolean);

  if (activeSections.length === 0) return null;

  const handleSeeAll = () => {
    if (onNavigateToCollection) {
      onNavigateToCollection('all');
    } else {
      window.location.href = '/collections/all';
    }
  };

  return (
    <div className="perf-section w-full bg-[#F4F2EE] text-[#08090B] space-y-16 py-14 sm:py-20 border-b border-zinc-300/70">
      {activeSections.map((sec) => {
        if (!sec) return null;

        const isExpanded = !!expandedSections[sec.key];
        const visibleLimit = isExpanded ? EXPANDED_ROW_COUNT : INITIAL_ROW_COUNT;
        const displayedProducts = sec.products.slice(0, visibleLimit);
        const canShowMore = !isExpanded && sec.products.length > INITIAL_ROW_COUNT;

        return (
          <section key={sec.key} className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between border-b-2 border-[#08090B] pb-4 mb-8 gap-2">
              <div>
                {sec.subtitle && (
                  <span className="font-mono text-[11px] tracking-[0.22em] text-[#E10600] uppercase font-semibold block">
                    {sec.subtitle}
                  </span>
                )}
                <h2 className="font-display font-black text-3xl sm:text-4xl tracking-tight text-[#08090B] uppercase leading-none mt-1">
                  {sec.title}
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-3.5 gap-y-7 sm:gap-6">
              {displayedProducts.map((product) => (
                <CustomProductCard
                  key={product.id}
                  product={product}
                  onSelectProduct={onSelectProduct}
                  onAddToCart={onAddToCart}
                />
              ))}
            </div>

            <div className="flex justify-center mt-10">
              {canShowMore ? (
                <button
                  type="button"
                  onClick={() => setExpandedSections((prev) => ({ ...prev, [sec.key]: true }))}
                  className="btn-f1 border-2 border-[#08090B] text-[#08090B] hover:bg-[#E10600] hover:border-[#E10600] hover:text-white px-8 py-3 font-display text-base font-bold tracking-[0.08em] uppercase transition-colors cursor-pointer"
                >
                  <span className="btn-f1-inner">
                    <span>Show More Models</span>
                    <ChevronDown className="w-4 h-4" />
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSeeAll}
                  className="btn-f1 bg-[#E10600] hover:bg-[#ff1e18] text-white px-8 py-3 font-display text-base font-bold tracking-[0.08em] uppercase transition-colors cursor-pointer"
                >
                  <span className="btn-f1-inner">
                    <span>See More Products</span>
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
};
