import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAuth } from '../../common/decorators/current-auth.decorator';
import type { AuthContext } from '../../common/auth/auth.types';
import { AccountingService } from './accounting.service';
import { CloseAccountingPeriodDto, CreateAccountDto, CreateAccountingPeriodDto, CreateManualJournalDto, CreatePostingRuleDto, ReverseJournalDto } from './dto/accounting.dto';

@ApiTags('accounting')
@Controller('accounting')
export class AccountingController {
  constructor(private readonly accounting: AccountingService) {}

  @Get('accounts')
  @RequirePermissions('accounting.view')
  @ApiOperation({ summary: 'List chart of accounts' })
  accounts(@CurrentAuth() auth: AuthContext) { return this.accounting.listAccounts(auth); }

  @Post('accounts')
  @RequirePermissions('accounting.configure')
  @ApiOperation({ summary: 'Create an account; account mappings are not assumed or seeded' })
  createAccount(@Body() dto: CreateAccountDto, @CurrentAuth() auth: AuthContext) { return this.accounting.createAccount(dto, auth); }

  @Get('periods')
  @RequirePermissions('accounting.view')
  @ApiOperation({ summary: 'List July-to-June accounting periods' })
  periods(@CurrentAuth() auth: AuthContext) { return this.accounting.listPeriods(auth); }

  @Post('periods/fiscal-year')
  @RequirePermissions('accounting.configure')
  @ApiOperation({ summary: 'Create an open July-to-June fiscal year' })
  createFiscalYear(@Body() dto: CreateAccountingPeriodDto, @CurrentAuth() auth: AuthContext) {
    return this.accounting.createFiscalYear(dto, auth);
  }

  @Post('periods/:id/close')
  @RequirePermissions('accounting.period.close')
  @ApiOperation({ summary: 'Close an open period after all draft journals are posted' })
  closePeriod(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: CloseAccountingPeriodDto, @CurrentAuth() auth: AuthContext) {
    return this.accounting.closePeriod(id, dto, auth);
  }

  @Get('journals')
  @RequirePermissions('accounting.view')
  @ApiOperation({ summary: 'List recent accounting journals' })
  journals(@CurrentAuth() auth: AuthContext) { return this.accounting.listJournals(auth); }

  @Post('journals/manual')
  @RequirePermissions('accounting.journal.create')
  @ApiOperation({ summary: 'Create a balanced draft manual journal (Admin/Accountant only)' })
  createManualJournal(@Body() dto: CreateManualJournalDto, @CurrentAuth() auth: AuthContext) {
    return this.accounting.createManualJournal(dto, auth);
  }

  @Post('journals/:id/reverse')
  @RequirePermissions('accounting.journal.create')
  @ApiOperation({ summary: 'Create an immutable reversal draft for a posted journal' })
  reverseJournal(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: ReverseJournalDto, @CurrentAuth() auth: AuthContext) {
    return this.accounting.reverseJournal(id, dto.reason, auth);
  }

  @Post('journals/:id/post')
  @RequirePermissions('accounting.journal.post')
  @ApiOperation({ summary: 'Post a balanced manual journal in an open period (Admin/Accountant only)' })
  postJournal(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.accounting.postJournal(id, auth);
  }

  @Get('posting-rules')
  @RequirePermissions('accounting.view')
  @ApiOperation({ summary: 'List posting rules and their approval state' })
  postingRules(@CurrentAuth() auth: AuthContext) { return this.accounting.listPostingRules(auth); }

  @Post('posting-rules')
  @RequirePermissions('accounting.configure')
  @ApiOperation({ summary: 'Create a draft mapping; activating it records accountant approval' })
  createPostingRule(@Body() dto: CreatePostingRuleDto, @CurrentAuth() auth: AuthContext) {
    return this.accounting.createPostingRule(dto, auth);
  }

  @Post('posting-rules/:id/activate')
  @RequirePermissions('accounting.configure')
  @ApiOperation({ summary: 'Approve and activate an effective-dated posting rule' })
  activatePostingRule(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.accounting.activatePostingRule(id, auth);
  }

  @Post('events/:id/process')
  @RequirePermissions('accounting.journal.post')
  @ApiOperation({ summary: 'Process a pending event using an approved effective-dated rule; unmapped events remain pending' })
  processEvent(@Param('id', new ParseUUIDPipe()) id: string, @CurrentAuth() auth: AuthContext) {
    return this.accounting.processEvent(id, auth);
  }

  @Get('events/pending')
  @RequirePermissions('accounting.view')
  @ApiOperation({ summary: 'List pending or failed accounting events awaiting approved mappings' })
  pendingEvents(@CurrentAuth() auth: AuthContext) { return this.accounting.listPendingEvents(auth); }
}
