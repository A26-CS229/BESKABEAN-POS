import { z } from "zod";

export const loginSchema = z.object({
  username: z
    .string({ error: "Username wajib diisi." })
    .trim()
    .min(1, "Username wajib diisi.")
    .max(50, "Username maksimal 50 karakter."),
  password: z
    .string({ error: "Password wajib diisi." })
    .min(1, "Password wajib diisi.")
    .max(128, "Password maksimal 128 karakter."),
});
