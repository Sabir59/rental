import {
    Controller,
    Get,
    Post,
    Body,
    Patch,
    Param,
    Delete,
    Query,
    UseGuards,
    Req,
    ParseUUIDPipe,
} from '@nestjs/common';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiBearerAuth,
    ApiQuery,
} from '@nestjs/swagger';
import { PropertiesService } from './properties.service';
import { CreatePropertyDto } from './dto/create-property.dto';
import { UpdatePropertyDto } from './dto/update-property.dto';
import { SearchPropertyDto } from './dto/search-property.dto';
import { PropertyEntity } from './entities/property.entity';
import { RolesGuard } from '@/common/guards/roles.guard';
import { Roles } from '@/common/decorators/roles.decorator';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';

@ApiTags('properties')
@Controller('properties')
export class PropertiesController {
    constructor(private readonly propertiesService: PropertiesService) { }

    @Post()
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Create a new property' })
    @ApiResponse({
        status: 201,
        description: 'Property created successfully',
        type: PropertyEntity,
    })
    @ApiResponse({ status: 400, description: 'Bad request' })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    async create(@Req() req: any, @Body() createPropertyDto: CreatePropertyDto) {
        return this.propertiesService.create(req.user.id, createPropertyDto);
    }

    @Get()
    @ApiOperation({ summary: 'Get all properties with search and filters' })
    @ApiResponse({
        status: 200,
        description: 'List of properties',
        type: [PropertyEntity],
    })
    async findAll(@Query() searchDto: SearchPropertyDto) {
        return this.propertiesService.findAll(searchDto);
    }

    @Get('search')
    @ApiOperation({ summary: 'Search properties (same as GET /properties)' })
    @ApiQuery({ name: 'query', required: false, type: String })
    @ApiQuery({ name: 'type', required: false, enum: ['APARTMENT', 'HOUSE', 'VILLA', 'CONDO', 'ROOM'] })
    @ApiResponse({
        status: 200,
        description: 'Search results',
        type: [PropertyEntity],
    })
    async search(@Query() searchDto: SearchPropertyDto) {
        return this.propertiesService.findAll(searchDto);
    }

    @Get('my-properties')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Get properties owned by current user' })
    @ApiResponse({
        status: 200,
        description: 'List of user properties',
        type: [PropertyEntity],
    })
    async findMyProperties(
        @Req() req: any,
        @Query() searchDto: SearchPropertyDto,
    ) {
        return this.propertiesService.findByHost(req.user.id, searchDto);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get property by ID' })
    @ApiResponse({
        status: 200,
        description: 'Property details',
        type: PropertyEntity,
    })
    @ApiResponse({ status: 404, description: 'Property not found' })
    async findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.propertiesService.findOne(id);
    }

    @Patch(':id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Update property' })
    @ApiResponse({
        status: 200,
        description: 'Property updated',
        type: PropertyEntity,
    })
    @ApiResponse({ status: 404, description: 'Property not found' })
    @ApiResponse({ status: 403, description: 'Forbidden' })
    async update(
        @Param('id', ParseUUIDPipe) id: string,
        @Req() req: any,
        @Body() updatePropertyDto: UpdatePropertyDto,
    ) {
        return this.propertiesService.update(id, req.user.id, updatePropertyDto);
    }

    @Delete(':id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Delete property' })
    @ApiResponse({ status: 200, description: 'Property deleted successfully' })
    @ApiResponse({ status: 404, description: 'Property not found' })
    @ApiResponse({ status: 403, description: 'Forbidden' })
    @ApiResponse({ status: 400, description: 'Cannot delete with active bookings' })
    async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
        return this.propertiesService.remove(id, req.user.id);
    }

    @Get('host/:hostId')
    @ApiOperation({ summary: 'Get properties by host ID' })
    @ApiResponse({
        status: 200,
        description: 'List of properties by host',
        type: [PropertyEntity],
    })
    async findByHostId(
        @Param('hostId', ParseUUIDPipe) hostId: string,
        @Query() searchDto: SearchPropertyDto,
    ) {
        // Create a new search object with hostId
        const searchParams = {
            ...searchDto,
            hostId,
        };
        return this.propertiesService.findAll(searchParams);
    }
}