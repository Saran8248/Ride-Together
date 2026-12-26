import { z } from "zod";
import { normalizeInviteCode } from "./invite";

export const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export const registerSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters.")
    .max(60, "Display name must be 60 characters or fewer."),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long."),
});

export const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters.")
    .max(60, "Display name must be 60 characters or fewer."),
  avatarUrl: z
    .string()
    .trim()
    .max(500, "Avatar URL is too long.")
    .refine(
      (val) => val.length === 0 || /^https?:\/\//i.test(val),
      "Avatar URL must start with http:// or https://."
    ),
});

export const createTripSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Trip title must be at least 3 characters.")
    .max(80, "Trip title must be 80 characters or fewer."),
  note: z.string().trim().max(400, "Note must be 400 characters or fewer.").optional(),
  startLabel: z.string().trim().max(120).optional(),
  destinationLabel: z.string().trim().max(120).optional(),
  maxMembers: z.number().int().min(2).max(50),
  expiresInHours: z.number().int().min(1).max(168),
});

export const joinCodeSchema = z
  .string()
  .trim()
  .refine((val) => {
    const norm = normalizeInviteCode(val);
    return norm.length >= 6 && norm.length <= 16;
  }, "Enter a valid invite code (at least 6 letters or numbers).");

export function toReadableError(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (!err) return fallback;
  if (typeof err === "string") return err;
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "object" && "message" in err && typeof (err as { message?: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  return fallback;
}
