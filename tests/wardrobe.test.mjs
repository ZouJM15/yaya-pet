import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: ['src/wardrobe.ts'], bundle:true, format:'esm', write:false,
});
const { Collection, getWinterSeason, getConflict } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].contents).toString('base64')
);
function storage() {
  const values = new Map();
  return { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v) };
}

test('progress survives restart and a milestone pays once', () => {
  const db = storage();
  const start = new Collection(db);
  for (let i=0;i<499;i++) assert.equal(start.stroke(),false);
  const resumed = new Collection(db);
  assert.equal(resumed.stroke(),true);
  const saved = new Collection(db);
  assert.equal(saved.state.total,500);
  assert.equal(saved.state.rubies,2);
  assert.equal(saved.stroke(),false);
});

test('default launch wears santa + treeDesk, hover-buy unlocks both scarf colors, and reset keeps desk', () => {
  const db = storage();
  const c = new Collection(db);
  assert.deepEqual(c.outfit, { head: 'santa', desk: 'treeDesk' });
  assert.equal(c.isOwned('santa'), true);

  // Try-on bell without enough rubies does not persist.
  c.select('bell');
  assert.deepEqual(c.outfit, { head: 'santa', neck: 'bell', desk: 'treeDesk' });
  assert.deepEqual(new Collection(db).outfit, { head: 'santa', desk: 'treeDesk' });
  assert.equal(c.buy('bell'), false);

  // Earn 20 rubies (5000 strokes) and buy cashmere scarf (unlocks both cream & striped variants).
  for (let i = 0; i < 5000; i++) c.stroke();
  assert.equal(c.buy('scarf'), true);
  assert.equal(c.state.rubies, 0);
  assert.equal(c.isOwned('scarf'), true);
  assert.equal(c.isOwned('scarfStripe'), true);
  assert.deepEqual(new Collection(db).outfit, { head: 'santa', neck: 'scarf', desk: 'treeDesk' });

  // Reset only clears head & neck (bare crow), leaving treeDesk untouched.
  c.reset();
  assert.deepEqual(c.outfit, { desk: 'treeDesk' });

  // Backup recovery works on corrupt primary save.
  db.setItem('yaya.wardrobe.v1', '{');
  const recovered = new Collection(db);
  assert.equal(recovered.isOwned('scarf'), true);
  assert.deepEqual(recovered.outfit, { desk: 'treeDesk' });
});

test('storage failure prevents completing purchase and browser never earns', () => {
  const db = storage();
  const c = new Collection(db);
  for (let i = 0; i < 2500; i++) c.stroke();
  db.setItem = () => { throw Error('full'); };
  assert.equal(c.buy('bell'), false);
  assert.equal(c.failed, true);
  assert.equal(c.isOwned('bell'), false);

  const web = new Collection();
  assert.deepEqual(web.outfit, { head: 'santa', desk: 'treeDesk' });
  web.select('crown');
  assert.deepEqual(web.outfit, { head: 'crown', desk: 'treeDesk' });
  assert.equal(web.stroke(), false);
  assert.equal(web.state.total, 0);
});

test('antlers hood is mutually exclusive with all neck pieces and reports conflicts', () => {
  const web = new Collection();
  web.reset();
  web.select('scarf');
  assert.equal(getConflict(web.outfit, 'scarfStripe'), undefined);
  assert.equal(getConflict(web.outfit, 'antlers'), 'scarf');
  web.select('antlers');
  assert.deepEqual(web.outfit, { head: 'antlers', desk: 'treeDesk' });
  assert.equal(getConflict(web.outfit, 'bell'), 'antlers');
  web.select('bell');
  assert.deepEqual(web.outfit, { neck: 'bell', desk: 'treeDesk' });
  web.select('bell');
  assert.deepEqual(web.outfit, { desk: 'treeDesk' });
});

