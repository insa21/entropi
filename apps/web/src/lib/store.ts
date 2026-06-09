import { create } from "zustand";
import { persist } from "zustand/middleware";

interface AppState {
  // Recently viewed orders
  recentOrders: string[];
  addRecentOrder: (orderId: string) => void;

  // Sidebar state
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;

  // Selected order for detail view
  selectedOrderId: string | null;
  setSelectedOrderId: (id: string | null) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      recentOrders: [],
      addRecentOrder: (orderId) =>
        set((state) => ({
          recentOrders: [
            orderId,
            ...state.recentOrders.filter((id) => id !== orderId),
          ].slice(0, 10),
        })),

      sidebarOpen: true,
      setSidebarOpen: (open) => set({ sidebarOpen: open }),

      selectedOrderId: null,
      setSelectedOrderId: (id) => set({ selectedOrderId: id }),
    }),
    {
      name: "entropi-ui-state",
      partialize: (state) => ({
        recentOrders: state.recentOrders,
        sidebarOpen: state.sidebarOpen,
      }),
    }
  )
);
