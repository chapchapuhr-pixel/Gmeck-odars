import React from 'react';
import { ShoppingBag, ClipboardList } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface MobileBottomNavProps {
  activeSection?: 'catalog' | 'orders';
  onSelectCatalog?: () => void;
  onSelectOrders?: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeSection = 'catalog',
  onSelectCatalog,
  onSelectOrders,
}) => {
  const { dbState, setActiveTab } = useApp();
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
    <nav
      id="mobile-bottom-navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 safe-bottom px-4 py-1.5 select-none shadow-2xl"
      aria-label="Mobile Customer Navigation"
    >
      <div className="flex items-center justify-around gap-3 max-w-md mx-auto">
        <button
          id="mobile-tab-catalog"
          type="button"
          onClick={handleOpenCatalog}
          className={`flex-1 flex flex-col items-center justify-center py-1.5 px-3 rounded-xl font-medium transition cursor-pointer ${
            isCatalog
              ? 'text-emerald-400 bg-emerald-500/10'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShoppingBag
            className={`w-5 h-5 mb-0.5 ${isCatalog ? 'scale-105' : ''} transition-transform`}
          />
          <span className="text-[11px] font-semibold tracking-tight leading-none">
            Weka Oda
          </span>
        </button>

        <button
          id="mobile-tab-orders"
          type="button"
          onClick={handleOpenOrders}
          className={`flex-1 flex flex-col items-center justify-center py-1.5 px-3 rounded-xl font-medium transition cursor-pointer ${
            isOrders
              ? 'text-emerald-400 bg-emerald-500/10'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="relative">
            <ClipboardList
              className={`w-5 h-5 mb-0.5 ${isOrders ? 'scale-105' : ''} transition-transform`}
            />
            {totalOrdersCount > 0 && (
              <span className="absolute -top-1 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {totalOrdersCount > 99 ? '99+' : totalOrdersCount}
              </span>
            )}
          </div>
          <span className="text-[11px] font-semibold tracking-tight leading-none">
            Oda Zote
          </span>
        </button>
      </div>
    </nav>
  );
};
