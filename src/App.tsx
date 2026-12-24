import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/common/Header';
import { MobileBottomNav } from './components/common/MobileBottomNav';
import { ToastContainer } from './components/common/ToastContainer';
import { WelcomeSplash } from './components/common/WelcomeSplash';
import { OrdersCustomersPage } from './components/orders/OrdersCustomersPage';

const CustomerLayout: React.FC = () => {
  const { setActiveTab } = useApp();
  const [ordersSection, setOrdersSection] = useState<'catalog' | 'orders'>('catalog');

  const openOrdersCatalog = () => {
    setOrdersSection('catalog');
    setActiveTab('oderscustomers');
  };

  const openOrdersList = () => {
    setOrdersSection('orders');
    setActiveTab('oderscustomers');
  };

  return (
    <div
      id="omnibiz-pos-app"
      className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden select-none font-sans"
    >
      <Header
        activeSection={ordersSection}
        onSelectCatalog={openOrdersCatalog}
        onSelectOrders={openOrdersList}
      />
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-slate-950 pb-16 lg:pb-0">
        <OrdersCustomersPage
          initialSection={ordersSection}
          onSectionChange={setOrdersSection}
        />
      </main>
      <MobileBottomNav
        activeSection={ordersSection}
        onSelectCatalog={openOrdersCatalog}
        onSelectOrders={openOrdersList}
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
