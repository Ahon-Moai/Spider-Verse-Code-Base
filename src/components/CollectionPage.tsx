import React, { useState, useEffect } from 'react';
import {
  ChevronRight,
  ShoppingBag,
  ArrowLeft,
} from 'lucide-react';
import { FragranceProduct, Collection, DecantSize } from '../types';
import { fetchCollectionBySlug, fetchPublicProducts } from '../services/api';
import {
  BOOKING_ADVANCE_PERCENTAGE,
  computeBookingAdvanceSplit,
  isProductBookable,
} from '../utils/advancePayment';
import { decodeDisplayText } from '../utils/checkout';

const formatDivisionLabel = (gender?: string) => {
  if (!gender) return '';
  if (gender === 'Him') return '1:18 Pro';
  if (gender === 'Her') return '1:43 Display';
  return decodeDisplayText(gender);
};

const CollectionProductCard: React.FC<{
  product: FragranceProduct;
  onNavigateToProduct: (product: FragranceProduct) => void;
  onAddToCart: (product: FragranceProduct, size: string, price: number, qty: number) => void;
}> = ({ product, onNavigateToProduct, onAddToCart }) => {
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

  return (
    <div
      onClick={() => onNavigateToProduct(product)}
      className="group bg-white border border-zinc-200/90 hover:border-[#08090B] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-10px_rgba(8,9,11,0.12)] flex flex-col justify-between cursor-pointer h-full"
    >
      <div className="flex-1 flex flex-col">
        <div className="relative w-full aspect-square bg-[#FAF9F6] border-b border-zinc-200/70 flex items-center justify-center overflow-hidden">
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

          <div className="hidden sm:block absolute top-0 left-0 w-0 group-hover:w-full h-[2px] bg-[#E10600] transition-all duration-300" />
        </div>

        <div className="p-3 sm:p-4 pb-2 sm:pb-2.5 space-y-1.5 flex-1 flex flex-col justify-between">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono tracking-[0.12em] sm:tracking-[0.14em] text-zinc-500 uppercase">
              <span className="truncate">{displayBrand}</span>
              {product.gender && (
                <span className="text-[#E10600] font-semibold shrink-0">
                  {formatDivisionLabel(product.gender)}
                </span>
              )}
            </div>
            <h3 className="font-display text-base sm:text-xl font-bold uppercase text-[#08090B] leading-tight line-clamp-2 group-hover:text-[#E10600] transition-colors">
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
          ) : (
            <p className="text-[11px] font-mono text-zinc-500 uppercase truncate pt-0.5">
              {displayVariant && displayVariant.toLowerCase() !== displayName.toLowerCase()
                ? displayVariant
                : displayCategory || 'Collector Edition'}
            </p>
          )}
        </div>
      </div>

      <div
        className="px-3 pb-3 pt-2.5 sm:px-4 sm:pb-4 sm:pt-3 border-t border-zinc-200/70 space-y-2.5"
        onClick={(e) => e.stopPropagation()}
      >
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
              {hasMultipleVariants ? displayVariant : displayCategory || 'Ready to Ship'}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onAddToCart(product, selectedSize.size, selectedSize.price, 1)}
          className={`btn-f1 w-full py-2 sm:py-2.5 font-display text-xs sm:text-sm font-bold uppercase tracking-[0.08em] flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap ${
            bookable
              ? 'bg-[#E10600] hover:bg-[#ff1e18] text-white'
              : 'bg-[#08090B] hover:bg-[#E10600] text-white'
          }`}
        >
          <span className="btn-f1-inner">
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>{bookable ? 'Book · Add To Bag' : 'Add To Bag'}</span>
          </span>
        </button>
      </div>
    </div>
  );
};

interface CollectionPageProps {
  collectionSlug: string;
  allProducts: FragranceProduct[];
  onNavigateHome: () => void;
  onNavigateToCollection: (slug: string) => void;
  onNavigateToProduct: (product: FragranceProduct) => void;
  onAddToCart: (product: FragranceProduct, size: string, price: number, qty: number) => void;
  showToast: (msg: string) => void;
}