test('winter gift delivers once between Dec 24 and Jan 15, pays 30 rubies, keeps treeDesk on desk, and unlocks it in wardrobe', () => {
  assert.equal(getWinterSeason(new Date(2026, 11, 23)), null);
  assert.equal(getWinterSeason(new Date(2026, 11, 24)), 2026);
  assert.equal(getWinterSeason(new Date(2027, 0, 15)), 2026);
  assert.equal(getWinterSeason(new Date(2027, 0, 15, 23, 59, 59)), 2026);
  assert.equal(getWinterSeason(new Date(2027, 0, 16)), null);

  const db = storage();
  const c = new Collection(db);
  assert.equal(c.isTreeUnlocked(), false);
  assert.equal(c.outfit.desk, 'treeDesk');
  const xmas = new Date(2026, 11, 25);
  assert.equal(c.canReceiveWinterGift(xmas), true);

  assert.equal(c.drawLetter(() => 'ivory', xmas).card, 'ivory');
  assert.equal(c.claimWinterGift(2026, 'ivory', xmas), true);
  assert.equal(c.state.rubies, 30);
  assert.equal(c.isTreeUnlocked(), true);
  // After claiming, tree stays standing on the home screen and can now be toggled in wardrobe.
  assert.equal(c.outfit.desk, 'treeDesk');
  assert.equal(c.canReceiveWinterGift(new Date(2027, 0, 10)), false);

  const restored = new Collection(db);
  assert.equal(restored.claimWinterGift(2026, 'ivory', xmas), false);
  assert.equal(restored.state.rubies, 30);
  assert.equal(restored.state.letters[0].card, 'ivory');

  c.select('treeDesk');
  assert.equal(c.outfit.desk, undefined);
  c.select('treeDesk');
  assert.equal(c.outfit.desk, 'treeDesk');
});

test('lock on draw, resume after restart and sign past letters independently', () => {
  const db = storage();
  const c = new Collection(db);
  const xmas = new Date(2026, 11, 24);
  const expired = new Date(2027, 0, 16);
  const next = new Date(2027, 11, 24);
  assert.equal(c.drawLetter(assert.fail, new Date(2026, 11, 23)), undefined);
  assert.equal(c.claimWinterGift(2026, 'ivory'), false);
  assert.equal(c.drawLetter(() => 'ivory', xmas).card, 'ivory');
  assert.equal(c.drawLetter(assert.fail, xmas).card, 'ivory');
  const resumed = new Collection(db);
  assert.equal(resumed.drawLetter(assert.fail, new Date(2027, 0, 1)).card, 'ivory');
  assert.equal(resumed.state.rubies, 0);
  assert.equal(resumed.isTreeUnlocked(), false);
  assert.equal(resumed.drawLetter(assert.fail, expired), undefined);
  assert.equal(resumed.drawLetter(() => 'emerald', next).card, 'emerald');
  assert.equal(resumed.claimWinterGift(2026, 'emerald', next), false);
  assert.equal(resumed.claimWinterGift(2026, 'ivory', next), true);
  assert.equal(resumed.canReceiveWinterGift(next), true);
  assert.equal(resumed.claimWinterGift(2027, 'emerald', new Date(2028, 3, 1)), true);
  assert.equal(resumed.claimWinterGift(2027, 'emerald', next), false);
  assert.equal(new Collection(db).state.rubies, 60);
  assert.equal(new Collection(db).state.letters.length, 2);
});

test('legacy letter survives migration and storage failures do not lose rewards', () => {
  const db = storage();
  db.setItem('yaya.wardrobe.v1', JSON.stringify({
    total: 0, rubies: 30, owned: ['santa','treeDesk'], outfit: {},
    winterGift: { season: 2025, card: 'ivory', claimedAt: 1 }
  }));
  const c = new Collection(db);
  assert.equal(c.claimWinterGift(2025, 'ivory'), false);
  const save = db.setItem;
  const fail = () => { throw Error('full'); };
  db.setItem = fail;
  const xmas = new Date(2026, 11, 25);
  assert.equal(c.drawLetter(() => 'emerald', xmas), undefined);
  assert.equal(c.state.letters.length, 1);
  db.setItem = save;
  c.drawLetter(() => 'midnight', xmas);
  db.setItem = fail;
  assert.equal(c.claimWinterGift(2026, 'midnight', xmas), false);
  assert.equal(c.state.rubies, 30);
  db.setItem = save;
  assert.equal(c.claimWinterGift(2026, 'midnight', xmas), true);
  assert.equal(new Collection(db).state.letters[1].card, 'ivory');
  assert.equal(new Collection(db).state.rubies, 60);
});

