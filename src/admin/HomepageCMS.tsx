import React, { useState, useEffect } from 'react';
import {
  Layout,
  Save,
  Sparkles,
  Plus,
  Trash2,
  Edit2,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Film,
  Search,
  X,
  Star,
  Upload,
  Loader2,
  Image as ImageIcon
} from 'lucide-react';
import { getErrorMessage } from '../services/api';
import { ImageUploader } from './ImageUploader';
import { VideoUploader } from './VideoUploader';
import { VideoShowcaseCard } from '../types';

interface HomepageCMSProps {
  csrfToken: string;
}

export const HomepageCMS: React.FC<HomepageCMSProps> = ({ csrfToken }) => {
  const [activeTab, setActiveTab] = useState<
    | 'hero'
    | 'campaigns'
    | 'showcase'
    | 'video'
    | 'sections'
    | 'marquee'
    | 'reviews'
    | 'faqs'
    | 'articles'
  >('hero');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [availableProducts, setAvailableProducts] = useState<
    Array<{ id: string; name: string; brand: string; image?: string }>
  >([]);
  const [availableCategories, setAvailableCategories] = useState<
    Array<{ id: string; title: string; slug: string }>
  >([]);

  // Hero Form + 3 Carousel Slides
  const [heroForm, setHeroForm] = useState({
    headline: '',
    tagline: '',
    specifier: '',
    primary_cta_text: '',
    secondary_cta_text: '',
    image: '',
    video_url: ''
  });

  const [heroSlides, setHeroSlides] = useState<
    Array<{
      eyebrow: string;
      headline: string;
      cta_text: string;
      product_id: string;
      image: string;
      video_url: string;
      media_type: 'image' | 'video';
    }>
  >([
    {
      eyebrow: '',
      headline: '',
      cta_text: '',
      product_id: '',
      image: '',
      video_url: '',
      media_type: 'image'
    },
    {
      eyebrow: '',
      headline: '',
      cta_text: '',
      product_id: '',
      image: '',
      video_url: '',
      media_type: 'image'
    },
    {
      eyebrow: '',
      headline: '',
      cta_text: '',
      product_id: '',
      image: '',
      video_url: '',
      media_type: 'image'
    }
  ]);

  // Campaign Banners Form
  const [campaignForm, setCampaignForm] = useState({
    section_title: '',
    for_him_title: '',
    for_him_button_text: '',
    for_him_image: '',
    for_her_title: '',
    for_her_button_text: '',
    for_her_image: ''
  });

  // Showcase Boxes Form
  const [showcaseBoxesHeader, setShowcaseBoxesHeader] = useState({
    section_title: '',
    section_subtitle: ''
  });

  const [showcaseBoxes, setShowcaseBoxes] = useState<
    Array<{
      id: string;
      name: string;
      description: string;
      slug?: string;
      image: string;
      alt?: string;
    }>
  >([]);

  // Video Product Showcase Section State
  const [showcaseHeader, setShowcaseHeader] = useState({
    headline: '',
    tagline: '',
    badge_text: '',
    is_enabled: true
  });

  const [showcaseCards, setShowcaseCards] = useState<VideoShowcaseCard[]>([]);

  // Dynamic Custom Sections (New Arrivals + 4 Custom Sections)
  type CustomProductSectionConfig = {
    title: string;
    subtitle: string;
    is_enabled: boolean;
    product_ids: string[];
    cta_text: string;
    cta_slug: string;
    initial_count: number;
    more_button_text: string;
    see_all_button_text: string;
  };

  const createDefaultCustomSections = (): Record<string, CustomProductSectionConfig> => ({
    new_arrivals: {
      title: 'New Arrivals',
      subtitle: 'Latest Grid Drops',
      is_enabled: true,
      product_ids: [],
      cta_text: 'View Full Grid',
      cta_slug: 'all',
      initial_count: 5,
      more_button_text: 'Show More Models',
      see_all_button_text: 'See More Products'
    },
    custom_section_1: {
      title: '',
      subtitle: '',
      is_enabled: true,
      product_ids: [],
      cta_text: '',
      cta_slug: 'all',
      initial_count: 4,
      more_button_text: 'Show More Models',
      see_all_button_text: 'See More Products'
    },
    custom_section_2: {
      title: '',
      subtitle: '',
      is_enabled: true,
      product_ids: [],
      cta_text: '',
      cta_slug: 'all',
      initial_count: 4,
      more_button_text: 'Show More Models',
      see_all_button_text: 'See More Products'
    },
    custom_section_3: {
      title: '',
      subtitle: '',
      is_enabled: true,
      product_ids: [],
      cta_text: '',
      cta_slug: 'all',
      initial_count: 4,
      more_button_text: 'Show More Models',
      see_all_button_text: 'See More Products'
    },
    custom_section_4: {
      title: '',
      subtitle: '',
      is_enabled: true,
      product_ids: [],
      cta_text: '',
      cta_slug: 'all',
      initial_count: 4,
      more_button_text: 'Show More Models',
      see_all_button_text: 'See More Products'
    }
  });

  const [customSections, setCustomSections] = useState<
    Record<string, CustomProductSectionConfig>
  >(createDefaultCustomSections);
  const [sectionProductSearch, setSectionProductSearch] = useState<Record<string, string>>({});

  // Marquee (CMS links with label + category/slug)
  const [marqueeLinks, setMarqueeLinks] = useState<Array<{ label: string; slug: string }>>([]);

  // FAQs
  const [faqs, setFaqs] = useState<Array<{ id: string; question: string; answer: string }>>([]);
  const [editingFaq, setEditingFaq] = useState<{
    id: string;
    question: string;
    answer: string;
  } | null>(null);

  // Reviews
  const [reviews, setReviews] = useState<
    Array<{
      id: string;
      quote: string;
      content: string;
      author: string;
      rating: number;
      verified: boolean;
      display_order: number;
      photos: string[];
    }>
  >([]);
  const [editingReview, setEditingReview] = useState<{
    id: string;
    quote: string;
    content: string;
    author: string;
    rating: number;
    verified: boolean;
    display_order: number;
    photos: string[];
  } | null>(null);
  const [uploadingReviewPhotos, setUploadingReviewPhotos] = useState(false);

  // Articles
  const [articles, setArticles] = useState<
    Array<{
      id: string;
      title: string;
      date: string;
      publisher: string;
      description: string;
      image: string;
    }>
  >([]);
  const [editingArticle, setEditingArticle] = useState<{
    id: string;
    title: string;
    date: string;
    publisher: string;
    description: string;
    image: string;
  } | null>(null);

  const fetchCMSData = async () => {
    setLoading(true);
    try {
      const [cmsRes, prodRes, colRes] = await Promise.all([
        fetch('/api/admin/homepage.php'),
        fetch('/api/admin/products.php'),
        fetch('/api/admin/collections.php')
      ]);

      const data = await cmsRes.json();
      const pData = await prodRes.json();
      const colData = await colRes.json();

      if (pData.success && Array.isArray(pData.data)) {
        setAvailableProducts(
          pData.data.map((p: any) => ({ id: p.id, name: p.name, brand: p.brand, image: p.image }))
        );
      }

      if (colData.success && Array.isArray(colData.data)) {
        setAvailableCategories(
          colData.data.map((c: any) => ({ id: c.id, title: c.title, slug: c.slug }))
        );
      }

      if (data.success && data.data) {
        const payload = data.data;

        // Hero
        const heroSec = payload.sections?.hero;
        if (heroSec && heroSec.content) {
          const c = heroSec.content;
          setHeroForm({
            headline: c.headline || '',
            tagline: c.tagline || '',
            specifier: c.specifier || '',
            primary_cta_text: c.primary_cta_text || '',
            secondary_cta_text: c.secondary_cta_text || '',
            image: c.image || '',
            video_url: c.video_url || ''
          });

          if (Array.isArray(c.slides) && c.slides.length > 0) {
            setHeroSlides((prev) =>
              prev.map((def, idx) => {
                const s = c.slides[idx];
                if (!s) return def;
                return {
                  eyebrow: s.eyebrow || '',
                  headline: s.headline || '',
                  cta_text: s.cta_text || '',
                  product_id: s.product_id || '',
                  image: s.image || '',
                  video_url: s.video_url || '',
                  media_type: s.media_type === 'video' ? 'video' : 'image'
                };
              })
            );
          }
        }

        // Campaign Banners
        const campSec = payload.sections?.campaign_banners;
        if (campSec && campSec.content) {
          setCampaignForm((prev) => ({ ...prev, ...campSec.content }));
        }

        // Showcase Boxes (stored under section_key 'seasons_gallery' for DB compatibility)
        const showcaseSec = payload.sections?.seasons_gallery;
        if (showcaseSec && showcaseSec.content) {
          setShowcaseBoxesHeader({
            section_title: showcaseSec.title || showcaseSec.content.section_title || '',
            section_subtitle:
              showcaseSec.subtitle || showcaseSec.content.section_subtitle || ''
          });
          if (Array.isArray(showcaseSec.content.cards)) {
            setShowcaseBoxes(
              showcaseSec.content.cards.map((c: any) => ({
                id: c.id || 'box-' + Date.now(),
                name: c.name || '',
                description: c.description || '',
                slug: c.slug || '',
                image: c.image || '',
                alt: c.alt || ''
              }))
            );
          }
        }

        // Video Showcase
        const vidSec = payload.sections?.video_showcase || payload.sections?.video_hero;
        if (vidSec && vidSec.content) {
          setShowcaseHeader({
            headline: vidSec.title || vidSec.content.headline || '',
            tagline: vidSec.subtitle || vidSec.content.tagline || '',
            badge_text: vidSec.content.badge_text || '',
            is_enabled: vidSec.is_enabled !== undefined ? Boolean(vidSec.is_enabled) : true
          });

          if (Array.isArray(vidSec.content.cards)) {
            setShowcaseCards(vidSec.content.cards);
          } else if (vidSec.content.video_url) {
            setShowcaseCards([
              {
                id: 'card-1',
                product_id: '',
                title: vidSec.content.headline || '',
                video_url: vidSec.content.video_url,
                thumbnail_url: vidSec.content.poster_image || '',
                display_order: 1,
                is_enabled: true
              }
            ]);
          }
        }

        // Custom Sections (New Arrivals + Custom Sections 1-4)
        const nextCustom = createDefaultCustomSections();
        [
          'new_arrivals',
          'custom_section_1',
          'custom_section_2',
          'custom_section_3',
          'custom_section_4'
        ].forEach((key) => {
          const def = nextCustom[key];
          if (payload.sections?.[key]) {
            const sec = payload.sections[key];
            const content = sec.content || {};
            const isEnabledVal =
              sec.is_enabled !== undefined
                ? sec.is_enabled === true || sec.is_enabled === 1 || sec.is_enabled === '1'
                : content.is_enabled !== undefined
                ? Boolean(content.is_enabled)
                : true;
            nextCustom[key] = {
              title: sec.title !== undefined && sec.title !== null ? String(sec.title) : def.title,
              subtitle:
                sec.subtitle !== undefined && sec.subtitle !== null
                  ? String(sec.subtitle)
                  : def.subtitle,
              is_enabled: isEnabledVal,
              product_ids: Array.isArray(content.product_ids) ? content.product_ids : [],
              cta_text: content.cta_text !== undefined ? String(content.cta_text) : def.cta_text,
              cta_slug:
                content.cta_slug !== undefined && String(content.cta_slug).trim() !== ''
                  ? String(content.cta_slug)
                  : def.cta_slug,
              initial_count:
                Number(content.initial_count) > 0
                  ? Number(content.initial_count)
                  : def.initial_count,
              more_button_text:
                content.more_button_text !== undefined
                  ? String(content.more_button_text)
                  : def.more_button_text,
              see_all_button_text:
                content.see_all_button_text !== undefined
                  ? String(content.see_all_button_text)
                  : def.see_all_button_text
            };
          }
        });
        setCustomSections(nextCustom);

        // Marquee
        const marqueeSec = payload.sections?.category_marquee;
        if (marqueeSec?.content) {
          if (Array.isArray(marqueeSec.content.links)) {
            setMarqueeLinks(
              marqueeSec.content.links.map((l: any) => ({
                label: l?.label || '',
                slug: l?.slug || ''
              }))
            );
          } else if (Array.isArray(marqueeSec.content.items)) {
            const legacyWords = ['curate', 'judge', 'refine', 'test', 'extract', 'calibrate', 'wear'];
            const nonLegacy = (marqueeSec.content.items as string[]).filter(
              (w) => typeof w === 'string' && w.trim() && !legacyWords.includes(w.trim().toLowerCase())
            );
            setMarqueeLinks(
              nonLegacy.map((label) => ({
                label: label.trim(),
                slug: label
                  .toLowerCase()
                  .trim()
                  .replace(/[^a-z0-9]+/g, '-')
                  .replace(/^-|-$/g, '')
              }))
            );
          }
        }

        // FAQs
        if (Array.isArray(payload.faqs)) setFaqs(payload.faqs);

        // Reviews
        if (Array.isArray(payload.reviews)) {
          setReviews(
            payload.reviews.map((r: any) => ({
              id: String(r.id || ''),
              quote: String(r.quote || ''),
              content: String(r.content || ''),
              author: String(r.author || ''),
              rating: Math.max(1, Math.min(5, Number(r.rating || 5))),
              verified: r.verified === undefined ? true : Boolean(r.verified && r.verified !== '0'),
              display_order: Number(r.display_order || 0),
              photos: Array.isArray(r.photos)
                ? r.photos.filter((p: any) => typeof p === 'string' && p.trim() !== '')
                : []
            }))
          );
        }

        // Articles
        if (Array.isArray(payload.articles)) setArticles(payload.articles);
      }
    } catch (e) {
      console.error('Failed to load CMS data', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCMSData();
  }, []);

  const handleSaveVideoShowcase = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const formattedCards = showcaseCards.map((card, index) => ({
        ...card,
        display_order: index + 1
      }));

      const res = await fetch('/api/admin/homepage.php', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          type: 'section',
          section_key: 'video_showcase',
          title: showcaseHeader.headline,
          subtitle: showcaseHeader.tagline,
          content: {
            headline: showcaseHeader.headline,
            tagline: showcaseHeader.tagline,
            badge_text: showcaseHeader.badge_text,
            is_enabled: showcaseHeader.is_enabled,
            cards: formattedCards
          },
          is_enabled: showcaseHeader.is_enabled ? 1 : 0,
          display_order: 3
        })
      });

      const data = await res.json();
      if (data.success) {
        alert('Video Product Showcase saved successfully!');
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to save Video section'));
      }
    } catch (e) {
      alert('Error saving Video section');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCard = () => {
    const newCard: VideoShowcaseCard = {
      id: 'card-' + Date.now(),
      product_id: '',
      title: '',
      video_url: '',
      thumbnail_url: '',
      display_order: showcaseCards.length + 1,
      is_enabled: true
    };
    setShowcaseCards([...showcaseCards, newCard]);
  };

  const handleUpdateCard = (id: string, updates: Partial<VideoShowcaseCard>) => {
    setShowcaseCards((prev) =>
      prev.map((card) => {
        if (card.id !== id) return card;
        const updated = { ...card, ...updates };

        if (updates.product_id && updates.product_id !== card.product_id) {
          const matchedProd = availableProducts.find((p) => p.id === updates.product_id);
          if (matchedProd) {
            if (!updated.title || updated.title === card.title) updated.title = matchedProd.name;
            if (!updated.thumbnail_url || updated.thumbnail_url === card.thumbnail_url) {
              updated.thumbnail_url = matchedProd.image || '';
            }
          }
        }
        return updated;
      })
    );
  };

  const handleDeleteCard = (id: string) => {
    if (!confirm('Are you sure you want to delete this showcase video card?')) return;
    setShowcaseCards((prev) => prev.filter((c) => c.id !== id));
  };

  const handleMoveCard = (index: number, direction: 'up' | 'down') => {
    if (
      (direction === 'up' && index === 0) ||
      (direction === 'down' && index === showcaseCards.length - 1)
    ) {
      return;
    }
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const next = [...showcaseCards];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;
    setShowcaseCards(next);
  };

  const handleMoveSectionProduct = (
    secKey: string,
    productId: string,
    direction: 'up' | 'down'
  ) => {
    setCustomSections((prev) => {
      const sec = prev[secKey];
      if (!sec) return prev;
      const idx = sec.product_ids.indexOf(productId);
      if (idx === -1) return prev;
      if (
        (direction === 'up' && idx === 0) ||
        (direction === 'down' && idx === sec.product_ids.length - 1)
      ) {
        return prev;
      }
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      const nextIds = [...sec.product_ids];
      const temp = nextIds[idx];
      nextIds[idx] = nextIds[targetIdx];
      nextIds[targetIdx] = temp;
      return {
        ...prev,
        [secKey]: { ...sec, product_ids: nextIds }
      };
    });
  };

  const handleSaveCustomSection = async (secKey: string) => {
    setSaving(true);
    const secData = customSections[secKey];
    const displayOrderMap: Record<string, number> = {
      new_arrivals: 4,
      custom_section_1: 5,
      custom_section_2: 6,
      custom_section_3: 7,
      custom_section_4: 8
    };
    const defaultInitialCount = secKey === 'new_arrivals' ? 5 : 4;
    try {
      const res = await fetch('/api/admin/homepage.php', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          type: 'section',
          section_key: secKey,
          title: secData.title,
          subtitle: secData.subtitle,
          content: {
            is_enabled: secData.is_enabled,
            product_ids: secData.product_ids,
            cta_text: secData.cta_text,
            cta_slug: secData.cta_slug.trim() || 'all',
            initial_count: Math.max(
              1,
              Math.min(30, Number(secData.initial_count) || defaultInitialCount)
            ),
            more_button_text: secData.more_button_text,
            see_all_button_text: secData.see_all_button_text
          },
          is_enabled: secData.is_enabled ? 1 : 0,
          display_order: displayOrderMap[secKey] ?? 9
        })
      });

      const data = await res.json();
      if (data.success) {
        alert(`Section "${secData.title || secKey}" saved successfully!`);
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to save collection section'));
      }
    } catch (e) {
      alert('Error saving collection section');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCampaignBanners = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/homepage.php', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          type: 'section',
          section_key: 'campaign_banners',
          title: campaignForm.section_title,
          subtitle: '',
          content: campaignForm,
          is_enabled: true,
          display_order: 2.5
        })
      });

      const data = await res.json();
      if (data.success) {
        alert('Campaign Banners saved successfully!');
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to save Campaign Banners'));
      }
    } catch (e) {
      alert('Error saving Campaign Banners');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveShowcaseBoxes = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanedBoxes = showcaseBoxes.map((box) => ({
        ...box,
        slug: (box.slug || '').trim()
      }));

      const res = await fetch('/api/admin/homepage.php', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          type: 'section',
          section_key: 'seasons_gallery',
          title: showcaseBoxesHeader.section_title,
          subtitle: showcaseBoxesHeader.section_subtitle,
          content: {
            section_title: showcaseBoxesHeader.section_title,
            section_subtitle: showcaseBoxesHeader.section_subtitle,
            cards: cleanedBoxes
          },
          is_enabled: true,
          display_order: 2.8
        })
      });

      const data = await res.json();
      if (data.success) {
        alert('Showcase Boxes saved successfully!');
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to save Showcase Boxes'));
      }
    } catch (e) {
      alert('Error saving Showcase Boxes');
    } finally {
      setSaving(false);
    }
  };

  const handleAddShowcaseBox = (presetName = '', presetSlug = '') => {
    const newBox = {
      id: 'box-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      name: presetName,
      description: '',
      slug: presetSlug,
      image: '',
      alt: ''
    };
    setShowcaseBoxes((prev) => [...prev, newBox]);
  };

  const handleUpdateShowcaseBox = (
    id: string,
    updates: Partial<{
      name: string;
      description: string;
      slug: string;
      image: string;
      alt: string;
    }>
  ) => {
    setShowcaseBoxes((prev) =>
      prev.map((card) => (card.id === id ? { ...card, ...updates } : card))
    );
  };

  const handleDeleteShowcaseBox = (id: string) => {
    if (!confirm('Are you sure you want to delete this showcase box?')) return;
    setShowcaseBoxes((prev) => prev.filter((c) => c.id !== id));
  };

  const handleMoveShowcaseBox = (index: number, direction: 'up' | 'down') => {
    if (
      (direction === 'up' && index === 0) ||
      (direction === 'down' && index === showcaseBoxes.length - 1)
    ) {
      return;
    }
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const next = [...showcaseBoxes];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;
    setShowcaseBoxes(next);
  };

  const handleUpdateHeroSlide = (
    index: number,
    updates: Partial<{
      eyebrow: string;
      headline: string;
      cta_text: string;
      product_id: string;
      image: string;
      video_url: string;
      media_type: 'image' | 'video';
    }>
  ) => {
    setHeroSlides((prev) =>
      prev.map((slide, idx) => (idx === index ? { ...slide, ...updates } : slide))
    );
  };

  const handleSaveHero = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const firstSlide = heroSlides[0];
    const heroPayload = {
      ...heroForm,
      specifier: firstSlide.eyebrow,
      headline: firstSlide.headline,
      primary_cta_text: firstSlide.cta_text,
      image: firstSlide.image,
      video_url: firstSlide.media_type === 'video' ? firstSlide.video_url : '',
      slides: heroSlides
    };

    try {
      const res = await fetch('/api/admin/homepage.php', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          type: 'section',
          section_key: 'hero',
          title: firstSlide.headline,
          subtitle: firstSlide.eyebrow,
          content: heroPayload,
          is_enabled: true,
          display_order: 1
        })
      });

      const data = await res.json();
      if (data.success) {
        alert('Hero 3-Slide Carousel saved successfully!');
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to save Hero section'));
      }
    } catch (e) {
      alert('Error saving Hero section');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMarqueeItem = (label = '', slug = '') => {
    setMarqueeLinks((prev) => [...prev, { label, slug }]);
  };

  const handleUpdateMarqueeItem = (
    index: number,
    updates: Partial<{ label: string; slug: string }>
  ) => {
    setMarqueeLinks((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...updates } : item))
    );
  };

  const handleRemoveMarqueeItem = (index: number) => {
    setMarqueeLinks((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleMoveMarqueeItem = (index: number, direction: 'up' | 'down') => {
    if (
      (direction === 'up' && index === 0) ||
      (direction === 'down' && index === marqueeLinks.length - 1)
    ) {
      return;
    }
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const next = [...marqueeLinks];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;
    setMarqueeLinks(next);
  };

  const handleSaveMarquee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanLinks = marqueeLinks
        .map((item) => ({
          label: item.label.trim(),
          slug:
            item.slug.trim() ||
            item.label
              .toLowerCase()
              .trim()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '') ||
            'all'
        }))
        .filter((item) => item.label.length > 0);

      const items = cleanLinks.map((item) => item.label);

      const res = await fetch('/api/admin/homepage.php', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          type: 'section',
          section_key: 'category_marquee',
          title: 'Category Marquee',
          content: { items, links: cleanLinks },
          is_enabled: true,
          display_order: 2
        })
      });

      const data = await res.json();
      if (data.success) {
        alert('Category Marquee saved successfully!');
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to save Category Marquee'));
      }
    } catch (e) {
      alert('Error saving Category Marquee');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFaq = async (faqObj: { id: string; question: string; answer: string }) => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/homepage.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          type: 'faq',
          ...faqObj
        })
      });
      const data = await res.json();
      if (data.success) {
        alert('FAQ saved successfully!');
        setEditingFaq(null);
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to save FAQ'));
      }
    } catch (e) {
      alert('Error saving FAQ');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFaq = async (id: string) => {
    if (!confirm('Are you sure you want to delete this FAQ?')) return;
    try {
      const res = await fetch(`/api/admin/homepage.php?type=faq&id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'X-CSRF-Token': csrfToken }
      });
      const data = await res.json();
      if (data.success) {
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to delete FAQ'));
      }
    } catch (e) {
      alert('Error deleting FAQ');
    }
  };

  const handleUploadMultipleReviewPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !editingReview) return;

    setUploadingReviewPhotos(true);
    const uploadedUrls: string[] = [];
    try {
      for (const file of Array.from(files)) {
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch('/api/uploads.php', {
          method: 'POST',
          headers: { 'X-CSRF-Token': csrfToken },
          body: formData
        });
        const data = await res.json();
        if (data.success && data.data?.url) {
          uploadedUrls.push(data.data.url);
        } else {
          alert(getErrorMessage(data?.error || data, `Failed to upload ${file.name}`));
        }
      }
      if (uploadedUrls.length > 0) {
        setEditingReview((prev) =>
          prev
            ? {
                ...prev,
                photos: [
                  ...prev.photos.filter((p) => p.trim() !== ''),
                  ...uploadedUrls
                ]
              }
            : prev
        );
      }
    } catch {
      alert('Network error uploading review photo(s)');
    } finally {
      setUploadingReviewPhotos(false);
      e.target.value = '';
    }
  };

  const handleSaveReview = async (revObj: {
    id: string;
    quote: string;
    content: string;
    author: string;
    rating: number;
    verified: boolean;
    display_order: number;
    photos: string[];
  }) => {
    if (!revObj.author.trim()) {
      alert('Please enter the customer name.');
      return;
    }
    if (!revObj.content.trim() && !revObj.quote.trim()) {
      alert('Please enter review text or a quote headline.');
      return;
    }
    setSaving(true);
    try {
      const cleanPhotos = (revObj.photos || [])
        .map((p) => p.trim())
        .filter(Boolean);
      const res = await fetch('/api/admin/homepage.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          type: 'review',
          ...revObj,
          photos: cleanPhotos
        })
      });
      const data = await res.json();
      if (data.success) {
        alert('Review saved successfully!');
        setEditingReview(null);
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to save Review'));
      }
    } catch (e) {
      alert('Error saving Review');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReview = async (id: string) => {
    if (!confirm('Are you sure you want to delete this Review?')) return;
    try {
      const res = await fetch(
        `/api/admin/homepage.php?type=review&id=${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: { 'X-CSRF-Token': csrfToken }
        }
      );
      const data = await res.json();
      if (data.success) {
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to delete Review'));
      }
    } catch (e) {
      alert('Error deleting Review');
    }
  };

  const handleSaveArticle = async (artObj: {
    id: string;
    title: string;
    date: string;
    publisher: string;
    description: string;
    image: string;
  }) => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/homepage.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify({
          type: 'article',
          ...artObj
        })
      });
      const data = await res.json();
      if (data.success) {
        alert('Article saved successfully!');
        setEditingArticle(null);
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to save Article'));
      }
    } catch (e) {
      alert('Error saving Article');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteArticle = async (id: string) => {
    if (!confirm('Are you sure you want to delete this Article?')) return;
    try {
      const res = await fetch(
        `/api/admin/homepage.php?type=article&id=${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: { 'X-CSRF-Token': csrfToken }
        }
      );
      const data = await res.json();
      if (data.success) {
        fetchCMSData();
      } else {
        alert(getErrorMessage(data?.error || data, 'Failed to delete Article'));
      }
    } catch (e) {
      alert('Error deleting Article');
    }
  };

  const inputCls =
    'w-full h-9 rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 px-3 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors';
  const primaryBtnCls =
    'h-9 px-4 rounded-md bg-zinc-950 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50 whitespace-nowrap';
  const secondaryBtnCls =
    'h-9 px-3.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap';

  if (loading) {
    return (
      <div className="p-12 text-center text-zinc-500 dark:text-zinc-400 text-xs flex items-center justify-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin text-zinc-900 dark:text-zinc-100" />
        <span>Loading live CMS content from database...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 font-sans">
      {/* Header Bar */}
      <div className="pb-5 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <h1 className="text-lg font-semibold text-zinc-950 dark:text-zinc-100 tracking-tight">
          Homepage Content Builder
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
          Modify live homepage copy, hero carousel, campaign banners, marquee ticker, FAQs, and reviews
        </p>
      </div>

      {/* Segmented Tabs */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200/80 dark:border-zinc-800 gap-1">
          {[
            { id: 'hero', label: 'Hero Banner' },
            { id: 'showcase', label: 'Showcase Boxes' },
            { id: 'sections', label: 'Custom Sections' },
            { id: 'reviews', label: 'Reviews' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 font-medium'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Hero 3-Carousel Banner Form */}
      {activeTab === 'hero' && (
        <form
          onSubmit={handleSaveHero}
          className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-6 space-y-6 text-xs"
        >
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-zinc-100 dark:border-zinc-800/80">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-zinc-400" />
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                Hero 3-Carousel Settings (Media + Text + Product CTA)
              </h3>
            </div>
            <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500">
              3 Slides Active
            </span>
          </div>

          {/* Shared Secondary Button Text */}
          <div className="bg-zinc-50/70 dark:bg-zinc-900/50 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-4 max-w-md space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Second Button Text (Links to All Products)
            </label>
            <input
              type="text"
              value={heroForm.secondary_cta_text}
              onChange={(e) => setHeroForm({ ...heroForm, secondary_cta_text: e.target.value })}
              placeholder="Secondary button text"
              className={inputCls}
            />
          </div>

          {/* 3 Carousel Slide Cards */}
          <div className="space-y-5">
            {heroSlides.map((slide, idx) => {
              const slotLabel =
                idx === 0
                  ? 'Slide 1 — Primary Carousel'
                  : idx === 1
                  ? 'Slide 2 — Secondary Carousel'
                  : 'Slide 3 — Final Carousel';

              return (
                <div
                  key={idx}
                  className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-200/70 dark:border-zinc-800">
                    <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {slotLabel}
                    </h4>

                    <div className="inline-flex items-center gap-1 bg-zinc-200/60 dark:bg-zinc-900 p-0.5 rounded-md self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={() => handleUpdateHeroSlide(idx, { media_type: 'image' })}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer transition-colors ${
                          slide.media_type === 'image'
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        Image
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateHeroSlide(idx, { media_type: 'video' })}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer transition-colors ${
                          slide.media_type === 'video'
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        Video
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Eyebrow Text
                      </label>
                      <input
                        type="text"
                        value={slide.eyebrow}
                        onChange={(e) => handleUpdateHeroSlide(idx, { eyebrow: e.target.value })}
                        placeholder="Enter eyebrow text"
                        className={inputCls}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Main Headline Text
                      </label>
                      <input
                        type="text"
                        value={slide.headline}
                        onChange={(e) => handleUpdateHeroSlide(idx, { headline: e.target.value })}
                        placeholder="Enter headline"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Primary CTA Button Text
                      </label>
                      <input
                        type="text"
                        value={slide.cta_text}
                        onChange={(e) => handleUpdateHeroSlide(idx, { cta_text: e.target.value })}
                        placeholder="Button label"
                        className={inputCls}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Assigned Product (Button Link)
                      </label>
                      <select
                        value={slide.product_id}
                        onChange={(e) => handleUpdateHeroSlide(idx, { product_id: e.target.value })}
                        className={`${inputCls} cursor-pointer`}
                      >
                        <option value="">-- Select Product (or scroll to grid) --</option>
                        {availableProducts.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.brand} — {prod.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <ImageUploader
                      label={
                        slide.media_type === 'video'
                          ? 'Poster / Fallback Image'
                          : 'Slide Background Image'
                      }
                      value={slide.image}
                      onChange={(url) => handleUpdateHeroSlide(idx, { image: url })}
                      csrfToken={csrfToken}
                    />

                    <VideoUploader
                      label="Slide Background Video (.mp4 / .webm)"
                      value={slide.video_url}
                      onChange={(url) =>
                        handleUpdateHeroSlide(idx, {
                          video_url: url,
                          media_type: url ? 'video' : slide.media_type
                        })
                      }
                      csrfToken={csrfToken}
                      placeholder="Upload video or paste .mp4 URL"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 flex justify-end">
            <button type="submit" disabled={saving} className={primaryBtnCls}>
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Hero Carousel'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Tab: Campaign Banners (For Him / For Her) */}
      {activeTab === 'campaigns' && (
        <form
          onSubmit={handleSaveCampaignBanners}
          className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-6 space-y-6 text-xs"
        >
          <div className="flex items-center gap-2 pb-4 border-b border-zinc-100 dark:border-zinc-800/80">
            <Sparkles className="w-4 h-4 text-zinc-400" />
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
              Division Campaign Banners
            </h3>
          </div>

          <div className="max-w-md space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Section Title
            </label>
            <input
              type="text"
              value={campaignForm.section_title}
              onChange={(e) => setCampaignForm({ ...campaignForm, section_title: e.target.value })}
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* For Him Box */}
            <div className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-5 space-y-4">
              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-2.5 border-b border-zinc-200/70 dark:border-zinc-800">
                Left Campaign Banner
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Title
                  </label>
                  <input
                    type="text"
                    value={campaignForm.for_him_title}
                    onChange={(e) =>
                      setCampaignForm({ ...campaignForm, for_him_title: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Button Label
                  </label>
                  <input
                    type="text"
                    value={campaignForm.for_him_button_text}
                    onChange={(e) =>
                      setCampaignForm({ ...campaignForm, for_him_button_text: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <ImageUploader
                label="Campaign Image"
                value={campaignForm.for_him_image}
                onChange={(url) => setCampaignForm({ ...campaignForm, for_him_image: url })}
                csrfToken={csrfToken}
              />
            </div>

            {/* For Her Box */}
            <div className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-5 space-y-4">
              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-2.5 border-b border-zinc-200/70 dark:border-zinc-800">
                Right Campaign Banner
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Title
                  </label>
                  <input
                    type="text"
                    value={campaignForm.for_her_title}
                    onChange={(e) =>
                      setCampaignForm({ ...campaignForm, for_her_title: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Button Label
                  </label>
                  <input
                    type="text"
                    value={campaignForm.for_her_button_text}
                    onChange={(e) =>
                      setCampaignForm({ ...campaignForm, for_her_button_text: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <ImageUploader
                label="Campaign Image"
                value={campaignForm.for_her_image}
                onChange={(url) => setCampaignForm({ ...campaignForm, for_her_image: url })}
                csrfToken={csrfToken}
              />
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 flex justify-end">
            <button type="submit" disabled={saving} className={primaryBtnCls}>
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Campaign Banners'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Tab: Showcase Boxes (Unlimited boxes with custom category/slug routes) */}
      {activeTab === 'showcase' && (
        <form
          onSubmit={handleSaveShowcaseBoxes}
          className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-6 space-y-6 text-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-100 dark:border-zinc-800/80">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-zinc-400" />
              <div>
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                  Showcase Boxes
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Create as many boxes as you want and set a category or custom slug route for each box.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleAddShowcaseBox('', '')}
              className={secondaryBtnCls}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Showcase Box</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-zinc-50/70 dark:bg-zinc-900/40 p-4 rounded-lg border border-zinc-200/80 dark:border-zinc-800">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Section Title
              </label>
              <input
                type="text"
                value={showcaseBoxesHeader.section_title}
                onChange={(e) =>
                  setShowcaseBoxesHeader({
                    ...showcaseBoxesHeader,
                    section_title: e.target.value
                  })
                }
                placeholder="Section title"
                className={inputCls}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Section Subtitle
              </label>
              <input
                type="text"
                value={showcaseBoxesHeader.section_subtitle}
                onChange={(e) =>
                  setShowcaseBoxesHeader({
                    ...showcaseBoxesHeader,
                    section_subtitle: e.target.value
                  })
                }
                placeholder="Section subtitle"
                className={inputCls}
              />
            </div>
          </div>

          {/* Quick Add Box from Created Categories / Slugs */}
          <div className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-4 space-y-2.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Quick Add Box Linked to Created Category / Slug
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleAddShowcaseBox('All Products', 'all')}
                className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>All Products (/collections/all)</span>
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleAddShowcaseBox(cat.title, cat.slug)}
                  className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>{cat.title}</span>
                  <span className="text-zinc-400 font-mono">/{cat.slug}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Showcase Boxes Manager */}
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800 pb-3">
              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Active Showcase Boxes ({showcaseBoxes.length})
              </h4>
              <button
                type="button"
                onClick={() => handleAddShowcaseBox('', '')}
                className={secondaryBtnCls}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Box</span>
              </button>
            </div>

            {showcaseBoxes.length === 0 ? (
              <div className="p-8 text-center text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg">
                No showcase boxes configured. Click &quot;Add Box&quot; or select a category above to create one.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {showcaseBoxes.map((card, idx) => {
                  const currentSlug = (card.slug || '').trim();
                  const isKnownRoute =
                    currentSlug === 'all' ||
                    currentSlug === 'new-arrivals' ||
                    currentSlug === 'best-sellers' ||
                    availableCategories.some((cat) => cat.slug === currentSlug);

                  const routePreview = !currentSlug
                    ? '/collections/all'
                    : /^https?:\/\//i.test(currentSlug) || currentSlug.startsWith('/')
                    ? currentSlug
                    : `/collections/${currentSlug}`;

                  return (
                    <div
                      key={card.id}
                      className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-4 space-y-4"
                    >
                      <div className="flex items-center justify-between border-b border-zinc-200/70 dark:border-zinc-800 pb-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            Box #{idx + 1}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveShowcaseBox(idx, 'up')}
                              className="p-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 disabled:opacity-30 rounded cursor-pointer"
                              title="Move Up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === showcaseBoxes.length - 1}
                              onClick={() => handleMoveShowcaseBox(idx, 'down')}
                              className="p-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 disabled:opacity-30 rounded cursor-pointer"
                              title="Move Down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteShowcaseBox(card.id)}
                          className="p-1 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          title="Delete Box"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                            Box Title
                          </label>
                          <input
                            type="text"
                            value={card.name}
                            onChange={(e) =>
                              handleUpdateShowcaseBox(card.id, { name: e.target.value })
                            }
                            placeholder="Enter box title"
                            className={inputCls}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                            Description
                          </label>
                          <input
                            type="text"
                            value={card.description}
                            onChange={(e) =>
                              handleUpdateShowcaseBox(card.id, { description: e.target.value })
                            }
                            placeholder="Optional short description"
                            className={inputCls}
                          />
                        </div>

                        {/* Route / Category Slug Selector */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                              Select Created Category / Slug
                            </label>
                            <select
                              value={isKnownRoute ? currentSlug : ''}
                              onChange={(e) => {
                                const selectedSlug = e.target.value;
                                if (!selectedSlug) return;
                                const matched = availableCategories.find(
                                  (c) => c.slug === selectedSlug
                                );
                                const fallbackLabel =
                                  selectedSlug === 'all'
                                    ? 'All Products'
                                    : selectedSlug === 'new-arrivals'
                                    ? 'New Arrivals'
                                    : selectedSlug === 'best-sellers'
                                    ? 'Best Sellers'
                                    : '';
                                handleUpdateShowcaseBox(card.id, {
                                  slug: selectedSlug,
                                  name: card.name.trim()
                                    ? card.name
                                    : matched?.title || fallbackLabel
                                });
                              }}
                              className={`${inputCls} cursor-pointer`}
                            >
                              <option value="">-- Custom slug / route --</option>
                              <option value="all">All Products (/collections/all)</option>
                              <option value="new-arrivals">
                                New Arrivals (/collections/new-arrivals)
                              </option>
                              <option value="best-sellers">
                                Best Sellers (/collections/best-sellers)
                              </option>
                              {availableCategories.map((cat) => (
                                <option key={cat.id} value={cat.slug}>
                                  {cat.title} (/collections/{cat.slug})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                              Target Slug / Route
                            </label>
                            <input
                              type="text"
                              value={card.slug || ''}
                              onChange={(e) =>
                                handleUpdateShowcaseBox(card.id, { slug: e.target.value })
                              }
                              placeholder="e.g. f1-118 or all"
                              className={`${inputCls} font-mono`}
                            />
                          </div>
                        </div>
                        <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                          Click destination: {routePreview}
                        </p>

                        <ImageUploader
                          label="Box Image"
                          value={card.image}
                          onChange={(url) =>
                            handleUpdateShowcaseBox(card.id, { image: url })
                          }
                          csrfToken={csrfToken}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 flex justify-end">
            <button type="submit" disabled={saving} className={primaryBtnCls}>
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Showcase Boxes'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Tab 2: Premium Video Showcase Manager */}
      {activeTab === 'video' && (
        <form
          onSubmit={handleSaveVideoShowcase}
          className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-6 space-y-6 text-xs"
        >
          <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800/80">
            <div className="flex items-center gap-2">
              <Film className="w-4 h-4 text-zinc-400" />
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                Video Product Showcase Settings
              </h3>
            </div>
            <label className="inline-flex items-center gap-2.5 cursor-pointer">
              <span className="text-zinc-600 dark:text-zinc-400 text-xs font-medium">
                Section Active
              </span>
              <input
                type="checkbox"
                checked={showcaseHeader.is_enabled}
                onChange={(e) =>
                  setShowcaseHeader({ ...showcaseHeader, is_enabled: e.target.checked })
                }
                className="sr-only peer"
              />
              <div className="w-8 h-4 bg-zinc-200 dark:bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white dark:peer-checked:after:bg-zinc-950 after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-zinc-900 dark:peer-checked:bg-zinc-100 relative" />
            </label>
          </div>

          {/* Section Header Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-zinc-50/70 dark:bg-zinc-900/40 p-4 rounded-lg border border-zinc-200/80 dark:border-zinc-800">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Badge / Ribbon Text
              </label>
              <input
                type="text"
                value={showcaseHeader.badge_text}
                onChange={(e) =>
                  setShowcaseHeader({ ...showcaseHeader, badge_text: e.target.value })
                }
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Section Headline
              </label>
              <input
                type="text"
                value={showcaseHeader.headline}
                onChange={(e) =>
                  setShowcaseHeader({ ...showcaseHeader, headline: e.target.value })
                }
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Tagline Narrative
              </label>
              <input
                type="text"
                value={showcaseHeader.tagline}
                onChange={(e) => setShowcaseHeader({ ...showcaseHeader, tagline: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>

          {/* Cards List Manager */}
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800 pb-3">
              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Showcase Video Cards ({showcaseCards.length})
              </h4>
              <button type="button" onClick={handleAddCard} className={secondaryBtnCls}>
                <Plus className="w-3.5 h-3.5" />
                <span>Add Video Card</span>
              </button>
            </div>

            {showcaseCards.length === 0 ? (
              <div className="p-8 text-center text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg">
                No video cards in showcase. Click &quot;Add Video Card&quot; to start.
              </div>
            ) : (
              <div className="space-y-4">
                {showcaseCards.map((card, idx) => (
                  <div
                    key={card.id}
                    className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-4 space-y-4"
                  >
                    {/* Top Bar for Card */}
                    <div className="flex items-center justify-between border-b border-zinc-200/70 dark:border-zinc-800 pb-2.5">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Card #{idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveCard(idx, 'up')}
                            className="p-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 disabled:opacity-30 rounded cursor-pointer"
                            title="Move Up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === showcaseCards.length - 1}
                            onClick={() => handleMoveCard(idx, 'down')}
                            className="p-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 disabled:opacity-30 rounded cursor-pointer"
                            title="Move Down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <span className="text-zinc-500 dark:text-zinc-400 text-[11px] font-medium">
                            Enabled
                          </span>
                          <input
                            type="checkbox"
                            checked={card.is_enabled !== false}
                            onChange={(e) =>
                              handleUpdateCard(card.id, { is_enabled: e.target.checked })
                            }
                            className="sr-only peer"
                          />
                          <div className="w-7 h-4 bg-zinc-200 dark:bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white dark:peer-checked:after:bg-zinc-950 after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-zinc-900 dark:peer-checked:bg-zinc-100 relative" />
                        </label>

                        <button
                          type="button"
                          onClick={() => handleDeleteCard(card.id)}
                          className="p-1 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          title="Delete Card"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Card Content Inputs */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                            Associated Product (Optional)
                          </label>
                          <select
                            value={card.product_id || ''}
                            onChange={(e) =>
                              handleUpdateCard(card.id, { product_id: e.target.value })
                            }
                            className={inputCls}
                          >
                            <option value="">-- Custom (No direct product link) --</option>
                            {availableProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.brand} - {p.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                            Card Title (Displayed on bottom panel)
                          </label>
                          <input
                            type="text"
                            value={card.title}
                            onChange={(e) => handleUpdateCard(card.id, { title: e.target.value })}
                            placeholder="Product name or headline"
                            className={inputCls}
                          />
                        </div>
                      </div>

                      <div>
                        <ImageUploader
                          label="Product Thumbnail Image"
                          value={card.thumbnail_url || ''}
                          onChange={(url) => handleUpdateCard(card.id, { thumbnail_url: url })}
                          csrfToken={csrfToken}
                          placeholder="Select thumbnail or upload image"
                        />
                      </div>
                    </div>

                    <div>
                      <VideoUploader
                        label="Product Video File (.mp4 / .webm)"
                        value={card.video_url}
                        onChange={(url) => handleUpdateCard(card.id, { video_url: url })}
                        csrfToken={csrfToken}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 flex justify-end">
            <button type="submit" disabled={saving} className={primaryBtnCls}>
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Video Showcase'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Tab 3: Custom Product Sections Form (New Arrivals + 4 Custom Sections) */}
      {activeTab === 'sections' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
              New Arrivals &amp; Custom Dynamic Homepage Sections
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Customize the New Arrivals showcase and up to 4 dynamic product sections on your storefront — edit titles, subtitles, button links, visible counts, and assigned products.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {[
              'new_arrivals',
              'custom_section_1',
              'custom_section_2',
              'custom_section_3',
              'custom_section_4'
            ].map((secKey, idx) => {
              const isNewArrivals = secKey === 'new_arrivals';
              const sec = customSections[secKey] || {
                title: isNewArrivals ? 'New Arrivals' : '',
                subtitle: isNewArrivals ? 'Latest Grid Drops' : '',
                is_enabled: true,
                product_ids: [],
                cta_text: isNewArrivals ? 'View Full Grid' : '',
                cta_slug: 'all',
                initial_count: isNewArrivals ? 5 : 4,
                more_button_text: 'Show More Models',
                see_all_button_text: 'See More Products'
              };
              const searchQuery = (sectionProductSearch[secKey] || '').trim().toLowerCase();
              const filteredProducts = searchQuery
                ? availableProducts.filter(
                    (p) =>
                      p.name.toLowerCase().includes(searchQuery) ||
                      p.brand.toLowerCase().includes(searchQuery)
                  )
                : availableProducts;
              const selectedProducts = sec.product_ids
                .map((id) => availableProducts.find((p) => p.id === id))
                .filter(Boolean) as Array<{ id: string; name: string; brand: string; image?: string }>;

              return (
                <div
                  key={secKey}
                  className={`bg-white dark:bg-[#111113] border rounded-lg p-5 space-y-4 text-xs ${
                    isNewArrivals
                      ? 'lg:col-span-2 border-zinc-300 dark:border-zinc-700 ring-1 ring-[#E10600]/20'
                      : 'border-zinc-200/80 dark:border-zinc-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800/80 pb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {isNewArrivals ? 'New Arrivals Section' : `Section #${idx}`}{' '}
                        <span className="text-zinc-400 font-normal">({secKey})</span>
                      </span>
                      {isNewArrivals && (
                        <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded bg-[#E10600]/10 text-[#E10600] border border-[#E10600]/25">
                          Primary Storefront Grid
                        </span>
                      )}
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <span className="text-zinc-500 dark:text-zinc-400 text-[11px] font-medium">
                        Active
                      </span>
                      <input
                        type="checkbox"
                        checked={sec.is_enabled}
                        onChange={(e) => {
                          setCustomSections({
                            ...customSections,
                            [secKey]: { ...sec, is_enabled: e.target.checked }
                          });
                        }}
                        className="sr-only peer"
                      />
                      <div className="w-7 h-4 bg-zinc-200 dark:bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white dark:peer-checked:after:bg-zinc-950 after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-zinc-900 dark:peer-checked:bg-zinc-100 relative" />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Section Title
                      </label>
                      <input
                        type="text"
                        value={sec.title}
                        placeholder={isNewArrivals ? 'New Arrivals' : 'Section title'}
                        onChange={(e) => {
                          setCustomSections({
                            ...customSections,
                            [secKey]: { ...sec, title: e.target.value }
                          });
                        }}
                        className={inputCls}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Subtitle / Eyebrow
                      </label>
                      <input
                        type="text"
                        value={sec.subtitle}
                        placeholder={isNewArrivals ? 'Latest Grid Drops' : 'Subtitle or descriptor'}
                        onChange={(e) => {
                          setCustomSections({
                            ...customSections,
                            [secKey]: { ...sec, subtitle: e.target.value }
                          });
                        }}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Header Action Text
                      </label>
                      <input
                        type="text"
                        value={sec.cta_text}
                        placeholder={isNewArrivals ? 'View Full Grid' : 'Optional top-right link'}
                        onChange={(e) => {
                          setCustomSections({
                            ...customSections,
                            [secKey]: { ...sec, cta_text: e.target.value }
                          });
                        }}
                        className={inputCls}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Target Collection
                      </label>
                      <select
                        value={
                          sec.cta_slug === 'all' ||
                          availableCategories.some((c) => c.slug === sec.cta_slug)
                            ? sec.cta_slug
                            : 'all'
                        }
                        onChange={(e) => {
                          setCustomSections({
                            ...customSections,
                            [secKey]: { ...sec, cta_slug: e.target.value }
                          });
                        }}
                        className={`${inputCls} cursor-pointer`}
                      >
                        <option value="all">All Products (/collections/all)</option>
                        {availableCategories.map((cat) => (
                          <option key={cat.id} value={cat.slug}>
                            {cat.title} (/collections/{cat.slug})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Initial Cards Shown
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={sec.initial_count}
                        onChange={(e) => {
                          setCustomSections({
                            ...customSections,
                            [secKey]: {
                              ...sec,
                              initial_count: Math.max(1, Math.min(30, Number(e.target.value) || 1))
                            }
                          });
                        }}
                        className={`${inputCls} font-mono tabular-nums`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Expand Button Label
                      </label>
                      <input
                        type="text"
                        value={sec.more_button_text}
                        placeholder="Show More Models"
                        onChange={(e) => {
                          setCustomSections({
                            ...customSections,
                            [secKey]: { ...sec, more_button_text: e.target.value }
                          });
                        }}
                        className={inputCls}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Bottom Collection Button Label
                      </label>
                      <input
                        type="text"
                        value={sec.see_all_button_text}
                        placeholder="See More Products"
                        onChange={(e) => {
                          setCustomSections({
                            ...customSections,
                            [secKey]: { ...sec, see_all_button_text: e.target.value }
                          });
                        }}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  {/* Assigned Products + Reorder + Filter */}
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Assigned Products ({sec.product_ids.length} selected)
                      </label>
                      {sec.product_ids.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCustomSections({
                              ...customSections,
                              [secKey]: { ...sec, product_ids: [] }
                            })
                          }
                          className="text-[11px] text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          Clear Selection
                        </button>
                      )}
                    </div>

                    {isNewArrivals && sec.product_ids.length === 0 && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/80 dark:border-zinc-800 rounded-md px-3 py-2">
                        No products manually assigned yet — the storefront automatically displays your latest products. Select products below to hand-pick and order what appears in New Arrivals.
                      </p>
                    )}

                    {/* Selected Product Display Order List */}
                    {selectedProducts.length > 0 && (
                      <div className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-md p-2 space-y-1 max-h-40 overflow-y-auto">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 px-1 pb-0.5">
                          Display Order ({selectedProducts.length})
                        </div>
                        {selectedProducts.map((sp, spIdx) => (
                          <div
                            key={sp.id}
                            className="flex items-center justify-between gap-2 px-2 py-1 bg-white dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800 rounded text-[11px]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-[10px] text-zinc-400 w-4 shrink-0">
                                #{spIdx + 1}
                              </span>
                              <span className="truncate text-zinc-800 dark:text-zinc-200">
                                <strong className="font-semibold">{sp.brand}</strong> — {sp.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={spIdx === 0}
                                onClick={() => handleMoveSectionProduct(secKey, sp.id, 'up')}
                                className="p-1 rounded border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                                title="Move Up"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={spIdx === selectedProducts.length - 1}
                                onClick={() => handleMoveSectionProduct(secKey, sp.id, 'down')}
                                className="p-1 rounded border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                                title="Move Down"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCustomSections({
                                    ...customSections,
                                    [secKey]: {
                                      ...sec,
                                      product_ids: sec.product_ids.filter((id) => id !== sp.id)
                                    }
                                  });
                                }}
                                className="p-1 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                title="Remove from section"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Search Filter Input */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={sectionProductSearch[secKey] || ''}
                        onChange={(e) =>
                          setSectionProductSearch((prev) => ({
                            ...prev,
                            [secKey]: e.target.value
                          }))
                        }
                        placeholder="Search products by brand or name..."
                        className="w-full h-8 rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 pl-8 pr-3 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                      />
                    </div>

                    <div className="max-h-48 overflow-y-auto bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-md p-1.5 space-y-1">
                      {filteredProducts.length === 0 ? (
                        <p className="text-[11px] text-zinc-400 text-center py-4">
                          No matching products found.
                        </p>
                      ) : (
                        filteredProducts.map((p) => {
                          const isSelected = sec.product_ids.includes(p.id);
                          return (
                            <label
                              key={p.id}
                              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-medium'
                                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0 pr-2">
                                {p.image && (
                                  <img
                                    src={p.image}
                                    alt={p.name}
                                    className="w-6 h-6 rounded object-cover shrink-0 bg-white border border-zinc-200/60"
                                  />
                                )}
                                <span className="truncate">
                                  <strong className="font-semibold">{p.brand}</strong> — {p.name}
                                </span>
                              </span>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  const nextIds = e.target.checked
                                    ? [...sec.product_ids, p.id]
                                    : sec.product_ids.filter((id) => id !== p.id);
                                  setCustomSections({
                                    ...customSections,
                                    [secKey]: { ...sec, product_ids: nextIds }
                                  });
                                }}
                                className="accent-zinc-900 dark:accent-zinc-100 cursor-pointer shrink-0"
                              />
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80 flex justify-end">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveCustomSection(secKey)}
                      className={primaryBtnCls}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isNewArrivals ? 'Save New Arrivals' : `Save Section #${idx}`}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 4: Marquee Form */}
      {activeTab === 'marquee' && (
        <form
          onSubmit={handleSaveMarquee}
          className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-6 space-y-6 text-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-100 dark:border-zinc-800/80">
            <div className="flex items-center gap-2">
              <Layout className="w-4 h-4 text-zinc-400" />
              <div>
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                  Category Marquee Ticker
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Attach store categories or custom links to the scrolling banner right below the hero.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleAddMarqueeItem('', '')}
              className={secondaryBtnCls}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Custom Item</span>
            </button>
          </div>

          {/* Quick Attach Existing Categories */}
          <div className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-4 space-y-2.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Quick Attach Category / Slug
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleAddMarqueeItem('ALL PRODUCTS', 'all')}
                className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>All Products (/all)</span>
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleAddMarqueeItem(cat.title.toUpperCase(), cat.slug)}
                  className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>{cat.title}</span>
                  <span className="text-zinc-400 font-mono">/{cat.slug}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Active Marquee Items List */}
          {marqueeLinks.length === 0 ? (
            <div className="p-8 text-center text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg">
              No marquee items configured yet. Click a category above or &quot;Add Custom Item&quot;.
            </div>
          ) : (
            <div className="space-y-3">
              {marqueeLinks.map((item, idx) => (
                <div
                  key={idx}
                  className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                >
                  <div className="md:col-span-4 space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Display Label
                    </label>
                    <input
                      type="text"
                      value={item.label}
                      onChange={(e) => handleUpdateMarqueeItem(idx, { label: e.target.value })}
                      placeholder="Label text"
                      className={inputCls}
                    />
                  </div>

                  <div className="md:col-span-4 space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Attach Category
                    </label>
                    <select
                      value={
                        item.slug === 'all' ||
                        availableCategories.some((cat) => cat.slug === item.slug)
                          ? item.slug
                          : ''
                      }
                      onChange={(e) => {
                        const selectedSlug = e.target.value;
                        if (!selectedSlug) return;
                        const matched = availableCategories.find((c) => c.slug === selectedSlug);
                        handleUpdateMarqueeItem(idx, {
                          slug: selectedSlug,
                          label: item.label.trim()
                            ? item.label
                            : matched
                            ? matched.title.toUpperCase()
                            : 'ALL PRODUCTS'
                        });
                      }}
                      className={`${inputCls} cursor-pointer`}
                    >
                      <option value="">-- Custom slug --</option>
                      <option value="all">All Products (/collections/all)</option>
                      {availableCategories.map((cat) => (
                        <option key={cat.id} value={cat.slug}>
                          {cat.title} (/collections/{cat.slug})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3 space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Target Slug
                    </label>
                    <input
                      type="text"
                      value={item.slug}
                      onChange={(e) => handleUpdateMarqueeItem(idx, { slug: e.target.value })}
                      placeholder="slug"
                      className={`${inputCls} font-mono`}
                    />
                  </div>

                  <div className="md:col-span-1 flex items-center justify-end gap-1 pb-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveMarqueeItem(idx, 'up')}
                      className="p-1.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 disabled:opacity-30 rounded cursor-pointer"
                      title="Move Up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === marqueeLinks.length - 1}
                      onClick={() => handleMoveMarqueeItem(idx, 'down')}
                      className="p-1.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 disabled:opacity-30 rounded cursor-pointer"
                      title="Move Down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveMarqueeItem(idx)}
                      className="p-1.5 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      title="Remove Item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-4 border-t border-zinc-200/80 dark:border-zinc-800 flex justify-end">
            <button type="submit" disabled={saving} className={primaryBtnCls}>
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Marquee Ticker'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Tab 5: Reviews Manager */}
      {activeTab === 'reviews' && (
        <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-6 space-y-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800/80 pb-4">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                Customer Reviews ({reviews.length})
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                Only reviews added here appear on the storefront. Attach customer photos optionally.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setEditingReview({
                  id: 'rev-' + Date.now(),
                  quote: '',
                  content: '',
                  author: '',
                  rating: 5,
                  verified: true,
                  display_order: reviews.length + 1,
                  photos: []
                })
              }
              className={primaryBtnCls}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Review</span>
            </button>
          </div>

          {editingReview && (
            <div className="bg-zinc-50/70 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4 rounded-lg">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-zinc-950 dark:text-zinc-100 text-xs">
                  {reviews.some((r) => r.id === editingReview.id)
                    ? 'Edit Review'
                    : 'Create New Review'}
                </h4>
                <button
                  type="button"
                  onClick={() => setEditingReview(null)}
                  className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 p-1 cursor-pointer"
                  aria-label="Close review editor"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Author Name *
                  </label>
                  <input
                    type="text"
                    value={editingReview.author}
                    onChange={(e) =>
                      setEditingReview({ ...editingReview, author: e.target.value })
                    }
                    placeholder="e.g. Tahmidur Rahman"
                    className={inputCls}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Rating (1–5 Stars)
                  </label>
                  <div className="flex items-center gap-1 h-9 px-2.5 rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                    {[1, 2, 3, 4, 5].map((starVal) => (
                      <button
                        key={starVal}
                        type="button"
                        onClick={() => setEditingReview({ ...editingReview, rating: starVal })}
                        className="p-0.5 cursor-pointer transition-transform hover:scale-110"
                        aria-label={`Set rating to ${starVal} stars`}
                      >
                        <Star
                          className={`w-4 h-4 ${
                            starVal <= editingReview.rating
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-zinc-300 dark:text-zinc-700'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="ml-auto font-mono text-[11px] text-zinc-500">
                      {editingReview.rating}/5
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Display Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingReview.display_order}
                    onChange={(e) =>
                      setEditingReview({
                        ...editingReview,
                        display_order: Number(e.target.value || 0)
                      })
                    }
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Quote Headline (Optional)
                </label>
                <input
                  type="text"
                  value={editingReview.quote}
                  onChange={(e) => setEditingReview({ ...editingReview, quote: e.target.value })}
                  placeholder="Short bold highlight (optional)"
                  className={inputCls}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Full Review Body Text *
                </label>
                <textarea
                  value={editingReview.content}
                  onChange={(e) =>
                    setEditingReview({ ...editingReview, content: e.target.value })
                  }
                  rows={3}
                  placeholder="Write customer feedback..."
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingReview.verified}
                  onChange={(e) =>
                    setEditingReview({ ...editingReview, verified: e.target.checked })
                  }
                  className="w-4 h-4 rounded accent-zinc-900 dark:accent-zinc-100"
                />
                <span>Show &ldquo;Verified Collector&rdquo; badge on storefront</span>
              </label>

              {/* Review Photos Section */}
              <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Review Photos (Optional)</span>
                    </span>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Upload one or more customer photos (JPG, PNG, WEBP) or paste image URLs.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-[11px] font-medium cursor-pointer transition-colors">
                      {uploadingReviewPhotos ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Uploading...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-3 h-3" />
                          <span>Upload Photo(s)</span>
                        </>
                      )}
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleUploadMultipleReviewPhotos}
                        disabled={uploadingReviewPhotos}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        setEditingReview({
                          ...editingReview,
                          photos: [...(editingReview.photos || []), '']
                        })
                      }
                      className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer transition-colors"
                    >
                      + Add URL Slot
                    </button>
                  </div>
                </div>

                {(editingReview.photos || []).length > 0 && (
                  <div className="space-y-2.5">
                    {(editingReview.photos || []).map((photoUrl, pIdx) => (
                      <div
                        key={pIdx}
                        className="flex items-start gap-2 bg-white dark:bg-zinc-950 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800"
                      >
                        <div className="flex-1 min-w-0">
                          <ImageUploader
                            label={`Photo #${pIdx + 1}`}
                            value={photoUrl}
                            onChange={(url) => {
                              const nextPhotos = [...(editingReview.photos || [])];
                              nextPhotos[pIdx] = url;
                              setEditingReview({ ...editingReview, photos: nextPhotos });
                            }}
                            placeholder="Review photo URL or upload image"
                            csrfToken={csrfToken}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingReview({
                              ...editingReview,
                              photos: (editingReview.photos || []).filter((_, i) => i !== pIdx)
                            })
                          }
                          className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer mt-5 transition-colors"
                          title="Remove Photo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex gap-2 justify-end pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setEditingReview(null)}
                  disabled={saving}
                  className={secondaryBtnCls}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveReview(editingReview)}
                  disabled={saving || uploadingReviewPhotos}
                  className={primaryBtnCls}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Review'}</span>
                </button>
              </div>
            </div>
          )}

          {reviews.length === 0 ? (
            <div className="border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg p-8 text-center space-y-2">
              <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                No customer reviews added yet
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                The storefront review section stays hidden until you publish at least one review here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-4 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-zinc-950 dark:text-zinc-100 text-xs truncate">
                          {rev.author}
                        </span>
                        {rev.verified && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60 shrink-0">
                            Verified
                          </span>
                        )}
                      </div>
                      <span className="text-amber-500 text-xs shrink-0">
                        {'★'.repeat(Math.max(1, Math.min(5, rev.rating || 5)))}
                      </span>
                    </div>

                    {rev.quote && (
                      <p className="text-zinc-900 dark:text-zinc-200 font-medium text-xs">
                        &ldquo;{rev.quote}&rdquo;
                      </p>
                    )}

                    {rev.content && (
                      <p className="text-zinc-500 dark:text-zinc-400 text-[11px] leading-relaxed">
                        {rev.content}
                      </p>
                    )}

                    {rev.photos && rev.photos.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {rev.photos.map((imgUrl, idx) => (
                          <div
                            key={`${imgUrl}-${idx}`}
                            className="w-12 h-12 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 overflow-hidden shrink-0"
                          >
                            <img
                              src={imgUrl}
                              alt={`Review by ${rev.author} photo ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-800 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono text-zinc-400">
                      Order #{rev.display_order || 0}
                      {rev.photos?.length ? ` · ${rev.photos.length} photo${rev.photos.length > 1 ? 's' : ''}` : ''}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingReview({
                            id: rev.id,
                            quote: rev.quote || '',
                            content: rev.content || '',
                            author: rev.author || '',
                            rating: rev.rating || 5,
                            verified: rev.verified !== false,
                            display_order: rev.display_order || 0,
                            photos: Array.isArray(rev.photos) ? rev.photos : []
                          })
                        }
                        className="p-1.5 rounded text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 cursor-pointer"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteReview(rev.id)}
                        className="p-1.5 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 6: FAQs Manager */}
      {activeTab === 'faqs' && (
        <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-6 space-y-6 text-xs">
          <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800/80 pb-4">
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
              Frequently Asked Questions ({faqs.length})
            </h3>
            <button
              onClick={() =>
                setEditingFaq({
                  id: 'faq-' + Date.now(),
                  question: '',
                  answer: ''
                })
              }
              className={primaryBtnCls}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add FAQ</span>
            </button>
          </div>

          {editingFaq && (
            <div className="bg-zinc-50/70 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 p-4 space-y-3 rounded-lg">
              <h4 className="font-semibold text-zinc-950 dark:text-zinc-100 text-xs">
                {faqs.some((f) => f.id === editingFaq.id) ? 'Edit FAQ' : 'Create New FAQ'}
              </h4>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Question Title
                </label>
                <input
                  type="text"
                  value={editingFaq.question}
                  onChange={(e) => setEditingFaq({ ...editingFaq, question: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Detailed Answer Text
                </label>
                <textarea
                  value={editingFaq.answer}
                  onChange={(e) => setEditingFaq({ ...editingFaq, answer: e.target.value })}
                  rows={3}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900"
                />
              </div>
              <div className="flex gap-2 justify-end pt-1">
                <button onClick={() => setEditingFaq(null)} className={secondaryBtnCls}>
                  Cancel
                </button>
                <button onClick={() => handleSaveFaq(editingFaq)} className={primaryBtnCls}>
                  Save FAQ
                </button>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {faqs.map((faq) => (
              <div
                key={faq.id}
                className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-4 flex justify-between items-start gap-4"
              >
                <div className="space-y-1">
                  <p className="font-semibold text-zinc-950 dark:text-zinc-100 text-xs">
                    {faq.question}
                  </p>
                  <p className="text-zinc-500 dark:text-zinc-400 text-[11px] leading-relaxed">
                    {faq.answer}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setEditingFaq(faq)}
                    className="p-1.5 rounded text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 cursor-pointer"
                    title="Edit"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDeleteFaq(faq.id)}
                    className="p-1.5 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 7: Articles Manager */}
      {activeTab === 'articles' && (
        <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-6 space-y-6 text-xs">
          <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800/80 pb-4">
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
              Journal / Editorial Articles ({articles.length})
            </h3>
            <button
              onClick={() =>
                setEditingArticle({
                  id: 'art-' + Date.now(),
                  title: '',
                  date: '',
                  publisher: '',
                  description: '',
                  image: ''
                })
              }
              className={primaryBtnCls}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Article</span>
            </button>
          </div>

          {editingArticle && (
            <div className="bg-zinc-50/70 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 p-4 space-y-3 rounded-lg">
              <h4 className="font-semibold text-zinc-950 dark:text-zinc-100 text-xs">
                {articles.some((a) => a.id === editingArticle.id)
                  ? 'Edit Article'
                  : 'Create New Article'}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Article Title
                  </label>
                  <input
                    type="text"
                    value={editingArticle.title}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, title: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Date String
                  </label>
                  <input
                    type="text"
                    value={editingArticle.date}
                    onChange={(e) => setEditingArticle({ ...editingArticle, date: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Publisher
                  </label>
                  <input
                    type="text"
                    value={editingArticle.publisher}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, publisher: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
              </div>
              <ImageUploader
                label="Cover Image"
                value={editingArticle.image}
                onChange={(url) => setEditingArticle({ ...editingArticle, image: url })}
                csrfToken={csrfToken}
              />
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Description / Excerpt Snippet
                </label>
                <textarea
                  value={editingArticle.description}
                  onChange={(e) =>
                    setEditingArticle({ ...editingArticle, description: e.target.value })
                  }
                  rows={3}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900"
                />
              </div>
              <div className="flex gap-2 justify-end pt-1">
                <button onClick={() => setEditingArticle(null)} className={secondaryBtnCls}>
                  Cancel
                </button>
                <button
                  onClick={() => handleSaveArticle(editingArticle)}
                  className={primaryBtnCls}
                >
                  Save Article
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {articles.map((art) => (
              <div
                key={art.id}
                className="bg-zinc-50/70 dark:bg-zinc-900/40 border border-zinc-200/80 dark:border-zinc-800 rounded-lg p-4 space-y-2.5 flex flex-col justify-between"
              >
                <div>
                  <img
                    src={art.image}
                    alt={art.title}
                    className="w-full aspect-[4/3] object-cover rounded-md mb-2.5 border border-zinc-200/60 dark:border-zinc-800"
                  />
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500 font-mono">
                    {art.date} · {art.publisher}
                  </span>
                  <h4 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 mt-1">
                    {art.title}
                  </h4>
                  <p className="text-zinc-500 dark:text-zinc-400 text-[11px] mt-1 line-clamp-3 leading-relaxed">
                    {art.description}
                  </p>
                </div>
                <div className="pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800 flex justify-end gap-1">
                  <button
                    onClick={() => setEditingArticle(art)}
                    className="p-1.5 rounded text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 cursor-pointer"
                    title="Edit"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDeleteArticle(art.id)}
                    className="p-1.5 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
