import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE_FOODS, formatQuantityLabel } from '../data/foods';
import {
  addFreeFoodToPlate,
  addManualFoodsToPlate,
  adjustPlateItemQuantity,
  assembleMealPlate,
  assemblePlateWithAllSelected,
  computePlateTotals,
  normalizeLegacyMealItems,
  parseQuantityInput,
  setPlateItemQuantity,
} from './mealBuilder';
import type { MealLog } from '../types';

const byId = (id: string) => {
  const found = BASE_FOODS.find((f) => f.id === id);
  if (!found) throw new Error(`Missing food ${id}`);
  return found;
};

test('assembles balanced plate with protein, sides, salad, and at most one beverage in whole integers', () => {
  const available = [
    byId('peito_frango_assado'),
    byId('arroz_branco'),
    byId('feijao'),
    byId('salada_crua'),
    byId('cafe_com_leite'),
    byId('coca_cola_zero'),
  ];
  const plate = assembleMealPlate(available, 550, 0);
  const totals = computePlateTotals(plate);

  assert.ok(plate.length >= 3, 'Includes multiple food groups');
  const drinks = plate.filter((i) => i.group === 'bebidas');
  assert.equal(drinks.length, 1, 'Picks exactly one beverage from checked options');
  assert.ok(totals.totalKcal <= 575, `Expected proportional close to 550 kcal, got ${totals.totalKcal}`);
  for (const item of plate) {
    assert.equal(Number.isInteger(item.quantity), true, `Expected integer quantity for ${item.name}, got ${item.quantity}`);
  }
});

test('complete dish enters as main dish without mixing extra rice/pasta', () => {
  const available = [
    byId('risoto_de_camarao'),
    byId('arroz_branco'),
    byId('salada_crua'),
    byId('coca_cola_zero'),
  ];
  const plate = assembleMealPlate(available, 500, 0);
  assert.ok(plate.some((i) => i.foodId === 'risoto_de_camarao'));
  assert.ok(!plate.some((i) => i.foodId === 'arroz_branco'));
});

test('adjustPlateItemQuantity supports integer increments and removes item at zero', () => {
  let plate = addManualFoodsToPlate([], [byId('banana'), byId('pao_de_forma')]);
  assert.equal(plate[0].quantity, 1);

  plate = adjustPlateItemQuantity(plate, plate[0].id, 1);
  assert.equal(plate[0].quantity, 2);

  plate = adjustPlateItemQuantity(plate, plate[0].id, -1);
  assert.equal(plate[0].quantity, 1);

  plate = adjustPlateItemQuantity(plate, plate[0].id, -1);
  assert.equal(plate.length, 1, 'Item removed when quantity reaches 0');
  assert.equal(plate[0].foodId, 'pao_de_forma');
});

test('parseQuantityInput and setPlateItemQuantity support decimals like 0,5 and 0,3', () => {
  assert.equal(parseQuantityInput('0,5'), 0.5);
  assert.equal(parseQuantityInput('0,3'), 0.3);
  assert.equal(parseQuantityInput('1.25'), 1.25);
  assert.equal(parseQuantityInput('3'), 3);
  assert.equal(parseQuantityInput('0'), 0);
  assert.equal(parseQuantityInput('abc'), null);

  let plate = addManualFoodsToPlate([], [byId('pao_frances_sem_manteiga'), byId('arroz_branco')]);
  plate = setPlateItemQuantity(plate, plate[0].id, 0.3);
  assert.equal(plate[0].quantity, 0.3);
  assert.equal(
    formatQuantityLabel(plate[0].quantity, plate[0].unitSingular, plate[0].unitPlural),
    '0,3 unidades'
  );

  plate = setPlateItemQuantity(plate, plate[1].id, 0.5);
  assert.equal(plate[1].quantity, 0.5);
  assert.equal(
    formatQuantityLabel(plate[1].quantity, plate[1].unitSingular, plate[1].unitPlural),
    '0,5 colheres de sopa'
  );

  plate = setPlateItemQuantity(plate, plate[0].id, 0);
  assert.equal(plate.length, 1, 'Setting quantity to 0 removes item');
});

test('free foods add calories without polluting macro grams', () => {
  let plate = addManualFoodsToPlate([], [byId('ovo_cozido')]);
  const before = computePlateTotals(plate);

  plate = addFreeFoodToPlate(plate, 'Brigadeiro da festa', 140);
  const after = computePlateTotals(plate);

  assert.equal(after.totalKcal, before.totalKcal + 140);
  assert.equal(after.proteinG, before.proteinG);
  assert.equal(after.carbsG, before.carbsG);
  assert.equal(after.fatG, before.fatG);
  assert.equal(after.freeKcal, 140);
});

test('legacy meals without item list convert into a single free item when edited', () => {
  const legacyMeal: MealLog = {
    id: 99,
    date: '2026-11-28',
    mealType: 'jantar',
    label: 'Jantar',
    totalKcal: 480,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
    items: [],
    createdAt: '',
    updatedAt: '',
  };
  const items = normalizeLegacyMealItems(legacyMeal);
  assert.equal(items.length, 1);
  assert.equal(items[0].isFree, true);
  assert.equal(items[0].kcalPerUnit, 480);
});

