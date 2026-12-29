import { ValidationPipeOptions } from '@nestjs/common';

/** Used by main.ts and by the tests that check a client's request bodies. */
export const validationPipeOptions: ValidationPipeOptions = {
  whitelist: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
};
