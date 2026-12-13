import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        {
          provide: AppService,
          useValue: {
            getHealthStatus: jest.fn().mockResolvedValue({
              message: 'NUST HMS backend is running',
              data: { status: 'UP', database: 'CONNECTED', dbTimeUtc: null },
            }),
          },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('should return health status', async () => {
    const result = await appController.checkHealth();
    expect(result.data.status).toBe('UP');
    expect(result.data.database).toBe('CONNECTED');
  });
});