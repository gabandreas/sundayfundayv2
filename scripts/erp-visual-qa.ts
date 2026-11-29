import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import puppeteer from 'puppeteer-core';
import { getUser1Password } from './_env-auth';

const WEB_URL = process.env.ERP_WEB_URL || 'http://localhost:3000';
const API_URL = process.env.ERP_API_URL || 'http://localhost:3001';
const OUT_DIR = process.env.ERP_VISUAL_QA_DIR
  ? path.resolve(process.env.ERP_VISUAL_QA_DIR)
  : path.resolve(process.cwd(), 'tmp', 'visual-qa');

function resolveBrowserExecutable(): string {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean) as string[];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No local Chrome or Edge binary found');
}

async function loginApi() {
  const res = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'cheeseburger',
      password: getUser1Password(),
    }),
  });
  const body: any = await res.json();
  assert.equal(res.status, 200, `Login failed: ${JSON.stringify(body)}`);
  return { token: body.accessToken as string, user: body.user };
}

async function captureScreen(
  page: any,
  opts: {
    name: string;
    route: string;
    theme: 'light' | 'dark';
    width: number;
    height: number;
    waitMs?: number;
  },
) {
  await page.setViewport({ width: opts.width, height: opts.height });
  await page.evaluate((theme: string) => {
    localStorage.setItem('erp_theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
  }, opts.theme);

  await page.goto(`${WEB_URL}${opts.route}`, {
    waitUntil: 'networkidle2',
    timeout: 45000,
  });

  // Ensure React theme hydrates identically to requested theme
  await page.evaluate((theme: string) => {
    localStorage.setItem('erp_theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
  }, opts.theme);

  await new Promise((r) => setTimeout(r, opts.waitMs ?? 900));

  const metrics = await page.evaluate(() => ({
    dataTheme: document.documentElement.getAttribute('data-theme'),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    bodyColor: getComputedStyle(document.body).color,
    pathname: window.location.pathname,
  }));

  assert.equal(
    metrics.dataTheme,
    opts.theme,
    `Theme mismatch on ${opts.name}: expected ${opts.theme}, got ${metrics.dataTheme}`,
  );
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + 2,
    `Horizontal overflow on ${opts.name}: scrollWidth=${metrics.scrollWidth} innerWidth=${metrics.innerWidth}`,
  );

  const filePath = path.join(OUT_DIR, `${opts.name}.png`);
  await page.screenshot({ path: filePath, fullPage: false });
  console.log(
    `[CAPTURED] ${opts.name}.png | theme=${metrics.dataTheme} | ${metrics.scrollWidth}/${metrics.innerWidth}px | bg=${metrics.bodyBg}`,
  );
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const auth = await loginApi();
  const executablePath = resolveBrowserExecutable();
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
    defaultViewport: { width: 1440, height: 900 },
  });

  try {
    const page = await browser.newPage();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(String(err?.message ?? err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!txt.includes('favicon')) consoleErrors.push(txt);
      }
    });

    // 1. Login Split Screen (no auth cookies yet)
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(`${WEB_URL}/login`, { waitUntil: 'networkidle2', timeout: 45000 });
    await page.evaluate(() => {
      localStorage.setItem('erp_theme', 'light');
      document.documentElement.setAttribute('data-theme', 'light');
    });
    await new Promise((r) => setTimeout(r, 700));
    await page.screenshot({ path: path.join(OUT_DIR, '01_login_split.png') });
    console.log('[CAPTURED] 01_login_split.png');

    // Seed read-only session
    await page.evaluate(
      (token: string, user: any) => {
        const serialized = JSON.stringify(user);
        localStorage.setItem('erp_auth_token', token);
        localStorage.setItem('erp_auth_user', serialized);
        localStorage.setItem('erp_locale', 'en');
        sessionStorage.setItem('erp_auth_token', token);
        sessionStorage.setItem('erp_auth_user', serialized);
        document.cookie = `erp_user_id=${user.id}; path=/; max-age=604800; SameSite=Lax`;
        document.cookie = `erp_auth_token=${encodeURIComponent(token)}; path=/; max-age=604800; SameSite=Lax`;
      },
      auth.token,
      auth.user,
    );

    // Wait for Privacy Mask button and click to unmask live figures
    await page.goto(`${WEB_URL}/?month=12&year=2026`, {
      waitUntil: 'networkidle2',
      timeout: 45000,
    });
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Balances hidden'),
      );
      if (btn) (btn as HTMLButtonElement).click();
    });
    await new Promise((r) => setTimeout(r, 500));

    await captureScreen(page, {
      name: '02_overview_dark',
      route: '/?month=12&year=2026',
      theme: 'dark',
      width: 1440,
      height: 900,
    });
    await captureScreen(page, {
      name: '03_overview_light',
      route: '/?month=12&year=2026',
      theme: 'light',
      width: 1440,
      height: 900,
    });
    await captureScreen(page, {
      name: '04_allocations_dark',
      route: '/allocations?month=12&year=2026',
      theme: 'dark',
      width: 1440,
      height: 900,
    });
    await captureScreen(page, {
      name: '05_savings_light',
      route: '/savings?month=12&year=2026',
      theme: 'light',
      width: 1440,
      height: 900,
    });
    await captureScreen(page, {
      name: '06_credit_dark',
      route: '/credit?month=12&year=2026',
      theme: 'dark',
      width: 1440,
      height: 900,
    });
    await captureScreen(page, {
      name: '07_credit_light',
      route: '/credit?month=12&year=2026',
      theme: 'light',
      width: 1440,
      height: 900,
    });
    await captureScreen(page, {
      name: '08_preferences_light',
      route: '/preferences?month=12&year=2026',
      theme: 'light',
      width: 1440,
      height: 900,
    });
    await captureScreen(page, {
      name: '09_overview_mobile_light',
      route: '/?month=12&year=2026',
      theme: 'light',
      width: 390,
      height: 844,
    });
    await captureScreen(page, {
      name: '10_credit_mobile_dark',
      route: '/credit?month=12&year=2026',
      theme: 'dark',
      width: 390,
      height: 844,
    });
    await captureScreen(page, {
      name: '11_savings_mobile_dark_375',
      route: '/savings?month=12&year=2026',
      theme: 'dark',
      width: 375,
      height: 812,
    });
    await captureScreen(page, {
      name: '12_overview_tablet_light_768',
      route: '/?month=12&year=2026',
      theme: 'light',
      width: 768,
      height: 1024,
    });
    await captureScreen(page, {
      name: '13_savings_laptop_light_1280',
      route: '/savings?month=12&year=2026',
      theme: 'light',
      width: 1280,
      height: 800,
    });

    // Live Disclosure Integrity Sweep: expand every ProgressiveSection across 4 hubs
    // and assert 0 empty disclosures (height > 40px, meaningful innerText > 15 chars)
    await page.setViewport({ width: 1440, height: 900 });
    for (const sweepRoute of [
      '/?month=12&year=2026',
      '/allocations?month=12&year=2026',
      '/credit?month=12&year=2026',
      '/savings?month=12&year=2026',
    ]) {
      await page.goto(`${WEB_URL}${sweepRoute}`, {
        waitUntil: 'networkidle2',
        timeout: 45000,
      });
      await new Promise((r) => setTimeout(r, 700));
      const buttons = await page.$$('button[aria-expanded][aria-controls]');
      let verifiedCount = 0;
      for (const btn of buttons) {
        const isExpanded = await btn.evaluate((el: Element) => el.getAttribute('aria-expanded'));
        if (isExpanded === 'false') {
          await btn.click();
          await new Promise((r) => setTimeout(r, 280));
        }
        const panelState = await btn.evaluate((el: Element) => {
          const ctrlId = el.getAttribute('aria-controls');
          const panel = ctrlId ? document.getElementById(ctrlId) : null;
          if (!panel) return { found: false, height: 0, textLen: 0, title: el.textContent || '' };
          return {
            found: true,
            height: panel.getBoundingClientRect().height,
            textLen: (panel.textContent || '').trim().length,
            title: (el.textContent || '').slice(0, 60),
          };
        });
        assert.ok(panelState.found, `Missing panel on ${sweepRoute}: ${panelState.title}`);
        assert.ok(
          panelState.height > 40 && panelState.textLen > 15,
          `Empty ProgressiveSection on ${sweepRoute} (${panelState.title}): height=${panelState.height}, textLen=${panelState.textLen}`,
        );
        verifiedCount++;
      }
      console.log(`[DISCLOSURE SWEEP PASS] ${sweepRoute} -> ${verifiedCount} section(s) non-empty`);
    }

    // Verify Bills hero/cliff deduplication (exactly 1 cliff & 1 Total cycle obligations heading)
    await page.goto(`${WEB_URL}/credit?month=12&year=2026`, {
      waitUntil: 'networkidle2',
      timeout: 45000,
    });
    await new Promise((r) => setTimeout(r, 700));
    const billsAudit = await page.evaluate(() => {
      const cliffs = document.querySelectorAll('[data-testid="bills-payoff-cliff"]').length;
      const bodyText = document.body.innerText || '';
      const totalCycleMatches = bodyText.match(/Total cycle obligations \(/g) ?? [];
      return { cliffs, totalCycleCount: totalCycleMatches.length };
    });
    assert.equal(billsAudit.cliffs, 1, `Expected 1 bills-payoff-cliff, got ${billsAudit.cliffs}`);
    assert.equal(
      billsAudit.totalCycleCount,
      1,
      `Expected 1 "Total cycle obligations" card, got ${billsAudit.totalCycleCount}`,
    );
    console.log('[BILLS DEDUPE PASS] 1 cliff + 1 Total cycle obligations verified');

    // Verify MatrixCellDrawer opens cleanly above AppHeader (OverlayPortal z-[60]) and closes via Escape
    const clickedCell = await page.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('table button, table td[role="button"], table td button'));
      const ccCell = cells.find((el) => /card items|Rp\s*704\.196/i.test(el.textContent || ''));
      if (ccCell) {
        (ccCell as HTMLElement).click();
        return true;
      }
      // Fallback: click Credit Card row cell button in matrix table
      const tr = Array.from(document.querySelectorAll('table tbody tr')).find((r) =>
        /Credit Card/i.test(r.textContent || ''),
      );
      const btn = tr?.querySelector('button');
      if (btn) {
        (btn as HTMLElement).click();
        return true;
      }
      return false;
    });
    assert.ok(clickedCell, 'Expected clickable Credit Card cell in LiabilityMatrixTable on /credit?month=12&year=2026');
    await page.waitForSelector('aside.erp-drawer-right-enter', { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 300));
    const drawerLayerCheck = await page.evaluate(() => {
      const drawer = document.querySelector('aside.erp-drawer-right-enter') as HTMLElement | null;
      if (!drawer) return null;
      const rect = drawer.getBoundingClientRect();
      const closeBtn = drawer.querySelector('button[aria-label]') as HTMLElement | null;
      const btnRect = closeBtn?.getBoundingClientRect();
      const hitEl = btnRect
        ? document.elementFromPoint(btnRect.left + btnRect.width / 2, btnRect.top + btnRect.height / 2)
        : null;
      const hitInsideDrawer = Boolean(hitEl && drawer.contains(hitEl));
      const hitHeader = Boolean(hitEl && hitEl.closest('header'));
      return {
        top: rect.top,
        height: rect.height,
        innerHeight: window.innerHeight,
        hitInsideDrawer,
        hitHeader,
      };
    });
    assert.ok(drawerLayerCheck, 'MatrixCellDrawer aside not found');
    assert.ok(
      drawerLayerCheck!.top >= 0 && drawerLayerCheck!.top <= 2,
      `MatrixCellDrawer top expected 0..2, got ${drawerLayerCheck!.top}`,
    );
    assert.ok(
      drawerLayerCheck!.height <= drawerLayerCheck!.innerHeight + 2,
      `MatrixCellDrawer height (${drawerLayerCheck!.height}) exceeds viewport (${drawerLayerCheck!.innerHeight})`,
    );
    assert.ok(
      drawerLayerCheck!.hitInsideDrawer && !drawerLayerCheck!.hitHeader,
      'MatrixCellDrawer close button must hit drawer and NOT AppHeader',
    );
    await page.keyboard.press('Escape');
    await page.waitForFunction(
      () => !document.querySelector('aside.erp-drawer-right-enter'),
      { timeout: 5000 },
    );
    console.log('[DRAWER LAYER PASS] MatrixCellDrawer above AppHeader + Escape close verified');

    // Verify right-pane route loading overlay + immediate Sidebar aria-current sync
    const savingsLink = await page.$('aside nav a[href^="/savings"]');
    assert.ok(savingsLink, 'Sidebar link for /savings not found');
    const preTransition = await page.evaluate(() => {
      const overlay = document.querySelector('[data-testid="workspace-route-overlay"]');
      const aside = document.querySelector('aside.erp-sidebar-rail');
      return {
        hasOverlay: Boolean(overlay),
        initialActive: overlay?.getAttribute('data-active'),
        asideRight: aside?.getBoundingClientRect().right ?? 0,
        overlayLeft: overlay?.getBoundingClientRect().left ?? -1,
      };
    });
    assert.ok(preTransition.hasOverlay, 'WorkspaceRouteOverlay not mounted');
    assert.equal(preTransition.initialActive, 'false', 'Overlay should initially be inactive');
    assert.ok(
      preTransition.overlayLeft >= preTransition.asideRight - 1,
      `Overlay (${preTransition.overlayLeft}) must stay strictly right of Sidebar (${preTransition.asideRight})`,
    );

    // Observe real DOM transition via MutationObserver before clicking (avoids CDP click vs rAF race)
    await page.evaluate(() => {
      const overlay = document.querySelector('[data-testid="workspace-route-overlay"]');
      const link = document.querySelector('aside nav a[href^="/savings"]');
      (window as any).__routeObs = { sawActive: false, savingsCurrent: null as string | null };
      if (!overlay || !link) return;
      const obs = new MutationObserver(() => {
        if (overlay.getAttribute('data-active') === 'true') {
          (window as any).__routeObs.sawActive = true;
          (window as any).__routeObs.savingsCurrent = link.getAttribute('aria-current');
        }
      });
      obs.observe(overlay, { attributes: true, attributeFilter: ['data-active'] });
      obs.observe(link, { attributes: true, attributeFilter: ['aria-current'] });
      (window as any).__stopRouteObs = () => obs.disconnect();
    });
    await savingsLink.click();
    await page.waitForFunction(() => window.location.pathname === '/savings', { timeout: 15000 });
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-testid="workspace-route-overlay"]')
          ?.getAttribute('data-active') === 'false',
      { timeout: 5000 },
    );
    const activeDuringTransition = await page.evaluate(() => {
      (window as any).__stopRouteObs?.();
      return (window as any).__routeObs as { sawActive: boolean; savingsCurrent: string | null };
    });
    assert.ok(activeDuringTransition.sawActive, 'Expected right-pane overlay to activate on navigation');
    assert.equal(
      activeDuringTransition.savingsCurrent,
      'page',
      'Expected Sidebar /savings pill to become active immediately on click',
    );
    console.log('[ROUTE OVERLAY PASS] Right-pane overlay & Sidebar aria-current sync verified');

    // 6-Viewport Responsive Overflow Sweep + Desktop Brand Signature + Savings Pocket Truncation Audit
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 375, height: 812 },
    ];
    const sweepRoutes = [
      '/?month=12&year=2026',
      '/credit?month=12&year=2026',
      '/allocations?month=12&year=2026',
      '/savings?month=12&year=2026',
      '/payday-wizard?month=12&year=2026',
      '/reports?month=12&year=2026',
      '/preferences?month=12&year=2026',
    ];
    for (const vp of viewports) {
      await page.setViewport(vp);
      for (const route of sweepRoutes) {
        await page.goto(`${WEB_URL}${route}`, {
          waitUntil: 'networkidle2',
          timeout: 45000,
        });
        await new Promise((r) => setTimeout(r, 450));
        const layoutAudit = await page.evaluate(() => {
          const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
          const hasWordmark = Boolean(document.querySelector('aside .sf-wordmark-reveal'));
          const mainBrandEl = document.querySelector('main h1')?.previousElementSibling as HTMLElement | null;
          const mainBrandRect = mainBrandEl ? mainBrandEl.getBoundingClientRect() : null;
          const mainBrandWidth = mainBrandRect ? mainBrandRect.width : 0;

          const clippedPocketTitles: string[] = [];
          for (const input of Array.from(document.querySelectorAll('input'))) {
            const val = (input as HTMLInputElement).value;
            if (val === 'Emergency Fund' || val === 'Annual & Sinking Reserve') {
              if (input.scrollWidth > input.clientWidth + 2) {
                clippedPocketTitles.push(`${val}:${input.scrollWidth}>${input.clientWidth}`);
              }
            }
          }
          return {
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            overflow,
            hasWordmark,
            mainBrandWidth,
            clippedPocketTitles,
          };
        });
        assert.ok(
          !layoutAudit.overflow,
          `Horizontal overflow at ${vp.width}x${vp.height} on ${route}: scrollWidth=${layoutAudit.scrollWidth}, innerWidth=${layoutAudit.innerWidth}`,
        );
        if (vp.width >= 1024) {
          assert.ok(layoutAudit.hasWordmark, `Missing Sidebar Option A wordmark at ${vp.width}x${vp.height}`);
          assert.equal(
            layoutAudit.mainBrandWidth,
            0,
            `Duplicate PageHeader BrandMark visible at ${vp.width}x${vp.height} on ${route}`,
          );
        }
        if (route.startsWith('/savings') && vp.width >= 1280) {
          assert.equal(
            layoutAudit.clippedPocketTitles.length,
            0,
            `Truncated pocket title at ${vp.width}x${vp.height}: ${layoutAudit.clippedPocketTitles.join(', ')}`,
          );
        }
      }
      console.log(`[RESPONSIVE PASS] ${vp.width}x${vp.height} across 7 hubs -> 0 overflow`);
    }

    // Motion & Kinetic Brand Loader Verification (Safe-Spend Simulator reveal, Bridge Loan modal, Marquee drawer)
    await page.setViewport({ width: 1440, height: 900 });
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await page.goto(`${WEB_URL}/credit?month=12&year=2026`, {
      waitUntil: 'networkidle2',
      timeout: 45000,
    });
    await new Promise((r) => setTimeout(r, 600));

    // Assert WorkspaceRouteOverlay includes BrandKineticLoader orbit
    const hasKineticOverlay = await page.evaluate(() => {
      const ov = document.querySelector('[data-testid="workspace-route-overlay"]');
      return Boolean(ov?.querySelector('.sf-loader-orbit'));
    });
    assert.ok(hasKineticOverlay, 'Expected BrandKineticLoader inside WorkspaceRouteOverlay');

    // Click Safe-Spend Simulator button -> expect .erp-section-reveal
    const clickedSim = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Safe-Spend Simulator'),
      );
      if (!btn) return false;
      btn.click();
      return true;
    });
    assert.ok(clickedSim, 'Safe-Spend Simulator button not found');
    await new Promise((r) => setTimeout(r, 250));
    const hasSimReveal = await page.evaluate(() => Boolean(document.querySelector('.erp-section-reveal')));
    assert.ok(hasSimReveal, 'Expected .erp-section-reveal on Safe-Spend Simulator panel');

    // Click Record Bridge Loan -> expect .erp-modal-enter & capture 14_bridge_modal_dark.png
    const clickedBridge = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Record Bridge Loan'),
      );
      if (!btn) return false;
      btn.click();
      return true;
    });
    assert.ok(clickedBridge, 'Record Bridge Loan button not found');
    await new Promise((r) => setTimeout(r, 250));
    const hasModalEnter = await page.evaluate(() => Boolean(document.querySelector('.erp-modal-enter')));
    assert.ok(hasModalEnter, 'Expected .erp-modal-enter on Bridge Loan modal');
    await page.screenshot({ path: path.join(OUT_DIR, '14_bridge_modal_dark.png'), fullPage: false });

    // Close Bridge Loan modal & open Marquee drawer -> expect dialog.marquee-drawer[open]
    await page.click('button[aria-label="Close modal"]');
    await new Promise((r) => setTimeout(r, 150));
    await page.click('[data-testid="marquee-floating-launcher"]');
    await new Promise((r) => setTimeout(r, 320));
    const marqueeOpen = await page.evaluate(() => {
      const dlg = document.querySelector('dialog.marquee-drawer');
      return Boolean(dlg && dlg.hasAttribute('open'));
    });
    assert.ok(marqueeOpen, 'Expected dialog.marquee-drawer[open]');
    console.log('[MOTION PASS] BrandKineticLoader + inline reveal + modal enter + Marquee drawer verified');

    // Close Marquee drawer then verify Executive Reports + Payday + Custom Range Sliders
    await page.keyboard.press('Escape');
    await new Promise((r) => setTimeout(r, 150));

    // 15 & 16: Executive Reports (Dark + Light), cubic Bezier check, full-width curve & untruncated labels
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(`${WEB_URL}/reports?month=12&year=2026`, {
      waitUntil: 'networkidle2',
      timeout: 45000,
    });
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await new Promise((r) => setTimeout(r, 500));
    const reportsAudit = await page.evaluate(() => {
      const svgPathEls = Array.from(document.querySelectorAll('svg path'));
      const bezierPathEl = svgPathEls.find((p) => / C-?\d/.test(p.getAttribute('d') || ''));
      const hasBezierCurve = Boolean(bezierPathEl);
      const billsLabel = Array.from(document.querySelectorAll('span')).find(
        (el) => (el.textContent || '').trim() === 'Bills & Debt Obligations',
      );
      const billsUntruncated = billsLabel ? billsLabel.scrollWidth <= billsLabel.clientWidth + 2 : false;
      const chartCard = bezierPathEl?.closest('.erp-card') || null;
      const breakdownHeading = Array.from(document.querySelectorAll('h3')).find((h) =>
        (h.textContent || '').includes('Where Your Money Went'),
      );
      const breakdownCard = breakdownHeading?.closest('.erp-card') || null;
      chartCard?.scrollIntoView({ block: 'start' });
      const isStackedBelow =
        chartCard && breakdownCard
          ? breakdownCard.getBoundingClientRect().top >= chartCard.getBoundingClientRect().bottom - 2
          : false;
      return { hasBezierCurve, billsUntruncated, isStackedBelow };
    });
    assert.ok(reportsAudit.hasBezierCurve, 'Expected smooth monotone cubic Bezier SVG path (" C ") on ReportsEquityChart');
    assert.ok(reportsAudit.billsUntruncated, 'Expected "Bills & Debt Obligations" label untruncated on Reports');
    assert.ok(reportsAudit.isStackedBelow, 'Expected Where Your Money Went card stacked cleanly below full-width Equity Chart');
    await page.screenshot({ path: path.join(OUT_DIR, '15_reports_dark.png'), fullPage: false });

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(OUT_DIR, '16_reports_light.png'), fullPage: false });
    console.log('[REPORTS PASS] Monotone cubic Bezier curves + stacked executive layout verified (dark + light)');

    // 17: Income & Payday typography & action button uniformity
    await page.goto(`${WEB_URL}/payday-wizard?month=12&year=2026`, {
      waitUntil: 'networkidle2',
      timeout: 45000,
    });
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await new Promise((r) => setTimeout(r, 500));
    const paydayAudit = await page.evaluate(() => {
      const targetTexts = ['Settle All', 'Confirm Savings Deposit', 'Recalculate', 'Edit Payroll'];
      const matches = Array.from(document.querySelectorAll('button, a')).filter((el) =>
        targetTexts.some((txt) => (el.textContent || '').includes(txt)),
      );
      const monoButtons = matches
        .filter((el) => el.className.includes('font-mono'))
        .map((el) => (el.textContent || '').trim());
      matches[0]?.scrollIntoView({ block: 'center' });
      return { checkedCount: matches.length, monoButtons };
    });
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(paydayAudit.checkedCount >= 3, `Expected Payday action controls, found ${paydayAudit.checkedCount}`);
    assert.equal(
      paydayAudit.monoButtons.length,
      0,
      `Found non-uniform font-mono Payday buttons: ${paydayAudit.monoButtons.join(', ')}`,
    );
    await page.screenshot({ path: path.join(OUT_DIR, '17_payday_dark.png'), fullPage: false });
    console.log('[PAYDAY PASS] Uniform font-sans action buttons verified');

    // 18: Interactive Living Quota Planner custom ErpRangeSlider + formatted Rp input on /allocations
    await page.goto(`${WEB_URL}/allocations?month=12&year=2026`, {
      waitUntil: 'networkidle2',
      timeout: 45000,
    });
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await new Promise((r) => setTimeout(r, 500));
    await page.evaluate(() => {
      const trigger = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Interactive Living Quota Planner'),
      );
      if (trigger && trigger.getAttribute('aria-expanded') === 'false') {
        trigger.click();
      }
      const heading = Array.from(document.querySelectorAll('h2, h3, button')).find((el) =>
        (el.textContent || '').includes('Interactive Living Quota Planner'),
      );
      heading?.scrollIntoView({ block: 'center' });
    });
    await new Promise((r) => setTimeout(r, 350));
    const sliderAudit = await page.evaluate(() => {
      const customSlider = document.querySelector('input[type="range"].erp-range-input');
      const rawSliders = Array.from(document.querySelectorAll('input[type="range"]')).filter(
        (el) => !el.classList.contains('erp-range-input'),
      );
      const formattedQuotaInput = Array.from(document.querySelectorAll('input[aria-label="Daily Food and Living Quota Amount"]')).map(
        (el) => ({ type: (el as HTMLInputElement).type, value: (el as HTMLInputElement).value }),
      )[0];
      return {
        hasCustomSlider: Boolean(customSlider),
        rawSliderCount: rawSliders.length,
        formattedQuotaInput,
      };
    });
    assert.ok(sliderAudit.hasCustomSlider, 'Expected custom .erp-range-input slider on /allocations');
    assert.equal(sliderAudit.rawSliderCount, 0, 'Found unstyled raw input[type="range"] on /allocations');
    assert.ok(sliderAudit.formattedQuotaInput, 'Expected formatted quota amount input on /allocations');
    assert.equal(sliderAudit.formattedQuotaInput.type, 'text', 'Quota amount input must use formatted text type, not raw number');
    assert.ok(
      sliderAudit.formattedQuotaInput.value.includes('.'),
      `Expected formatted Rupiah separator in quota input, got ${sliderAudit.formattedQuotaInput.value}`,
    );
    await page.screenshot({ path: path.join(OUT_DIR, '18_allocations_slider_dark.png'), fullPage: false });
    console.log('[SLIDER PASS] Custom ErpRangeSlider + formatted Rp quota input verified');

    // 19 & 20: Close Period Modal responsive clamping on Laptop (1280x720) and Mobile (390x844)
    for (const modalCheck of [
      { name: '19_close_period_modal_laptop_dark.png', width: 1280, height: 720 },
      { name: '20_close_period_modal_mobile_dark.png', width: 390, height: 844 },
    ]) {
      await page.setViewport({ width: modalCheck.width, height: modalCheck.height });
      await page.goto(`${WEB_URL}/?month=12&year=2026`, {
        waitUntil: 'networkidle2',
        timeout: 45000,
      });
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'dark');
      });
      await new Promise((r) => setTimeout(r, 400));

      const openedCloseModal = await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('Close Period'),
        );
        if (!btn) return false;
        btn.click();
        return true;
      });
      assert.ok(openedCloseModal, 'Close Period button not found on Overview');
      await new Promise((r) => setTimeout(r, 300));

      const modalAudit = await page.evaluate(() => {
        const dlg = document.querySelector('[role="dialog"]');
        const rect = dlg?.getBoundingClientRect();
        const amtInput = dlg?.querySelector('input[aria-label="Savings Deposit Amount"]') as HTMLInputElement | null;
        return {
          found: Boolean(dlg),
          top: rect?.top ?? -1,
          bottom: rect?.bottom ?? 99999,
          left: rect?.left ?? -1,
          right: rect?.right ?? 99999,
          scrollOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          amountInputType: amtInput?.type ?? null,
          amountInputValue: amtInput?.value ?? null,
        };
      });
      assert.ok(modalAudit.found, `Close Period dialog missing on ${modalCheck.width}x${modalCheck.height}`);
      assert.ok(
        modalAudit.top >= 4 && modalAudit.bottom <= modalCheck.height - 4,
        `Close Period modal clipped vertically at ${modalCheck.width}x${modalCheck.height}: top=${modalAudit.top}, bottom=${modalAudit.bottom}`,
      );
      assert.ok(!modalAudit.scrollOverflow, `Horizontal overflow inside Close Period modal at ${modalCheck.width}x${modalCheck.height}`);
      assert.equal(modalAudit.amountInputType, 'text', 'Close Period Savings Deposit Amount must use formatted text input');
      await page.screenshot({ path: path.join(OUT_DIR, modalCheck.name), fullPage: false });
    }
    console.log('[MODAL PASS] ClosePeriodModal clamped cleanly at Laptop 1280x720 & Mobile 390x844');

    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
    console.log('ALL 20 V4 VISUAL QA SCREENSHOTS, MODAL CLAMPING, MOTION & 6-VIEWPORT CHECKS PASSED WITH 0 ERRORS.');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
