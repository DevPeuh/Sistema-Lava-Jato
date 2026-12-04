export type Status = 'waiting' | 'washing' | 'ready';
export type Profile = 'caixa' | 'lavador' | 'admin';
export type View = 'patio' | 'new' | 'dashboard' | 'detail' | 'revenue' | 'finance' | 'reports' | 'customers' | 'vehicles' | 'workers' | 'services' | 'users';
export type Scenario = 'normal' | 'empty' | 'error' | 'partial' | 'loading' | 'permission';
export interface Clock { now(): number }
export interface Service { id: string; name: string; priceCents: number; active?: boolean }
export interface Worker { id: string; name: string; phone?: string; active?: boolean }
export interface Draft {
  plate: string; model: string; client: string; serviceIds: string[];
  damageChoice: '' | 'none' | 'described'; damageDescription: string;
  customerId?: string; vehicleId?: string;
}
export type FormErrors = Partial<Record<keyof Draft, string>>;
export interface Wash {
  id: string; plate: string; model: string; client: string; services: Service[];
  damageChoice: 'none' | 'described'; damageDescription: string; status: Status;
  openedAt: number; startedAt?: number; completedAt?: number; washerId?: string;
  customerId?: string; vehicleId?: string; washerName?: string;
}
export interface Snapshot {
  orders: Wash[]; services: Service[] | null; workers: Worker[]; permissionDenied: boolean;
  management: ManagementSnapshot;
}
/** Porta de aplicação. O adaptador desta fatia opera exclusivamente em memória. */
export interface WashRepository extends ManagementRepository {
  load(): Promise<Snapshot>;
  create(draft: Draft, sessionSubmissionKey: string): Promise<Wash>;
  start(id: string, washerId: string): Promise<Wash>;
  complete(id: string): Promise<Wash>;
}
import type { ManagementRepository, ManagementSnapshot } from './management-types';

