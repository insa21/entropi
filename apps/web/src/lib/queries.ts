import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { v4 as uuidv4 } from "uuid";

export const QUERY_KEYS = {
  order: (id: string) => ["order", id] as const,
  orderEvents: (id: string) => ["order", id, "events"] as const,
  orderLedger: (id: string) => ["order", id, "ledger"] as const,
  dashboard: () => ["dashboard"] as const,
  settlements: () => ["settlements"] as const,
};

export function useOrder(orderId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.order(orderId),
    queryFn: () => api.getOrder(orderId),
    enabled: Boolean(orderId),
    refetchInterval: 5000, // Poll every 5s for realtime updates
  });
}

export function useOrderEvents(orderId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.orderEvents(orderId),
    queryFn: () => api.getOrderEvents(orderId),
    enabled: Boolean(orderId),
    refetchInterval: 5000,
  });
}

export function useOrderLedger(orderId: string) {
  return useQuery({
    queryKey: QUERY_KEYS.orderLedger(orderId),
    queryFn: () => api.getOrderLedger(orderId),
    enabled: Boolean(orderId),
    refetchInterval: 5000,
  });
}

export function useDashboard() {
  return useQuery({
    queryKey: QUERY_KEYS.dashboard(),
    queryFn: () => api.getDashboardStats(),
    refetchInterval: 10000,
  });
}

export function useSettlements() {
  return useQuery({
    queryKey: QUERY_KEYS.settlements(),
    queryFn: () => api.getSettlements(),
    refetchInterval: 30000,
  });
}

export function usePayOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      orderId,
      idempotencyKey,
    }: {
      orderId: string;
      idempotencyKey?: string;
    }) => api.payOrder(orderId, idempotencyKey ?? uuidv4()),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.order(variables.orderId),
      });
      void queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.orderLedger(variables.orderId),
      });
    },
  });
}

export function useRefundOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      orderId,
      reason,
      requestedBy,
    }: {
      orderId: string;
      reason: string;
      requestedBy: string;
    }) => api.refundOrder(orderId, { reason, requestedBy }),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.order(variables.orderId),
      });
    },
  });
}

export function useRunSettlement() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (settlementDate?: string) => api.runSettlement(settlementDate),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.settlements() });
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard() });
    },
  });
}
