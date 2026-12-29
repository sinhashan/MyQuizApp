// Simple client-side validators. Server-side validation is the source of truth.
export const validation = {
  email(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  },
  password(value: string): boolean {
    // At least 8 chars, with a letter and a number.
    return value.length >= 8 && /[A-Za-z]/.test(value) && /\d/.test(value);
  },
  name(value: string): boolean {
    return value.trim().length >= 2;
  },
};

export type Validator = (value: string) => boolean;
