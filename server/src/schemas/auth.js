import { z } from "zod";

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .refine((password) => Buffer.byteLength(password, "utf8") <= 72, {
    message: "Password must be at most 72 bytes"
  });

export const registerBodySchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: passwordSchema
  })
  .strict();

export const loginBodySchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: passwordSchema
  })
  .strict();
