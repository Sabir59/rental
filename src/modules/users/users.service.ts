import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserEntity } from '../auth/entities/user.entity';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  private readonly userSelect = {
    id: true,
    email: true,
    name: true,
    phone: true,
    avatar: true,
    role: true,
    isEmailVerified: true,
    createdAt: true,
    updatedAt: true,
  };

  async findAll() {
    const users = await this.prisma.user.findMany({
      select: this.userSelect,
    });

    return users.map((user) => new UserEntity(user));
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: this.userSelect,
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    return new UserEntity(user);
  }

  async update(id: string, updateUserDto: UpdateUserDto) {
    const normalized = this.normalizeUpdateDto(updateUserDto);

    try {
      const user = await this.prisma.user.update({
        where: { id },
        data: normalized,
        select: this.userSelect,
      });

      return new UserEntity(user);
    } catch (error: any) {
      if (this.isPrismaNotFoundError(error)) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.user.delete({
        where: { id },
      });
      return { message: 'User deleted successfully' };
    } catch (error: any) {
      if (this.isPrismaNotFoundError(error)) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }
      throw error;
    }
  }

  private normalizeUpdateDto(dto: UpdateUserDto) {
    return {
      ...dto,
      name: typeof dto?.name === 'string' ? dto.name.trim() : dto?.name,
      phone: typeof dto?.phone === 'string' ? dto.phone.trim() : dto?.phone,
      avatar: typeof dto?.avatar === 'string' ? dto.avatar.trim() : dto?.avatar,
    };
  }

  private isPrismaNotFoundError(error: any) {
    return error?.code === 'P2025';
  }
}
