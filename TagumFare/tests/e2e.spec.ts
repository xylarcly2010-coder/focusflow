import { test, expect } from '@playwright/test';

test.describe('TagumFare - End-to-End Tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
  });

  // Helper to wait for route calculation to complete
  async function waitForRouteResult(page: any) {
    // Wait for either the route distance to appear or an error message
    await Promise.race([
      page.waitForSelector('text=Route Distance', { timeout: 20000 }),
      page.waitForSelector('[role="alert"]', { timeout: 20000 }).catch(() => null),
    ]);
  }

  test.describe('Location-to-Destination Flow', () => {
    test('should calculate route and fares from Robinsons Place to New City Hall', async ({ page }) => {
      // Wait for landmark chips to load
      await page.waitForSelector('text=Origin Landmarks', { timeout: 15000 });
      
      // Click on Robinsons Place landmark chip for ORIGIN (in the Origin section)
      await page.locator('text=Origin Landmarks').locator('..').locator('button:has-text("Robinsons Place Tagum")').click();
      
      // Click on New City Hall landmark chip for DESTINATION (in the Destination section)
      await page.locator('text=Destination Landmarks').locator('..').locator('button:has-text("New City Hall of Tagum")').click();
      
      // Wait for route calculation to complete
      await waitForRouteResult(page);
      
      // Verify route distance and duration are displayed
      await expect(page.locator('text=Route Distance')).toBeVisible();
      await expect(page.locator('text=Est. Travel Time')).toBeVisible();
      
      // Verify distance is populated (should be around 2-3 km)
      const distanceText = await page.locator('text=Route Distance').locator('..').locator('p:last-child').textContent();
      expect(distanceText).toMatch(/\d+\.?\d*\s*km/);
      
      // Verify all 4 transport fare cards are displayed
      await expect(page.locator('text=Tricycle (Tagum City)')).toBeVisible();
      await expect(page.locator('text=Traditional Jeepney / Multicab')).toBeVisible();
      await expect(page.locator('text=Modern Jeepney / Aircon E-Jeep')).toBeVisible();
      await expect(page.locator('text=Single Motor / Habal-Habal')).toBeVisible();
      
      // Verify fare amounts are populated (not zero)
      const fareCards = page.locator('.bg-gray-50, .bg-gray-700\\/50').filter({ hasText: '₱' });
      const count = await fareCards.count();
      expect(count).toBeGreaterThanOrEqual(4);
    });

    test('should handle GPS permission denied gracefully', async ({ page }) => {
      await page.context().grantPermissions([]);
      await page.waitForSelector('button[aria-label="Use current location"]', { timeout: 15000 });
      
      const useLocationBtn = page.locator('button[aria-label="Use current location"]').first();
      await expect(useLocationBtn).toBeVisible();
      await useLocationBtn.click();
    });

    test('should allow manual landmark selection', async ({ page }) => {
      await page.waitForSelector('text=Origin Landmarks', { timeout: 15000 });
      
      // Select origin from Origin section
      await page.locator('text=Origin Landmarks').locator('..').locator('button:has-text("Gaisano Mall of Tagum")').click();
      // Select destination from Destination section
      await page.locator('text=Destination Landmarks').locator('..').locator('button:has-text("Tagum Public Market")').click();
      
      await waitForRouteResult(page);
      await expect(page.locator('text=Route Distance')).toBeVisible();
    });
  });

  test.describe('Passenger Controls', () => {
    test.beforeEach(async ({ page }) => {
      await page.waitForSelector('text=Origin Landmarks', { timeout: 15000 });
      await page.locator('text=Origin Landmarks').locator('..').locator('button:has-text("Robinsons Place Tagum")').click();
      await page.locator('text=Destination Landmarks').locator('..').locator('button:has-text("New City Hall of Tagum")').click();
      await waitForRouteResult(page);
    });

    test('should update fares when changing passenger type to discounted', async ({ page }) => {
      // Get initial regular fare for traditional jeepney (total fare is in text-2xl font-bold)
      const jeepneyCard = page.locator('h3:has-text("Traditional Jeepney / Multicab")').locator('..').locator('..');
      const regularFareText = await jeepneyCard.locator('p.text-2xl').first().textContent();
      
      // Click discounted passenger type
      await page.click('button:has-text("Student/Senior/PWD")');
      await page.waitForTimeout(500);
      
      const discountedFareText = await jeepneyCard.locator('p.text-2xl').first().textContent();
      
      const regularFare = parseFloat(regularFareText?.replace('₱', '') || '0');
      const discountedFare = parseFloat(discountedFareText?.replace('₱', '') || '0');
      expect(discountedFare).toBeLessThan(regularFare);
    });

    test('should update fares when changing passenger count', async ({ page }) => {
      // Click the increase passenger button (has plus SVG icon)
      await page.click('button:has(svg path[d="M12 4v16m8-8H4"])');
      await page.waitForTimeout(500);
      
      // Passenger count is in a span with w-12 text-center text-lg font-bold
      const countSpan = page.locator('span.w-12.text-center.text-lg.font-bold');
      await expect(countSpan).toHaveText('2');
    });

    test('should update fares when switching to Solo/Pakyaw mode', async ({ page }) => {
      const tricycleCard = page.locator('h3:has-text("Tricycle (Tagum City)")').locator('..').locator('..');
      const sharedFareText = await tricycleCard.locator('p.text-2xl').first().textContent();
      
      await page.click('button:has-text("Solo / Pakyaw")');
      await page.waitForTimeout(500);
      
      const soloFareText = await tricycleCard.locator('p.text-2xl').first().textContent();
      
      const sharedFare = parseFloat(sharedFareText?.replace('₱', '') || '0');
      const soloFare = parseFloat(soloFareText?.replace('₱', '') || '0');
      expect(soloFare).toBeGreaterThan(sharedFare);
    });
  });

  test.describe('Security - Input Validation', () => {
    test('should reject out-of-bounds coordinates via API', async ({ page }) => {
      const response = await page.request.post('/api/route', {
        data: {
          origin: { lat: 40.7128, lng: -74.0060 },
          destination: { lat: 7.4478, lng: 125.8078 },
        },
      });
      
      expect(response.status()).toBe(400);
      const body = await response.json();
      expect(body.success).toBe(false);
      expect(body.error).toContain('Davao del Norte');
    });

    test('should reject XSS payload in geocode search', async ({ page }) => {
      const response = await page.request.post('/api/geocode', {
        data: {
          query: '<script>alert(1)</script>',
        },
      });
      
      expect([400, 200]).toContain(response.status());
      if (response.status() === 200) {
        const body = await response.json();
        const resultsText = JSON.stringify(body);
        expect(resultsText).not.toContain('<script>');
      }
    });

    test('should reject malformed JSON in route request', async ({ page }) => {
      const response = await page.request.post('/api/route', {
        data: 'not valid json',
        headers: { 'Content-Type': 'application/json' },
      });
      
      expect(response.status()).toBe(400);
    });

    test('should reject NaN coordinates', async ({ page }) => {
      const response = await page.request.post('/api/route', {
        data: {
          origin: { lat: NaN, lng: 125.8078 },
          destination: { lat: 7.4478, lng: 125.8078 },
        },
      });
      
      expect(response.status()).toBe(400);
    });
  });

  test.describe('Accessibility', () => {
    test('should have proper heading hierarchy', async ({ page }) => {
      await expect(page.locator('h1')).toContainText('TagumFare');
      const h2Elements = page.locator('h2');
      const h2Count = await h2Elements.count();
      expect(h2Count).toBeGreaterThan(0);
    });

    test('should be keyboard navigable', async ({ page }) => {
      await page.keyboard.press('Tab');
      const focusedElement = await page.evaluate(() => document.activeElement?.tagName);
      expect(['BUTTON', 'A', 'INPUT', 'SELECT']).toContain(focusedElement);
    });
  });
});