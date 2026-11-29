import * as fs from 'fs';
import * as path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const WEB_DIR = path.join(REPO_ROOT, 'apps', 'web');
const API_SRC = path.join(REPO_ROOT, 'apps', 'api', 'src');
const DOCS_DIR = path.join(REPO_ROOT, 'docs');

describe('Sunday Funday ERP — Design System V4 Dual-Theme & Feature Preservation Spec', () => {
  it('locks Warm Alabaster Paper (Light) + Obsidian Tonal Studio (Dark), Plus Jakarta Sans + Inter, Multi-Variant Ribbon BrandMark, and 8-Hub Preservation in docs/DESIGN_SYSTEM_V4_MASTER_LOCK.md', () => {
    const lockPath = path.join(DOCS_DIR, 'DESIGN_SYSTEM_V4_MASTER_LOCK.md');
    expect(fs.existsSync(lockPath)).toBe(true);
    const src = fs.readFileSync(lockPath, 'utf8');

    expect(src).toContain('#F8F7F4');
    expect(src).toContain('#F2F1ED');
    expect(src).toContain('#EAE8E2');
    expect(src).toContain('#14161A');
    expect(src).toContain('#15805B');
    expect(src).toContain('#C2412D');

    expect(src).toContain('#0A0B0E');
    expect(src).toContain('#0D0F13');
    expect(src).toContain('#12141A');
    expect(src).toContain('#1C1F27');
    expect(src).toContain('#F2F2EE');
    expect(src).toContain('#22C58B');
    expect(src).toContain('#E06C53');

    expect(src).toContain('Plus Jakarta Sans');
    expect(src).toContain('Inter');
    expect(src).toContain('Folded Kinetic Ribbon');
    expect(src).toContain('12-Month Rolling Debt Matrix');
    expect(src).toContain('Bun');
  });

  it('implements ThemeContext ("light" | "dark" | "system") persisted via "erp_theme" and dual-theme non-circular CSS tokens in globals.css + Plus Jakarta Sans/Inter in layout.tsx', () => {
    const themeCtxPath = path.join(WEB_DIR, 'context', 'ThemeContext.tsx');
    expect(fs.existsSync(themeCtxPath)).toBe(true);
    const themeCtx = fs.readFileSync(themeCtxPath, 'utf8');
    expect(themeCtx).toContain('export function ThemeProvider');
    expect(themeCtx).toContain('export function useTheme');
    expect(themeCtx).toContain('"erp_theme"');
    expect(themeCtx).toContain('data-theme');
    expect(themeCtx).toContain('prefers-color-scheme: dark');

    const globalsSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'globals.css'), 'utf8');
    expect(globalsSrc).toContain('[data-theme="light"]');
    expect(globalsSrc).toContain('[data-theme="dark"]');
    expect(globalsSrc).toContain('--erp-canvas: #f8f7f4');
    expect(globalsSrc).toContain('--erp-canvas: #0a0b0e');
    expect(globalsSrc).toContain('--erp-border-subtle: #1c1f27');
    expect(globalsSrc).toContain('@theme inline');
    expect(globalsSrc).toContain('.sf-ribbon-fold');

    const layoutSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'layout.tsx'), 'utf8');
    expect(layoutSrc).toContain('Plus_Jakarta_Sans');
    expect(layoutSrc).toContain('Inter');
    expect(layoutSrc).toContain('erp_theme');
  });

  it('implements multi-variant Folded Kinetic Ribbon "S" BrandMark ("mark" | "lockup" | "stamp" | "badge") with kinetic hover/loading polish', () => {
    const brandSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'primitives', 'BrandMark.tsx'),
      'utf8',
    );
    expect(brandSrc).toContain('"mark"');
    expect(brandSrc).toContain('"lockup"');
    expect(brandSrc).toContain('"stamp"');
    expect(brandSrc).toContain('"badge"');
    expect(brandSrc).toContain('sunday funday');
    expect(brandSrc).toContain('sf-ribbon-fold');
    expect(brandSrc).toContain('var(--erp-accent)');
  });

  it('mounts ThemeSwitcher in AppHeader & AccountDisplayPanel and upgrades /login to architectural dual-tone split without breaking auth selectors', () => {
    const switcherPath = path.join(WEB_DIR, 'components', 'shell', 'ThemeSwitcher.tsx');
    expect(fs.existsSync(switcherPath)).toBe(true);
    const switcherSrc = fs.readFileSync(switcherPath, 'utf8');
    expect(switcherSrc).toContain('useTheme');
    expect(switcherSrc).toContain('"light"');
    expect(switcherSrc).toContain('"dark"');
    expect(switcherSrc).toContain('"system"');

    const headerSrc = fs.readFileSync(path.join(WEB_DIR, 'components', 'shell', 'AppHeader.tsx'), 'utf8');
    expect(headerSrc).toContain('<ThemeSwitcher');

    const acctPanelSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'preferences', 'AccountDisplayPanel.tsx'),
      'utf8',
    );
    expect(acctPanelSrc).toContain('<ThemeSwitcher');
    expect(acctPanelSrc).toContain('variant="segmented"');

    const loginSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'login', 'page.tsx'), 'utf8');
    expect(loginSrc).toContain('lg:w-[52%]');
    expect(loginSrc).toContain('lg:w-[48%]');
    expect(loginSrc).toContain('#0d0f13');
    expect(loginSrc).toContain('name="username"');
    expect(loginSrc).toContain('/forgot-password');
    expect(loginSrc).toContain('handleDemoLogin');
  });

  it('upgrades Allocations segmented bar, Savings 3-column pocket cards, and Bills Payoff Cliff while preserving all 12-Month Matrix & interactive ERP features', () => {
    const allocChartSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'allocations', 'AllocationsDonutChart.tsx'),
      'utf8',
    );
    expect(allocChartSrc).toContain('data-testid="allocations-segmented-bar"');
    expect(allocChartSrc).toContain('usePrivacyMask');
    expect(allocChartSrc).toContain('isAmountsMasked');

    const pocketsSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'savings', 'SavingsPocketsCard.tsx'),
      'utf8',
    );
    expect(pocketsSrc).toContain('grid-cols-1 md:grid-cols-2 xl:grid-cols-3');
    expect(pocketsSrc).toContain('editingPocketId');

    const matrixSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'credit', 'matrix', 'LiabilityMatrixTable.tsx'),
      'utf8',
    );
    expect(matrixSrc).toContain('data-testid="bills-payoff-cliff"');
    expect(matrixSrc).toContain('InlineBulkBillCell');
    expect(matrixSrc).toContain('MatrixCellDrawer');
    expect(matrixSrc).toContain('SafeSpendSimulatorPanel');
    expect(matrixSrc).toContain('BridgeLoanModal');
  });

  it('enforces 100% font uniformity (zero stray font-serif fallback leaks across TSX) and Emil Kowalski tactile motion in globals.css', () => {
    const collectTsx = (dir: string): string[] => {
      const results: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...collectTsx(full));
        } else if (entry.name.endsWith('.tsx')) {
          results.push(full);
        }
      }
      return results;
    };

    const tsxFiles = [
      ...collectTsx(path.join(WEB_DIR, 'app')),
      ...collectTsx(path.join(WEB_DIR, 'components')),
    ];
    const offending = tsxFiles.filter((file) =>
      /\bfont-serif\b/.test(fs.readFileSync(file, 'utf8')),
    );
    expect(offending).toEqual([]);

    const globalsSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'globals.css'), 'utf8');
    expect(globalsSrc).toContain('--font-serif: var(--font-plus-jakarta-sans)');
    expect(globalsSrc).toContain('.erp-disclosure-body');
    expect(globalsSrc).toContain('scale(0.98)');
  });

  it('provides ProgressiveSection smart disclosure & architectural underline SubModuleNav across dense hubs', () => {
    const progPath = path.join(WEB_DIR, 'components', 'primitives', 'ProgressiveSection.tsx');
    expect(fs.existsSync(progPath)).toBe(true);
    const progSrc = fs.readFileSync(progPath, 'utf8');
    expect(progSrc).toContain('export function ProgressiveSection');
    expect(progSrc).toContain('aria-expanded');
    expect(progSrc).toContain('summary');
    expect(progSrc).toContain('defaultOpen');
    expect(progSrc).toContain('erp-disclosure-body');

    const subNavSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'primitives', 'SubModuleNav.tsx'),
      'utf8',
    );
    expect(subNavSrc).toContain('border-accent');
    expect(subNavSrc).toContain('aria-current');

    for (const relPath of [
      path.join('components', 'allocations', 'AllocationsClientView.tsx'),
      path.join('components', 'credit', 'CreditPageClient.tsx'),
      path.join('components', 'credit', 'CreditStudio.tsx'),
      path.join('components', 'savings', 'SavingsClientView.tsx'),
      path.join('components', 'overview', 'OverviewClientView.tsx'),
    ]) {
      const src = fs.readFileSync(path.join(WEB_DIR, relPath), 'utf8');
      expect(src).toContain('<ProgressiveSection');
    }
  });

  it('prevents empty ProgressiveSection disclosures, removes card-inside-card nesting on Credit limits, and uses interruptible grid-row collapse transitions', () => {
    const savingsView = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'savings', 'SavingsClientView.tsx'),
      'utf8',
    );
    expect(savingsView).toMatch(/studioConfig\?\.enableMultiWalletMirror[\s\S]{0,260}<ProgressiveSection/);

    const overviewView = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'overview', 'OverviewClientView.tsx'),
      'utf8',
    );
    expect(overviewView).toContain('useIntelligenceBundle');
    expect(overviewView).toMatch(/<ProgressiveSection[\s\S]{0,1400}<OverviewIntelligenceStrip/);

    const globalsSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'globals.css'), 'utf8');
    expect(globalsSrc).toContain('.erp-disclosure-grid');
    expect(globalsSrc).toContain('grid-template-rows');

    const progSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'primitives', 'ProgressiveSection.tsx'),
      'utf8',
    );
    expect(progSrc).toContain('erp-disclosure-grid');
    expect(progSrc).toContain('data-open');

    const creditPage = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'credit', 'CreditPageClient.tsx'),
      'utf8',
    );
    expect(creditPage).toMatch(/Credit & Debt Ceiling Control[\s\S]{0,1800}variant="hairline"/);
  });

  it('deduplicates bills-payoff-cliff in LiabilityMatrixTable and scopes route transition loading to the right workspace pane synced with Sidebar', () => {
    const matrixSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'credit', 'matrix', 'LiabilityMatrixTable.tsx'),
      'utf8',
    );
    const cliffMatches = matrixSrc.match(/data-testid="bills-payoff-cliff"/g) ?? [];
    expect(cliffMatches).toHaveLength(1);
    const cycleObligationMatches = matrixSrc.match(/Total cycle obligations \(/g) ?? [];
    expect(cycleObligationMatches).toHaveLength(1);

    expect(
      fs.existsSync(path.join(WEB_DIR, 'components', 'shell', 'TopProgressBar.tsx')),
    ).toBe(false);
    expect(
      fs.existsSync(path.join(WEB_DIR, 'context', 'NavigationContext.tsx')),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(WEB_DIR, 'components', 'shell', 'WorkspaceRouteOverlay.tsx')),
    ).toBe(true);

    const appShellSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'shell', 'AppShell.tsx'),
      'utf8',
    );
    expect(appShellSrc).not.toContain('TopProgressBar');
    expect(appShellSrc).toContain('NavigationProvider');
    expect(appShellSrc).toContain('WorkspaceRouteOverlay');

    const sidebarSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'shell', 'Sidebar.tsx'),
      'utf8',
    );
    expect(sidebarSrc).toContain('useNavigation');
    expect(sidebarSrc).toContain('pendingPath');
    expect(sidebarSrc).toContain('startNavigation');

    const globalsSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'globals.css'), 'utf8');
    expect(globalsSrc).toContain('.erp-route-overlay');
    expect(globalsSrc).toContain('erp-route-shuttle');
  });

  it('implements Option A sleek BrandMark wordmark, zero transition-all, responsive multi-device grids, and lazy Excel bundle imports', () => {
    const brandSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'primitives', 'BrandMark.tsx'),
      'utf8',
    );
    expect(brandSrc).toContain('brandName');
    expect(brandSrc).toContain('sf-wordmark-reveal');
    expect(brandSrc).toContain('sf-wordmark-dot');

    const globalsSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'globals.css'), 'utf8');
    expect(globalsSrc).toContain('@keyframes sf-wordmark-sweep');
    expect(globalsSrc).toContain('.sf-wordmark-reveal');

    const sidebarSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'shell', 'Sidebar.tsx'),
      'utf8',
    );
    expect(sidebarSrc).toContain('brandName={t("app.title")}');
    expect(sidebarSrc).toContain('loading={isNavigating}');

    const pageHeaderSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'primitives', 'PageHeader.tsx'),
      'utf8',
    );
    expect(pageHeaderSrc).toMatch(/lg:hidden[\s\S]{0,80}<BrandMark/);

    // Zero transition-all across apps/web components and app
    const collectTsx = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...collectTsx(full));
        else if (entry.name.endsWith('.tsx')) out.push(full);
      }
      return out;
    };
    const tsxFiles = [
      ...collectTsx(path.join(WEB_DIR, 'components')),
      ...collectTsx(path.join(WEB_DIR, 'app')),
    ];
    for (const file of tsxFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toContain('transition-all');
    }

    const savingsBalSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'savings', 'SavingsBalanceCard.tsx'),
      'utf8',
    );
    expect(savingsBalSrc).not.toContain('className="grid grid-cols-12');
    expect(savingsBalSrc).toContain('lg:grid-cols-12');

    const subsSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'subscriptions', 'SubscriptionsStudio.tsx'),
      'utf8',
    );
    expect(subsSrc).not.toContain('className="grid grid-cols-12');
    expect(subsSrc).toContain('lg:grid-cols-12');

    const savingsClientSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'savings', 'SavingsClientView.tsx'),
      'utf8',
    );
    const pocketsIdx = savingsClientSrc.indexOf('<SavingsPocketsCard');
    const splitIdx = savingsClientSrc.indexOf('xl:grid-cols-12');
    expect(pocketsIdx).toBeGreaterThan(-1);
    expect(splitIdx).toBeGreaterThan(-1);
    expect(pocketsIdx).toBeLessThan(splitIdx);

    const nextConfigSrc = fs.readFileSync(path.join(WEB_DIR, 'next.config.ts'), 'utf8');
    expect(nextConfigSrc).toContain('optimizePackageImports');
    expect(nextConfigSrc).toContain('lucide-react');

    const ledgerExcelSrc = fs.readFileSync(path.join(WEB_DIR, 'lib', 'exportLedgerExcel.ts'), 'utf8');
    expect(ledgerExcelSrc).not.toContain('import * as XLSX from "xlsx"');
    expect(ledgerExcelSrc).toContain('import("exceljs")');

    const reportExcelSrc = fs.readFileSync(path.join(WEB_DIR, 'lib', 'exportReportsExcel.ts'), 'utf8');
    expect(reportExcelSrc).toContain('import type ExcelJS from "exceljs"');
    expect(reportExcelSrc).toContain('import("exceljs")');
  });

  it('replaces grey skeleton loaders with BrandKineticLoader across refresh/login/pane states and adds smooth GPU animations to modals, drawers, and sections', () => {
    const loaderPath = path.join(WEB_DIR, 'components', 'primitives', 'BrandKineticLoader.tsx');
    expect(fs.existsSync(loaderPath)).toBe(true);
    const loaderSrc = fs.readFileSync(loaderPath, 'utf8');
    expect(loaderSrc).toContain('variant?: "splash" | "pane"');
    expect(loaderSrc).toContain('sf-loader-orbit');
    expect(loaderSrc).toContain('sf-loader-trace');
    expect(loaderSrc).toContain('sf-loader-bridge');
    expect(loaderSrc).toContain('sf-loader-node');

    const skeletonSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'primitives', 'WorkspaceSkeleton.tsx'),
      'utf8',
    );
    expect(skeletonSrc).toContain('BrandKineticLoader');
    expect(skeletonSrc).not.toContain('animate-pulse');

    const appShellSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'shell', 'AppShell.tsx'),
      'utf8',
    );
    expect(appShellSrc).toContain('<BrandKineticLoader');
    expect(appShellSrc).not.toContain('WorkspaceSkeleton');
    expect(appShellSrc).toContain('erp-backdrop-enter');
    expect(appShellSrc).toContain('erp-drawer-left-enter');

    const loginSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'login', 'page.tsx'), 'utf8');
    expect(loginSrc).toContain('<BrandKineticLoader');
    expect(loginSrc).not.toContain('>Loading...<');

    const overlaySrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'shell', 'WorkspaceRouteOverlay.tsx'),
      'utf8',
    );
    expect(overlaySrc).toContain('<BrandKineticLoader');

    const globalsSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'globals.css'), 'utf8');
    for (const token of [
      '@keyframes sf-loader-orbit',
      '@keyframes sf-loader-trace',
      '@keyframes sf-loader-bridge',
      '.erp-backdrop-enter',
      '.erp-modal-enter',
      '.erp-drawer-right-enter',
      '.erp-drawer-left-enter',
      '.erp-section-reveal',
      'dialog.erp-dialog[open]',
      'dialog.marquee-drawer[open]',
    ]) {
      expect(globalsSrc).toContain(token);
    }

    const motionTargets: Array<[string, string]> = [
      ['components/credit/matrix/BridgeLoanModal.tsx', 'erp-modal-enter'],
      ['components/overview/ClosePeriodModal.tsx', 'erp-modal-enter'],
      ['components/overview/BudgetRevisionModal.tsx', 'erp-modal-enter'],
      ['components/credit/matrix/MatrixCellDrawer.tsx', 'erp-drawer-right-enter'],
      ['components/reports/ReportDrillDownDrawer.tsx', 'erp-drawer-right-enter'],
      ['components/savings/SavingsBalanceCard.tsx', 'erp-section-reveal'],
      ['components/savings/ManualSavingsForm.tsx', 'erp-section-reveal'],
      ['components/credit/matrix/SafeSpendSimulatorPanel.tsx', 'erp-section-reveal'],
    ];
    for (const [relPath, cls] of motionTargets) {
      const src = fs.readFileSync(path.join(WEB_DIR, relPath), 'utf8');
      expect(src).toContain(cls);
    }
  });

  it('uses custom ErpRangeSlider across all hubs, enforces font-sans action buttons on Payday, and lays out Executive Reports with monotone cubic curves', () => {
    const sliderPath = path.join(WEB_DIR, 'components', 'primitives', 'ErpRangeSlider.tsx');
    expect(fs.existsSync(sliderPath)).toBe(true);
    const sliderSrc = fs.readFileSync(sliderPath, 'utf8');
    expect(sliderSrc).toContain('erp-range-input');

    const globalsSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'globals.css'), 'utf8');
    expect(globalsSrc).toContain('.erp-range-input');
    expect(globalsSrc).toContain('::-webkit-slider-thumb');

    for (const relPath of [
      'components/allocations/AllocationsClientView.tsx',
      'components/finance/PaydayTimelineSimulator.tsx',
      'components/scenarios/ScenarioLabClient.tsx',
    ]) {
      const src = fs.readFileSync(path.join(WEB_DIR, relPath), 'utf8');
      expect(src).not.toContain('type="range"');
      expect(src).toContain('<ErpRangeSlider');
    }

    const allocSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'allocations', 'AllocationsClientView.tsx'),
      'utf8',
    );
    expect(allocSrc).toContain('formatCurrencyInput');
    expect(allocSrc).toContain('parseCurrencyInput');
    expect(allocSrc).toContain('Loader2');

    const paydaySrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'payday', 'PaydayWizardClient.tsx'),
      'utf8',
    );
    expect(paydaySrc).toContain('Loader2');
    const buttonFontMonoMatches = paydaySrc.match(/<(button|Link)[\s\S]{0,260}font-mono/g) ?? [];
    expect(buttonFontMonoMatches).toHaveLength(0);

    const reportsSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'reports', 'ReportsClientView.tsx'),
      'utf8',
    );
    expect(reportsSrc).not.toMatch(/lg:col-span-7[\s\S]{0,180}<ReportsEquityChart/);
    expect(reportsSrc).toContain('transition-opacity');

    const equitySrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'reports', 'ReportsEquityChart.tsx'),
      'utf8',
    );
    expect(equitySrc).toContain('buildMonotoneCubicPath');
    expect(equitySrc).not.toContain('fill-white');
    expect(equitySrc).not.toContain('rgba(255,255,255,0.06)');

    const breakdownSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'reports', 'ReportsSpendingBreakdown.tsx'),
      'utf8',
    );
    expect(breakdownSrc).toContain('erp-card');
    expect(breakdownSrc).toContain('whitespace-nowrap');
  });

  it('enforces viewport-clamped responsive modals, formatted IDR modal inputs, and permanent erp:visual:qa script', () => {
    const closeSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'overview', 'ClosePeriodModal.tsx'),
      'utf8',
    );
    expect(closeSrc).toContain('max-h-[85dvh]');
    expect(closeSrc).toContain('overflow-y-auto');
    expect(closeSrc).toContain('formatCurrencyInput');
    expect(closeSrc).toContain('Loader2');
    expect(closeSrc).not.toContain('type="number"');

    for (const relPath of [
      'components/overview/BudgetRevisionModal.tsx',
      'components/finance/CashReconciliationModal.tsx',
    ]) {
      const src = fs.readFileSync(path.join(WEB_DIR, relPath), 'utf8');
      expect(src).toContain('max-h-[86dvh]');
      expect(src).toContain('overflow-y-auto');
      expect(src).toContain('formatCurrencyInput');
      expect(src).not.toContain('type="number"');
    }

    for (const relPath of [
      'components/overview/CoreSavingsCard.tsx',
      'components/savings/SavingsAccumulationTable.tsx',
      'components/savings/SavingsGoalsCard.tsx',
      'components/wishlist/ConvertToContractModal.tsx',
      'components/ledger/LedgerClientView.tsx',
      'components/preferences/SyncCurrentPeriodCard.tsx',
      'components/shell/CustomRuleRequestModal.tsx',
      'components/shell/VerifyPasswordModal.tsx',
      'components/credit/matrix/BridgeLoanModal.tsx',
    ]) {
      const src = fs.readFileSync(path.join(WEB_DIR, relPath), 'utf8');
      expect(src).toMatch(/max-h-\[\d+dvh\]|max-h-\[9\dvh\]/);
      expect(src).toContain('overflow-y-auto');
    }

    const verifyPwdSrc = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'shell', 'VerifyPasswordModal.tsx'),
      'utf8',
    );
    expect(verifyPwdSrc).not.toContain('font-mono text-emerald-400');

    const rootPkg = JSON.parse(
      fs.readFileSync(path.resolve(WEB_DIR, '..', '..', 'package.json'), 'utf8'),
    );
    expect(rootPkg.scripts?.['erp:visual:qa']).toBeTruthy();
    expect(
      fs.existsSync(path.resolve(WEB_DIR, '..', '..', 'scripts', 'erp-visual-qa.ts')),
    ).toBe(true);
  });

  it('enforces Sprint 0 hardening: ExcelJS-only ledger export, zero hardcoded owner passwords in scripts, persistent Go worker, and SESSION_HANDOFF doc', () => {
    const repoRoot = path.resolve(WEB_DIR, '..', '..');

    const webPkg = JSON.parse(fs.readFileSync(path.join(WEB_DIR, 'package.json'), 'utf8'));
    expect(webPkg.dependencies?.xlsx).toBeUndefined();
    expect(webPkg.dependencies?.exceljs).toBeTruthy();

    const exportLedgerSrc = fs.readFileSync(path.join(WEB_DIR, 'lib', 'exportLedgerExcel.ts'), 'utf8');
    expect(exportLedgerSrc).toContain('import("exceljs")');
    expect(exportLedgerSrc).not.toContain('import("xlsx")');
    expect(exportLedgerSrc).toMatch(/neutralizeSpreadsheetCell|sanitizeCell/);

    const goBridgeSrc = fs.readFileSync(
      path.join(API_SRC, 'calculator', 'go-bridge.service.ts'),
      'utf8',
    );
    expect(goBridgeSrc).toContain('OnModuleDestroy');
    expect(goBridgeSrc).toContain("'-cmd', 'worker'");
    expect(goBridgeSrc).toContain('runDoctorAudit');

    const auditCtrlSrc = fs.readFileSync(
      path.join(API_SRC, 'audit', 'audit.controller.ts'),
      'utf8',
    );
    expect(auditCtrlSrc).toContain("@Get('integrity')");

    const scriptsDir = path.join(repoRoot, 'scripts');
    for (const file of fs.readdirSync(scriptsDir).filter((f) => f.endsWith('.ts'))) {
      const content = fs.readFileSync(path.join(scriptsDir, file), 'utf8');
      expect(content).not.toContain('Djakarta2026Nov');
      expect(content).not.toContain('SuperAdmin#2026!');
    }

    const rootPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
    for (const key of ['dev:web:bun', 'build:web:bun', 'erp:verify', 'erp:bounty', 'erp:ux:e2e']) {
      expect(rootPkg.scripts?.[key]).toBeTruthy();
    }

    expect(
      fs.existsSync(path.join(repoRoot, 'docs', 'SESSION_HANDOFF_AND_ROADMAP.md')),
    ).toBe(true);
  });

  it('removes CLAUDE.md and enforces font-sans across all <select>, <label>, and PayrollArchetypeSelector controls repo-wide', () => {
    expect(fs.existsSync(path.join(REPO_ROOT, 'CLAUDE.md'))).toBe(false);

    const extractOpeningTags = (src: string, tagName: string): string[] => {
      const tags: string[] = [];
      const token = `<${tagName}`;
      let idx = 0;
      while ((idx = src.indexOf(token, idx)) !== -1) {
        const nextChar = src[idx + token.length];
        if (nextChar && !/[\s>]/.test(nextChar)) {
          idx += token.length;
          continue;
        }
        let braceDepth = 0;
        let end = idx + token.length;
        while (end < src.length) {
          const ch = src[end];
          if (ch === '{') braceDepth++;
          else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
          else if (ch === '>' && braceDepth === 0) break;
          end++;
        }
        tags.push(src.slice(idx, end + 1));
        idx = end + 1;
      }
      return tags;
    };

    const walkTsx = (dir: string, out: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkTsx(full, out);
        else if (entry.name.endsWith('.tsx')) out.push(full);
      }
      return out;
    };

    const tsxFiles = [
      ...walkTsx(path.join(WEB_DIR, 'components')),
      ...walkTsx(path.join(WEB_DIR, 'app')),
    ];
    for (const f of tsxFiles) {
      const src = fs.readFileSync(f, 'utf8');
      for (const tag of extractOpeningTags(src, 'select')) {
        expect({ file: path.relative(WEB_DIR, f), tag }).toEqual(
          expect.objectContaining({ tag: expect.not.stringContaining('font-mono') }),
        );
      }
      for (const tag of extractOpeningTags(src, 'label')) {
        expect({ file: path.relative(WEB_DIR, f), tag }).toEqual(
          expect.objectContaining({ tag: expect.not.stringContaining('font-mono') }),
        );
      }
    }

    const payrollSel = fs.readFileSync(
      path.join(WEB_DIR, 'components', 'payroll', 'PayrollArchetypeSelector.tsx'),
      'utf8',
    );
    expect(payrollSel).toContain('formatCurrencyInput');
    expect(payrollSel).toContain('parseCurrencyInput');
    expect(payrollSel).toContain('Loader2');
    expect(payrollSel).not.toContain('type="number"');
    expect(payrollSel).not.toContain('+ INCOME STREAM');
    expect(payrollSel).not.toContain('Modular Income Engine</span>');
  });

  it('portals drawers and modals to document.body above AppHeader (z-[60]) and avoids backwards-trapping transforms on tab panels', () => {
    const portalPath = path.join(WEB_DIR, 'components', 'primitives', 'OverlayPortal.tsx');
    expect(fs.existsSync(portalPath)).toBe(true);
    const portalSrc = fs.readFileSync(portalPath, 'utf8');
    expect(portalSrc).toContain('export function OverlayPortal');
    expect(portalSrc).toContain('createPortal');
    expect(portalSrc).toContain('document.body');

    const globalsSrc = fs.readFileSync(path.join(WEB_DIR, 'app', 'globals.css'), 'utf8');
    expect(globalsSrc).toMatch(/\.erp-tab-panel-enter\s*\{[^}]*animation:\s*erp-tab-fade\s+160ms\s+var\(--ease-out-quint\)\s+backwards;/);

    for (const relDrawer of [
      path.join('components', 'credit', 'matrix', 'MatrixCellDrawer.tsx'),
      path.join('components', 'reports', 'ReportDrillDownDrawer.tsx'),
    ]) {
      const src = fs.readFileSync(path.join(WEB_DIR, relDrawer), 'utf8');
      expect(src).toContain('<OverlayPortal>');
      expect(src).toContain('z-[60]');
      expect(src).toContain('h-[100dvh]');
      expect(src).toContain('shrink-0');
      expect(src).toContain('min-h-0');
      expect(src).toContain('Escape');
    }

    for (const relModal of [
      path.join('components', 'credit', 'matrix', 'BridgeLoanModal.tsx'),
      path.join('components', 'overview', 'BudgetRevisionModal.tsx'),
      path.join('components', 'overview', 'ClosePeriodModal.tsx'),
      path.join('components', 'finance', 'CashReconciliationModal.tsx'),
      path.join('components', 'shell', 'GlobalSearchModal.tsx'),
      path.join('components', 'shell', 'MonthYearSwitcher.tsx'),
    ]) {
      const src = fs.readFileSync(path.join(WEB_DIR, relModal), 'utf8');
      expect(src).toContain('<OverlayPortal>');
      expect(src).toContain('z-[60]');
    }
  });
});
