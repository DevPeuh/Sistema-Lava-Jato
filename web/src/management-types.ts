import type { Service, Worker } from './types';

export type RegistryKind = 'customers' | 'vehicles' | 'workers' | 'services';
export interface Customer { id: string; name: string; phone: string; active: boolean }
export interface CustomerInput { id?: string; name: string; phone: string }
export interface Vehicle { id: string; plate: string; model: string; customerId?: string; active: boolean }
export interface VehicleInput { id?: string; plate: string; model: string; customerId?: string }
export interface WorkerInput { id?: string; name: string; phone?: string }
export interface ServiceInput { id?: string; name: string; priceCents: number }
export type PaymentMethod = 'dinheiro' | 'pix' | 'cartao';
export interface Payment { id: string; washId: string; amountCents: number; method: PaymentMethod; receivedAt: number }
export type ExpenseCategory = 'insumos' | 'agua-energia' | 'manutencao' | 'outros';
export interface ExpenseInput { description: string; category: ExpenseCategory; amountCents: number; paidDate: string }
export interface Expense extends ExpenseInput { id: string; createdAt: number; status: 'active' | 'cancelled'; cancellationReason?: string }
export interface AuditEvent { id: string; action: string; targetId: string; description: string; at: number }
export interface ManagementSnapshot { customers: Customer[]; vehicles: Vehicle[]; payments: Payment[]; expenses: Expense[]; events: AuditEvent[] }
export interface DateRange { from: string; to: string }

/** Porta demonstrativa; a implementação online precisará aplicar autorização no servidor. */
export interface ManagementRepository {
  saveCustomer(input: CustomerInput): Promise<Customer>;
  saveVehicle(input: VehicleInput): Promise<Vehicle>;
  saveWorker(input: WorkerInput): Promise<Worker>;
  saveService(input: ServiceInput): Promise<Service>;
  setRegistryActive(kind: RegistryKind, id: string, active: boolean): Promise<void>;
  receivePayment(washId: string, method: PaymentMethod, operationKey: string): Promise<Payment>;
  addExpense(input: ExpenseInput, operationKey: string): Promise<Expense>;
  cancelExpense(id: string, reason: string): Promise<Expense>;
}
