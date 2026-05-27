import type { Budget, BudgetItem, ClientData } from "../types";

export function calculateBudget(
  client: ClientData,
  items: BudgetItem[],
  notes?: string,
): Budget {
  throw new Error("calculateBudget ainda nao implementado.");
}
