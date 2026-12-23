import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const bundle = await build({entryPoints:['src/appearance.ts'],bundle:true,format:'esm',write:false});
const { createDefaultPresets, restorePresets, syncFeathers } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
);

test('three coats start with white eyes, coat-specific pupils and linked feathers', () => {
  const presets = createDefaultPresets();
  assert.deepEqual(presets.map(p=>p.name), ['黑鸦','灰鸦','白鸦']);
  assert.equal(new Set(presets.map(p=>p.appearance.featherColor)).size,3);
  for (const {appearance:a} of presets) {
    assert.equal(a.scleraColor,'#f5f6fa');
    assert.equal(a.pupilColor,a.preset === 'mephisto-gray' ? '#202126' : '#8e1628');
    assert.ok(a.tuftLinked && a.tailLinked);
    assert.equal(a.tuftColor,a.featherColor);
    assert.equal(a.tailColor,a.featherColor);
  }
});

test('legacy saves gain gray without losing personal eye and feather colors', () => {
  const {presets,active} = restorePresets({
    presets:[{id:'mephisto-dark'},{id:'mephisto-white'}],
    activePresetId:'mephisto-white',
    appearance:{preset:'mephisto-white',scleraColor:'#e0364a',pupilColor:'#111015',
      featherColor:'#887799',tuftColor:'#ee88cc',tailStyle:'none'}
  });
  assert.equal(presets.length,3);
  assert.equal(active.appearance.scleraColor,'#e0364a');
  assert.equal(active.appearance.pupilColor,'#111015');
  assert.equal(active.appearance.tuftLinked,false);
  assert.equal(active.appearance.tailStyle,'none');
  assert.equal(active.appearance.tailColor,'#887799');
  assert.equal(active.appearance.wingColor,'#887799');
});

test('tail can stay independent even when its color initially matches the body', () => {
  const presets = createDefaultPresets();
  const gray = presets[1].appearance;
  gray.tailLinked=false;
  const {active} = restorePresets({presets,activePresetId:gray.preset});
  const a = active.appearance;
  a.featherColor='#663399';
  syncFeathers(a);
  assert.equal(a.tailColor,gray.tailColor);
  assert.equal(a.tuftColor,a.featherColor);
  a.tailLinked=true;
  syncFeathers(a);
  assert.equal(a.tailColor,a.featherColor);
});

test('only old default gray deepens once, preserving independent feathers and eyes', () => {
  const presets = createDefaultPresets();
  const gray = presets[1].appearance;
  assert.equal(gray.featherColor,'#626674');
  Object.assign(gray,{featherColor:'#848896',tailLinked:false,tailColor:'#483967',pupilColor:'#825329'});
  const data = {presets,activePresetId:'mephisto-gray',appearance:gray};
  const a = restorePresets(data).active.appearance;
  assert.equal(a.featherColor,'#626674');
  assert.equal(a.wingColor,a.featherColor);
  assert.equal(a.tuftColor,a.featherColor);
  assert.equal(a.tailColor,'#483967');
  assert.equal(a.pupilColor,'#825329');
  assert.equal(restorePresets({...data,grayPaletteVersion:1}).active.appearance.featherColor,'#848896');
  gray.featherColor='#336688';
  assert.equal(restorePresets(data).active.appearance.featherColor,'#336688');
});

test('gray pupil migration is one-time and theme selection survives per coat', () => {
  const presets = createDefaultPresets();
  const gray = presets[1];
  gray.appearance.pupilColor = '#8e1628';
  gray.keycapTheme = 'retro';
  gray.keyboardColorMode = 'custom';
  const data = {presets, activePresetId:gray.id, grayPaletteVersion:1};
  const restored = restorePresets(data);
  assert.equal(restored.active.appearance.pupilColor,'#202126');
  assert.equal(restored.active.keycapTheme,'ruby');
  assert.deepEqual(restored.presets.map(p=>p.keyboardColorMode),['follow','custom','follow']);
  assert.equal(restorePresets({...data, grayPaletteVersion:2}).active.appearance.pupilColor,'#8e1628');
});
