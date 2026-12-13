import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const port = Number(configService.get<string>('PORT', '3000'));
  const { apiPrefix } = configureApp(app);

  const swaggerConfig = new DocumentBuilder()
    .setTitle('NUST HMS API')
    .setDescription('NUST Hostel Management System REST API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(port);
  console.log(`Server running on http://localhost:${port}/${apiPrefix}`);
  console.log(`Swagger docs available at http://localhost:${port}/api/docs`);
}

void bootstrap();
