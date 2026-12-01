import { z } from 'zod';

// ─── Login Schema ─────────────────────────────────────────────────
const loginSchema = z.object({
  body: z.object({
    email: z
      .string({ required_error: 'Email is required.' })
      .email('Invalid email address.'),
    password: z
      .string({ required_error: 'Password is required.' })
      .min(6, 'Password must be at least 6 characters.'),
  }),
});

// ─── Refresh Token Schema ─────────────────────────────────────────
const refreshTokenSchema = z.object({
  cookies: z.object({
    refreshToken: z.string({ required_error: 'Refresh token cookie is missing.' }),
  }),
});

// ─── Change Password Schema ───────────────────────────────────────
const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string({ required_error: 'Current password is required.' }),
    newPassword: z
      .string({ required_error: 'New password is required.' })
      .min(8, 'Password must be at least 8 characters.')
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
        'Password must contain uppercase, lowercase, and a number.',
      ),
  }),
});

export const AuthValidation = {
  loginSchema,
  refreshTokenSchema,
  changePasswordSchema,
};
