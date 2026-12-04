export type Role = 'admin' | 'caixa' | 'lavador';
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  mustChangePassword: boolean;
}
export interface Device {
  id: string;
  userId: string;
  userName: string;
  name: string;
  status: 'pending' | 'approved' | 'revoked';
  createdAt: string;
  lastSeenAt: string;
}
export interface Session {
  user: User;
  device: Device;
  expiresAt: string;
  rememberMe: boolean;
}
export interface LoginInput { email: string; password: string; rememberMe: boolean; deviceName: string }
export interface CreateUserInput { name: string; email: string; role: Role; temporaryPassword: string; adminPassword: string }
export interface UpdateUserInput { name: string; role: Role; active: boolean; adminPassword: string }
export interface ResetPasswordInput { temporaryPassword: string; adminPassword: string }
