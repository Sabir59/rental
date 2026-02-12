import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsObject } from 'class-validator';

export class WebhookDto {
  @ApiProperty()
  @IsString()
  signature: string;

  @ApiProperty()
  @IsObject()
  payload: any;
}