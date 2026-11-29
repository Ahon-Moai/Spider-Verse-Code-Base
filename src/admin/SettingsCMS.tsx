import React, { useState, useEffect } from 'react';
import { CheckCircle2, Save, XCircle } from 'lucide-react';
import { getErrorMessage } from '../services/api';

interface SettingsCMSProps {
  csrfToken: string;
}

export const SettingsCMS: React.FC<SettingsCMSProps> = ({ csrfToken }) => {
  const [settings, setSettings] = useState({
    store_name: '',
    tagline: '',
    contact_phone: '',
    contact_email: '',
    address: '',
    currency: 'BDT',
    currency_symbol: '৳',
    shipping_fee_dhaka: '70',
    shipping_fee_outside_dhaka: '130',
    free_shipping_threshold: '3000',
    announcement_bar: '',
    checkout_note: 'Please make sure your Phone / WhatsApp number is active so our team can contact you for order verification and delivery.'
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/settings.php', {
        cache: 'no-store',
        headers: { 'X-CSRF-Token': csrfToken }
      });
      const data = await res.json();
      if (data.success && data.data) {
        setSettings((prev) => ({ ...prev, ...data.data }));
      }
    } catch (e) {
      console.error('Failed to load settings', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const insideVal = settings.shipping_fee_dhaka.toString().trim();
    const outsideVal = settings.shipping_fee_outside_dhaka.toString().trim();
    const thresholdVal = settings.free_shipping_threshold.toString().trim();

    const insideNum = insideVal === '' ? 0 : Number(insideVal);
    const outsideNum = outsideVal === '' ? 0 : Number(outsideVal);
    const thresholdNum = thresholdVal === '' ? 0 : Number(thresholdVal);

    if (!Number.isFinite(insideNum) || insideNum < 0) {
      setFeedback({
        type: 'error',
        message: 'Please enter a valid non-negative Inside Chittagong delivery charge.'
      });
      return;
    }
    if (!Number.isFinite(outsideNum) || outsideNum < 0) {
      setFeedback({
        type: 'error',
        message: 'Please enter a valid non-negative Outside Chittagong delivery charge.'
      });
      return;
    }
    if (!Number.isFinite(thresholdNum) || thresholdNum < 0) {
      setFeedback({
        type: 'error',
        message: 'Please enter a valid non-negative Free Shipping Minimum (or 0 to disable).'
      });
      return;
    }

    const payload = {
      ...settings,
      shipping_fee_dhaka: String(insideNum),
      shipping_fee_outside_dhaka: String(outsideNum),
      free_shipping_threshold: String(thresholdNum)
    };

    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        setSettings(payload);
        setFeedback({
          type: 'success',
          message: 'Store settings and delivery charges saved successfully.'
        });
      } else {
        setFeedback({
          type: 'error',
          message: getErrorMessage(data?.error || data, 'Failed to save settings')
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error while saving settings.'
      });
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full h-9 rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 px-3 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors';

  return (
    <form onSubmit={handleSave} className="space-y-6 font-sans">
      {/* Page Header */}
      <div className="pb-5 border-b border-zinc-200/80 dark:border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-zinc-950 dark:text-zinc-100 tracking-tight">
            Global Store Settings
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Configure store branding, contact information, delivery fees, and announcement bar
          </p>
        </div>
        <button
          type="submit"
          disabled={saving || loading}
          className="h-9 px-4 rounded-md bg-zinc-950 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Settings'}</span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-xs font-medium flex items-center gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Branding & Contact Info Card */}
      <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-6 space-y-5">
        <div className="border-b border-zinc-100 dark:border-zinc-800/80 pb-3">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
            Branding &amp; Contact Information
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Displayed on invoices, footer details, and customer communications
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Store Name
            </label>
            <input
              type="text"
              value={settings.store_name}
              onChange={(e) => setSettings({ ...settings, store_name: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Sub-Branding / Tagline
            </label>
            <input
              type="text"
              value={settings.tagline}
              onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Contact Phone
            </label>
            <input
              type="text"
              value={settings.contact_phone}
              onChange={(e) => setSettings({ ...settings, contact_phone: e.target.value })}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Contact Email
            </label>
            <input
              type="text"
              value={settings.contact_email}
              onChange={(e) => setSettings({ ...settings, contact_email: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
            Physical Address / Store Location
          </label>
          <input
            type="text"
            value={settings.address}
            onChange={(e) => setSettings({ ...settings, address: e.target.value })}
            className={inputCls}
          />
        </div>
      </div>

      {/* Delivery & Checkout Rules Card */}
      <div className="bg-white dark:bg-[#111113] border border-zinc-200/80 dark:border-zinc-800/80 rounded-lg p-6 space-y-5">
        <div className="border-b border-zinc-100 dark:border-zinc-800/80 pb-3">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
            Delivery &amp; Checkout Rules
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Configure Inside &amp; Outside Chittagong delivery rates (also collected as the location-based advance payment at checkout), free shipping threshold, and checkout notes
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Inside Chittagong (৳)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={settings.shipping_fee_dhaka}
              onChange={(e) => setSettings({ ...settings, shipping_fee_dhaka: e.target.value })}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Outside Chittagong (৳)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={settings.shipping_fee_outside_dhaka}
              onChange={(e) =>
                setSettings({ ...settings, shipping_fee_outside_dhaka: e.target.value })
              }
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Free Shipping Minimum (৳)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={settings.free_shipping_threshold}
              onChange={(e) =>
                setSettings({ ...settings, free_shipping_threshold: e.target.value })
              }
              className={`${inputCls} font-mono tabular-nums`}
            />
            <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
              Set to 0 to always apply location-based delivery charges.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
            Top Announcement Ribbon Copy
          </label>
          <input
            type="text"
            value={settings.announcement_bar}
            onChange={(e) => setSettings({ ...settings, announcement_bar: e.target.value })}
            className={inputCls}
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
            Checkout Note Box (Shown below Phone / WhatsApp field)
          </label>
          <textarea
            rows={2}
            value={settings.checkout_note}
            onChange={(e) => setSettings({ ...settings, checkout_note: e.target.value })}
            placeholder="Enter a notice shown in the red note box on checkout (leave blank to hide)"
            className="w-full rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
          />
          <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
            Displayed inside the red-tinted note box right below the Phone / WhatsApp number field on checkout. Leave blank to hide.
          </p>
        </div>
      </div>
    </form>
  );
};
