import React from 'react';
import { ShoppingBag, ClipboardList } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface HeaderProps {
  activeSection?: 'catalog' | 'orders';
  onSelectCatalog?: () => void;
  onSelectOrders?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeSection = 'catalog',
  onSelectCatalog,
  onSelectOrders,
}) => {
  const { dbState, setActiveTab } = useApp();
  const settings = dbState.settings;
  const businessName = settings?.businessName || 'Gmeck Company Limited';
  const totalOrdersCount = dbState.customerOrders?.length || 0;

  const handleOpenCatalog = () => {
    if (onSelectCatalog) {
      onSelectCatalog();
    } else {
      setActiveTab('oderscustomers');
    }
  };

  const handleOpenOrders = () => {
    if (onSelectOrders) {
      onSelectOrders();
    } else {
      setActiveTab('oderscustomers');
    }
  };

  const isCatalog = activeSection !== 'orders';
  const isOrders = activeSection === 'orders';

  return (
    <header
      id="app-header"
      className="bg-slate-900 text-slate-100 border-b border-slate-800 select-none sticky top-0 z-30 safe-top"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between px-3 sm:px-5 py-2.5 gap-3">
        {/* Left: Brand Identity */}
        <button
          type="button"
          onClick={handleOpenCatalog}
          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
        >
          {settings?.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={businessName}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-cover border border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-emerald-600 flex items-center justify-center text-white font-bold text-sm shrink-0">
              {businessName.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-bold text-sm sm:text-base text-white tracking-tight truncate">
              {businessName}
            </h1>
            {settings?.tagline && (
              <p className="text-[11px] text-slate-400 truncate hidden sm:block">
                {settings.tagline}
              </p>
            )}
          </div>
        </button>

        {/* Right: Customer Page Switcher (Desktop & Tablet) */}
        <nav className="hidden lg:flex items-center gap-2" aria-label="Customer Navigation">
          <button
            id="header-tab-catalog"
            type="button"
            onClick={handleOpenCatalog}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer border ${
              isCatalog
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-750 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Weka Oda</span>
          </button>

          <button
            id="header-tab-orders"
            type="button"
            onClick={handleOpenOrders}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer border tabular-nums ${
              isOrders
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-750 hover:text-white'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Oda Zote ({totalOrdersCount})</span>
          </button>
        </nav>
      </div>
    </header>
  );
};
