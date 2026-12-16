import { z } from 'zod';

export const userSchema = z.object({
  id: z.union([z.string(), z.number()]),
  name: z.string(),
  email: z.string(),
});

export const userListSchema = z.array(userSchema);

export type User = z.infer<typeof userSchema>;
export type NewUser = Omit<User, 'id'>;