test('future records cannot be opened or claimed before their local season starts', () => {
  const c = new Collection(storage());
  const early = new Date(2026, 11, 23, 23, 59, 59);
  c.drawLetter(() => 'midnight', new Date(2026, 11, 24));
  assert.deepEqual(c.availableLetters(early), []);
  assert.equal(c.claimWinterGift(2026, 'midnight', early), false);
  c.drawLetter(() => 'ivory', new Date(2025, 11, 24));
  assert.deepEqual(c.availableLetters(early).map(l => l.season), [2025]);
  assert.equal(c.availableLetters(new Date(2027, 1, 1)).length, 2);
});

test('tree can be hidden before unlock, returns once per season and stays hidden on late claim', () => {
  const db = storage();
  const before = new Date(2026, 11, 23);
  const start = new Date(2026, 11, 24);
  const restart = new Date(2027, 0, 2);
  const c = new Collection(db);
  assert.equal(c.treeReminder(before), 'soon');
  c.select('treeDesk');
  assert.equal(c.outfit.desk, undefined);
  assert.equal(c.refreshTree(before), false);
  const d = new Collection(db);
  assert.equal(d.outfit.desk, undefined);
  assert.equal(d.refreshTree(start), true);
  assert.equal(d.outfit.desk, 'treeDesk');
  assert.equal(d.treeReminder(start), 'gift');
  d.select('treeDesk');
  const e = new Collection(db);
  assert.equal(e.refreshTree(restart), false);
  assert.equal(e.outfit.desk, undefined);
  e.select('treeDesk');
  e.drawLetter(() => 'emerald', restart);
  assert.equal(e.treeReminder(restart), 'letter');
  e.select('treeDesk');
  const late = new Date(2027, 0, 16);
  assert.equal(e.claimWinterGift(2026, 'emerald', late), true);
  assert.equal(new Collection(db).outfit.desk, undefined);
  assert.equal(e.refreshTree(new Date(2028, 0, 12)), true);
  assert.equal(e.outfit.desk, 'treeDesk');
  assert.equal(e.refreshTree(new Date(2028, 0, 13)), false);
});

test('legacy claimed tree remembers placement and does not reset wardrobe', () => {
  for (const placed of [true,false]) {
    const db = storage();
    const outfit = placed ? {head:'santa',desk:'treeDesk'} : {head:'santa'};
    db.setItem('yaya.wardrobe.v1',JSON.stringify({
      total:400,rubies:30,owned:['santa','treeDesk'],outfit,
      winterGift:{season:2026,card:'ivory',claimedAt:1}
    }));
    const c = new Collection(db);
    const date = new Date(2026,11,28);
    c.refreshTree(date);
    assert.deepEqual(c.outfit,outfit);
    assert.equal(c.treeReminder(date),undefined);
    assert.equal(new Collection(db).state.rubies,30);
  }
});

test('three unique backs persist through restart and only selection commits the letter', () => {
  const day = new Date(2026,11,25);
  for (const index of [0,1,2]) {
    const db = storage();
    const c = new Collection(db);
    assert.equal(c.prepareDeal(new Date(2026,11,23)),undefined);
    assert.equal(c.prepareDeal(day),2026);
    const {order} = c.state.deal;
    assert.deepEqual([...order].sort(),['emerald','ivory','midnight']);
    const reopened = new Collection(db);
    assert.equal(reopened.prepareDeal(day),2026);
    assert.deepEqual(reopened.state.deal.order,order);
    assert.equal(reopened.chooseLetter(2025,index,day),undefined);
    assert.equal(reopened.chooseLetter(2026,3,day),undefined);
    assert.equal(reopened.chooseLetter(2026,index,new Date(2027,0,16)),undefined);
    assert.equal(reopened.currentLetter(day),undefined);
    assert.equal(reopened.chooseLetter(2026,index,day),order[index]);
    const saved = new Collection(db);
    assert.equal(saved.chooseLetter(2026,(index+1)%3,day),order[index]);
    assert.equal(saved.state.letters.length,1);
    assert.equal(saved.claimWinterGift(2026,order[index],new Date(2027,2,1)),true);
  }
});
