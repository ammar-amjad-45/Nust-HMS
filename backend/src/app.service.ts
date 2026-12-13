import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class AppService {
  constructor(private readonly dataSource: DataSource) { }

  async getHealthStatus() {
    const result = await this.dataSource.query<Array<{ now: Date }>>(
      'SELECT NOW() AS now',
    );

    return {
      message: 'NUST HMS backend is running',
      data: {
        status: 'UP',
        database: 'CONNECTED',
        dbTimeUtc: result[0]?.now ?? null,
      },
    };
  }
}