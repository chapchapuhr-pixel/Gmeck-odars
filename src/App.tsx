import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/common/Header';
import { MobileBottomNav } from './components/common/MobileBottomNav';
import { ToastContainer } from './components/common/ToastContainer';
import { WelcomeSplash } from './components/common/WelcomeSplash';
import { OrdersCustomersPage } from './components/orders/OrdersCustomersPage';
import { OrderWithAIPage } from './components/orders/OrderWithAIPage';

const CustomerLayout: React.FC = () => {
  const { activeTab, setActiveTab } = useApp();
  const [ordersSection, setOrdersSection] = useState<'catalog' | 'orders'>('catalog');

  const openOrdersCatalog = () => {
    setOrdersSection('catalog');
    setActiveTab('oderscustomers');
  };

  const openOrdersList = () => {
    setOrdersSection('orders');
    setActiveTab('oderscustomers');
  };

  const openOrderWithAI = () => {
    setActiveTab('order_with_ai');
  };

  return (
    <div
      id="omnibiz-pos-app"
      className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden select-none font-sans"
    >
      <Header
        onSelectCatalog={openOrdersCatalog}
        onSelectAI={openOrderWithAI}
      />
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-slate-950 pb-16 lg:pb-0">
        {activeTab === 'order_with_ai' ? (
          <OrderWithAIPage
            onBackToCatalog={openOrdersCatalog}
            onViewOrdersList={openOrdersList}
          />
        ) : (
          <OrdersCustomersPage
            initialSection={ordersSection}
            onOpenAIOrder={openOrderWithAI}
          />
        )}
      </main>
      <MobileBottomNav
        onSelectCatalog={openOrdersCatalog}
        onSelectAI={openOrderWithAI}
      />
      <ToastContainer />
    </div>
  );
};

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  return (
    <AppProvider>
      <CustomerLayout />
      {showSplash && <WelcomeSplash onComplete={() => setShowSplash(false)} />}
    </AppProvider>
  );
}
