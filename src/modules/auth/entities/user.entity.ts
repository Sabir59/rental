import { ApiProperty } from '@nestjs/swagger';

export class UserEntity {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ required: false })
  name?: string;

  @ApiProperty({ required: false })
  phone?: string;

  @ApiProperty({ required: false })
  avatar?: string;

  @ApiProperty({ enum: ['GUEST', 'HOST', 'ADMIN'] })
  role: string;

  @ApiProperty()
  isEmailVerified: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  constructor(partial: Partial<UserEntity>) {
    Object.assign(this, {
      id: partial.id,
      email: partial.email,
      name: partial.name,
      phone: partial.phone,
      avatar: partial.avatar,
      role: partial.role,
      isEmailVerified: partial.isEmailVerified,
      createdAt: partial.createdAt,
      updatedAt: partial.updatedAt,
    });
  }
}
