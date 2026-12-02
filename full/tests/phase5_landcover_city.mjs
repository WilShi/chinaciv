// Shared Phase 5F–5S/5U/5V/5W City View acceptance. The three styles preserve historical adcode/English-search semantics.
export const CITY_STYLE_CHECK_CALLS = Object.freeze({ early: 7, unreviewed: 8, reviewed: 7 });

export function createCityAcceptance(config, { check, search, closeCity, jpeg }) {
  return async function cityAcceptance(page, spec, captureName) {
    const style = config.cityStyle;
    await search(page, spec.zh);
    let identity;
    if (style === "early") {
      identity = await page.evaluate(({ id, adcode }) => window.__app.state.selectedCity?.id === id && window.__app.state.selectedCity?.official_city?.adcode === adcode, { id: spec.id, adcode: spec.adcode });
    } else if (style === "unreviewed") {
      identity = await page.evaluate(({ id, adcode }) => window.__app.state.selectedCity?.id === id && (!adcode || window.__app.state.selectedCity?.official_city?.adcode === adcode), { id: spec.id, adcode: spec.adcode || null });
    } else {
      identity = await page.evaluate(({ id, adcode }) => window.__app.state.selectedCity?.id === id && (window.__app.state.selectedCity?.official_city?.adcode || null) === adcode, { id: spec.id, adcode: spec.adcode });
    }
    check(`${spec.en} Chinese search selects exact Natural Earth/admin identity`, identity);
    const frame = await page.evaluate((id) => {
      const app = window.__app, city = app.data.cities.find((row) => row.id === id), point = app.cam.toScreen(city.x, city.y), canvas = document.getElementById("map");
      return { x: point[0], y: point[1], width: canvas.width, height: canvas.height };
    }, spec.id);
    check(`${spec.en} search frames the real city point`, frame.x >= 0 && frame.y >= 0 && frame.x <= frame.width && frame.y <= frame.height, frame);
    await page.locator(".cv-open").click();
    if (style === "early") {
      await page.waitForSelector(`[data-official-city="${spec.adcode}"]`, { timeout: 10000 });
    } else {
      await page.waitForSelector(".cv-name", { timeout: 10000 });
      if (spec.adcode) await page.waitForSelector(`[data-official-city="${spec.adcode}"]`, { timeout: 10000 });
      else check(`${spec.en} keeps unreviewed administrative-city indicators absent`, await page.locator("[data-official-city]").count() === 0);
    }
    await page.locator('[data-tab="landcover"]').click();
    await page.waitForSelector(`[data-city-landcover="${spec.id}"]`, { timeout: 10000 });
    const actual = await page.locator(`[data-city-landcover="${spec.id}"]`).evaluate((el) => ({ cell: Number(el.dataset.cell), valid: Number(el.dataset.validSamples), text: el.innerText }));
    const expected = await page.evaluate((cell) => window.__app.data.land_cover.cells[String(cell)], actual.cell);
    check(`${spec.en} City View land cover equals the current source aggregate`, actual.cell === spec.cell && actual.valid === expected.valid_samples && (style === "early" || actual.valid > 0) && actual.text.includes("CC BY 4.0") && actual.text.includes("不是行政市") && actual.text.includes(config.provinceText), { actual, expected: { valid_samples: expected.valid_samples, class_shares: expected.class_shares } });
    if (spec.valid) check(`${spec.en} protected samples/tree share are exact`, actual.valid === spec.valid && await page.locator('[data-city-cover-class="10"]').getAttribute("data-share") === String(spec.tree), actual);
    check(`${spec.en} City View has no horizontal page overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (captureName) await jpeg(page, captureName);
    await closeCity(page);
    await search(page, spec.en);
    if (style !== "reviewed") {
      if (spec.englishProvince) {
        const selected = await page.evaluate(() => ({ city: window.__app.state.selectedCity?.id || null, province: window.__app.state.selectedState == null ? null : window.__app.data.world.states[window.__app.state.selectedState]?.fips }));
        check(`${spec.en} English search preserves the existing same-name province path`, selected.city === null && selected.province === spec.adcode, selected);
      } else {
        const selected = await page.evaluate(() => ({ city: window.__app.state.selectedCity?.id || null, adcode: window.__app.state.selectedCity?.official_city?.adcode || null }));
        check(`${spec.en} English search retains the same city and reviewed adcode state`, selected.city === spec.id && selected.adcode === (style === "early" ? spec.adcode : (spec.adcode || null)), selected);
      }
    } else {
      check(`${spec.en} English search retains the same city and reviewed adcode state`, await page.evaluate(({ id, adcode }) => window.__app.state.selectedCity?.id === id && (window.__app.state.selectedCity?.official_city?.adcode || null) === adcode, { id: spec.id, adcode: spec.adcode }));
    }
    await page.keyboard.press("Escape");
  };
}
