import type { Telegraf } from "telegraf";

export interface ClientData {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
}

export interface BudgetItem {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface ParsedBudgetMessage {
  client: ClientData;
  items: BudgetItem[];
  notes?: string;
}

export interface BudgetTotals {
  subtotal: number;
  discountPercent?: number;
  discount: number;
  total: number;
}

export interface Budget {
  client: ClientData;
  items: BudgetItem[];
  totals: BudgetTotals;
  notes?: string;
  createdAt: Date;
}

export interface BudgetPdfOptions {
  fileName?: string;
}

export interface SendBudgetPdfParams {
  chatId: number | string;
  budget: Budget;
  bot: Telegraf;
}
