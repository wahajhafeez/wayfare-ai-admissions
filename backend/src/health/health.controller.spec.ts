import { Test } from '@nestjs/testing';
import { ENV } from '../config/env.js';
import { DB } from '../database/database.module.js';
import {
  describe as describeError,
  HealthController,
} from './health.controller.js';

describe('HealthController', () => {
  it('reports liveness without touching the database', async () => {
    const execute = vi.fn();
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: DB, useValue: { execute } },
        { provide: ENV, useValue: { NODE_ENV: 'test' } },
      ],
    }).compile();

    expect(moduleRef.get(HealthController).check()).toEqual({ status: 'ok' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('digs out the innermost driver error', () => {
    const driver = Object.assign(
      new Error('connect ECONNREFUSED 127.0.0.1:5433'),
      { code: 'ECONNREFUSED' },
    );
    const wrapped = new Error('Failed query: select 1', { cause: driver });
    expect(describeError(wrapped)).toBe('connect ECONNREFUSED 127.0.0.1:5433');
  });
});