export const CollectionPage: React.FC<CollectionPageProps> = ({
  collectionSlug,
  onNavigateHome,
  onNavigateToProduct,
  onAddToCart,
}) => {
  const [collection, setCollection] = useState<Collection | null>(null);
  const [filteredProducts, setFilteredProducts] = useState<FragranceProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [sortBy, setSortBy] = useState<string>(() => {
    const searchParams = new URLSearchParams(window.location.search);
    return searchParams.get('sort') || 'featured';
  });

  function ucwords(str: string) {
    return str.replace(/\b\w/g, (l) => l.toUpperCase());
  }

  useEffect(() => {
    let isMounted = true;
    fetchCollectionBySlug(collectionSlug).then((col) => {
      if (isMounted) {
        if (col) {
          const normalizedTitle =
            /^all fragrances?$/i.test((col.title || '').trim()) ||
            (collectionSlug === 'all' && /fragrance/i.test(col.title || ''))
              ? 'All Products'
              : col.title;
          setCollection({ ...col, title: normalizedTitle });
          document.title = `${normalizedTitle} — SPIDER VERSE`;
        } else {
          const formattedTitle =
            collectionSlug === 'all' ? 'All Products' : ucwords(collectionSlug.replace(/-/g, ' '));
          setCollection({
            id: 'col-' + collectionSlug,
            title: formattedTitle,
            slug: collectionSlug,
            description: `Curated ${formattedTitle} collection.`,
          });
          document.title = `${formattedTitle} — SPIDER VERSE`;
        }
      }
    });
    return () => {
      isMounted = false;
    };
  }, [collectionSlug]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (sortBy && sortBy !== 'featured') params.set('sort', sortBy);
    const queryStr = params.toString();
    const newRelativePathQuery = window.location.pathname + (queryStr ? '?' + queryStr : '');
    window.history.replaceState(null, '', newRelativePathQuery);
  }, [sortBy, collectionSlug]);

  useEffect(() => {
    let isMounted = true;
    setLoadingProducts(true);

    fetchPublicProducts({
      collection: collectionSlug,
      sort: sortBy,
    }).then((prods) => {
      if (isMounted) {
        setFilteredProducts(prods || []);
        setLoadingProducts(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [collectionSlug, sortBy]);

  return (
    <div className="bg-[#F4F2EE] text-[#08090B] min-h-screen selection:bg-[#E10600] selection:text-white">
      {/* 1. Dark Breadcrumb Bar */}
      <div className="bg-[#08090B] text-[#C4C9D4] border-b border-white/10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between text-[11px] font-mono">
          <div className="flex items-center gap-2 truncate">
            <button
              type="button"
              onClick={onNavigateHome}
              className="hover:text-white transition-colors uppercase tracking-wider cursor-pointer"
            >
              Home
            </button>
            <ChevronRight className="w-3 h-3 text-zinc-500 shrink-0" />
            <span className="text-white font-semibold truncate uppercase">
              {collection?.title || ucwords(collectionSlug.replace(/-/g, ' '))}
            </span>
          </div>

          <button
            type="button"
            onClick={onNavigateHome}
            className="hidden sm:flex items-center gap-1.5 text-[#C4C9D4] hover:text-[#E10600] transition-colors uppercase tracking-wider shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Paddock</span>
          </button>
        </div>
      </div>

      {/* 2. Dark Obsidian Collection Banner */}
      <div className="bg-[#111317] text-white border-b border-white/10 relative overflow-hidden">
        {collection?.image && (
          <div className="absolute right-0 top-0 bottom-0 w-1/2 opacity-25 pointer-events-none hidden md:block">
            <img src={collection.image} alt={collection.title} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#111317] via-[#111317]/75 to-transparent" />
          </div>
        )}

        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 relative z-10 space-y-3">
          <span className="font-mono text-[10px] tracking-[0.22em] text-[#E10600] uppercase font-semibold block">
            Spider Verse Series Editions
          </span>
          <h1 className="font-display font-black text-4xl sm:text-5xl lg:text-6xl uppercase tracking-tight text-white leading-none">
            {collection?.title || (collectionSlug === 'all' ? 'All Products' : ucwords(collectionSlug.replace(/-/g, ' ')))}
          </h1>
          <p className="text-xs sm:text-sm text-[#C4C9D4] max-w-2xl leading-relaxed">
            {collection?.description && !/fragrance|decant|flacon/i.test(collection.description)
              ? collection.description
              : 'Precision Formula 1 diecast toy cars and RC race models engineered for display and high-speed play.'}
          </p>
          <div className="pt-2 flex items-center gap-3 text-xs font-mono text-[#9CA3AF] tabular-nums">
            <span>{filteredProducts.length} Models Available</span>
            <span aria-hidden="true">·</span>
            <span className="text-white">Officially Licensed Liveries</span>
          </div>
        </div>
      </div>

      {/* 3. Main Catalog Layout */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Top Control Bar */}
        <div className="bg-white border border-zinc-300 p-4 mb-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <span className="text-xs text-zinc-600 font-mono">
            Showing <strong className="text-[#08090B] tabular-nums">{filteredProducts.length}</strong> products
          </span>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <span className="font-mono text-[10px] text-zinc-500 uppercase tracking-wider hidden sm:inline">
              Sort By:
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-[#F4F2EE] border border-zinc-300 text-[#08090B] text-xs font-mono px-3 py-2 focus:outline-none focus:border-[#08090B] cursor-pointer"
            >
              <option value="featured">Featured</option>
              <option value="best-selling">Best Selling</option>
              <option value="newest">Newest Arrivals</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="name-asc">Name: A to Z</option>
            </select>
          </div>
        </div>

        {/* Full-Width Product Grid */}
        {loadingProducts ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((idx) => (
              <div key={idx} className="bg-white border border-zinc-200 p-4 space-y-3">
                <div className="w-full aspect-square bg-zinc-200/70" />
                <div className="h-3 bg-zinc-200/70 w-1/2" />
                <div className="h-4 bg-zinc-200 w-3/4" />
                <div className="h-3 bg-zinc-200/70 w-1/3" />
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white border border-zinc-300 p-12 text-center space-y-4">
            <h3 className="font-display font-bold text-2xl uppercase text-[#08090B]">
              No Products Found
            </h3>
            <p className="text-xs text-zinc-600 max-w-md mx-auto leading-relaxed">
              No items are currently assigned to this category.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onNavigateHome}
                className="btn-f1 inline-flex items-center bg-[#E10600] hover:bg-[#ff1e18] text-white px-7 py-2.5 font-display text-sm font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer"
              >
                <span className="btn-f1-inner">
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Shop</span>
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-7 sm:gap-5">
            {filteredProducts.map((product) => (
              <CollectionProductCard
                key={product.id}
                product={product}
                onNavigateToProduct={onNavigateToProduct}
                onAddToCart={onAddToCart}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
