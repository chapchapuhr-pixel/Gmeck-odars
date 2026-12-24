import React from 'react';
import { ShoppingBag, MessageSquareText } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface MobileBottomNavProps {
  onSelectCatalog?: () => void;
  onSelectAI?: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  onSelectCatalog,
  onSelectAI,
}) => {
  const { activeTab, setActiveTab } = useApp();

  const handleOpenCatalog = () => {
    if (onSelectCatalog) {
      onSelectCatalog();
    } else {
      setActiveTab('oderscustomers');
    }
  };

  const handleOpenAI = () => {
    if (onSelectAI) {
      onSelectAI();
    } else {
      setActiveTab('order_with_ai');
    }
  };

  const isCatalog = activeTab !== 'order_with_ai';
  const isAI = activeTab === 'order_with_ai';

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
            Oda za Wateja
          </span>
        </button>

        <button
          id="mobile-tab-ai"
          type="button"
          onClick={handleOpenAI}
          className={`flex-1 flex flex-col items-center justify-center py-1.5 px-3 rounded-xl font-medium transition cursor-pointer ${
            isAI
              ? 'text-teal-400 bg-teal-500/10'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MessageSquareText
            className={`w-5 h-5 mb-0.5 ${isAI ? 'scale-105' : ''} transition-transform`}
          />
          <span className="text-[11px] font-semibold tracking-tight leading-none">
            Oda na AI
          </span>
        </button>
      </div>
    </nav>
  );
};
