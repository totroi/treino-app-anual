import { test, expect } from '@playwright/test';
import crypto from 'node:crypto';
import {
  getMaleCredentials,
  getFemaleCredentials,
  loginViaUI,
  selectMonth,
  selectWorkoutTab
} from './helpers/auth.js';
import { auditNoBlueLeaks } from './helpers/colorAudit.js';
import { INITIAL_CSV_DATA } from '../../src/data/fallbackWorkouts.js';
import { FEMALE_CSV_DATA } from '../../src/data/fallbackWorkoutsFemale.js';
import {
  parseCSV,
  parseRestSeconds,
  getExerciseCompletionKey,
  isExerciseCompleted
} from '../../src/utils/exerciseNormalizer.js';
import { detectArchetype } from '../../src/utils/exerciseSilhouetteMap.js';
import { findGlossaryEntriesForTechnique } from '../../src/utils/glossaryData.js';
import { detectPwaEnvironment, isRunningStandalone } from '../../src/hooks/usePwaInstall.js';

function createSignedAdminSession(sexo = 'M') {
  const secret = process.env.AUTH_SECRET || 'irontracker-secret-key-2026';
  const payload = Buffer.from(
    JSON.stringify({
      username: 'admin_e2e',
      name: 'Admin E2E',
      role: 'admin',
      sexo,
      exp: Date.now() + 3600_000
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return {
    user: {
      username: 'admin_e2e',
      name: 'Admin E2E',
      role: 'admin',
      sexo
    },
    token: `${payload}.${sig}`,
    loggedInAt: new Date().toISOString()
  };
}

test.describe('R1–R8 Enhancements & Methodological Coherence', () => {
  test('R1 PWA update banner on home screen, HeaderBar dot, manual check, and SKIP_WAITING trigger with zero blue leaks in Female theme', async ({
    page
  }) => {
    const creds = await getMaleCredentials();
    await page.addInitScript(() => {
      window.__skipWaitingCalled = false;
      const fakeWaiting = {
        state: 'installed',
        postMessage(msg) {
          if (msg && msg.type === 'SKIP_WAITING') {
            window.__skipWaitingCalled = true;
          }
        }
      };
      const fakeReg = {
        waiting: fakeWaiting,
        installing: null,
        active: { state: 'activated' },
        update: async () => {},
        addEventListener: () => {},
        removeEventListener: () => {}
      };
      if (navigator.serviceWorker) {
        try {
          Object.defineProperty(navigator.serviceWorker, 'controller', {
            value: { state: 'activated' },
            configurable: true
          });
        } catch {
          // ignore
        }
      }
      window.__irontrackerSwRegistration = fakeReg;
    });

    await page.goto('/');
    // LoginScreen also surfaces automatic home-screen update banner
    await expect(page.getByTestId('pwa-update-banner')).toBeVisible();
    await loginViaUI(page, creds);

    // Header dot AND automatic home-screen update banner appear when update exists
    await expect(page.getByTestId('pwa-update-dot')).toBeVisible();
    const banner = page.getByTestId('pwa-update-banner');
    await expect(banner).toBeVisible();

    // Open ProfileDrawer first to verify Atualizar App Agora is visible, then trigger via home banner CTA
    await page.getByRole('button', { name: 'Abrir menu do perfil' }).click();
    const drawer = page.getByRole('dialog', { name: 'Menu do Perfil e Preferências' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('button', { name: /Atualizar App Agora/i })).toBeVisible();
    await drawer.getByRole('button', { name: 'Fechar menu do perfil' }).click();

    await banner.getByTestId('pwa-update-banner-cta').click();
    const skipCalledViaBanner = await page.evaluate(() => window.__skipWaitingCalled);
    expect(skipCalledViaBanner).toBe(true);

    // Verify manual "Verificar atualizações" detects manifest mismatch & zero blue leaks in Female theme
    await page.addInitScript(() => {
      delete window.__irontrackerSwRegistration;
    });
    await page.route('**/precache-manifest.json*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ version: 'irontracker-shell-remote999', urls: ['/'] })
      });
    });

    await page.evaluate(() => {
      localStorage.clear();
      let meta = document.querySelector('meta[name="irontracker-version"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'irontracker-version';
        document.head.appendChild(meta);
      }
      meta.content = 'irontracker-shell-local111';
    });
    const femCreds = getFemaleCredentials();
    await page.goto('/');
    await page.evaluate(() => {
      let meta = document.querySelector('meta[name="irontracker-version"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'irontracker-version';
        document.head.appendChild(meta);
      }
      meta.content = 'irontracker-shell-local111';
    });
    await loginViaUI(page, femCreds);
    await page.getByRole('button', { name: 'Abrir menu do perfil' }).click();
    const femDrawer = page.getByRole('dialog', { name: 'Menu do Perfil e Preferências' });
    const checkBtn = femDrawer.getByRole('button', { name: /Verificar atualizações/i });
    if (await checkBtn.isVisible()) {
      await checkBtn.click();
    }
    await expect(femDrawer.getByRole('button', { name: /Atualizar App Agora/i })).toBeVisible();
    await femDrawer.getByRole('button', { name: 'Fechar menu do perfil' }).click();
    await expect(page.getByTestId('pwa-update-banner')).toBeVisible();
    expect(
      await auditNoBlueLeaks(page, { rootSelector: '[data-testid="pwa-update-banner"]' })
    ).toEqual([]);
  });

  test('R2 Durable IndexedDB storage recovers PRs automatically after localStorage wipe', async ({
    page
  }) => {
    const creds = await getMaleCredentials();
    await page.goto('/');
    await loginViaUI(page, creds);
    await selectMonth(page, 'Fevereiro');
    await selectWorkoutTab(page, 'A');

    // Register a PR set in first exercise (Supino Reto)
    const firstCard = page.locator('article').first();
    await firstCard.getByLabel('Carga (kg)', { exact: true }).fill('97.5');
    await firstCard.getByLabel('Reps', { exact: true }).fill('8');
    await firstCard.getByRole('button', { name: /Salvar Série/i }).click();

    // Allow async IndexedDB mirror to settle
    await page.waitForTimeout(350);

    // Simulate OS/PWA cache eviction wiping workout logs from localStorage (keep auth session)
    await page.evaluate((username) => {
      localStorage.removeItem(`irontracker_logs_${username}`);
      localStorage.removeItem(`irontracker_logs_bak_${username}`);
    }, creds.username);

    await page.reload();
    await page.getByRole('button', { name: 'Abrir menu do perfil' }).waitFor({ state: 'visible', timeout: 15_000 });
    await selectMonth(page, 'Fevereiro');
    await selectWorkoutTab(page, 'A');

    // Wait for boot IDB reconciliation to restore 97.5kg
    await expect(page.locator('article').first()).toContainText(/97[.,]5/, { timeout: 10_000 });
  });

  test('R3 Timer 3-level volume selector persists and has zero blue leaks in Female theme', async ({
    page
  }) => {
    const creds = getFemaleCredentials();
    await page.goto('/');
    await loginViaUI(page, creds);

    await page.getByRole('button', { name: 'Abrir menu do perfil' }).click();
    const drawer = page.getByRole('dialog', { name: 'Menu do Perfil e Preferências' });
    await expect(drawer).toBeVisible();

    const lowBtn = drawer.getByRole('button', { name: 'Baixo', exact: true });
    await expect(lowBtn).toBeVisible();
    await lowBtn.click();

    const savedVol = await page.evaluate(() => localStorage.getItem('irontracker_timer_volume'));
    expect(savedVol).toBe('low');

    // Audit zero blue leaks in ProfileDrawer on Female Chun-Li Pink OLED theme
    const blueLeaks = await auditNoBlueLeaks(page, {
      rootSelector: '[role="dialog"][aria-label="Menu do Perfil e Preferências"]'
    });
    expect(blueLeaks).toEqual([]);
  });

  test('R4 Methodological audit invariants hold across all 227 Male + 252 Female rows', async () => {
    const maleRows = parseCSV(INITIAL_CSV_DATA);
    const femaleRows = parseCSV(FEMALE_CSV_DATA);

    expect(maleRows.length).toBe(227);
    expect(femaleRows.length).toBe(252);

    const forbiddenCadences = new Set(['4-0-4-0', '4-0-4-2', '8-0-2-0', '5-0-2-0', '1-0-1-1']);
    for (const rows of [maleRows, femaleRows]) {
      for (const r of rows) {
        expect(forbiddenCadences.has((r['Cadência'] || '').trim())).toBe(false);
        // No Panturrilha under Pernas
        if (r['Grupo muscular'] === 'Pernas') {
          expect(/gêmeos|calf|toe press/i.test(r['Exercício'] || '')).toBe(false);
        }
        // Every non-empty technique matches at least one glossary entry
        const tech = (r['Técnica Avançada'] || '').trim();
        if (tech && !/^isometria de transverso|^alta frequência/i.test(tech)) {
          const matches = findGlossaryEntriesForTechnique(tech);
          expect(matches.length, `Glossary match missing for: ${tech}`).toBeGreaterThan(0);
        }
      }
    }

    // Specific critical bug fixes verified
    const r69 = maleRows[67]; // SheetRow 69 => index 67
    expect(r69['Mês']).toBe('Maio');
    expect(r69['Exercício']).toBe('Leg Press');

    const r105 = maleRows[103]; // SheetRow 105 => index 103
    expect(r105['Mês']).toBe('Junho');
    expect(r105['Séries/Reps']).toBe('4 x 20-30 seg.');

    const r139 = maleRows[137]; // SheetRow 139 => index 137
    expect(r139['Mês']).toBe('Setembro');
    expect(r139['Descanso']).toContain('60s');
  });

  test('R5 Admin Tracking API enforces 401/403 RBAC and AdminTrackingModal renders cleanly with zero blue leaks in Pink theme', async ({
    page,
    request
  }) => {
    // 1. Unauthenticated -> 401
    const unauthRes = await request.get('/api/tracking');
    expect(unauthRes.status()).toBe(401);

    // 2. Non-admin user -> 403
    const femaleCreds = getFemaleCredentials();
    const authRes = await request.post('/api/auth', {
      data: { username: femaleCreds.username, password: femaleCreds.password }
    });
    const authJson = await authRes.json();
    expect(authJson.ok).toBe(true);

    const userTrackingRes = await request.get('/api/tracking', {
      headers: { Authorization: `Bearer ${authJson.token}` }
    });
    expect(userTrackingRes.status()).toBe(403);

    // 3. Non-admin does NOT see Admin Tracking button in ProfileDrawer
    await page.goto('/');
    await loginViaUI(page, femaleCreds);
    await page.getByRole('button', { name: 'Abrir menu do perfil' }).click();
    await expect(
      page.getByRole('button', { name: /Painel Admin/i })
    ).toHaveCount(0);

    // 4. Admin user sees Admin Tracking button, opens modal, and has 0 blue leaks in Female theme
    const adminSession = createSignedAdminSession('F');
    await page.route('**/api/tracking', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            configured: true,
            generatedAt: new Date().toISOString(),
            todayKey: '2026-11-26',
            summary: {
              todayAccesses: 18,
              todayUniqueSessions: 12,
              simultaneousNow: 3,
              todayPeakSimultaneous: 5,
              todayCompletedExercises: 64,
              todaySetsLogged: 192,
              todayAvgExPerUser: 5.3,
              periodAccesses: 410,
              periodUniqueSessions: 290,
              periodAvgExPerUser: 5.1,
              periodPeakSimultaneous: 9
            },
            regions: [
              { region: 'BR-SP/Sao Paulo', count: 140 },
              { region: 'BR-RJ/Rio de Janeiro', count: 55 }
            ],
            genderBreakdown: { M: 170, F: 120 },
            topWorkouts: [
              { workout: 'Maio|A', count: 44 },
              { workout: 'Abril|B', count: 31 }
            ],
            history: [
              {
                data: '2026-11-26',
                acessosDia: 18,
                sessoesUnicas: 12,
                picoSimultaneo: 5,
                mediaExPorUsuario: 5.3,
                seriesRegistradas: 192
              }
            ]
          })
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, skipped: false })
        });
      }
    });

    await page.evaluate((sess) => {
      localStorage.setItem('irontracker_auth_session', JSON.stringify(sess));
    }, adminSession);
    await page.reload();
    await page.getByRole('button', { name: 'Abrir menu do perfil' }).click();

    const adminBtn = page.getByRole('button', { name: /Painel Admin/i });
    await expect(adminBtn).toBeVisible();
    await adminBtn.click();

    const modal = page.getByTestId('admin-tracking-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Acessos Hoje');
    await expect(modal).toContainText('12 atletas únicos');
    await expect(modal).toContainText('64');
    await expect(modal).toContainText('290');
    await expect(modal).toContainText('BR-SP/Sao Paulo');
    await expect(modal).toContainText('5.3');

    const blueLeaks = await auditNoBlueLeaks(page, {
      rootSelector: '[data-testid="admin-tracking-modal"]'
    });
    expect(blueLeaks).toEqual([]);
  });

  test('R6 All exercises map to accurate archetypes without visual collapses', async () => {
    expect(detectArchetype('Crucifixo Reto (Halteres)', 'Peitoral')).toBe('chest_fly');
    expect(detectArchetype('Supino Reto (Barra)', 'Peitoral')).toBe('bench_flat');
    expect(detectArchetype('Supino Inclinado (Halter)', 'Peitoral')).toBe('bench_incline');
    expect(detectArchetype('Pec Deck (Voador)', 'Peitoral')).toBe('pec_deck');
    expect(detectArchetype('Crossover Clavicular (Polia)', 'Peitoral')).toBe('crossover');
    expect(detectArchetype('Gêmeos no Leg Press (Pés Alternados)', 'Panturrilhas')).toBe('calf_legpress');
    expect(detectArchetype('Leg Press', 'Pernas')).toBe('legpress');
    expect(detectArchetype('Mesa Flexora', 'Pernas')).toBe('leg_curl');
    expect(detectArchetype('Cadeira Extensora', 'Pernas')).toBe('leg_extension');
    expect(detectArchetype('Cadeira Adutora', 'Pernas')).toBe('adduction');
    expect(detectArchetype('Tríceps Testa (Skull Crushers)', 'Braços')).toBe('triceps_skullcrusher');
    expect(detectArchetype('Triceps Kickback (Coice)', 'Braços')).toBe('triceps_kickback');
    expect(detectArchetype('Tríceps Pulley Unilateral', 'Tríceps')).toBe('triceps_pushdown');
    expect(detectArchetype('Flexão e Extensão de Pescoço (Anilha Acolchoada / Manual)', 'Pescoço')).toBe('neck_bench');

    // Sweep every single row across Male + Female ensuring no unexpected bench_flat collapse
    const allRows = [...parseCSV(INITIAL_CSV_DATA), ...parseCSV(FEMALE_CSV_DATA)];
    const uniquePairs = new Map();
    for (const r of allRows) {
      uniquePairs.set(`${r['Exercício']}||${r['Grupo muscular']}`, r);
    }
    for (const r of uniquePairs.values()) {
      const arch = detectArchetype(r['Exercício'], r['Grupo muscular']);
      expect(typeof arch).toBe('string');
      expect(arch.length).toBeGreaterThan(2);
      if (arch === 'bench_flat') {
        expect(/supino|bench/i.test(r['Exercício'])).toBe(true);
      }
    }
  });

  test('R7 & R8 FocusScreensaver shows Ultra Eco Cadência, Stage 1 Execução & Nota overlay, Bi-Set 1/2 UX, Zero-Scroll on iPhone SE/15, and parseRestSeconds D1/D4', async ({
    page
  }) => {
    // Unit checks for R8 parseRestSeconds D1/D4
    expect(parseRestSeconds('Rest-Pause de 10s • 75s entre séries', 'Rest-Pause', 'Costas')).toBe(75);
    expect(parseRestSeconds('75s entre séries (10s no Rest-Pause)', 'Rest-Pause', 'Peitoral')).toBe(75);
    expect(parseRestSeconds('0s no par (ir direto ao Leg Press)', 'Bi-Set', 'Pernas', 1)).toBe(0);
    expect(parseRestSeconds('0s no par • 75s após par', 'Bi-Set', 'Pernas', 1)).toBe(0);

    const creds = getFemaleCredentials();
    await page.setViewportSize({ width: 393, height: 852 }); // iPhone 15
    await page.clock.install();
    await page.goto('/');
    await loginViaUI(page, creds);
    await selectMonth(page, 'Fevereiro');
    await selectWorkoutTab(page, 'A');

    // Open Focus Mode on Cadeira Extensora (PAR-1 1/2 -> 0s transition)
    const firstCard = page.locator('article').first();
    await firstCard.getByRole('button', { name: /Abrir Modo Foco OLED para/i }).click();

    const dialog = page.getByRole('dialog', { name: 'Modo Foco OLED' });
    await expect(dialog).toBeVisible();

    // Stage 1: verify 0:00 + Bi-Set 1/2 UX (sem botão de salto ou -15s/+15s no 1/2), Cadência, Par 0s, e ZERO vertical scroll on iPhone 15
    await expect(dialog).toContainText('0:00');
    await expect(dialog).toContainText(/Cad\.\s*2-0-2-1/i);
    await expect(dialog).toContainText(/Par 0s/i);
    await expect(dialog.getByTestId('focus-pair-progress')).toContainText('Par: 1ª (0×) • 2ª (0×)');
    await expect(dialog.getByTestId('focus-stage1-pair-info')).toContainText(/Registre 1\/2 acima para ir direto ao 2\/2 \(Leg Press/i);
    await expect(dialog.getByTestId('focus-stage1-jump-partner')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Iniciar' })).toHaveCount(0);

    const overflowIphone15 = await dialog.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(overflowIphone15).toBeLessThanOrEqual(2);

    // Check iPhone SE compact height (375x667) -> ZERO vertical scroll
    await page.setViewportSize({ width: 375, height: 667 });
    const overflowIphoneSE = await dialog.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(overflowIphoneSE).toBeLessThanOrEqual(2);

    // Execução & Nota opens internal overlay without expanding Stage 1 height
    const execBtn = dialog.getByTestId('focus-exec-notes-toggle');
    await expect(execBtn).toBeVisible();
    await execBtn.click();
    const overlay = dialog.getByTestId('focus-info-overlay');
    await expect(overlay).toBeVisible();
    await expect(overlay).toContainText(/Modo de execução/i);
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);

    // Switch to Stage 2 Ultra Eco (12s idle) and verify Cadência + Bi-Set 1/2 UX (sem salto direto) + Zero Scroll
    await page.clock.runFor(13_000);
    const ecoDialog = page.getByRole('dialog', {
      name: 'Modo Foco Ultra Eco OLED — toque para acordar controles'
    });
    await expect(ecoDialog).toBeVisible();
    const ultraCadence = ecoDialog.getByTestId('ultra-eco-cadence');
    await expect(ultraCadence).toBeVisible();
    await expect(ultraCadence).toContainText('2-0-2-1');
    await expect(ecoDialog.getByTestId('ultra-eco-pair-transition')).toContainText(/Sem descanso • Seguir para 2\/2/i);
    await expect(ecoDialog.getByTestId('ultra-eco-pair-transition')).toContainText(/Leg Press/i);
    await expect(ecoDialog.getByTestId('ultra-eco-jump-partner')).toHaveCount(0);
    await expect(ecoDialog).toContainText('Toque na tela para registrar 1/2');

    const overflowStage2 = await ecoDialog.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(overflowStage2).toBeLessThanOrEqual(2);
    expect(await auditNoBlueLeaks(page)).toEqual([]);

    // Wake to Stage 1, press Enter on Carga -> moves focus to Reps, save 1/2 -> auto-advances to 2/2 (Leg Press) with 1:15
    await ecoDialog.click();
    const awakeDialog = page.getByRole('dialog', { name: 'Modo Foco OLED' });
    await awakeDialog.locator('#focus-weight').fill('40');
    await awakeDialog.locator('#focus-weight').press('Enter');
    await expect(awakeDialog.locator('#focus-reps')).toBeFocused();
    await awakeDialog.locator('#focus-reps').fill('12');
    await awakeDialog.getByRole('button', { name: /Salvar & Ir p\/ 2\/2/i }).click();

    await expect(awakeDialog).toContainText('Leg Press');
    await expect(awakeDialog).toContainText('1:15');
    await expect(awakeDialog).toContainText('Executar agora');
    await expect(awakeDialog.getByTestId('focus-pair-progress')).toContainText('Par: 1ª (1×) • 2ª (0×)');
    await expect(awakeDialog.getByTestId('focus-stage1-back-first')).toBeVisible();
    expect(await awakeDialog.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);
  });

  test('PWA Install Assistant detects devices accurately, renders LoginScreen banner, and hides in standalone mode', async ({
    page
  }) => {
    // Pure multi-device classification tests
    expect(
      detectPwaEnvironment({
        ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
        hasDeferredPrompt: false,
        standalone: false
      }).platformKind
    ).toBe('ios_safari');

    expect(
      detectPwaEnvironment({
        ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.0.0 Mobile/15E148 Safari/604.1',
        hasDeferredPrompt: false,
        standalone: false
      }).platformKind
    ).toBe('ios_other_browser');

    expect(
      detectPwaEnvironment({
        ua: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;]',
        hasDeferredPrompt: false,
        standalone: false
      }).platformKind
    ).toBe('in_app_browser');

    expect(
      detectPwaEnvironment({
        ua: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36',
        hasDeferredPrompt: true,
        standalone: false
      }).platformKind
    ).toBe('native_prompt');

    expect(
      isRunningStandalone({
        matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
        navigator: {},
        document: { referrer: '' }
      })
    ).toBe(true);

    // UI verification in browser mode -> banner visible and modal opens
    await page.goto('/');
    await expect(page.getByTestId('pwa-install-banner')).toBeVisible();
    await page.getByTestId('pwa-install-cta').click();
    await expect(page.getByTestId('pwa-install-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pwa-install-modal')).toHaveCount(0);

    // UI verification in standalone mode -> banner hidden
    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true });
    });
    await page.goto('/');
    await expect(page.getByTestId('pwa-install-banner')).toHaveCount(0);
  });

  test('Completion key isolates mandatory and optional exercises even when sharing canonicalKey, while keeping PR history unified', async ({
    page
  }) => {
    const reqEx = { 'Exercício': 'Rosca Direta (Barra)', Ordem: '1' };
    const optEx = { 'Exercício': 'OPCIONAL Rosca Direta com Barra Reta', Ordem: '3' };

    expect(getExerciseCompletionKey(reqEx)).toBe('rosca_direta_barra::req::1');
    expect(getExerciseCompletionKey(optEx)).toBe('rosca_direta_barra::opt::3');

    // Legacy bare canonicalKey only marks mandatory exercise as completed, never optional
    expect(isExerciseCompleted(reqEx, ['rosca_direta_barra'])).toBe(true);
    expect(isExerciseCompleted(optEx, ['rosca_direta_barra'])).toBe(false);

    // Instance completion keys are strictly isolated
    expect(isExerciseCompleted(reqEx, ['rosca_direta_barra::req::1'])).toBe(true);
    expect(isExerciseCompleted(optEx, ['rosca_direta_barra::req::1'])).toBe(false);
    expect(isExerciseCompleted(reqEx, ['rosca_direta_barra::opt::3'])).toBe(false);
    expect(isExerciseCompleted(optEx, ['rosca_direta_barra::opt::3'])).toBe(true);

    // UI test with mocked CSV containing both exercises sharing rosca_direta_barra in Dezembro Treino C
    const testCsv = [
      'Mês,Grupo muscular,Especificação do grupo muscular,Treino,Exercício,Séries/Reps,Cadência,Técnica Avançada,Modo de execução,Observação,Descanso,Ordem,Conexão',
      'Dezembro,Braços,Bíceps,C,Rosca Direta (Barra),4 x 8-12,2-0-2-0,Super-Série,Execução barra,Obs barra,0s no par,1,PAR-1 | Super-Série (1/2)',
      'Dezembro,Braços,Tríceps,C,Mergulho em Paralelas (Dips),4 x 8-12,2-0-2-0,Super-Série,Execução dips,Obs dips,75s após concluir o par,2,PAR-1 | Super-Série (2/2)',
      'Dezembro,Braços,Bíceps,C,OPCIONAL Rosca Direta com Barra Reta,4 x 8-10,3-0-3-0,,Execução opcional,Obs opcional,45s,3,'
    ].join('\n');

    await page.route('**/api/workouts?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/csv; charset=utf-8',
        body: testCsv
      });
    });

    const creds = await getMaleCredentials();
    await page.goto('/');
    await loginViaUI(page, creds);
    await selectMonth(page, 'Dezembro');
    await selectWorkoutTab(page, 'C');

    // Save a set on mandatory Rosca Direta (Barra) -> optional sharing canonicalKey reflects 40kg PR/Ultima
    const reqArticle = page.locator('article').filter({ hasText: 'Rosca Direta (Barra)' });
    const optArticle = page.locator('article').filter({ hasText: 'Rosca Direta com Barra Reta' });
    await expect(reqArticle).toHaveCount(1);
    await expect(optArticle).toHaveCount(1);

    await reqArticle.getByLabel('Carga (kg)', { exact: true }).fill('40');
    await reqArticle.getByLabel('Reps', { exact: true }).fill('10');
    await reqArticle.getByRole('button', { name: /Salvar Série/i }).click();
    await expect(optArticle).toContainText(/40kg/);

    // Complete mandatory Rosca Direta (Barra) -> ONLY mandatory completes, optional stays open!
    await reqArticle.getByRole('button', { name: /Concluir/i }).click();
    await expect(page.getByRole('button', { name: 'Reabrir Rosca Direta (Barra)' })).toBeVisible();
    await expect(optArticle).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reabrir Rosca Direta com Barra Reta' })).toHaveCount(0);

    // Complete optional too, then reopen mandatory -> optional stays completed
    await optArticle.getByRole('button', { name: /Concluir/i }).click();
    await expect(page.getByRole('button', { name: 'Reabrir Rosca Direta com Barra Reta' })).toBeVisible();
    await page.getByRole('button', { name: 'Reabrir Rosca Direta (Barra)' }).click();
    await expect(page.locator('article').filter({ hasText: 'Rosca Direta (Barra)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reabrir Rosca Direta com Barra Reta' })).toBeVisible();
  });

  test('Dezembro Treino C uses Rosca Concentrada (Halteres) and PrinciplesModal reconciles post-workout nutrition across Male and Female themes', async ({
    page
  }) => {
    const maleCreds = await getMaleCredentials();
    await page.goto('/');
    await loginViaUI(page, maleCreds);
    await selectMonth(page, 'Dezembro');
    await selectWorkoutTab(page, 'C');

    // Verify methodological fix: #3 is Rosca Concentrada (Halteres) (OPCIONAL)
    await expect(page.locator('article').filter({ hasText: 'Rosca Direta (Barra)' })).toHaveCount(1);
    const optConcentrada = page.locator('article').filter({ hasText: 'Rosca Concentrada (Halteres)' });
    await expect(optConcentrada).toHaveCount(1);
    await expect(optConcentrada).toContainText(/Opcional/i);

    // Open PrinciplesModal (Male) and verify reconciled Princípio 04 copy
    await page.getByRole('button', { name: 'Princípios' }).click();
    const modal = page.getByRole('dialog', {
      name: 'Princípios Básicos da Hipertrofia e Guia do Mês'
    });
    await expect(modal).toBeVisible();
    const maleText = await modal.innerText();
    expect(maleText).toMatch(/~20 min/);
    expect(maleText).toMatch(/Carbos Amplos Pós-Treino/i);
    expect(maleText).toMatch(/Até 2h/i);
    expect(maleText).toMatch(/3–4h/);
    expect(maleText).toMatch(/24–48h/);

    // Verify accordion bioquímica explanation
    await modal.getByRole('button', { name: /Aprofundar na Bioquímica/i }).click();
    await expect(modal).toContainText(/GLUT-4 independente de insulina/i);

    // Check Female theme PrinciplesModal also has reconciled copy and zero blue leaks
    await page.evaluate(() => localStorage.clear());
    const femaleCreds = getFemaleCredentials();
    await page.goto('/');
    await loginViaUI(page, femaleCreds);
    await page.getByRole('button', { name: 'Princípios' }).click();

    const femModal = page.getByRole('dialog', {
      name: 'Princípios Básicos da Hipertrofia e Guia do Mês'
    });
    await expect(femModal).toBeVisible();
    const femText = await femModal.innerText();
    expect(femText).toMatch(/~20 min/);
    expect(femText).toMatch(/Até 2h/i);
    expect(femText).toMatch(/60\s*kg/i);
    expect(
      await auditNoBlueLeaks(page, {
        rootSelector: '[role="dialog"][aria-label="Princípios Básicos da Hipertrofia e Guia do Mês"]'
      })
    ).toEqual([]);
  });

  test('Google Docs external links are hidden in PrinciplesModal and GuideReaderModal while offline reader works seamlessly', async ({
    page
  }) => {
    const creds = getFemaleCredentials();
    await page.goto('/');
    await loginViaUI(page, creds);
    await selectMonth(page, 'Fevereiro');
    await page.getByRole('button', { name: 'Princípios' }).click();

    const modal = page.getByRole('dialog', {
      name: 'Princípios Básicos da Hipertrofia e Guia do Mês'
    });
    await expect(modal).toBeVisible();
    await expect(modal.locator('a[href*="docs.google.com/document"]')).toHaveCount(0);

    await modal.getByRole('button', { name: /Ler Guia Completo de Fevereiro/i }).click();
    const reader = page.getByRole('dialog', { name: 'Leitor do Guia Mensal de Fevereiro' });
    await expect(reader).toBeVisible();
    await expect(reader.locator('a[href*="docs.google.com/document"]')).toHaveCount(0);
    await expect(reader).toContainText(/Chun-Li/i);
  });

  test('Stomach Vacuum uses seconds unit, progressive stopwatch starts/stops and triggers rest timer, and renders clean in Focus Mode & Female theme', async ({
    page
  }) => {
    const creds = getFemaleCredentials();
    await page.setViewportSize({ width: 375, height: 667 }); // iPhone SE compact height
    await page.goto('/');
    await loginViaUI(page, creds);
    await selectMonth(page, 'Dezembro');
    await selectWorkoutTab(page, 'A');

    const vacuumCard = page
      .locator('article')
      .filter({ has: page.getByRole('heading', { name: /Stomach Vacuum/i }) });
    await expect(vacuumCard).toBeVisible();

    // Time-based form: shows Tempo manual (seg) + stopwatch, never Carga (kg) or Reps
    await expect(vacuumCard.getByLabel('Tempo manual (seg)', { exact: true })).toBeVisible();
    await expect(vacuumCard.getByLabel('Carga (kg)', { exact: true })).toHaveCount(0);
    await expect(vacuumCard.getByLabel('Reps', { exact: true })).toHaveCount(0);

    // Progressive stopwatch flow: Começar -> wait ~1.1s -> Parar e Registrar
    const startBtn = vacuumCard.getByTestId('vacuum-stopwatch-start');
    await startBtn.click();
    await page.waitForTimeout(1150);
    const stopBtn = vacuumCard.getByTestId('vacuum-stopwatch-stop');
    await expect(stopBtn).toBeVisible();
    await stopBtn.click();

    // Saved set is shown in seconds ("s") and starts the rest timer automatically
    await expect(vacuumCard).toContainText(/\b\d+s\b/);
    await expect(page.getByRole('region', { name: 'Cronômetro de Descanso' })).toBeVisible();
    await page.getByRole('button', { name: 'Minimizar cronômetro' }).click();

    // History shows seconds (never "kg")
    await vacuumCard.getByRole('button', { name: 'Ver histórico de cargas' }).click();
    await expect(vacuumCard).toContainText(/\d+s/);
    expect(await vacuumCard.innerText()).not.toMatch(/\d+\s*kg/i);

    // ResultsModal PR shows seconds (never "kg")
    await page.getByRole('button', { name: 'Meus Resultados e PRs' }).click();
    const results = page.getByRole('dialog', { name: 'Meus Resultados e Recordes Pessoais' });
    await expect(results).toContainText(/Stomach Vacuum/i);
    await expect(results.getByText(/^\d+s$/)).toBeVisible();
    await expect(results).not.toContainText(/\d+\s*kg/i);
    await results.getByRole('button', { name: 'Fechar resultados' }).click();

    // FocusScreensaver Stage 1 for Stomach Vacuum: stopwatch + Tempo (seg) + zero scroll on iPhone SE
    await vacuumCard.getByRole('button', { name: /Abrir Modo Foco OLED para Stomach Vacuum/i }).click();
    const focusDialog = page.getByRole('dialog', { name: 'Modo Foco OLED' });
    await expect(focusDialog).toBeVisible();
    await expect(focusDialog.getByLabel('Tempo (seg)', { exact: true })).toBeVisible();
    await expect(focusDialog.getByTestId('focus-vacuum-start')).toBeVisible();

    const overflowSE = await focusDialog.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(overflowSE).toBeLessThanOrEqual(2);
    expect(await auditNoBlueLeaks(page)).toEqual([]);

    await focusDialog.getByTestId('focus-vacuum-start').click();
    await page.waitForTimeout(1050);
    await focusDialog.getByTestId('focus-vacuum-stop').click();
    await expect(focusDialog).toContainText(/Série #2 registrada \(\d+s\)/);
  });

  test('Superset cycle supports PARAR ALARME return CTA, out-of-order guard on 1/2, and card Voltar p/ 1/2', async ({
    page
  }) => {
    const creds = getFemaleCredentials();
    await page.setViewportSize({ width: 393, height: 852 });
    await page.clock.install();
    await page.goto('/');
    await loginViaUI(page, creds);
    await selectMonth(page, 'Fevereiro');
    await selectWorkoutTab(page, 'A');

    // Card 2/2 shows Iniciar 75s stacked vertically above Voltar p/ 1/2 (not side-by-side)
    const secondCard = page.locator('article').nth(1);
    const startRestBtn = secondCard.getByRole('button', { name: /Iniciar 75s/i });
    const backToFirstBtn = secondCard.getByTestId('card-back-to-first');
    await expect(startRestBtn).toBeVisible();
    await expect(backToFirstBtn).toBeVisible();
    const startBox = await startRestBtn.boundingBox();
    const backBox = await backToFirstBtn.boundingBox();
    expect(startBox).not.toBeNull();
    expect(backBox).not.toBeNull();
    expect(backBox.y).toBeGreaterThanOrEqual(startBox.y + startBox.height - 1);

    // Open 1/2 -> save 1/2 -> auto-advance 2/2 -> save 2/2 -> alarm finishes -> PARAR ALARME keeps return CTA
    await page.locator('article').first().getByRole('button', { name: /Abrir Modo Foco OLED para/i }).click();
    const dialog = page.getByRole('dialog', { name: 'Modo Foco OLED' });
    await dialog.locator('#focus-weight').fill('42');
    await dialog.locator('#focus-reps').fill('11');
    await dialog.getByRole('button', { name: /Salvar & Ir p\/ 2\/2/i }).click();

    await expect(dialog).toContainText('Leg Press');
    await dialog.locator('#focus-weight').fill('120');
    await dialog.locator('#focus-reps').fill('10');
    await dialog.getByRole('button', { name: /Salvar & Descansar/i }).click();

    // Let rest timer run past 75s so alarm rings, then click PARAR ALARME
    await page.clock.runFor(76_000);
    const stopAlarmBtn = dialog.getByRole('button', { name: 'PARAR ALARME' });
    await expect(stopAlarmBtn).toBeVisible();
    await stopAlarmBtn.click();

    const returnBtn = dialog.getByTestId('focus-stage1-return-first');
    await expect(returnBtn).toBeVisible();
    await expect(returnBtn).toContainText(/Próxima série • Voltar p\/ 1\/2/i);
    await returnBtn.click();

    // Back at 1/2 with reset 0:00 (no timer leak from 2/2)
    await expect(dialog).toContainText('Cadeira Extensora');
    await expect(dialog.getByTestId('focus-stage1-pair-info')).toBeVisible();
    await expect(dialog.getByTestId('focus-pair-progress')).toContainText('Par: 1ª (1×) • 2ª (1×)');

    // Out-of-order guard: record set on 2/2 directly first, then return to 1/2 -> equalizes pair without bouncing back to 2/2
    await dialog.getByRole('button', { name: 'Sair do Modo Foco', exact: true }).click();
    await secondCard.getByRole('button', { name: /Abrir Modo Foco OLED para/i }).click();
    await dialog.locator('#focus-weight').fill('130');
    await dialog.locator('#focus-reps').fill('10');
    await dialog.getByRole('button', { name: /Salvar #2 & Descansar/i }).click();
    await dialog.getByTestId('focus-stage1-back-first').click();

    await expect(dialog).toContainText('Cadeira Extensora');
    await expect(dialog.getByTestId('focus-stage1-pair-info')).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Salvar #2 \(equalizar par\)/i })).toBeVisible();
    await dialog.locator('#focus-weight').fill('45');
    await dialog.locator('#focus-reps').fill('10');
    await dialog.getByRole('button', { name: /Salvar #2 \(equalizar par\)/i }).click();

    await expect(dialog).toContainText('Salva • Par equalizado!');
    await expect(dialog).toContainText('Cadeira Extensora');
  });

  test('Admin user is excluded from tracking beacons, athlete tracking sends real sets/completed counts, and logout clears tracking session keys', async ({
    page
  }) => {
    const trackingPosts = [];
    let failFirstTracking = true;

    await page.route('**/api/tracking', async (route) => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON() || {};
        trackingPosts.push(body);
        if (failFirstTracking && body.eventType === 'session_start') {
          failFirstTracking = false;
          await route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ ok: false })
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true })
        });
        return;
      }
      await route.continue();
    });

    // 1. Admin session emits zero tracking beacons
    const adminSession = createSignedAdminSession('M');
    await page.goto('/');
    await page.evaluate((sess) => {
      localStorage.setItem('irontracker_auth_session', JSON.stringify(sess));
    }, adminSession);
    await page.reload();
    await page.waitForTimeout(400);
    expect(trackingPosts).toHaveLength(0);

    // 2. Logout clears tracking session keys cleanly
    await page.getByRole('button', { name: 'Abrir menu do perfil' }).click();
    await page.getByRole('button', { name: /Sair da Conta/i }).click();
    const sidAfterLogout = await page.evaluate(() => sessionStorage.getItem('irontracker_tracking_sid_v1'));
    expect(sidAfterLogout).toBeNull();

    // 3. Athlete login: failed first start does NOT lock out subsequent retry, and saves real sets/completed counts
    const femaleCreds = getFemaleCredentials();
    await loginViaUI(page, femaleCreds);
    await expect.poll(() => trackingPosts.filter((p) => p.eventType === 'session_start').length).toBe(1);
    const startedFlagAfter503 = await page.evaluate(() =>
      sessionStorage.getItem('irontracker_tracking_started_v1')
    );
    expect(startedFlagAfter503).toBeNull();

    // Save a set and complete 1 exercise, then trigger visibilitychange exit beacon
    await selectMonth(page, 'Fevereiro');
    await selectWorkoutTab(page, 'A');
    const secondCard = page.locator('article').nth(1);
    await secondCard.getByLabel('Carga (kg)').fill('35');
    await secondCard.getByLabel('Reps').fill('12');
    await secondCard.getByRole('button', { name: /Salvar/i }).first().click();
    await secondCard.getByRole('button', { name: /Concluir/i }).click();

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await expect
      .poll(() =>
        trackingPosts.some(
          (p) =>
            p.eventType === 'progress_heartbeat' &&
            p.completedExercisesCount >= 1 &&
            p.setsLoggedToday >= 1
        )
      )
      .toBe(true);
    const lastBeacon = trackingPosts[trackingPosts.length - 1];
    expect(lastBeacon.completedExercisesCount).toBeGreaterThanOrEqual(1);
    expect(lastBeacon.setsLoggedToday).toBeGreaterThanOrEqual(1);
  });

  test('App-wide UX: PENDENTES chip stays visible & resets on tab switch, Enter advances Carga to Reps, and PwaInstallModal backdrop does not close ProfileDrawer', async ({
    page
  }) => {
    const creds = getFemaleCredentials();
    await page.goto('/');
    await loginViaUI(page, creds);

    // 1. PENDENTES chip visibility & reset on workout switch
    await page.getByRole('button', { name: 'Buscar exercício ou técnica' }).click();
    await page.getByRole('button', { name: 'Todos Status' }).click();
    await expect(page.getByRole('button', { name: 'Só Pendentes' })).toBeVisible();
    await page.getByRole('button', { name: 'Buscar exercício ou técnica' }).click();
    await expect(page.getByTestId('active-status-filter-pill')).toContainText('Filtro ativo: Só Pendentes');

    await selectWorkoutTab(page, 'B');
    await expect(page.getByTestId('active-status-filter-pill')).toHaveCount(0);

    // 2. Enter on Carga focuses Reps without submitting empty reps; Enter on Reps submits
    const card = page.locator('article').first();
    const weightInput = card.getByLabel('Carga (kg)');
    const repsInput = card.getByLabel('Reps');
    await weightInput.fill('50');
    await weightInput.press('Enter');
    await expect(repsInput).toBeFocused();
    await expect(card).not.toContainText('50kg');
    await repsInput.fill('10');
    await repsInput.press('Enter');
    await expect(card).toContainText(/50kg\s*×\s*10/);

    // 3. PwaInstallModal backdrop click closes only the modal, keeping ProfileDrawer open
    await page.getByRole('button', { name: 'Abrir menu do perfil' }).click();
    await page.getByRole('button', { name: /Adicionar à Tela de Início/i }).click();
    const pwaModal = page.getByTestId('pwa-install-modal');
    await expect(pwaModal).toBeVisible();

    await pwaModal.click({ position: { x: 8, y: 8 } });
    await expect(pwaModal).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Menu do Perfil e Preferências' })).toBeVisible();
  });

  test('R1 PWA Install shows browser-to-icon login hint, iOS login-after-install guidance, pre-install Pink icon selector, and female ProfileDrawer tip', async ({
    page,
    browser
  }) => {
    // 1. Default browser LoginScreen banner shows non-standalone icon opening hint
    await page.goto('/');
    await expect(page.getByTestId('pwa-login-hint')).toContainText(/Feche o navegador e abra pelo ícone/i);

    // Pre-install icon selector toggles apple-touch-icon href between default and pink
    await page.getByTestId('pwa-install-cta').click();
    const modal = page.getByTestId('pwa-install-modal');
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('pwa-icon-theme-selector')).toBeVisible();

    await modal.getByTestId('pwa-icon-theme-pink').click();
    expect(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')).toBe(
      '/apple-touch-icon-pink.png'
    );

    await modal.getByTestId('pwa-icon-theme-default').click();
    expect(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')).toBe(
      '/apple-touch-icon.png'
    );
    await page.keyboard.press('Escape');

    // 2. iOS Safari context shows specific Safari isolated-storage login hint
    const iosCtx = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      hasTouch: true,
      isMobile: true
    });
    const iosPage = await iosCtx.newPage();
    await iosPage.goto('/');
    await expect(iosPage.getByTestId('pwa-login-hint')).toContainText(/adicione à Tela de Início primeiro/i);
    await iosCtx.close();

    // 3. Female user in non-standalone browser sees ProfileDrawer icon tip and preselected Rosa icon in modal
    const fCreds = getFemaleCredentials();
    await loginViaUI(page, fCreds);
    await page.getByRole('button', { name: 'Abrir menu do perfil' }).click();
    await expect(page.getByTestId('profile-female-icon-tip')).toContainText(/salvo na cor rosa/i);
    await page.getByRole('button', { name: /Adicionar à Tela de Início/i }).click();
    await expect(modal.getByTestId('pwa-icon-theme-pink')).toHaveAttribute('aria-pressed', 'true');
    expect(
      await auditNoBlueLeaks(page, { rootSelector: '[data-testid="pwa-install-modal"]' })
    ).toEqual([]);
  });

  test('R2 & R3 Guia opens GuideReaderModal directly on selected month while PrinciplesModal shows reactive horizontal scroll indicator with zero blue leaks', async ({
    page
  }) => {
    const fCreds = getFemaleCredentials();
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await loginViaUI(page, fCreds);
    await selectMonth(page, 'Julho');

    // "Guia" opens GuideReaderModal directly without PrinciplesModal behind it
    await page.getByRole('button', { name: /^Guia/i }).click();
    const directReader = page.getByRole('dialog', {
      name: 'Leitor do Guia Mensal de Julho'
    });
    await expect(directReader).toBeVisible();
    await expect(
      page.getByRole('dialog', { name: 'Princípios Básicos da Hipertrofia e Guia do Mês' })
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(directReader).toHaveCount(0);

    // "Princípios" opens PrinciplesModal with reactive horizontal scroll indicator on mobile
    await page.getByRole('button', { name: 'Princípios' }).click();
    const principles = page.getByRole('dialog', {
      name: 'Princípios Básicos da Hipertrofia e Guia do Mês'
    });
    await expect(principles).toBeVisible();

    const navScroller = principles.getByTestId('principles-nav-scroll');
    const canOverflow = await navScroller.evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(canOverflow).toBe(true);

    const rightArrow = principles.getByTestId('principles-nav-scroll-right');
    await expect(rightArrow).toBeVisible();
    await rightArrow.click();
    await page.waitForTimeout(350);
    expect(await navScroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);

    // Scrolling all the way to the end ("Glossário") hides the right fade + arrow cleanly
    await navScroller.evaluate((el) => {
      el.scrollLeft = el.scrollWidth;
      el.dispatchEvent(new Event('scroll'));
    });
    await expect(rightArrow).toHaveCount(0);

    expect(
      await auditNoBlueLeaks(page, {
        rootSelector: '[role="dialog"][aria-label="Princípios Básicos da Hipertrofia e Guia do Mês"]'
      })
    ).toEqual([]);
  });
});