test('includes Peixe frito, Feijão com calabresa e paio, and Açúcar in household measures', () => {
  const peixeFrito = byId('peixe_frito');
  const feijaoCalabresa = byId('feijao_com_calabresa_e_paio');
  const acucar = byId('acucar');

  assert.equal(peixeFrito.unitSingular, 'porção');
  assert.equal(feijaoCalabresa.unitSingular, 'concha');
  assert.equal(acucar.unitSingular, 'colher de chá');

  const lunchPlate = assembleMealPlate(
    [peixeFrito, byId('arroz_branco'), feijaoCalabresa, byId('salada_crua')],
    650,
    0
  );
  assert.ok(lunchPlate.some((i) => i.foodId === 'peixe_frito'));
  assert.ok(lunchPlate.some((i) => i.foodId === 'feijao_com_calabresa_e_paio'));

  const teaPlate = assembleMealPlate(
    [byId('cha'), acucar, byId('pao_de_forma')],
    300,
    0
  );
  assert.ok(teaPlate.some((i) => i.foodId === 'acucar'));
});

test('includes potatoes in grams and Pão francês (sem manteiga) with gram adjustments', () => {
  const batataFrita = byId('batata_frita');
  const batataAssada = byId('batata_assada');
  const batataCozida = byId('batata_cozida');
  const paoSemManteiga = byId('pao_frances_sem_manteiga');

  assert.equal(batataFrita.unitSingular, 'g');
  assert.equal(batataAssada.unitSingular, 'g');
  assert.equal(batataCozida.unitSingular, 'g');
  assert.equal(paoSemManteiga.unitSingular, 'unidade');
  assert.equal(paoSemManteiga.kcalPerUnit, 150);

  let plate = addManualFoodsToPlate([], [batataFrita, paoSemManteiga]);
  assert.equal(plate[0].quantity, 100);
  assert.equal(formatQuantityLabel(plate[0].quantity, plate[0].unitSingular, plate[0].unitPlural), '100 g');
  assert.equal(computePlateTotals([plate[0]]).totalKcal, 267);

  plate = adjustPlateItemQuantity(plate, plate[0].id, 50);
  assert.equal(plate[0].quantity, 150);

  plate = adjustPlateItemQuantity(plate, plate[0].id, -10);
  assert.equal(plate[0].quantity, 140);

  plate = adjustPlateItemQuantity(plate, plate[0].id, -140);
  assert.equal(plate.length, 1, 'Gram item is removed when reaching 0 g');
  assert.equal(plate[0].foodId, 'pao_frances_sem_manteiga');
});

test('assemblePlateWithAllSelected includes every chosen food in whole integer proportional quantities', () => {
  const chosen = [
    byId('bife_de_file'),
    byId('arroz_branco'),
    byId('feijao'),
    byId('batata_assada'),
    byId('salada_crua'),
    byId('maca'),
  ];
  const plate = assemblePlateWithAllSelected(chosen, 650);
  assert.equal(plate.length, chosen.length, 'All 6 selected foods must appear on the plate');
  for (const food of chosen) {
    const item = plate.find((p) => p.foodId === food.id);
    assert.ok(item, `Expected ${food.name} to be present on the plate`);
    assert.equal(Number.isInteger(item.quantity), true, `Expected integer quantity for ${food.name}, got ${item.quantity}`);
  }
  const potato = plate.find((item) => item.foodId === 'batata_assada')!;
  assert.ok(potato.quantity >= 50, 'Gram potato has valid gram quantity');

  // Higher calorie target scales portions up proportionally
  const higherTargetPlate = assemblePlateWithAllSelected(
    [byId('peito_frango_assado'), byId('arroz_branco'), byId('feijao')],
    850
  );
  const lowerTargetPlate = assemblePlateWithAllSelected(
    [byId('peito_frango_assado'), byId('arroz_branco'), byId('feijao')],
    420
  );
  assert.ok(
    computePlateTotals(higherTargetPlate).totalKcal > computePlateTotals(lowerTargetPlate).totalKcal,
    'Higher calorie target yields proportionally higher plate calories'
  );

  const leitePo = byId('leite_em_po_200ml');
  assert.equal(leitePo.group, 'bebidas');
  assert.equal(leitePo.unitSingular, 'copo');
  assert.equal(leitePo.kcalPerUnit, 130);
});

test('includes Sopa de carne, Canja de galinha, and Sorvete de chocolate 100% natural', () => {
  const sopa = byId('sopa_carne_legumes_macarrao');
  const canja = byId('canja_galinha_legumes_arroz');
  const sorvete = byId('sorvete_chocolate_natural');

  assert.equal(sopa.group, 'pratos_completos');
  assert.equal(sopa.unitSingular, 'concha');
  assert.ok(sopa.kcalPerUnit > 0);

  assert.equal(canja.group, 'pratos_completos');
  assert.equal(canja.unitSingular, 'concha');
  assert.ok(canja.kcalPerUnit > 0);

  assert.equal(sorvete.group, 'paes_biscoitos_bolos');
  assert.equal(sorvete.unitSingular, 'bola');
  assert.ok(sorvete.kcalPerUnit > 0);

  const dinnerPlate = assemblePlateWithAllSelected([sopa, sorvete], 450);
  assert.equal(dinnerPlate.length, 2);
  assert.ok(dinnerPlate.some((i) => i.foodId === 'sopa_carne_legumes_macarrao'));
  assert.ok(dinnerPlate.some((i) => i.foodId === 'sorvete_chocolate_natural'));
});

