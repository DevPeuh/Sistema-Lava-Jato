export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_HELP = 'Use de 7 a 128 caracteres, com letra maiúscula, letra minúscula, número e símbolo.';
export const EXISTING_PASSWORD_HELP = 'Máximo de 128 caracteres.';

/** Espelha os requisitos de criação do Identity; senhas existentes não passam por esta validação. */
export function newPasswordError(password: string): string | null {
  if (password.length < 7) return 'A senha deve ter pelo menos 7 caracteres.';
  if (password.length > PASSWORD_MAX_LENGTH) return 'A senha deve ter no máximo 128 caracteres. Informe uma senha dentro desse limite.';
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return 'Inclua letra maiúscula, letra minúscula, número e símbolo na senha.';
  }
  return null;
}
