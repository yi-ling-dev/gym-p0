import 'reflect-metadata'
import * as dotenv from 'dotenv'
import { resolve } from 'path'
dotenv.config({ path: resolve(__dirname, '../.env') })

import { NestFactory } from '@nestjs/core'
import { ValidationPipe } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { AppModule } from './app.module'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)
  app.enableCors({ origin: true, credentials: true })
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }))

  // Swagger 接口文档：/api-docs
  const config = new DocumentBuilder()
    .setTitle('健身房管理系统 API')
    .setDescription('店长/前台/教练三角色健身房的后端接口文档。除登录外，所有接口需在 Authorize 中填入 Bearer Token。')
    .setVersion('1.0')
    .addBearerAuth()
    .build()
  const document = SwaggerModule.createDocument(app, config)
  SwaggerModule.setup('api-docs', app, document)

  await app.listen(3000)
  console.log('API 已启动: http://localhost:3000')
  console.log('接口文档: http://localhost:3000/api-docs')
}
bootstrap()
