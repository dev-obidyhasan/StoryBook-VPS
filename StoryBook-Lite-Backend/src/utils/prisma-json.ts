import { Prisma } from '@prisma/client';

export const toPrismaJsonValue = <T>(value: T): Prisma.InputJsonValue =>
  value as unknown as Prisma.InputJsonValue;
