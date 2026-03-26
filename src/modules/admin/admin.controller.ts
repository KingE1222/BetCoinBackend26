import {
  Controller,
  Get,
  Patch,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { AdminGuard } from './admin.guard';
import { UpdateSettingDto } from './dto/update-setting.dto';
import { ManageUserDto } from './dto/manage-user.dto';
import { ManageLeagueDto } from './dto/manage-league.dto';

@ApiTags('Admin')
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(private adminService: AdminService) {}

  // ─── DASHBOARD ───────────────────────────────
  @Get('dashboard')
  @ApiOperation({ summary: 'Get dashboard statistics' })
  async getDashboard() {
    return this.adminService.getDashboardStats();
  }

  // ─── SETTINGS ────────────────────────────────
  @Get('settings')
  @ApiOperation({ summary: 'Get all settings' })
  async getSettings() {
    return this.adminService.getAllSettings();
  }

  @Put('settings')
  @ApiOperation({ summary: 'Update a setting' })
  async updateSetting(@Body() dto: UpdateSettingDto) {
    return this.adminService.updateSetting(dto.key, dto.value, dto.description);
  }

  // ─── USERS ───────────────────────────────────
  @Get('users')
  @ApiOperation({ summary: 'Get all users' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'search', required: false })
  async getUsers(
    @Query('page') page = 1,
    @Query('limit') limit = 20,
    @Query('search') search?: string,
  ) {
    return this.adminService.getUsers(page, limit, search);
  }

  @Patch('users/:id')
  @ApiOperation({ summary: 'Manage user (ban, deactivate, change role)' })
  async manageUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ManageUserDto,
  ) {
    return this.adminService.manageUser(id, dto);
  }

  // ─── LEAGUES ─────────────────────────────────
  @Get('leagues')
  @ApiOperation({ summary: 'Get all leagues (including inactive)' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getLeagues(@Query('page') page = 1, @Query('limit') limit = 50) {
    return this.adminService.getAllLeagues(page, limit);
  }

  @Patch('leagues/:id')
  @ApiOperation({ summary: 'Manage league (activate/deactivate, set priority)' })
  async manageLeague(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ManageLeagueDto,
  ) {
    return this.adminService.manageLeague(id, dto);
  }

  // ─── REPORTS ─────────────────────────────────
  @Get('reports')
  @ApiOperation({ summary: 'Get reports' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ['PENDING', 'REVIEWED', 'RESOLVED', 'DISMISSED'] })
  async getReports(
    @Query('page') page = 1,
    @Query('limit') limit = 20,
    @Query('status') status?: string,
  ) {
    return this.adminService.getReports(page, limit, status);
  }

  @Patch('reports/:id/status')
  @ApiOperation({ summary: 'Update report status' })
  async updateReportStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('status') status: string,
  ) {
    return this.adminService.updateReportStatus(id, status);
  }
}
